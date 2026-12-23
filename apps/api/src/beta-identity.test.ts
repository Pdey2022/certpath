import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync,readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { generateKeyPairSync, sign } from "node:crypto";
import { betaRequest, enrol, type BetaEnv } from "./beta-identity.ts";

const origin = "https://app.certpath.uk";
function setup() {
  const db = new DatabaseSync(":memory:");
  const root = new URL("../../../db/",import.meta.url);
  for (const file of readdirSync(new URL("migrations/",root)).filter(f=>f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL("migrations/"+file,root),"utf8"));
  }
  db.exec(readFileSync(new URL("beta/0001_identity.sql",root),"utf8"));
  const env: BetaEnv = {
    BETA_DB: {
      prepare(sql:string) {
        const stmt=db.prepare(sql);
        return {bind(...args:SQLInputValue[]) {
          return {first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})};
        }};
      },
      async batch(statements:{run():unknown}[]) {
        db.exec("BEGIN");
        try {
          const rows=statements.map(s=>s.run());
          db.exec("COMMIT");
          return rows;
        } catch(e) {db.exec("ROLLBACK");throw e;}
      }
    } as unknown as BetaEnv["BETA_DB"],
    BETA_ENABLED:"true",BETA_REGISTRATION:"open",BETA_POLICY:"v1",
    BETA_CLIENT:"test",BETA_ISSUER:"https://cognito-idp.eu-west-2.amazonaws.com/eu-west-2_test",
    BETA_DOMAIN:"https://test.auth.eu-west-2.amazoncognito.com",
    BETA_EMAIL_KEY:"x".repeat(32),TURNSTILE_SITE:"test",TURNSTILE_SECRET:"test",
    BETA_LIMIT:{limit:async()=>({success:true})}
  };
  return {db,env};
}

test("CISSP admission is atomic and pausing preserves existing accounts",async()=>{
  const {env,db}=setup();
  const add=(n:number)=>enrol(env,String(n),n+"@example.test","v1",Date.now());
  const first=await add(0);
  assert.ok(first);
  await assert.rejects(enrol(env,"other","0@EXAMPLE.TEST","v1",Date.now()));
  assert.equal(await enrol(env,"0","changed@example.test","v1",Date.now()),null);
  assert.equal(await enrol(env,"new","new@example.test","v0",Date.now()),null);
  for(let i=1;i<24;i++) await add(i);
  const last=await Promise.allSettled([add(24),add(25)]);
  assert.equal(last.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(db.prepare("SELECT count(*) n FROM users").get()?.n,25);
  env.BETA_REGISTRATION="closed";
  assert.equal(await add(0),first);
  assert.equal(await add(26),null);
  db.close();
});

test("managed sign-in, challenge, signed callback, replay protection and logout",async()=>{
  const {env,db}=setup();
  const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  let nonce="",verified=true;
  const send:typeof fetch=async input=>{
    const url=String(input);
    if(url.endsWith("/siteverify"))return Response.json({success:true,hostname:"app.certpath.uk",action:"identity"});
    if(url.endsWith("/jwks.json"))return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"test",alg:"RS256",use:"sig"}]});
    assert.ok(url.endsWith("/oauth2/token"));
    const encode=(v:unknown)=>Buffer.from(JSON.stringify(v)).toString("base64url");
    const iat=Math.floor(Date.now()/1000);
    const payload=encode({alg:"RS256",kid:"test"})+"."+encode({iss:env.BETA_ISSUER,aud:"test",sub:"one",email:"one@example.test",email_verified:verified,token_use:"id",iat,exp:iat+300,nonce});
    return Response.json({id_token:payload+"."+sign("sha256",Buffer.from(payload),privateKey).toString("base64url")});
  };
  const request=(path:string,cookie="",body?:string)=>new Request(origin+path,{
    headers:{origin,cookie,"CF-Connecting-IP":"192.0.2.1","content-type":"application/x-www-form-urlencoded","content-length":String(body?.length??0)},
    method:body?"POST":"GET",body
  });
  const post="method=google&policy=v1&cf-turnstile-response=test";
  const start=()=>request("/identity/start","",post);
  assert.equal((await betaRequest(start(),{...env,BETA_ENABLED:"false"},send)).status,503);
  assert.equal((await betaRequest(start(),{...env,BETA_LIMIT:{limit:async()=>({success:false})}},send)).status,429);
  assert.equal((await betaRequest(start(),env,async()=>Response.json({success:false}))).status,403);
  assert.equal((await betaRequest(request("/identity/start","",post.replace("v1","v0")),env,send)).status,403);
  for(verified of [false,true]){
    const redirect=await betaRequest(start(),env,send);
    assert.equal(redirect.status,303);
    const query=new URL(redirect.headers.get("location")!).searchParams;
    nonce=query.get("nonce")!;
    assert.equal(query.get("identity_provider"),"Google");
    const path="/identity/callback?code=test&state="+query.get("state");
    const cookie=redirect.headers.get("set-cookie")!.split(";")[0];
    assert.equal((await betaRequest(request(path),env,send)).status,403);
    const result=await betaRequest(request(path,cookie),env,send);
    assert.equal(result.status,verified?303:403);
    assert.equal((await betaRequest(request(path,cookie),env,send)).status,403);
    if(!verified) continue;
    const session=result.headers.getSetCookie().find(s=>s.startsWith("__Host-certpath_session="))!.split(";")[0];
    assert.equal((await betaRequest(request("/account",session),env)).status,200);
    assert.equal((await betaRequest(request("/logout",session,"logout"),env)).status,303);
    assert.equal((await betaRequest(request("/account",session),env)).status,403);
  }
  db.close();
});
