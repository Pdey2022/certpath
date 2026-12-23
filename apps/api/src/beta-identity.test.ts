import { changeCampaign, campaignReport, redeem } from "./promotions.ts";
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
  db.exec(readFileSync(new URL("beta/0002_promotions.sql",root),"utf8"));
  const env: BetaEnv = {
    BETA_DB: {
      prepare(sql:string) {
        const stmt=db.prepare(sql);
        return {bind(...args:SQLInputValue[]) {
          return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})};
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

test("coupons enforce global staff, expiry, access conflicts, one claim and capacity",async()=>{
  const {db,env}=setup();
  const store=env.BETA_DB,now=Date.now(),day=86400000;
  const digest=(i:number)=>i.toString(16).padStart(64,"0");
  db.exec(`
    INSERT INTO users(id,status,created_at,updated_at) VALUES ('owner','active',1,1);
    INSERT INTO staff_roles(user_id,role,active,changed_by_ref,operation_id,reason,changed_at)
      VALUES('owner','global_admin',1,'fixture','role','test',1);
    INSERT INTO certifications(id,slug,display_name,created_by_user_id,created_operation_id,created_at)
      VALUES ('exam','cissp','CISSP','owner','exam-op',1);
  `);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at,mfa_method,mfa_verified_at) VALUES (?,'owner',?,?, 'totp',?)")
    .run(digest(99),now,now+60*day,now);
  const edit=(action:string,revision:number,code="FOUNDING100")=>
    changeCampaign(store,"owner",digest(99),{action,revision,code},now);
  assert.equal(await changeCampaign(store,"other",digest(99),{action:"create",revision:0,code:"TEST"},now),false);
  assert.equal(await edit("create",0),true);
  assert.equal(await edit("create",0),false);
  const add=async(i:number)=>{
    const id=await enrol(env,String(i),i+"@example.test","v1",now);
    assert.ok(id);
    db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(digest(i),id,now,now+60*day);
    return id;
  };
  const claim=(i:number,t=now)=>redeem(store,digest(i)," founding100 ",t);
  const first=await add(0);
  assert.equal(await claim(0,now+45*day),false);
  assert.equal(await edit("pause",1),true);
  assert.equal(await claim(0),false);
  assert.equal(await edit("resume",1),false);
  assert.equal(await edit("resume",2),true);
  assert.equal(await claim(0),true);
  assert.equal(await claim(0,now+31*day),false);
  assert.equal(db.prepare("SELECT expires_at FROM learner_access_grants WHERE user_id=? AND feature='standard' AND source='grant'").get(first)?.expires_at,now+30*day);
  const paid=await add(1);
  db.prepare("INSERT INTO learner_access_grants(id,user_id,certification_id,feature,starts_at,expires_at,created_at,source) VALUES ('paid',?,'exam','standard',?,?,?,'purchase')")
    .run(paid,now,now+day,now);
  assert.equal(await claim(1),false);
  assert.equal(await claim(1,now+day),true);
  for(let i=2;i<25;i++){await add(i);assert.ok(await claim(i));}
  // Simulate a future admission ceiling increase independently of the coupon.
  db.exec("DROP TRIGGER beta_capacity");
  await add(25);
  assert.equal(await claim(25),false);
  assert.equal(await edit("expand",3),true);
  assert.equal(await claim(25),true);
  assert.equal(await edit("expire",4),true);
  assert.equal(await edit("resume",5),false);
  await add(26);
  assert.equal(await claim(26),false);
  assert.equal(await edit("create",0,"SECOND"),true);
  assert.equal(await redeem(store,digest(0),"SECOND",now+31*day),false);
  const report=await campaignReport(store,now+2*day);
  assert.equal(report.history.length,26);
  assert.equal(report.campaigns.length,2);
  assert.equal(db.prepare("SELECT count(*) n FROM learner_access_grants WHERE revoked_at IS NULL").get()?.n,27);
  assert.equal(db.prepare("SELECT count(*) n FROM audit_events WHERE subject_type='campaign'").get()?.n,6);
  db.close();
});
