import {privacyAction,privacyQueue,processRequest} from "./beta-privacy.ts";
import {sessionDigest} from "./security/http-session.ts";
import {brake,intake,safetyReport} from "./beta-safety.ts";
import {existsSync,mkdtempSync,unlinkSync,rmdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import { begin,registered,record,respond,insights,pruneInsights } from "./beta-insights.ts";
import {decide,qualityReport,qualitySchema} from "./beta-quality.ts";
import {comparePlans,flag} from "./beta-membership.ts";
import {activityCard,domainSummary,schedule,topics,studyWeek} from "./beta-plan.ts";
import { access, dashboard, membership, save, study, bookmark, revisionPage, reflection, retry, nextReview } from "./beta-membership.ts";
import { samples } from "./beta-samples.ts";
import { canRedeemPilotCoupon, changeCampaign, campaignReport, redeem } from "./promotions.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync,readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { generateKeyPairSync, sign } from "node:crypto";
import { betaRequest, enrol, type BetaEnv } from "./beta-identity.ts";

const origin = "https://app.certpath.uk";
function setup(published=true) {
  const db = new DatabaseSync(":memory:");
  const root = new URL("../../../db/",import.meta.url);
  for (const file of readdirSync(new URL("migrations/",root)).filter(f=>f.endsWith(".sql")).sort()) {
    db.exec(readFileSync(new URL("migrations/"+file,root),"utf8"));
  }
  db.exec(readFileSync(new URL("beta/0001_identity.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0002_promotions.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0003_membership.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0004_study_plan.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0005_quality.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0006_insights.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0007_safety.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0008_privacy.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0009_diagnostic.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0010_confidence.sql",root),"utf8"));
  db.exec(readFileSync(new URL("beta/0011_smart_revision.sql",root),"utf8"));
  if(published)db.exec(`
    INSERT INTO users(id,status,created_at,updated_at) VALUES ('fixture-editor','active',1,1);
    UPDATE beta_items SET state='reviewed',actor='fixture-editor',reviewer='fixture-editor',changed=1;
    UPDATE beta_items SET state='published',publisher='fixture-editor',changed=2;
  `);
  const env: BetaEnv = {
    BETA_DB: {
      withSession(){return this;},
      prepare(sql:string) {
        const stmt=db.prepare(sql);
        return {first:()=>stmt.get()??null,bind(...args:SQLInputValue[]) {
          return {first:()=>stmt.get(...args)??null,all:()=>({results:stmt.all(...args)}),run:()=>({meta:stmt.run(...args)})};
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
    BETA_DEVICE_SECRET:"d".repeat(32),BETA_ALERT_LIMIT:{limit:async()=>({success:true})},
    BETA_STUDY_LIMIT:{limit:async()=>({success:true})},
    BETA_ENABLED:"true",BETA_REGISTRATION:"open",BETA_POLICY:"v1",BETA_APPROVED_POLICY:"v1",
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
  assert.equal(db.prepare("SELECT count(*) n FROM users WHERE id!='fixture-editor'").get()?.n,25);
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
  env.BETA_INSIGHTS="live";
  env.BETA_GOOGLE="on";
  const openPage=await (await betaRequest(request("/sign-in"),env,send)).text();
  assert.match(openPage,/Verify your email/);
  const closedPage=await (await betaRequest(request("/sign-in"),{...env,BETA_REGISTRATION:"closed"},send)).text();
  assert.doesNotMatch(closedPage,/New learner\?/);
  assert.match(closedPage,/Forgot your password/);
  const post="method=google&policy=v1&cf-turnstile-response=test&measure=yes";
  const start=()=>request("/identity/start","",post);
  assert.equal((await betaRequest(start(),{...env,BETA_ENABLED:"false"},send)).status,503);
  assert.equal((await betaRequest(start(),{...env,BETA_LIMIT:{limit:async()=>({success:false})}},send)).status,429);
  assert.equal((await betaRequest(start(),env,async()=>Response.json({success:false}))).status,403);
  assert.equal((await betaRequest(request("/identity/start","",post.replace("v1","v0")),env,send)).status,403);
  assert.equal((await betaRequest(start(),{...env,BETA_GOOGLE:"off"},send)).status,403);
  assert.doesNotMatch(await (await betaRequest(request("/sign-in"),{...env,BETA_GOOGLE:"off"},send)).text(),/Continue with Google/);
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
    let session=result.headers.getSetCookie().find(s=>s.startsWith("__Host-certpath_session="))!.split(";")[0];
    assert.equal((await betaRequest(request("/account",session),env)).status,200);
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

    env.BETA_REDEMPTION="open";
    const redeemOffer=()=>betaRequest(request("/redeem",session,"code=FOUNDING100"),env);
    const get=(url:string)=>betaRequest(request(url,session),env);
    assert.equal((await redeemOffer()).status,403);
    env.BETA_STANDARD_ENABLED="true";
    assert.equal((await get("/api/practice/csrf")).status,403);
    assert.equal((await get("/app/mock/live")).status,403);
    assert.equal((await redeemOffer()).status,303);
    assert.equal((await redeemOffer()).status,409);
    assert.match(await (await get("/account")).text(),/Standard practice/);
    for(const route of ["/app/mock/live","/app/practice/live","/api/practice/csrf","/api/practice/devices","/api/practice/scopes"]){
      const res=await get(route);
      assert.equal(res.status,200,route);
      assert.match(res.headers.get("cache-control")!,/no-store/);
    }
    for(const route of ["/api/practice/adaptive","/api/practice/engine","/admin/staff"]){
      assert.equal((await betaRequest(request(route,session,"{}"),env)).status,404);
    }
    const plan="target=&revision=0&hours=5&experience=1&reminders=1&d0=3&d1=1&d2=3&d3=3&d4=3&d5=3&d6=3&d7=3";
    const postPlan=(body:string,path="/plan/save")=>betaRequest(request(path,session,body),env);
    assert.equal((await betaRequest(request("/plan"),env)).status,403);
    assert.match(await (await betaRequest(request("/plan",session),env)).text(),/Step 1 of 2/);
    assert.match(await (await postPlan(plan,"/plan/preview")).text(),/Asset Security/);
    assert.equal(db.prepare("SELECT count(*) n FROM beta_plans").get()?.n,0);
    for(const bad of ["hours=0","experience=3","target=2099-02-31","target=2000-01-01","d0=4"]){
      const key=bad.split("=")[0];
      assert.equal((await postPlan(plan.replace(new RegExp(key+"=[^&]*"),bad))).status,400);
    }
    const cross=request("/plan/save",session,plan);
    cross.headers.set("Origin","https://example.test");
    assert.equal((await betaRequest(cross,env)).status,403);
    assert.equal((await postPlan(plan)).status,303);
    assert.equal((await postPlan(plan)).status,409);
    const account=async()=> (await betaRequest(request("/account",session),env)).text();
    assert.match(await account(),/session is still open/);
    assert.match(await account(),/0 of 7 sessions marked complete/);
    const mark="day="+new Date().toISOString().slice(0,10)+"&revision=1";
    assert.equal((await postPlan(mark,"/plan/done")).status,303);
    assert.equal((await postPlan(mark,"/plan/done")).status,409);
    assert.equal((await postPlan(plan.replace("revision=0","revision=1").replace("hours=5","hours=8"))).status,303);
    assert.match(await account(),/8 hours per week/);
    assert.match(await account(),/Study days completed · 1/);
    assert.match(await account(),/1 of 7 sessions marked complete/);
    assert.match(await account(),/Tomorrow ·/);
    const pathSample="/sample/practice";
    assert.equal((await betaRequest(request(pathSample),env)).status,403);
    assert.equal((await betaRequest(request(pathSample,session),env)).status,409);
    const claim=await betaRequest(request("/devices",session,"action=claim&next=practice"),env);
    assert.equal(claim.status,303);
    const browser=claim.headers.get("set-cookie")!.split(";")[0];
    session+="; "+browser;
    assert.equal((await betaRequest(request(pathSample,session),env)).status,200);
    assert.equal((await betaRequest(request(pathSample,session),{...env,BETA_STUDY_LIMIT:{limit:async()=>({success:false})}})).status,429);
    const alerts=await safetyReport(env.BETA_DB,Date.now());
    assert.ok(JSON.stringify(alerts).includes("study_limit"));
    assert.ok(!JSON.stringify(alerts).includes("192.0.2.1"));
    assert.equal((await betaRequest(request(pathSample,session,"position=1"),env)).status,403);
    const firstAnswer="position=1&revision=1&choice=0&confidence=guess";
    assert.equal((await betaRequest(request(pathSample,session,firstAnswer+"&confidence=unsure"),env)).status,403);
    assert.equal((await betaRequest(request(pathSample,session,firstAnswer),env)).status,303);
    const feedback=await (await betaRequest(request(pathSample,session),env)).text();
    assert.match(feedback,/Think like a security manager/);
    assert.match(feedback,/Guessing/);
    const pin="mode=practice&position=1&bookmark=1";
    assert.equal((await betaRequest(request(pathSample,session,pin),env)).status,303);
    const revision="/sample/revision";
    const revisionHtml=async()=> (await betaRequest(request(revision,session),env)).text();
    assert.match(await revisionHtml(),/Bookmarked/);
    assert.equal((await betaRequest(request(revision,session,pin.replace("bookmark=1","bookmark=0")),env)).status,303);
    assert.doesNotMatch(await revisionHtml(),/Bookmarked/);
    assert.match(await revisionHtml(),/Reveal answer/);
    assert.equal((await betaRequest(request(pathSample,session,"position=1&revision=1&choice=1"),env)).status,409);
    const browserSession=async(n:number)=>{
      const raw=Buffer.alloc(32,n).toString("base64url");
      db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) SELECT ?,user_id,?,? FROM beta_members LIMIT 1")
        .run(await sessionDigest(raw),Date.now(),Date.now()+3600000);
      return "__Host-certpath_session="+raw;
    };
    const another=await browserSession(2);
    assert.equal((await betaRequest(request("/devices",another,"action=claim"),env)).status,409);
    const devicePage=await (await betaRequest(request("/devices",another),env)).text();
    const lease=devicePage.match(/name="lease" value="([^"]+)"/)?.[1];
    assert.ok(lease);
    const transfer=await betaRequest(request("/devices",another,"action=transfer&lease="+lease),env);
    assert.equal(transfer.status,303);
    assert.equal((await betaRequest(request(pathSample,another),env)).status,200);
    const third=await browserSession(3);
    const current=await (await betaRequest(request("/devices",third),env)).text();
    const latest=current.match(/name="lease" value="([^"]+)"/)?.[1];
    assert.ok(latest);
    const blocked=await betaRequest(request("/devices",third,"action=transfer&lease="+latest),env);
    assert.equal(blocked.status,409);
    assert.match(await blocked.text(),/Two browsers/);
    assert.equal((await betaRequest(request(pathSample,session),env)).status,409);
    assert.equal((await betaRequest(request("/privacy"),env)).status,403);
    assert.match(await (await betaRequest(request("/privacy",session),env)).text(),/Download my data/);
    const download=await betaRequest(request("/privacy",session,"action=export"),env);
    assert.equal(download.status,200);
    assert.match(download.headers.get("cache-control")!,/no-store/);
    assert.match(download.headers.get("content-disposition")!,/attachment/);
    assert.doesNotMatch(await download.text(),/token_digest|email_key|participant|correct|example.test|fingerprint/);
    const forged=request("/privacy",session,"action=request&confirm=DELETE");
    forged.headers.set("Origin","https://example.test");
    assert.equal((await betaRequest(forged,env)).status,403);
    const stats=await insights(env.BETA_DB,Date.now()+700000);
    assert.equal(stats.counts?.starts,2);
    assert.equal(stats.counts?.registrations,1);
    assert.equal(stats.counts?.practice,1);
    assert.equal(stats.counts?.plans,1);
    assert.equal((await betaRequest(request("/feedback"),env)).status,403);
    assert.equal((await betaRequest(request("/feedback",session,"kind=consent&value=0"),env)).status,200);
    assert.equal((await betaRequest(request("/feedback",session,"kind=feature&topic=More+questions"),env)).status,200);
    assert.equal((await betaRequest(request("/logout",session,"logout"),env)).status,303);
    assert.equal((await get("/api/practice/csrf")).status,403);
    assert.equal((await betaRequest(request("/account",session),env)).status,403);
  }
  db.close();
});

test("pilot eligibility checks active campaigns, staff, claims and expiry",async()=>{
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
  const add=async(i:number)=>{
    const id=await enrol(env,String(i),i+"@example.test","v1",now);
    assert.ok(id);
    db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(digest(i),id,now,now+60*day);
    return id;
  };
  const claim=(i:number,t=now)=>redeem(store,digest(i)," founding100 ",t);
  await add(0);
  assert.equal(await canRedeemPilotCoupon(store,digest(0),now),false);
  assert.ok(await changeCampaign(store,"owner",digest(99),{action:"create",revision:0,code:"TESTPILOT"},now,true));
  assert.equal(await canRedeemPilotCoupon(store,digest(0),now),true);
  assert.equal(await canRedeemPilotCoupon(store,digest(99),now),false);
  assert.equal(await canRedeemPilotCoupon(store,digest(0),now+46*day),false);
  assert.equal(await redeem(store,digest(0),"TESTPILOT",now,true),true);
  assert.equal(await canRedeemPilotCoupon(store,digest(0),now),false);
  assert.equal(await canRedeemPilotCoupon(store,digest(0),now+31*day),false);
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
  const toggle=(paused:boolean,revision:number,token=digest(99))=>
    brake(store,token,"owner",{allowedMethods:["totp"],maxAgeMs:60000},now,paused,revision);
  assert.equal(await toggle(true,0,digest(0)),false);
  assert.ok(await toggle(true,0));
  assert.equal(await intake(store),false);
  assert.equal(await claim(0),false);
  await assert.rejects(add(1));
  assert.ok(await access(store,digest(0),now));
  assert.equal(await toggle(false,0),false);
  assert.ok(await toggle(false,1));
  assert.ok(await intake(store));
  const snapshot=async(t:number)=>{
    const member=await access(store,digest(0),t);
    assert.ok(member);
    return member;
  };
  const free=await snapshot(now);
  assert.equal(free.until,null);
  assert.ok(await save(store,digest(0),free,"practice",1,0,now,1));
  assert.equal(await claim(0,now+45*day),false);
  assert.equal(await edit("pause",1),true);
  assert.equal(await claim(0),false);
  assert.equal(await edit("resume",1),false);
  assert.equal(await edit("resume",2),true);
  assert.equal(await claim(0),true);
  assert.equal(await claim(0,now+31*day),false);
  assert.equal(db.prepare("SELECT expires_at FROM learner_access_grants WHERE user_id=? AND feature='standard' AND source='grant'").get(first)?.expires_at,now+30*day);
  assert.match(membership(await snapshot(now),now),/30 days/);
  assert.match(membership(await snapshot(now+23*day),now+23*day),/Ending soon/);
  const ended=await snapshot(now+30*day);
  assert.equal(ended.until,null);
  assert.match(await dashboard(store,ended,now+30*day),/1 of 25 answered/);
  assert.match(membership(ended,now+30*day),/Free/);
  db.prepare("INSERT INTO learner_access_grants(id,user_id,certification_id,feature,starts_at,expires_at,created_at,source) VALUES ('renewal',?,'exam','standard',?,?,?,'purchase')")
    .run(first,now+30*day,now+55*day,now);
  const upgraded=await snapshot(now+30*day);
  assert.equal(upgraded.until,now+55*day);
  assert.match(await dashboard(store,upgraded,now+30*day),/1 of 25 answered/);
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
  assert.equal(db.prepare("SELECT count(*) n FROM learner_access_grants WHERE revoked_at IS NULL").get()?.n,28);
  assert.equal(db.prepare("SELECT count(*) n FROM audit_events WHERE subject_type='campaign'").get()?.n,6);
  db.close();
});

test("revision respects UTC due dates, immutable first scores, ownership and mock completion",async()=>{
  const {env,db}=setup(),store=env.BETA_DB,now=Date.now(),day=86400000,digest="a".repeat(64);
  const id=await enrol(env,"review","review@example.test","v1",now);
  assert.ok(id);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)")
    .run(digest,id,now,now+100*day);
  const a=await access(store,digest,now);
  assert.ok(a);
  const answer=samples.practice[0];
  const wrong=(answer[5]+1)%4;
  db.prepare("INSERT INTO beta_answers(user_id,mode,position,choice,correct,answered_at,revision,confidence) VALUES (?,'practice',1,?,0,?,1,'confident')").run(id,wrong,now);
  assert.ok(await save(store,digest,a,"mock",1,1,now,1,"guess"));
  const page=(n:number)=>revisionPage(store,id,now+n*day,"next");
  assert.doesNotMatch(await page(0),/Check my recall/);
  const first=await page(1);
  assert.match(first,/Check my recall/);
  assert.doesNotMatch(first,/Reveal answer|Original choice/);
  const choices=[...first.matchAll(/name="choice" value="([0-3])"> ([^<]+)<\/label>/g)];
  assert.equal(choices.length,4);
  const right=choices.find(c=>c[2]===answer[answer[5]+1])![1];
  const submit=(n:number,attempt:number,choice:string,mode="practice",token=digest)=>
    retry(store,token,id,new URLSearchParams({mode,position:"1",attempt:String(attempt),choice}),now+n*day);
  assert.equal(await submit(0,1,right),false);
  assert.equal(await submit(1,1,right,"mock"),false);
  assert.equal(await submit(1,1,right,"practice","b".repeat(64)),false);
  assert.equal(await submit(1,2,right),false);
  assert.ok(await submit(1,1,right));
  assert.equal(await submit(1,1,right),false);
  assert.equal(await submit(2,2,right),false);
  assert.match(await page(2),/latest retry · 1 of 1/);
  const again=await page(4);
  const miss=[...again.matchAll(/name="choice" value="([0-3])"> ([^<]+)<\/label>/g)].find(c=>c[2]!==answer[answer[5]+1])![1];
  assert.ok(await submit(4,2,miss));
  assert.doesNotMatch(await page(4),/Check my recall/);
  assert.match(await page(5),/Check my recall/);
  assert.equal(db.prepare("SELECT correct FROM beta_answers WHERE mode='practice'").get()?.correct,0);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_reviews").get()?.n,2);
  assert.deepEqual([0,1,2,3,4,5].map(n=>nextReview(Date.parse("2026-12-31T23:59:00Z"),n)),
    ["2027-01-01","2027-01-03","2027-01-07","2027-01-14","2027-01-30","2027-01-30"]);
  db.close();
});

test("confidence feedback distinguishes guesses and confident mistakes",()=>{
  assert.match(reflection(1,"guess"),/Correct on a guess/);
  assert.match(reflection(0,"confident"),/High-confidence mistake/);
  assert.notEqual(reflection(0,"unsure"),reflection(1,"unsure"));
  assert.doesNotMatch(reflection(1,null),/guess/i);
});

test("free study saves exactly 25 practice and 10 mock answers without granting Standard",async()=>{
  const {db,env}=setup(),now=Date.now(),digest="a".repeat(64);
  const id=await enrol(env,"test","free@example.test","v1",now);
  assert.ok(id);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)")
    .run(digest,id,now,now+10000);
  const member=await access(env.BETA_DB,digest,now);
  assert.ok(member);
  const empty=await dashboard(env.BETA_DB,member,now,"",domainSummary);
  assert.match(empty,/0 of 35 free questions answered/);
  assert.match(empty,/0 of 8 domains attempted/);
  assert.doesNotMatch(empty,/FOUNDING100/);
  assert.equal(new Set([...samples.practice,...samples.mock].map(q=>q[0])).size,35);
  for(const mode of ["practice","mock"] as const){
    const count=mode==="practice"?25:10;
    assert.equal(samples[mode].length,count);
    assert.equal(await save(env.BETA_DB,digest,member,mode,2,1,now,1),false);
    for(let i=1;i<=count;i++){
      const html=await study(env.BETA_DB,id,mode);
      assert.equal(html.includes("Answer:"),mode==="practice" && i>1);
      assert.match(html,/How confident are you/);
      if(i===1)assert.equal(await save(env.BETA_DB,digest,member,mode,i,i%4,now,1,"bad"),false);
      assert.ok(await save(env.BETA_DB,digest,member,mode,i,i%4,now,1,"unsure"));
      if(mode==="mock" && i===1){
        const form=new URLSearchParams("mode=mock&position=1&bookmark=1");
        assert.equal(await bookmark(env.BETA_DB,digest,form,now),false);
        assert.doesNotMatch(await revisionPage(env.BETA_DB,id),/Mock · 1/);
        assert.doesNotMatch(await study(env.BETA_DB,id,mode),/Bookmark question|Think like a security manager/);
      }
      assert.equal(await save(env.BETA_DB,digest,member,mode,i,0,now,1),false);
    }
    const home=await dashboard(env.BETA_DB,member,now,"",domainSummary);
    assert.ok(home.includes((mode==="practice"?25:35)+" of 35 free questions answered"));
    assert.match(home,/8 of 8 domains attempted/);
    assert.match(home,/Review results/);
    const review=await study(env.BETA_DB,id,mode);
    assert.equal(review.split("Answer:").length-1,count);
    assert.equal(review.split("Think like a security manager").length-1,count);
    if(mode==="mock"){
      assert.ok(await bookmark(env.BETA_DB,digest,new URLSearchParams("mode=mock&position=1&bookmark=1"),now));
      assert.match(await revisionPage(env.BETA_DB,id),/Mock · 1 · Bookmarked/);
    }
    assert.ok(!review.includes("Save answer"));
    assert.equal(await save(env.BETA_DB,digest,member,mode,count+1,0,now,1),false);
  }
  assert.equal(db.prepare("SELECT count(*) n FROM learner_access_grants").get()?.n,0);
  assert.ok(!await access(env.BETA_DB,digest,now+10000));
  db.close();
});

test("weekly goals roll over at UTC midnight and stop at the exam",()=>{
  const p={hours:5,anchor:"2026-12-28",revision:1,confidence:"22222222",target:null,reminders:0,experience:1};
  const done=new Set(["2026-12-29","2027-01-03"]);
  assert.match(studyWeek(p,Date.parse("2027-01-03T23:59:59Z"),done),/2 of 7 sessions/);
  assert.match(studyWeek(p,Date.parse("2027-01-04T00:00:00Z"),done),/0 of 7 sessions/);
  const short={...p,target:"2026-12-30"};
  const html=studyWeek(short,Date.parse("2026-12-29"),done);
  assert.match(html,/1 of 2 sessions/);
  assert.match(html,/85 minutes planned/);
  assert.equal(studyWeek(short,Date.parse(short.target),done),"");
  const rows=Array.from({length:10},(_,i)=>({position:i+1,correct:i<5?0:1}));
  assert.match(domainSummary(rows),/Latest five · 5\/5.*Previous five · 0\/5/);
  assert.doesNotMatch(domainSummary(rows.slice(1)),/Previous five/);
});

test("CISSP plan balances time, prioritises misses and stops before the exam",()=>{
  const now=Date.parse("2026-12-23T12:00Z");
  const plan={target:null,hours:5,experience:1,confidence:"22222222",reminders:0,anchor:"2026-12-23",revision:1};
  assert.equal(topics.length,samples.practice.length);
  const week=schedule(plan,now,[{position:14,correct:0}]);
  assert.equal(week.length,7);
  assert.equal(week[0].topic,3);
  assert.equal(week.reduce((sum,r)=>sum+r.minutes,0),300);
  assert.equal(schedule({...plan,target:"2026-12-25"},now,[]).length,2);
  assert.equal(schedule({...plan,target:"2026-12-23"},now,[]).length,0);
  assert.equal(schedule({...plan,confidence:"33333331"},now,[])[0].topic,7);
});

test("staff candidates cover immutable V1 and require separate approval",async()=>{
  const {env}=setup(false);
  const {items}=await qualityReport(env.BETA_DB);
  assert.equal(items.length,35);
  const stems=new Set<string>();
  for(const mode of ["practice","mock"] as const){
    const rows=items.filter(row=>row.mode===mode);
    assert.equal(rows.length,samples[mode].length);
    let longest=0,shortest=0;
    for(const row of rows){
      const body=row.candidate;
      assert.ok(body);
      assert.ok(qualitySchema.safeParse({...row,action:"revise",body}).success);
      assert.equal(body[5],samples[mode][row.position-1][5]);
      const stem=body[0].trim().toLowerCase();
      assert.ok(!stems.has(stem));
      stems.add(stem);
      assert.notEqual(body[0],samples[mode][row.position-1][0]);
      assert.doesNotMatch(body[6],/\b(?:option|answer|choice) [A-D]\b/);
      assert.ok(body[6].length>=90);
      const sizes=body.slice(1,5).map(s=>String(s).length);
      const key=sizes.splice(body[5],1)[0];
      if(key>Math.max(...sizes))longest++;
      if(key<Math.min(...sizes))shortest++;
    }
    assert.ok(Math.max(longest,shortest)<=rows.length*0.3);
  }
});

test("CISSP quality gates drafts, scoped reviews, reports and historical answers",async()=>{
  const {db,env}=setup(false),now=Date.now(),store=env.BETA_DB;
  const digest="a".repeat(64),editor="b".repeat(64);
  const id=await enrol(env,"q","q@example.test","v1",now);
  assert.ok(id);
  db.exec(`
    INSERT INTO users(id,status,created_at,updated_at) VALUES ('editor','active',1,1);
    INSERT INTO staff_roles(user_id,role,active,changed_by_ref,operation_id,reason,changed_at)
      VALUES('editor','global_admin',1,'fixture','role','test',1);
    INSERT INTO certifications(id,slug,display_name,created_by_user_id,created_operation_id,created_at)
      VALUES ('exam','cissp','CISSP','editor','exam-op',1);
  `);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)").run(digest,id,now,now+60000);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at,mfa_method,mfa_verified_at) VALUES (?,'editor',?,?, 'totp',?)").run(editor,now,now+60000,now);
  const member=await access(store,digest,now);
  assert.ok(member);
  const act=(action:string,revision=1,report?:string,body?:unknown[])=>decide(store,"editor",editor,"exam",
    {allowedMethods:["totp"],maxAgeMs:60000},now,{mode:"practice",position:1,revision,action,id:report,body});
  for(const row of db.prepare("SELECT * FROM beta_items").all())
    assert.deepEqual(JSON.parse(String(row.body)),samples[row.mode as keyof typeof samples][Number(row.position)-1]);
  const submit=()=>save(store,digest,member,"practice",1,0,now,1);
  const blocked=await dashboard(store,member,now);
  assert.equal(blocked.split("Next question under review").length,3);
  assert.doesNotMatch(blocked,/value="claim"/);
  assert.match(await study(store,id,"practice"),/under review/);
  assert.equal(await submit(),false);
  assert.equal(await act("publish"),false);
  assert.ok(await act("review"));
  assert.equal(await submit(),false);
  assert.ok(await act("publish"));
  const report=()=>flag(store,digest,new URLSearchParams("mode=practice&position=1&reason=ambiguous"),now);
  assert.equal(await report(),false);
  assert.ok(await submit());
  assert.ok(await report());
  assert.equal(await report(),false);
  const data=await qualityReport(store);
  assert.ok(!JSON.stringify(data).includes(id));
  assert.equal(data.items.find(r=>r.mode==="practice" && r.position===1)?.candidate,undefined);
  const ticket=(data.reports[0] as {id:string}).id;
  assert.equal(await act("confirmed",1,ticket),false);
  assert.ok(await act("investigating",1,ticket));
  assert.ok(await act("confirmed",1,ticket));
  assert.ok(await act("withdraw"));
  assert.ok(await act("revise",1,undefined,["New wording?",...samples.practice[0].slice(1)]));
  assert.equal(await act("review",1),false);
  assert.ok(await act("review",2));
  assert.ok(await act("publish",2));
  const html=await study(store,id,"practice");
  assert.ok(html.includes(samples.practice[0][0]));
  assert.ok(!html.includes("New wording?"));
  assert.match(html,/Report status · confirmed/);
  db.exec("UPDATE staff_roles SET role='manager',operation_id='changed',changed_at=2 WHERE user_id='editor'");
  assert.equal(await act("withdraw",2),false);
  db.close();
});

test("Beta insights limit activity to consent, deduplicate, mature cohorts and prune",async()=>{
  const {db,env}=setup(false),store=env.BETA_DB;
  const day=86400000,t=Date.parse("2026-01-01T12:00Z");
  const digest="d".repeat(64);
  const id=await enrol(env,"insights","private@example.test","v1",t);
  assert.ok(id);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)")
    .run(digest,id,t,t+90*day);
  const feedback=(input:string)=>respond(store,digest,new URLSearchParams(input),t);
  await record(store,digest,"study",t);
  assert.equal((await insights(store,t)).counts?.daily,0);
  assert.equal(await feedback("kind=bug&topic=Mock&detail=personal"),false);
  assert.equal(await feedback("kind=survey&rating=2&rating=5&detail=Yes"),false);
  assert.ok(await feedback("kind=survey&rating=2&detail=Unsure"));
  assert.ok(await feedback("kind=survey&rating=5&detail=Yes"));
  assert.ok(await feedback("kind=bug&topic=Mock&detail=Unexpected+error"));
  await begin(store,"random",t);
  await registered(store,"random",id,t);
  await record(store,digest,"study",t);
  await record(store,digest,"coupon",t+1);
  await record(store,digest,"study",t+2);
  for(const k of ["practice","practice","practice_done","mock","mock_done"] as const) await record(store,digest,k,t+3);
  const first=await insights(store,t+4);
  assert.equal(first.counts?.starts,0);
  assert.equal(first.counts?.claims,1);
  assert.equal(first.counts?.engaged,1);
  assert.equal(first.counts?.practice,1);
  assert.equal(first.counts?.practiceDone,1);
  assert.equal(first.counts?.mockDone,1);
  assert.equal(first.feedback.length,2);
  assert.ok(!JSON.stringify(first).includes(id));
  assert.ok(!JSON.stringify(first.feedback).includes("Unsure"));
  assert.equal(first.funnel.activationPct,null);
  assert.equal(first.funnel.paidConversionPct,null);
  assert.equal(first.interest.find(r=>r.answer==="Yes")?.responses,1);
  assert.equal(await feedback("kind=survey&rating=3&detail=No&reason=private"),false);
  assert.ok(await feedback("kind=survey&rating=3&detail=No&reason=Free+is+enough"));
  const week=await insights(store,t+7*day);
  assert.equal(week.funnel.activationPct,100);
  assert.equal(week.funnel.complimentaryClaimPct,100);
  assert.equal(week.funnel.studiedAndClaimed,1);
  assert.equal(week.funnel.studiedWithoutClaim,0);
  assert.equal(week.funnel.day7ReturnPct,null);
  assert.equal(week.interest.find(r=>r.answer==="No")?.responses,1);
  assert.match(JSON.stringify(week.feedback),/Free is enough/);
  assert.equal((await insights(store,t+7*day)).counts?.weekly,0);
  await record(store,digest,"study",t+7*day);
  assert.equal((await insights(store,t+7*day)).counts?.eligible7,0);
  assert.equal((await insights(store,t+8*day)).counts?.retained7,1);
  assert.ok(await respond(store,digest,new URLSearchParams("kind=consent&value=0"),t+9*day));
  await record(store,digest,"study",t+30*day);
  const final=await insights(store,t+31*day);
  assert.equal(final.counts?.eligible30,1);
  assert.equal(final.counts?.retained30,0);
  assert.equal(final.counts?.retained7,1);
  db.prepare("INSERT INTO beta_test_accounts VALUES (?)").run(id);
  const excluded=await insights(store,t+31*day);
  assert.equal(excluded.counts?.members,0);
  assert.equal(excluded.funnel.registrations,0);
  assert.equal(excluded.funnel.activationPct,null);
  assert.equal(excluded.interest.reduce((n,r)=>n+r.responses,0),0);
  assert.equal(excluded.feedback.length,0);
  await pruneInsights(store,t+410*day);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_activity").get()?.n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_feedback").get()?.n,0);
  db.close();
});

test("Beta safety restores a synthetic SQLite snapshot into an independent database",async()=>{
  const {db,env}=setup(false);
  const id=await enrol(env,"restore","restore@example.test","v1",Date.now());
  const dir=mkdtempSync(join(tmpdir(),"certpath-restore-")),file=join(dir,"backup.sqlite");
  try{
    db.prepare("VACUUM INTO ?").run(file);
    const restored=new DatabaseSync(file);
    try{
      assert.equal(restored.prepare("PRAGMA integrity_check").get()?.integrity_check,"ok");
      assert.equal(restored.prepare("PRAGMA foreign_key_check").all().length,0);
      assert.equal(restored.prepare("SELECT user_id FROM beta_members").get()?.user_id,id);
      assert.equal(restored.prepare("SELECT count(*) n FROM beta_current").get()?.n,35);
      assert.equal(restored.prepare("SELECT count(*) n FROM beta_brake").get()?.n,1);
      assert.throws(()=>restored.exec("UPDATE beta_items SET body='[]'"));
    }finally{restored.close();}
  }finally{db.close();if(existsSync(file))unlinkSync(file);rmdirSync(dir);}
});

test("Beta privacy requires policy approval, scoped exports and reviewed local erasure",async()=>{
  const {db,env}=setup(false),store=env.BETA_DB,now=Date.now();
  assert.equal(await enrol({...env,BETA_APPROVED_POLICY:"old"},"one","one@example.test","v1",now),null);
  const id=await enrol(env,"one","one@example.test","v1",now);
  const other=await enrol(env,"two","two@example.test","v1",now);
  assert.ok(id && other);
  const token="a".repeat(64),admin="b".repeat(64);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)").run(token,id,now,now+3600000);
  db.exec(`
    INSERT INTO users(id,status,created_at,updated_at) VALUES ('owner','active',1,1);
    INSERT INTO staff_roles(user_id,role,active,changed_by_ref,operation_id,reason,changed_at)
      VALUES('owner','global_admin',1,'fixture','role','test',1);
  `);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at,mfa_method,mfa_verified_at) VALUES (?,'owner',?,?, 'totp',?)")
    .run(admin,now,now+3600000,now);
  const act=(body:string,t=now)=>privacyAction(store,token,new URLSearchParams(body),t);
  db.prepare("INSERT INTO beta_feedback VALUES (?,'feature','Mobile improvements','',?)").run(other,now);
  db.prepare("INSERT INTO beta_feedback VALUES (?,'feature','More questions','',?)").run(id,now);
  assert.ok(await respond(store,token,new URLSearchParams("kind=consent&value=1"),now));
  db.prepare("INSERT INTO beta_diagnostic VALUES (?,1,3,0,?)").run(id,now);
  db.prepare("INSERT INTO beta_diagnostic VALUES (?,1,1,1,?)").run(other,now);
  db.prepare("INSERT INTO beta_answers(user_id,mode,position,choice,correct,answered_at,revision) VALUES (?,'practice',1,0,0,?,1)").run(id,now);
  db.prepare("INSERT INTO beta_reviews VALUES (?,'practice',1,1,0,0,0,?,'2027-01-01')").run(id,now);
  const file=await act("action=export");
  assert.ok(file instanceof Response);
  const body=await file.text();
  assert.equal(JSON.parse(body).reviews.length,1);
  assert.deepEqual(JSON.parse(body).diagnosticV1,[{position:1,choice:3,correct:0,answered_at:now}]);
  assert.match(body,/More questions/);
  assert.doesNotMatch(body,/Mobile improvements/);
  assert.equal(await act("action=export",now+601000),false);
  assert.equal(await act("action=request"),false);
  assert.ok(await act("action=request&confirm=DELETE"));
  assert.equal(await act("action=request&confirm=DELETE"),false);
  assert.equal(db.prepare("SELECT enabled FROM beta_opt_in WHERE user_id=?").get(id)?.enabled,0);
  assert.ok(await act("action=cancel"));
  assert.equal((await privacyQueue(store)).length,0);
  assert.ok(await act("action=request&confirm=DELETE"));
  const ticket=(await privacyQueue(store))[0] as {id:string};
  const process=(action:string,confirmation="",t=now,key=admin)=>processRequest(store,key,"owner",
      {maxAgeMs:3600000,allowedMethods:["totp"]},t,{id:ticket.id,action,confirmation});
  assert.equal(await process("review","",now,token),false);
  assert.equal(await process("review","",now+601000),false);
  assert.equal(await process("purged","ERASE "+ticket.id),false);
  assert.ok(await process("review"));
  assert.equal(await process("purged","wrong"),false);
  assert.ok(await process("purged","ERASE "+ticket.id));
  assert.equal(db.prepare("SELECT count(*) n FROM beta_reviews WHERE user_id=?").get(id)?.n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_diagnostic WHERE user_id=?").get(id)?.n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_diagnostic WHERE user_id=?").get(other)?.n,1);
  assert.equal(await access(store,token,now),null);
  assert.equal(await act("action=export"),false);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_feedback WHERE user_id=?").get(id)?.n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM auth_identities WHERE user_id=?").get(id)?.n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_feedback WHERE user_id=?").get(other)?.n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM audit_events WHERE subject_type='privacy_request'").get()?.n,5);
  db.close();
});

test("private rehearsal binds the verified Cognito subject and closes public intake",async()=>{
  let subject=crypto.randomUUID();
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
    const payload=encode({alg:"RS256",kid:"test"})+"."+encode({iss:env.BETA_ISSUER,aud:"test",sub:subject,email:"one@example.test",email_verified:verified,token_use:"id",iat,exp:iat+300,nonce});
    return Response.json({id_token:payload+"."+sign("sha256",Buffer.from(payload),privateKey).toString("base64url")});
  };
  const request=(path:string,cookie="",body?:string)=>new Request(origin+path,{
    headers:{origin,cookie,"CF-Connecting-IP":"192.0.2.1","content-type":"application/x-www-form-urlencoded","content-length":String(body?.length??0)},
    method:body?"POST":"GET",body
  });

  Object.assign(env,{BETA_ENABLED:"private",BETA_TEST_SUBJECT:subject,BETA_REGISTRATION:"closed",
    BETA_GOOGLE:"off",BETA_STANDARD_ENABLED:"false",BETA_REDEMPTION:"closed",BETA_INSIGHTS:"off"});
  const login=async()=>{
    const redirect=await betaRequest(request("/identity/start","","method=email&policy=private-test-v1&cf-turnstile-response=test"),env,send);
    assert.equal(redirect.status,303);
    const query=new URL(redirect.headers.get("location")!).searchParams;
    nonce=query.get("nonce")!;
    const cookie=redirect.headers.get("set-cookie")!.split(";")[0];
    return betaRequest(request("/identity/callback?code=test&state="+query.get("state"),cookie),env,send);
  };
  for(const override of [{BETA_TEST_SUBJECT:""},{BETA_REGISTRATION:"open"},{BETA_REDEMPTION:"open"},{BETA_GOOGLE:"on"}]){
    assert.equal((await betaRequest(request("/sign-in"),{...env,...override})).status,503);
  }
  const signIn=await betaRequest(request("/sign-in"),env);
  const html=await signIn.text();
  assert.match(html,/Private CISSP/);
  assert.equal(signIn.headers.get("Referrer-Policy"),"same-origin");
  assert.match(html,/button disabled name="method" value="email"/);
  assert.match(html,/data-callback="verified"/);
  const nonceValue=html.match(/<script nonce="([a-f0-9]+)"/)?.[1];
  assert.ok(nonceValue && signIn.headers.get("Content-Security-Policy")?.includes("'nonce-"+nonceValue+"'"));
  const missing=await betaRequest(request("/identity/start","","method=email&policy=private-test-v1"),env,send);
  assert.equal(missing.status,403);
  assert.match(await missing.text(),/Browser verification/);
  const badOrigin=request("/identity/start","","method=email&policy=private-test-v1&cf-turnstile-response=test");
  badOrigin.headers.set("Origin","null");
  assert.equal((await betaRequest(badOrigin,env,send)).status,403);
  assert.equal((await betaRequest(request("/identity/start","","method=email&cf-turnstile-response=test"),env,send)).status,403);
  const invited=subject;
  subject=crypto.randomUUID();
  assert.equal((await login()).status,403);
  subject=invited;
  verified=false;
  assert.equal((await login()).status,403);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_members").get()?.n,0);
  verified=true;
  const result=await login();
  assert.equal(result.status,303);
  const session=result.headers.getSetCookie().find(s=>s.startsWith("__Host-certpath_session="))!.split(";")[0];
  assert.equal((await betaRequest(request("/account",session),env)).status,200);
  const path="/sample/diagnostic";
  assert.equal((await betaRequest(request(path,session),env)).status,404);
  const preview={...env,BETA_DIAGNOSTIC:"preview"};
  const bridge={...env,BETA_PRIVATE_DASHBOARD:"preview"};
  const progress="/api/practice/dashboard";
  assert.equal((await betaRequest(request(progress,session),env)).status,404);
  assert.equal((await betaRequest(request(progress),bridge)).status,403);
  assert.equal((await betaRequest(request(progress,session),{...bridge,BETA_TEST_SUBJECT:crypto.randomUUID()})).status,403);
  assert.match(await (await betaRequest(request("/account",session),bridge)).text(),/Open learning dashboard/);
  const data=await betaRequest(request(progress,session),bridge);
  assert.equal(data.status,200);
  assert.deepEqual(await data.json(),{groups:[]});
  for(const blocked of ["/api/practice/scopes","/app/mock/live","/app/practice/live"])
    assert.equal((await betaRequest(request(blocked,session),bridge)).status,404);
  assert.equal((await betaRequest(request(progress,session,"x"),bridge)).status,404);
  const home=async()=> (await betaRequest(request("/account",session),preview)).text();
  assert.match(await home(),/Start diagnostic/);
  assert.equal((await betaRequest(request(path,session),preview)).status,409);
  const claim=await betaRequest(request("/devices",session,"action=claim&next=diagnostic"),preview);
  assert.equal(claim.headers.get("Location"),path);
  const cookies=session+"; "+claim.headers.get("set-cookie")!.split(";")[0];
  const sendAnswer=async(payload:string)=> (await betaRequest(request(path,cookies,payload),preview)).status;
  assert.equal(await sendAnswer("position=2&choice=0"),409);
  assert.equal(await sendAnswer("position=1&choice=0&choice=2"),409);
  for(let pos=1;pos<=24;pos++){
    const screen=await (await betaRequest(request(path,cookies),preview)).text();
    assert.ok(screen.includes("Question "+pos+" of 24"));
    assert.equal(screen.split('type="radio"').length,5);
    assert.doesNotMatch(screen,/of 3 correct/);
    const option=pos===1?screen.match(/value="([0-3])"> Transfer<\/label>/)?.[1]:"0";
    assert.ok(option);
    assert.equal(await sendAnswer("position="+pos+"&choice="+option),303);
    if(pos===1){
      assert.equal(await sendAnswer("position=1&choice=0"),409);
      assert.equal(db.prepare("SELECT correct FROM beta_diagnostic WHERE position=1").get()?.correct,1);
      assert.match(await home(),/Resume diagnostic/);
    }
  }
  const summary=await (await betaRequest(request(path,session),preview)).text();
  assert.equal(summary.split("of 3 correct").length,9);
  assert.match(summary,/cannot predict a pass/);
  assert.match(await home(),/View my results/);
  assert.match(await home(),/8 of 8 domains attempted · 0 of 8 with enough/);
  assert.match(await home(),/New answers · 24 · Retries · 0/);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_answers").get()?.n,0);
  assert.equal((await betaRequest(request("/account",session),{...env,BETA_TEST_SUBJECT:crypto.randomUUID()})).status,403);
  assert.equal((await betaRequest(request("/redeem",session,"code=FOUNDING100"),env)).status,403);
  assert.equal((await betaRequest(request("/logout",session,"logout"),env)).status,303);
  assert.equal((await betaRequest(request("/account",session),env)).status,403);
  assert.equal((await betaRequest(request(progress,session),bridge)).status,403);
  assert.equal((await login()).status,303);
  assert.equal(db.prepare("SELECT count(*) n FROM beta_members").get()?.n,1);
  db.close();
});

test("study momentum counts distinct UTC days and keeps earned milestones after a break",()=>{
  const rows=["2026-12-30","2026-12-31","2027-01-01","2027-01-01","2027-02-01"].map(stamp=>({stamp,answers:3,reviews:1,planned:1}));
  const render=(d:string)=>activityCard(rows,Date.parse(d));
  const card=render("2027-01-02T23:59:59Z");
  assert.match(card,/Current streak · 3 days/);
  assert.match(card,/3 active · Goal reached/);
  assert.match(card,/Study days · 3 · Next milestone · 5/);
  assert.match(card,/My badges · 3 of 4 earned/);
  assert.equal(card.split("<time ").length,29);
  assert.equal(card.split("New answers").length,4);
  assert.doesNotMatch(card,/2027-02-01/);
  assert.match(render("2027-01-03"),/Current streak · 0 days.*Personal best · 3 days/);
  assert.match(render("2027-01-08"),/0 active/);
  assert.match(render("2027-01-30"),/Explore practice/);
  assert.match(activityCard([],Date.parse("2027-01-01")),/0 of 4 earned/);
});

test("domain suggestions require distinct answers and separate confidence and retries",()=>{
  const baseline=Array.from({length:24},(_,i)=>({position:i+1,correct:1}));
  const one={position:1,correct:1};
  assert.doesNotMatch(domainSummary([one],baseline.slice(1)),/Diagnostic ·/);
  assert.doesNotMatch(domainSummary([one],baseline.map(r=>({...r,position:1}))),/Diagnostic ·/);
  const card=domainSummary([one,one],baseline);
  assert.match(card,/Early strength · 4\/4/);
  assert.match(card,/1 of 8 with enough/);
  assert.match(card,/Exam readiness · Insufficient evidence/);
  assert.match(domainSummary([{...one,confidence:"guess"}],baseline),/Keep practising · 4\/4/);
  const low=domainSummary([{position:3,correct:0,last_correct:1}],baseline.map(r=>({...r,correct:0})),false);
  assert.match(low,/Suggested focus · Asset Security/);
  assert.match(low,/Review first · 0\/4/);
  assert.match(low,/Latest retries · 1 of 1 correct/);
  assert.doesNotMatch(low,/href="#standard"/);
  assert.match(domainSummary([],baseline),/More evidence needed · 3\/3/);
});

test("plan guidance follows evidence and preserves the coupon and Premium gates",()=>{
  const rows=Array.from({length:5},(_,i)=>({position:i+1,correct:i===2?0:1}));
  assert.doesNotMatch(domainSummary(rows.slice(1)),/#standard/);
  assert.match(domainSummary(rows),/Review your missed answers in Asset Security first/);
  assert.match(domainSummary(rows),/href="#standard"/);
  assert.doesNotMatch(domainSummary(rows,[],false),/#standard/);
  const practice={kind:"Practice",question_count:10},mock={kind:"Timed mock",question_count:25};
  const history=[practice,practice,mock];
  assert.match(comparePlans(false,[],true),/30 days.*No card or automatic renewal.*href="#coupon"/);
  assert.doesNotMatch(comparePlans(false,history),/#coupon|consider an adaptive/);
  assert.doesNotMatch(comparePlans(true,[practice,mock]),/consider an adaptive/);
  assert.doesNotMatch(comparePlans(true,[practice,practice,{...mock,question_count:24}]),/consider an adaptive/);
  assert.match(comparePlans(true,history),/Premium · Planned.*consider an adaptive/);
  assert.doesNotMatch(comparePlans(true,history,true),/#coupon|<form/);
});

test("Phase 13E rehearses every revision and shuffled learner answer in isolation",async()=>{
  const {db,env}=setup(false),now=Date.now(),store=env.BETA_DB;
  const digest="a".repeat(64),editor="b".repeat(64);
  const id=await enrol(env,"q","q@example.test","v1",now);
  assert.ok(id);
  db.exec(`
    INSERT INTO users(id,status,created_at,updated_at) VALUES ('editor','active',1,1);
    INSERT INTO staff_roles(user_id,role,active,changed_by_ref,operation_id,reason,changed_at)
      VALUES('editor','global_admin',1,'fixture','role','test',1);
    INSERT INTO certifications(id,slug,display_name,created_by_user_id,created_operation_id,created_at)
      VALUES ('exam','cissp','CISSP','editor','exam-op',1);
  `);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,?,?,?)").run(digest,id,now,now+60000);
  db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at,mfa_method,mfa_verified_at) VALUES (?,'editor',?,?, 'totp',?)").run(editor,now,now+60000,now);
  const member=await access(store,digest,now);
  assert.ok(member);
  const encode=(v:string)=>v.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const {items}=await qualityReport(store);
  // Editorial primary objectives. These labels do not feed learner analytics.
  const mockObjectives=[
    [6,"auditor examines"],[1,"supplier hosts"],[2,"sanitisation"],[5,"restart"],
    [3,"policy engine"],[7,"flood"],[4,"HTTPS"],[1,"exception"],
    [8,"running web application"],[6,"audit finding"]
  ] as const;
  assert.equal(new Set(mockObjectives.map(([domain])=>domain)).size,8);
  for(const [i,[,term]] of mockObjectives.entries()){
    const stem=items.find(r=>r.mode==="mock" && r.position===i+1)?.candidate?.[0];
    assert.ok(stem?.toLowerCase().includes(term.toLowerCase()),term);
  }
  for(const mode of ["practice","mock"] as const){
    const rows=items.filter(r=>r.mode===mode).sort((a,b)=>a.position-b.position);
    assert.equal(rows.length,samples[mode].length);
    for(const {position,candidate:body} of rows){
      assert.ok(body);
      const act=(action:string,revision:number)=>decide(store,"editor",editor,"exam",
        {allowedMethods:["totp"],maxAgeMs:60000},now,{mode,position,revision,action,...(action==="revise"?{body}:{})});
      assert.ok(await act("revise",1));
      assert.equal(await act("review",1),false);
      assert.equal(await act("publish",2),false);
      assert.ok(await act("review",2));
      assert.ok(await act("publish",2));
      const page=await study(store,id,mode);
      assert.ok(page.includes(encode(body[0])));
      const choices=Array.from(page.matchAll(/name="choice" value="([0-3])"> ([^<]+)<\/label>/g));
      assert.equal(choices.length,4);
      const correct=position%2;
      const original=(body[5]+1-correct)%4;
      const selected=choices.find(m=>m[2]===encode(String(body[original+1])));
      assert.ok(selected);
      assert.ok(await save(store,digest,member,mode,position,Number(selected[1]),now,2));
      const saved=db.prepare("SELECT correct,revision,choice FROM beta_answers WHERE mode=? AND position=?").get(mode,position);
      assert.deepEqual([saved?.correct,saved?.revision,saved?.choice],[correct,2,original]);
      const result=await study(store,id,mode);
      assert.equal(result.includes(encode(body[6])),mode==="practice" || position===rows.length);
      if(position===rows.length){
        assert.ok(result.includes(Math.ceil(rows.length/2)+" of "+rows.length+" correct"));
        const coachingTerms=mode==="practice"?["limit future drift"]:
          ["each drive before release","no current authorisation","new inbound session","expiry date"];
        for(const term of coachingTerms)assert.ok(result.includes(term),term);
        for(const r of rows)assert.ok(r.candidate && result.includes(encode(r.candidate[6])));
      }
    }
  }
  db.close();
});
