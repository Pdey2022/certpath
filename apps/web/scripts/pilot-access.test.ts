import { staffSession } from "../workers/staff-session";
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { verifyRehearsal, verifyStaffAccess, verifyPilotAccess, verifiedRecoveryIdentity } from "../workers/pilot-access";

test("only the staging Access application can authenticate a pilot request", async () => {
  const aud = "e5e3f522222d765034187a003181d75a152d23b68a2f96e6671720fed4970f32";
  const iss = "https://royal-wave-d584.cloudflareaccess.com";
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const sign = (changes = {}) => new SignJWT({
    iss, aud: [aud], sub: "test", email: "pilot@example.invalid", type: "app",
    exp: Math.floor(Date.now()/1000) + 60, ...changes,
  }).setProtectedHeader({ alg: "RS256" }).sign(privateKey);
  const req = (token = "") => new Request("https://learner-auth-staging.certpath.workers.dev/sign-in", {
    headers: { "Cf-Access-Jwt-Assertion": token, "Cf-Access-Authenticated-User-Email": "pilot@example.invalid" },
  });
  const resolve = async () => publicKey;
  assert.equal(await verifyPilotAccess(req(), aud), true);
  const valid = await sign();
  assert.deepEqual(await verifiedRecoveryIdentity(req(valid), resolve), { issuer: iss, subject: "test" });
  assert.equal(await verifiedRecoveryIdentity(req(), resolve), null);
  assert.equal(await verifiedRecoveryIdentity(req(await sign({ sub: "" })), resolve), null);
  assert.equal(await verifyPilotAccess(req(valid), undefined, resolve), true);
  assert.equal(await verifyPilotAccess(req(valid), "other", resolve), false);
  const staff = "a".repeat(64);
  const signedStaff = req(await sign({ aud: [staff] }));
  assert.equal(await verifyStaffAccess(signedStaff, staff, resolve), true);
  assert.equal(await verifyStaffAccess(req(valid), staff, resolve), false);
  assert.equal(await verifyStaffAccess(req(valid), aud, resolve), false);
  assert.equal(await verifyStaffAccess(req(), staff, resolve), false);
  assert.equal(await verifyStaffAccess(signedStaff, "", resolve), false);
  for (const changes of [{ exp: 1 }, { iss: "other" }, { email: "" }, { type: "org" }]) {
    assert.equal(await verifyStaffAccess(req(await sign({ aud: [staff], ...changes })), staff, resolve), false);
  }
  const wrong = await generateKeyPair("RS256");
  assert.equal(await verifyStaffAccess(signedStaff, staff, async () => wrong.publicKey), false);
  assert.equal(await verifyPilotAccess(req(valid), undefined, async () => wrong.publicKey), false);
  for (const token of ["", "malformed", await sign({aud:"other"}), await sign({iss:"other"}),
    await sign({exp:1}), await sign({type:"org"}), await sign({email:""})]) {
    assert.equal(await verifyPilotAccess(req(token), undefined, resolve), false);
  }
});

test("staff login ignores learner credentials and preserves cookie attributes", async () => {
  const request = new Request("https://example.test/api/admin/auth/sign-in", {
    headers: { Cookie: "certpath_session=legacy; __Host-certpath_session=learner; other=1" },
  });
  const response = await staffSession(request, async input => {
    assert.equal(input.headers.get("cookie"), "other=1");
    return new Response(null, { headers: [
      ["Set-Cookie", "__Host-certpath_session=new; Secure; HttpOnly; Path=/; SameSite=Strict"],
      ["Set-Cookie", "other=2"],
    ] });
  });
  assert.deepEqual(response.headers.getSetCookie(), [
    "__Host-certpath_staff_session=new; Secure; HttpOnly; Path=/; SameSite=Strict", "other=2",
  ]);
  assert.ok(request.headers.get("cookie")?.includes("learner"));
});

test("staff CSRF and logout use only staff credentials and clear only staff", async () => {
  for (const action of ["csrf", "logout"]) {
    const method = action === "csrf" ? "GET" : "POST";
    const response = await staffSession(new Request("https://example.test/api/admin/staff-session/" + action, {
      method, headers: { Cookie: "__Host-certpath_session=learner; __Host-certpath_staff_session=staff" },
    }), async input => {
      assert.equal(input.method, method);
      assert.equal(new URL(input.url).pathname, "/api/auth/session/" + action);
      assert.equal(input.headers.get("cookie"), "__Host-certpath_session=staff");
      return new Response(null, { status: 204, headers: { "Set-Cookie": "__Host-certpath_session=; Max-Age=0; Secure; Path=/" } });
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("set-cookie"), "__Host-certpath_staff_session=; Max-Age=0; Secure; Path=/");
  }
});

import {learnerRetentionDue,learnerEntry,learnerCouponVisible,publicLearnerPath,pilotMockAvailable} from "../workers/learner-email";
test("learner email entry isolates admin, fixtures, billing and alternate hosts' APIs",()=>{
  for(const path of ["/admin","/admin.data","/api/admin","/api/auth/staging/email",
    "/api/auth/local/sign-in","/api/auth/learner/register-pilot","/api/commerce/webhooks/stripe-test",
    "/api/practice/coupon","/app/home/","/api/auth/learner/email%2f"]) {
    for(const method of ["GET","POST"]) assert.equal(publicLearnerPath(method,path),null);
  }
  assert.equal(publicLearnerPath("POST","/api/auth/learner/email"),"anonymous");
  assert.equal(publicLearnerPath("GET","/app/home"),"session");
  assert.equal(publicLearnerPath("GET","/api/practice/dashboard"),"session");
  assert.equal(publicLearnerPath("GET","/api/auth/learner/sign-in"),null);
});

test("closed pilot inputs constrain mail and keep independent secrets", async () => {
  const { closedPilotInputs } = await import("./lib/closed-pilot.mjs");
  const input = { recipient: "owner@example.org", site: "0x"+"s".repeat(22), secret: "0x"+"a".repeat(32) };
  const { secrets, ...config } = closedPilotInputs(input);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.vars.PILOT_ENTRY_MODE, "closed");
  assert.equal(config.send_email[0].destination_address, secrets.PILOT_EMAIL_RECIPIENT);
  assert.deepEqual(config.send_email[0].allowed_sender_addresses, ["recovery@certpath.uk"]);
  assert.notEqual(secrets.CSRF_HMAC_SECRET, secrets.PILOT_EMAIL_KEY);
  assert.notEqual(secrets.PILOT_EMAIL_KEY, closedPilotInputs(input).secrets.PILOT_EMAIL_KEY);
  assert.throws(() => closedPilotInputs({ ...input, recipient: "a@example.org,b@example.org" }));
  assert.throws(() => closedPilotInputs({ ...input, secret: "" }));
});

test("first installation accepts only the reviewed ledger prefix", async () => {
  const { checkLedger, lastMigration } = await import("./lib/first-install.mjs");
  const before = Array.from({length:34},(_,i)=>String(i)+".sql");
  const files = [...before,lastMigration];
  checkLedger(files,before,34);
  checkLedger(files,files,35);
  assert.throws(()=>checkLedger(files,files,34));
  assert.throws(()=>checkLedger(files,before.slice().reverse(),34));
  assert.throws(()=>checkLedger([...files,"future.sql"],before,34));
});

test("rehearsal binds the signed mailbox to the isolated application and host", async () => {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const resolve = async () => publicKey;
  const audience = "c".repeat(64);
  const mailbox = "owner@example.org";
  const sign = (changes = {}) => new SignJWT({
    iss: "https://royal-wave-d584.cloudflareaccess.com", aud: [audience],
    sub: "pilot", type: "app", email: mailbox.toUpperCase(),
    exp: Math.floor(Date.now()/1000)+60, ...changes,
  }).setProtectedHeader({alg:"RS256"}).sign(privateKey);
  const req = (token:string, host="app.certpath.uk") => new Request("https://"+host+"/sign-in", {
    headers: {"Cf-Access-Jwt-Assertion":token,"Cf-Access-Authenticated-User-Email":mailbox},
  });
  const token = await sign();
  assert.equal(await verifyRehearsal(req(token),audience,mailbox,resolve),true);
  assert.equal(await verifyRehearsal(req(token),undefined,mailbox,resolve),false);
  assert.equal(await verifyRehearsal(req(token,"certpath.uk"),audience,mailbox,resolve),false);
  for (const invalid of ["",await sign({email:"else@example.org"}),await sign({aud:"a".repeat(64)}),
    await sign({exp:1}),await sign({type:"org"}),await sign({iss:"https://example.org"})]) {
    assert.equal(await verifyRehearsal(req(invalid),audience,mailbox,resolve),false);
  }
});

test("protected Standard switches isolate coupon, attempt and answer routes",()=>{
  const root="/api/practice/attempts";
  const attempt=root+"/12345678-abcd-4321-8abc-123456789abc";
  const coupon="/api/practice/coupon";
  const practice={practice:true};
  const both={...practice,coupons:true};
  assert.equal(publicLearnerPath("POST",coupon,practice),null);
  assert.equal(publicLearnerPath("POST",coupon,{coupons:true}),"session");
  assert.equal(publicLearnerPath("GET",coupon,both),null);
  for(const [verb,path] of [["GET","/app/practice/live"],["GET","/app/practice/live.data"],
    ["GET",root],["GET",attempt],["POST",root],["POST",attempt+"/answers"]] as const){
    assert.equal(publicLearnerPath(verb,path,{coupons:true}),null);
    assert.equal(publicLearnerPath(verb,path,practice),"session");
  }
  for(const path of [root+"/bad",attempt+"/answers/",attempt+"%2fanswers","/api/practice/mocks",
    "/api/practice/adaptive","/api/admin/coupons","/api/commerce/checkout","/admin"])
    for(const verb of ["GET","POST"]) assert.equal(publicLearnerPath(verb,path,both),null);
});

test("staff host requires its own signed application token and owner",async()=>{
  const {verifyPilotStaff}=await import("../workers/pilot-access");
  const {privateKey,publicKey}=await generateKeyPair("RS256");
  const resolve=async()=>publicKey;
  const owner="owner@example.org";
  const sign=(changes={})=>new SignJWT({iss:"https://royal-wave-d584.cloudflareaccess.com",
    aud:["f63739fec9e4dd5c9b03d593147a42eb43bc063e8cdf7125a1a78f59ecfa48c1"],
    exp:Math.floor(Date.now()/1000)+60,sub:"owner",type:"app",email:owner,...changes})
    .setProtectedHeader({alg:"RS256"}).sign(privateKey);
  const req=(jwt:string,host="staff.certpath.uk")=>new Request("https://"+host+"/first-owner",
    {headers:{"Cf-Access-Jwt-Assertion":jwt,"Cf-Access-Authenticated-User-Email":owner}});
  const good=await sign();
  assert.equal(await verifyPilotStaff(req(good),owner,resolve),true);
  assert.equal(await verifyPilotStaff(req(good,"app.certpath.uk"),owner,resolve),false);
  assert.equal(await verifyPilotStaff(req(good),undefined,resolve),false);
  for(const jwt of ["",await sign({email:"other@example.org"}),await sign({exp:1}),
      await sign({aud:["74176a4dac426de50703333a77868858c5673201c50292e756b594acab6c934e"]})])
    assert.equal(await verifyPilotStaff(req(jwt),owner,resolve),false);
});

test("owner setup form retains same-origin POST headers in Chromium", async t=>{
  const {readFileSync,existsSync}=await import("node:fs");
  const {createServer}=await import("node:http");
  const {execFile}=await import("node:child_process");
  const {promisify}=await import("node:util");
  const worker=readFileSync(new URL("../workers/pilot.ts",import.meta.url),"utf8");
  const policy=worker.match(/"Referrer-Policy":request.method==="GET"\?"([^"]+)":"no-referrer"/)?.[1];
  assert.equal(policy,"same-origin");
  if(!existsSync("/usr/bin/google-chrome"))return t.skip("Chrome unavailable");
  let received!:()=>void;
  const posted=new Promise<void>(resolve=>{received=resolve});
  const observed:string[][]=[];
  const server=createServer((req,res)=>{
    res.setHeader("Content-Type","text/html");
    if(req.method==="POST"){
      observed.push([String(req.headers.origin),String(req.headers["sec-fetch-site"])]);
      res.end("received",received);
    }else{
      res.setHeader("Referrer-Policy",policy!);
      res.end('<form method="post"></form><script>document.forms[0].submit()</script>');
    }
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  try {
    const addr=server.address();
    assert.ok(addr && typeof addr!=="string");
    const origin="http://127.0.0.1:"+addr.port;
    const controller=new AbortController();
    const chrome=promisify(execFile)("/usr/bin/google-chrome",
      ["--headless","--disable-gpu","--no-first-run",origin+"/first-owner"],
      {timeout:45000,signal:controller.signal});
    try {
      await Promise.race([posted,chrome.then(()=>{throw Error("Chrome exited before POST")})]);
    } finally {
      controller.abort();
      await chrome.catch(()=>{});
    }
    assert.deepEqual(observed,[[origin,"same-origin"]]);
  }finally{server.close();}
});

test("public registration needs an explicit isolated release and a fixed cap", () => {
  const enabled = { PILOT_ENTRY_MODE:"learner-public", PUBLIC_LEARNER_RELEASE:"approved",
    PILOT_REGISTRATION_LIMIT:"25", LEARNER_REGISTRATION:"true", LEARNER_RECOVERY:"true" };
  const retention = {...enabled, LEARNER_REGISTRATION:"false", PUBLIC_SITE_ORIGIN:"https://app.certpath.uk",
    PILOT_EMAIL_MODE:"public", LEARNER_RETENTION_ENABLED:"true"};
  assert.equal(learnerRetentionDue(retention,"15 * * * *"),true);
  assert.equal(learnerRetentionDue(retention,"0 * * * *"),false);
  for(const key of Object.keys(retention)) {
    assert.equal(learnerRetentionDue({...retention,[key]:undefined},"15 * * * *"),false);
  }
  assert.deepEqual(learnerEntry(enabled), {kind:"public"});
  for (const key of Object.keys(enabled)) {
    assert.equal(learnerEntry({...enabled,[key]:undefined}),null);
  }
  for (const override of [{PILOT_REGISTRATION_LIMIT:"26"}, {PILOT_ACCESS_AUD:"private"},
    {STAFF_OWNER:"owner@example.invalid"}, {PILOT_EMAIL_RECIPIENT:""},
    {LEARNER_REGISTRATION:"yes"}, {PILOT_ENTRY_MODE:"pilot-staff"}]) {
    assert.equal(learnerEntry({...enabled,...override}),null);
  }
  assert.equal(learnerEntry({...enabled,LEARNER_REGISTRATION:"false"})?.kind,"public");
  const rehearsal={PILOT_ENTRY_MODE:"learner-email",PILOT_ACCESS_AUD:"private",
    PILOT_EMAIL_RECIPIENT:"Owner@example.invalid"};
  assert.equal(learnerRetentionDue({...retention,...rehearsal,PUBLIC_LEARNER_RELEASE:undefined},"15 * * * *"),false);
  assert.deepEqual(learnerEntry(rehearsal),{kind:"rehearsal",recipient:"owner@example.invalid"});
  assert.equal(learnerEntry({...rehearsal,PILOT_ACCESS_AUD:undefined}),null);
  assert.equal(learnerEntry({...rehearsal,PILOT_EMAIL_RECIPIENT:undefined}),null);
  assert.equal(learnerEntry({...rehearsal,PUBLIC_LEARNER_RELEASE:"approved"}),null);
  const all={coupons:true,practice:true};
  for(const path of ["/admin","/api/admin","/first-owner","/api/commerce/checkout","/api/auth/learner/register"])
    for(const method of ["POST","GET"]) assert.equal(publicLearnerPath(method,path,all),null);
  assert.equal(publicLearnerPath("POST","/api/practice/coupon",all),"session");
  assert.equal(publicLearnerPath("GET","/app/practice/live",all),"session");
});

test("a test destination cannot replace the signed owner or enter a public release",()=>{
  const cfg={PILOT_ENTRY_MODE:"learner-email",PILOT_ACCESS_AUD:"owner-audience",
    PILOT_EMAIL_RECIPIENT:"owner@example.invalid",PILOT_TEST_RECIPIENT:"Test@example.invalid"};
  assert.deepEqual(learnerEntry(cfg),{kind:"rehearsal",recipient:"owner@example.invalid",testRecipient:"test@example.invalid"});
  for(const mailbox of ["","OWNER@example.invalid","a@example.invalid,b@example.invalid","invalid"])
    assert.equal(learnerEntry({...cfg,PILOT_TEST_RECIPIENT:mailbox}),null);
  assert.equal(learnerEntry({...cfg,PILOT_EMAIL_RECIPIENT:undefined}),null);
  assert.equal(learnerEntry({...cfg,PILOT_ACCESS_AUD:undefined}),null);
  assert.equal(learnerEntry({PILOT_ENTRY_MODE:"learner-public",PUBLIC_LEARNER_RELEASE:"approved",
    PILOT_REGISTRATION_LIMIT:"25",LEARNER_REGISTRATION:"true",LEARNER_RECOVERY:"true",
    PILOT_TEST_RECIPIENT:cfg.PILOT_TEST_RECIPIENT}),null);
});


test("study-plan permits exact GET and POST only with protected practice enabled",()=>{
  const path="/api/practice/study-plan";
  for(const method of ["GET","POST"]) {
    assert.equal(publicLearnerPath(method,path),null);
    assert.equal(publicLearnerPath(method,path,{coupons:true}),null);
    assert.equal(publicLearnerPath(method,path,{practice:true}),"session");
  }
  for(const method of ["DELETE","PUT","PATCH","HEAD","OPTIONS"]) assert.equal(publicLearnerPath(method,path,{practice:true}),null);
  for(const invalid of [path+"/",path+"/other",path+"%2f",path+".data"])
    for(const method of ["GET","POST"]) assert.equal(publicLearnerPath(method,invalid,{practice:true}),null);
  assert.equal(publicLearnerPath("GET","/api/practice/mocks",{practice:true}),null);
});
test("coupon entry matches approved release mode, origin and exact switch",()=>{
  const origin="https://app.certpath.uk";
  const common={PUBLIC_SITE_ORIGIN:origin,PILOT_COUPONS_ENABLED:"true"};
  const rehearsal={...common,PILOT_ENTRY_MODE:"learner-email",PILOT_EMAIL_RECIPIENT:"owner@example.org",PILOT_ACCESS_AUD:"test-audience"};
  const approved={...common,PILOT_ENTRY_MODE:"learner-public",PUBLIC_LEARNER_RELEASE:"approved",
    PILOT_REGISTRATION_LIMIT:"25",LEARNER_REGISTRATION:"true",LEARNER_RECOVERY:"true"};
  assert.equal(learnerCouponVisible(rehearsal,origin),true);
  assert.equal(learnerCouponVisible(approved,origin),true);
  // Existing learners can redeem while intake is paused, if coupons stay enabled.
  assert.equal(learnerCouponVisible({...approved,LEARNER_REGISTRATION:"false"},origin),true);
  for(const invalid of [{...approved,PUBLIC_LEARNER_RELEASE:undefined},{...approved,PILOT_REGISTRATION_LIMIT:"26"},
    {...approved,PILOT_COUPONS_ENABLED:"false"},{...approved,PILOT_EMAIL_RECIPIENT:"owner@example.org"},
    {...rehearsal,PILOT_ACCESS_AUD:undefined},{...approved,PUBLIC_SITE_ORIGIN:"https://other.example.org"}])
    assert.equal(learnerCouponVisible(invalid,origin),false);
  const staging="https://learner-auth-staging.certpath.workers.dev";
  assert.equal(learnerCouponVisible({PUBLIC_SITE_ORIGIN:staging,PILOT_COUPONS_ENABLED:"true"},staging),true);
  assert.equal(learnerCouponVisible(common,"https://certpath.uk"),false);
});


test("protected mock routes are exact, session-only and require explicit switches",()=>{
 const origin="https://app.certpath.uk";
 const cfg={PUBLIC_SITE_ORIGIN:origin,PILOT_PRACTICE_ENABLED:"true",PILOT_MOCKS_ENABLED:"true",PILOT_ENTRY_MODE:"learner-email",PILOT_EMAIL_RECIPIENT:"owner@example.org",PILOT_ACCESS_AUD:"test-audience"};
 assert.equal(pilotMockAvailable(cfg,origin),true);
 for(const env of [{...cfg,PILOT_MOCKS_ENABLED:undefined},{...cfg,PILOT_PRACTICE_ENABLED:"false"},{...cfg,PILOT_ACCESS_AUD:undefined},{...cfg,PILOT_ENTRY_MODE:"learner-public",PUBLIC_LEARNER_RELEASE:"approved"}]) assert.equal(pilotMockAvailable(env,origin),false);
 assert.equal(pilotMockAvailable(cfg,"https://certpath.uk"),false);
 const id="12345678-abcd-1234-abcd-123456789abc",root="/api/practice/mocks",attempt=root+"/"+id;
 for(const [method,path] of [["GET","/app/mock/live"],["GET","/app/mock/live.data"],["GET",root],["GET",attempt],["POST",root],["POST",attempt+"/answers"],["POST",attempt+"/position"],["POST",attempt+"/submit"]]){
  assert.equal(publicLearnerPath(method,path,{practice:true}),null);
  assert.equal(publicLearnerPath(method,path,{mocks:true}),null);
  assert.equal(publicLearnerPath(method,path,{practice:true,mocks:true}),"session");
 }
 for(const [method,path] of [["POST","/app/mock/live"],["GET",attempt+"/submit"],["POST",attempt],["POST",attempt+"/answers/"],["GET",root+"/bad"],["POST",attempt+"%2fsubmit"],["DELETE",attempt],["GET","/app/exam/live"],["GET","/app/adaptive/live"]]) assert.equal(publicLearnerPath(method,path,{practice:true,mocks:true}),null);
 assert.equal(publicLearnerPath("GET","/api/practice/account"),"session");
 for(const method of ["POST","HEAD","PUT","DELETE"]) assert.equal(publicLearnerPath(method,"/api/practice/account"),null);
});

test("approved public mocks require a session and work independently of new registrations", () => {
  const origin = "https://app.certpath.uk";
  const config = {
    PUBLIC_SITE_ORIGIN: origin,
    PILOT_ENTRY_MODE: "learner-public",
    PUBLIC_LEARNER_RELEASE: "approved",
    PILOT_REGISTRATION_LIMIT: "25",
    LEARNER_REGISTRATION: "false",
    LEARNER_RECOVERY: "true",
    PILOT_PRACTICE_ENABLED: "true",
    PILOT_MOCKS_ENABLED: "true",
  };
  for (const registration of ["false", "true"]) {
    const env = { ...config, LEARNER_REGISTRATION: registration };
    const mocks = pilotMockAvailable(env, origin);
    assert.equal(mocks, true);
    const features = { practice: true, mocks };
    assert.equal(publicLearnerPath("GET", "/app/mock/live", features), "session");
    assert.equal(publicLearnerPath("POST", "/api/practice/mocks", features), "session");
    assert.equal(publicLearnerPath("GET", "/app/adaptive/live", features), null);
  }
  for (const override of [
    { PUBLIC_LEARNER_RELEASE: undefined },
    { PILOT_ENTRY_MODE: "closed" },
    { PILOT_REGISTRATION_LIMIT: "26" },
    { PILOT_MOCKS_ENABLED: undefined },
    { PILOT_MOCKS_ENABLED: "false" },
    { PILOT_PRACTICE_ENABLED: "false" },
    { PILOT_ACCESS_AUD: "private-audience" },
    { PILOT_TEST_RECIPIENT: "test@example.org" },
    { PILOT_EMAIL_RECIPIENT: "owner@example.org" },
    { STAFF_OWNER: "staff@example.org" },
    { PUBLIC_SITE_ORIGIN: "https://certpath.uk" },
  ]) {
    const mocks = pilotMockAvailable({ ...config, ...override }, origin);
    assert.equal(mocks, false);
    assert.equal(publicLearnerPath("POST", "/api/practice/mocks", { practice: true, mocks }), null);
  }
  assert.equal(pilotMockAvailable(config, "https://certpath.uk"), false);
});

test("mail readiness stays read-only until one explicit test send",async()=>{
  const {checkMail}=await import("./check-learner-mail.ts");
  const input={account:"a".repeat(32),token:"fixture",recipient:"third@example.org",send:false};
  let mode="verified_only", verified=false, over=false;
  const posts:object[]=[];
  let receipt:object={message_id:"fixture",queued:[input.recipient]};
  const provider:typeof fetch=async(url,init)=>{
    assert.equal(init?.redirect,"error");
    const path=new URL(String(url)).pathname;
    if(path.endsWith("/sending/limits"))return Response.json({success:true,result:{recipient_mode:mode,usage:{over_quota:over}}});
    if(path.endsWith("/routing/addresses"))return Response.json({success:true,result:[
      {email:input.recipient,verified:verified?"2026-01-01T00:00:00Z":null},
    ]});
    assert.ok(path.endsWith("/sending/send"));
    assert.equal(init?.method,"POST");
    posts.push(JSON.parse(String(init.body)));
    return Response.json({success:true,result:receipt});
  };
  const send={...input,send:true};
  assert.equal(await checkMail(send,provider),"verification-required");
  verified=true;
  assert.equal(await checkMail(input,provider),"verified-only-ready");
  mode="arbitrary";
  assert.equal(await checkMail(input,provider),"arbitrary-ready");
  over=true;
  assert.equal(await checkMail(send,provider),"quota-unconfirmed");
  over=false;
  await assert.rejects(checkMail({...send,recipient:"a@example.org,b@example.org"},provider));
  await assert.rejects(checkMail(send,async()=>new Response(null,{status:403})));
  assert.equal(posts.length,0);
  assert.equal(await checkMail(send,provider),"queued");
  assert.equal(posts.length,1);
  assert.deepEqual(posts[0],{from:"recovery@certpath.uk",to:[input.recipient],
    subject:"CertPath email delivery check",
    text:"This is the requested CertPath delivery test. No account was created or changed. No action is required."});
  receipt={message_id:"fixture",delivered:[input.recipient],suppressed_recipients:[input.recipient]};
  assert.equal(await checkMail(send,provider),"delivery-unconfirmed");
  receipt={message_id:"fixture",delivered:[input.recipient]};
  assert.equal(await checkMail(send,provider),"provider-delivered");
});

test("public intake requires approved notices and retention without closing existing access",async()=>{
  const {registrationEnabled,publishedNoticesReady,matchesEntryOrigin}=await import("../workers/learner-email");
  const {learnerNoticeVersion}=await import("@certpath/contracts");
  const env={PILOT_ENTRY_MODE:"learner-public",PUBLIC_LEARNER_RELEASE:"approved",PILOT_REGISTRATION_LIMIT:"25",
    LEARNER_REGISTRATION:"true",LEARNER_RECOVERY:"true",LEARNER_RETENTION_ENABLED:"true",LEARNER_NOTICE_RELEASE:learnerNoticeVersion};
  assert.equal(registrationEnabled(env),true);
  for(const changes of [{LEARNER_NOTICE_RELEASE:"old"},{LEARNER_RETENTION_ENABLED:undefined},{LEARNER_REGISTRATION:"false"}]){
    assert.equal(registrationEnabled({...env,...changes}),false);
    assert.equal(learnerEntry({...env,...changes})?.kind,"public");
  }
  assert.equal(matchesEntryOrigin(env,"https://beta.certpath.uk"),true);
  assert.equal(matchesEntryOrigin(env,"https://beta.certpath.uk.invalid"),false);
  assert.equal(matchesEntryOrigin({...env,PILOT_ENTRY_MODE:"learner-email"},"https://beta.certpath.uk"),false);
  assert.equal(await publishedNoticesReady(async()=>new Response(null,{status:302,headers:{"X-CertPath-Notice":learnerNoticeVersion}})),false);
  const urls:string[]=[];
  assert.equal(await publishedNoticesReady(async(url,init)=>{
    urls.push(String(url));
    assert.equal(init?.method,"HEAD");
    assert.equal(init?.redirect,"manual");
    assert.equal(init?.headers,undefined);
    return new Response(null,{headers:{"X-CertPath-Notice":learnerNoticeVersion}});
  }),true);
  assert.deepEqual(urls,["https://certpath.uk/terms","https://certpath.uk/privacy","https://certpath.uk/cookies"]);
  assert.equal(await publishedNoticesReady(async url=>new Response(null,{headers:{
    "X-CertPath-Notice":String(url).endsWith("privacy")?"old":learnerNoticeVersion}})),false);
  assert.equal(await publishedNoticesReady(async()=>{throw Error("offline");}),false);
});
