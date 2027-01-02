import { learnerNoticeVersion } from "@certpath/contracts";
import { recoveryMail } from "../src/security/recovery-mail.ts";
import { vi } from "vitest";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { createApi, activeStudentPage } from "../src/index.ts";
import { stagingLearnerAuthOrigin } from "../src/local-learner-auth.ts";
import { pilotRecovery, pruneRecoveryChallenges } from "../src/security/pilot-recovery.ts";
import { grantTestRole } from "./factories.ts";

async function fixture() {
  const database = env.DB;
  const testerIp = "198.51.100.12";
  let time = Date.now();
  const app = createApi(fetch, () => time);
  const bindings = {
    DB: database, PUBLIC_SITE_ORIGIN: stagingLearnerAuthOrigin,
    STAGING_LEARNER_AUTH_ENABLED: "true", STAGING_GENERATED_ACCOUNTS: "true", PILOT_REGISTRATION_LIMIT: "100",
    STAGING_STUDENT_MOBILITY: "true", verifiedPilotAccess: true,
    STAGING_LEARNER_EMAIL: "learner@example.test", STAGING_TESTER_IPS: testerIp,
    CSRF_HMAC_SECRET: crypto.randomUUID(),
  };
  const headers = new Headers({ Origin: stagingLearnerAuthOrigin, "cf-connecting-ip": testerIp,
    "Content-Type": "application/json" });
  const call = (path: string, value?: unknown) => app.fetch(new Request(
    stagingLearnerAuthOrigin + "/api/auth/staging/" + path,
    { headers, method: value ? "POST" : "GET", body: JSON.stringify(value) }), bindings);
  const csrf = async () => {
    const res = await call("csrf");
    headers.set("Cookie", res.headers.get("set-cookie")!.split(";")[0]!);
    headers.set("X-CSRF-Token", (await res.json() as {csrfToken:string}).csrfToken);
  };

  await csrf();
  const registered = await call("register-pilot", {});
  expect(registered.status).toBe(201);
  const account = await registered.json() as { email: string; password: string };
  const login = async (password = account.password) => {
    await csrf();
    return call("sign-in", { email: account.email, password });
  };
  const signed = await login();
  expect(signed.status).toBe(200);
  const cookie = signed.headers.get("set-cookie")!.split(";")[0]!;
  const row = await database.prepare("SELECT user_id FROM learner_password_credentials WHERE email=?")
    .bind(account.email).first<{ user_id: string }>();
  const access = { issuer: "synthetic", subject: crypto.randomUUID() };
  const proof = { access, ip: testerIp, csrfVerified: true, session: cookie.split("=")[1]! };
  const sent: string[] = [];
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]) as CryptoKey;
  const mailbox = await recoveryMail({
    async send(message) {
      sent.push(message.text.split("\n\n")[1]!);
      return { messageId: crypto.randomUUID() };
    },
  }, "private@example.test", key, () => {});
  const config = { ...access, user: row!.user_id, enabled: true, key, ...mailbox };
  const service = pilotRecovery(database, config, () => time);
  async function bind() {
    const receipt = await service.start(proof, "bind");
    expect(await service.confirm(proof, "bind", receipt.id, sent[0]!)).toEqual({ bound: true });
    time += 61_000;
  }
  return { now: () => time, app, bindings, headers, csrf, service, config, proof, sent, login, cookie, bind, advance: (ms: number) => { time += ms; } };
}

it("binds only the fresh session and rotates once while retaining the generated sign-in handle", async () => {
  const { service, config, proof, sent, login, cookie, advance } = await fixture();
  const request = { ...proof, session: undefined };
  await service.start(request, "rotate");
  await service.start({ ...proof, access: null }, "bind");
  await service.start({ ...proof, csrfVerified: false }, "bind");
  await service.start({ ...proof, access: { ...proof.access, subject: "other" } }, "bind");
  expect(sent).toHaveLength(0);
  const first = await service.start(proof, "bind");
  expect(await service.confirm(request, "bind", first.id, sent[0]!)).toBeNull();
  expect(await service.confirm(proof, "bind", first.id, sent[0]!)).toEqual({ bound: true });
  advance(61_000);
  const sibling = await service.start(request, "rotate");
  await service.start(request, "rotate");
  expect(sent).toHaveLength(2);
  advance(61_000);
  const challenge = await service.start(request, "rotate");
  const results = await Promise.all([1, 2].map(() =>
    service.confirm(request, "rotate", challenge.id, sent[2]!)));
  expect(results.filter(Boolean)).toHaveLength(1);
  const password = results.find(Boolean)?.password;
  expect(password).toHaveLength(43);
  expect(await service.confirm(request, "rotate", sibling.id, sent[1]!)).toBeNull();
  expect(await activeStudentPage(env.DB, cookie)).toBe(false);
  expect((await login()).status).toBe(401);
  expect((await login(password)).status).toBe(200);
  const audit = await env.DB.prepare("SELECT count(*) AS n FROM audit_events WHERE subject_id=? AND action='learner_password_reset'")
    .bind(config.user).first<{ n: number }>();
  expect(audit?.n).toBe(1);
}, 30_000);

it("denies changed destinations, exhausted codes, expired codes and failed delivery", async () => {
  const { bind, service, config, proof, sent, login, advance } = await fixture();
  await bind();
  const first = await service.start(proof, "rotate");
  const original = config.destination;
  config.destination = crypto.randomUUID();
  expect(await service.confirm(proof, "rotate", first.id, sent[1]!)).toBeNull();
  config.destination = original;
  for (let i = 0; i < 5; i++) {
    const wrong = sent[1] === "00000000" ? "ffffffff" : "00000000";
    expect(await service.confirm(proof, "rotate", first.id, wrong)).toBeNull();
  }
  expect(await service.confirm(proof, "rotate", first.id, sent[1]!)).toBeNull();
  advance(61_000);
  const expired = await service.start(proof, "rotate");
  advance(601_000);
  expect(await service.confirm(proof, "rotate", expired.id, sent[2]!)).toBeNull();
  config.deliver = async (_, code) => { sent.push(code); throw Error("offline"); };
  const failed = await service.start(proof, "rotate");
  expect(await service.confirm(proof, "rotate", failed.id, sent[3]!)).toBeNull();
  expect((await login()).status).toBe(200);
}, 30_000);

it("rechecks staff eligibility before rotating", async () => {
  const { bind, service, config, proof, sent } = await fixture();
  await bind();
  const receipt = await service.start(proof, "rotate");
  await grantTestRole(env.DB, config.user, "manager");
  expect(await service.confirm(proof, "rotate", receipt.id, sent[1]!)).toBeNull();
}, 30_000);

it("requires signed identity, explicit consent and CSRF before private HTTP recovery", async () => {
  const { app, bindings, headers, csrf, config, proof, sent, login, cookie, advance } = await fixture();
  let time = Date.now();
  const enabled = createApi(fetch, () => time, undefined, undefined, undefined, config);
  const runtime = { ...bindings, recoveryIdentity: proof.access };
  const call = (action: string, data?: unknown, client = enabled) => client.fetch(
    new Request(stagingLearnerAuthOrigin + "/api/auth/staging/recovery/" + action, {
      headers, method: data ? "POST" : "GET", body: JSON.stringify(data),
    }), runtime);
  expect((await call("status", undefined, app)).status).toBe(404);
  runtime.recoveryIdentity = { ...proof.access, subject: crypto.randomUUID() };
  expect((await call("status")).status).toBe(404);
  runtime.recoveryIdentity = proof.access;
  expect((await call("status")).status).toBe(200);
  await csrf();
  const csrfCookie = headers.get("Cookie")!;
  headers.set("Cookie", csrfCookie + "; " + cookie);
  expect((await call("start-binding", {})).status).toBe(400);
  const token = headers.get("X-CSRF-Token")!;
  headers.set("X-CSRF-Token", "invalid");
  expect((await call("start-binding", { consent: true })).status).toBe(403);
  headers.set("X-CSRF-Token", token);
  expect(sent).toHaveLength(0);
  const start = await call("start-binding", { consent: true });
  expect(start.status).toBe(202);
  const binding = await start.json() as { id: string };
  expect((await call("confirm-binding", { id: binding.id, code: sent[0] })).status).toBe(200);
  advance(61_000);
  time += 61_000;
  await csrf();
  expect((await call("request", { destination: "other" })).status).toBe(400);
  const request = await call("request", {});
  expect(request.status).toBe(202);
  const { id } = await request.json() as { id: string };
  const result = await call("confirm", { id, code: sent[1] });
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toContain("no-store");
  const { password } = await result.json() as { password: string };
  expect(password).toHaveLength(43);
  expect((await call("confirm", { id, code: sent[1] })).status).toBe(400);
  expect(await activeStudentPage(env.DB, cookie)).toBe(false);
  expect((await login(password)).status).toBe(200);
}, 30_000);

it("restricts the mail envelope and reports only redacted outcomes", async () => {
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]) as CryptoKey;
  const events: unknown[] = [];
  const messages: Array<{ to: string; from: string; text: string; subject: string }> = [];
  const mail = { async send(message: typeof messages[number]) {
    messages.push(message);
    return { messageId: "synthetic-id" };
  } };
  const record = (event: unknown) => { events.push(event); };
  for (const bad of ["support@certpath.uk", "privacy@certpath.uk", "a@b.test,c@d.test", "a@b.test\r\nBcc: x@y.test"]) {
    await expect(recoveryMail(mail, bad, key, record)).rejects.toThrow();
  }
  const a = await recoveryMail(mail, "a@example.test", key, record);
  const b = await recoveryMail(mail, "b@example.test", key, record);
  await expect(b.deliver(a.destination, "1234abcd", "rotate")).rejects.toThrow();
  await expect(a.deliver(a.destination, "invalid!", "bind")).rejects.toThrow();
  for (const purpose of ["bind", "rotate"] as const) {
    await a.deliver(a.destination, "1234abcd", purpose);
  }
  expect(messages).toHaveLength(2);
  for (const [index, message] of messages.entries()) {
    expect(Object.keys(message).sort()).toEqual(["from", "subject", "text", "to"]);
    expect(message.to).toBe("a@example.test");
    expect(message.from).toBe("recovery@certpath.uk");
    expect(message.text).toContain("1234abcd");
    expect(message.text).toContain(index === 0 ? "five minutes of signing in" : "10 minutes");
    expect(message.subject).not.toContain("1234abcd");
  }
  expect(messages[0]!.subject).not.toBe(messages[1]!.subject);
  expect(events).toEqual(["refused", "refused", "accepted", "accepted"].map((outcome, i) =>
    ({ outcome, purpose: i === 1 || i === 2 ? "bind" : "rotate" })));
});

it("does not retry provider errors, empty receipts or timeouts", async () => {
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]) as CryptoKey;
  const outcomes: unknown[] = [];
  let calls = 0;
  const adapter = await recoveryMail({ async send() {
    calls++;
    if (calls === 1) throw Error("sensitive provider error");
    if (calls === 2) return { messageId: "" };
    return new Promise<never>(() => {});
  } }, "test@example.test", key, event => { outcomes.push(event); });
  const send = () => adapter.deliver(adapter.destination, "abcd1234", "rotate");
  await expect(send()).rejects.toThrow("Recovery mail unavailable");
  await expect(send()).rejects.toThrow("Recovery mail unavailable");
  vi.useFakeTimers();
  try {
    const rejection = expect(send()).rejects.toThrow("Recovery mail unavailable");
    await vi.advanceTimersByTimeAsync(8001);
    await rejection;
  } finally { vi.useRealTimers(); }
  expect(calls).toBe(3);
  expect(outcomes).toEqual(["failed", "failed", "timeout"].map(outcome => ({ purpose: "rotate", outcome })));
});

it("expires binding at five minutes from login and keeps the rolling abuse window", async () => {
  const { service, proof, advance, now, sent } = await fixture();
  const loginTime = now();
  advance(240_000);
  const { id } = await service.start(proof, "bind");
  const read = async () => (await env.DB.prepare("SELECT expires FROM pilot_recovery_challenges WHERE id=?")
    .bind(id).first<{ expires: number }>())?.expires ?? null;
  expect(await read()).toBe(loginTime + 300_000);
  advance(60_000);
  expect(await service.confirm(proof, "bind", id, sent[0]!)).toBeNull();
  await service.start(proof, "bind");
  expect(sent).toHaveLength(1);
  await pruneRecoveryChallenges(env.DB, now() + 3_539_999);
  expect(await read()).not.toBeNull();
  await pruneRecoveryChallenges(env.DB, now() + 3_540_000);
  expect(await read()).toBeNull();
});


it("verifies the invited mailbox once and resets the same learner without a new account", async () => {
  const {app,bindings,headers,csrf,advance}=await fixture();
  const email="invited@example.org";
  let code="";
  const emailPilot={
    email,site:"test",subject:crypto.randomUUID(),key:crypto.randomUUID(),
    check:async (token:string)=>token==="test-token",
    mail:{async send(message:{text:string;to:string}){
      expect(message.to).toBe(email);
      code=message.text.split("\n\n")[1]!;
      return {messageId:"test"};
    }},
  };
  const privateEnv={...bindings,PILOT_EMAIL_MODE:"private",emailPilot};
  const call=(path:string,body:unknown,config=privateEnv)=>app.fetch(new Request(
    stagingLearnerAuthOrigin+"/api/auth/staging/"+path,{headers,method:"POST",body:JSON.stringify(body)}),config);
  await csrf();
  const start={action:"start",email,purpose:"register",consent:true,challenge:"test-token"};
  expect((await call("register-pilot",{})).status).toBe(404);
  expect((await call("email",start,{...privateEnv,PILOT_EMAIL_MODE:"off"})).status).toBe(404);
  expect((await call("email",{...start,email:"different@example.org"})).status).toBe(403);
  const rejected=await call("email",{...start,challenge:"bad"});
  expect(rejected.status).toBe(403);
  expect(await rejected.json()).toEqual({reason:"challenge"});
  const outage=await call("email",start,{...privateEnv,emailPilot:{...emailPilot,check:async()=>{throw Error("private");}}});
  expect(await outage.json()).toEqual({reason:"provider"});
  expect(code).toBe("");
  const request=await call("email",start);
  expect(request.status).toBe(200);
  const {issued}=await request.json() as {issued:number};
  expect(code).toHaveLength(24);
  const confirm={...start,action:"confirm",issued,code};
  expect((await call("email",{...confirm,code:"A".repeat(24)})).status).toBe(403);
  const created=await call("email",confirm);
  expect(created.status).toBe(201);
  expect((await call("email",confirm)).status).toBe(403);
  const account=await created.json() as {email:string;password:string};
  expect(account.email).toBe(email);
  await csrf();
  expect((await call("sign-in",account,{...privateEnv,emailPilot:{...emailPilot,subject:crypto.randomUUID()}})).status).toBe(401);
  await csrf();
  const signed=await call("sign-in",account);
  expect(signed.status).toBe(200);
  const cookie=signed.headers.get("set-cookie")!.split(";")[0]!;
  expect(await activeStudentPage(env.DB,cookie)).toBe(true);
  await csrf();
  const reset={...start,purpose:"reset"};
  const expired=await call("email",reset);
  const old=await expired.json() as {issued:number};
  advance(600001);
  expect((await call("email",{...reset,...old,action:"confirm",code})).status).toBe(403);
  await csrf();
  const next=await call("email",reset);
  const finish={...reset,...await next.json() as {issued:number},action:"confirm",code};
  const rotated=await call("email",finish);
  expect(rotated.status).toBe(200);
  expect((await call("email",finish)).status).toBe(403);
  expect(await activeStudentPage(env.DB,cookie)).toBe(false);
  await csrf();
  expect((await call("sign-in",account)).status).toBe(401);
  await csrf();
  expect((await call("sign-in",await rotated.json())).status).toBe(200);
  expect((await env.DB.prepare("SELECT count(*) n FROM learner_password_credentials WHERE email_normalized=?")
    .bind(email).first<{n:number}>())?.n).toBe(1);
});

function publicMailFixture(address:string,ip:string,origin="https://app.certpath.uk") {
  const clock={time:Math.ceil(Date.now()/3600000)*3600000};
  const app=createApi(fetch,()=>clock.time);
  const pending:Promise<void>[]=[];
  const messages=new Map<string,string>();
  const service={
    recipient:undefined as string | undefined,
    noticesReady:async()=>true,
    registration:true,recovery:true,key:crypto.randomUUID(),site:"test",
    check:async(token:string)=>token==="passed",
    defer:(task:Promise<void>)=>{pending.push(task);},
    mail:{async send(m:{text:string;to:string}){
      messages.set(m.to,m.text.split("\n\n")[1]!);
      return {messageId:"accepted"};
    }}
  };
  const config={DB:env.DB,PUBLIC_SITE_ORIGIN:origin,CSRF_HMAC_SECRET:crypto.randomUUID(),
    PILOT_EMAIL_MODE:"public",publicLearner:service};
  const headers=new Headers({Origin:origin,"cf-connecting-ip":ip,"content-type":"application/json"});
  const call=(path:string,body?:unknown)=>app.fetch(new Request(origin+"/api/auth/learner/"+path,
    {headers,method:body?"POST":"GET",body:body?JSON.stringify(body):undefined}),config);
  const csrf=async()=>{
    const res=await call("csrf");
    expect(res.status).toBe(200);
    headers.set("Cookie",res.headers.get("set-cookie")!.split(";")[0]!);
    headers.set("X-CSRF-Token",(await res.json() as {csrfToken:string}).csrfToken);
  };
  const email=address;
  const start={email,action:"start",purpose:"register",consent:true,challenge:"passed",acceptedTerms:learnerNoticeVersion};
  return {clock,service,pending,messages,config,call,csrf,email,start};
}

it("keeps failed delivery private and invalidates only the failed email challenge",async()=>{
  const {clock,service,pending,call,csrf,start,messages,email}=publicMailFixture("failure@example.org","198.51.100.106");
  await csrf();
  const send=service.mail.send;
  let code="";
  service.mail.send=async message=>{
    code=message.text.split("\n\n")[1]!;
    throw Error("synthetic provider refusal");
  };
  const first=await call("email",start);
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({issued:clock.time});
  await Promise.all(pending);
  expect(code).toHaveLength(24);
  expect((await call("email",{...start,action:"confirm",issued:clock.time,code})).status).toBe(403);

  let fail!:()=>void;
  const delay=new Promise<void>(resolve=>{fail=resolve;});
  let notify!:()=>void;
  const started=new Promise<void>(resolve=>{notify=resolve;});
  service.mail.send=async()=>{notify();await delay;throw Error("delayed refusal");};
  clock.time++;
  expect((await call("email",start)).status).toBe(200);
  await started;
  const late=pending.at(-1)!;
  service.mail.send=send;
  clock.time++;
  expect((await call("email",start)).status).toBe(200);
  await pending.at(-1);
  fail();
  await late;
  expect((await call("email",{...start,action:"confirm",issued:clock.time,code:messages.get(email)})).status).toBe(201);
});

it("isolates public registration, enforces supersession and releases only the reset learner's lease",async()=>{
  const {clock,service,pending,messages,config,call,csrf,email,start}=publicMailFixture("one@example.org","198.51.100.105");
  config.PILOT_EMAIL_MODE="off";
  expect((await call("csrf")).status).toBe(404);
  config.PILOT_EMAIL_MODE="public";
  expect((await call("email",start)).status).toBe(403);
  await csrf();
  service.recipient=email;
  for (const purpose of ["register","reset"]) {
    for (const action of ["start","confirm"]) {
      expect((await call("email",{...start,email:"other@example.org",purpose,action})).status).toBe(403);
    }
  }
  expect(pending).toHaveLength(0);
  expect(messages.size).toBe(0);
  service.recipient=undefined;
  expect((await call("register-pilot",{})).status).toBe(404);
  expect((await call("email",{...start,challenge:"wrong"})).status).toBe(403);
  expect((await call("email",{...start,email:"bad@example.test"})).status).toBe(400);
  const request=async(address:string,purpose="register")=>{
    clock.time++;
    const data={...start,email:address,purpose};
    const res=await call("email",data);
    expect(res.status).toBe(200);
    await Promise.all(pending);
    const {issued}=await res.json() as {issued:number};
    return {...data,issued,action:"confirm",code:messages.get(address)};
  };
  expect((await call("email",{...start,acceptedTerms:undefined})).status).toBe(400);
  const stale=await request(email);
  const valid=await request(email);
  expect((await call("email",stale)).status).toBe(403);
  expect((await call("email",{...valid,acceptedTerms:"outdated"})).status).toBe(400);
  const created=await call("email",valid);
  expect(created.status).toBe(201);
  const account=await created.json() as {email:string;password:string};
  expect((await call("email",valid)).status).toBe(403);
  await csrf();
  const other=await request("two@example.org");
  expect((await call("email",other)).status).toBe(201);
  const third=await request("three@example.org");
  for(let i=0;i<5;i++) expect((await call("email",{...third,code:"!".repeat(24)})).status).toBe(403);
  expect((await call("email",third)).status).toBe(403);
  const expiring=await request("late@example.org");
  clock.time+=600001;
  expect((await call("email",expiring)).status).toBe(403);
  const duplicate=await request(email);
  expect((await call("email",duplicate)).status).toBe(403);
  expect((await call("email",start)).status).toBe(429);
  service.recovery=false;
  expect((await call("email",{...start,purpose:"reset"})).status).toBe(404);
  service.recovery=true;
  service.registration=false;
  expect((await call("email",start)).status).toBe(404);
  const cookies:string[]=[];
  for(let i=0;i<2;i++){
    await csrf();
    const login=await call("sign-in",account);
    expect(login.status).toBe(200);
    cookies.push(login.headers.get("set-cookie")!.split(";")[0]!);
  }
  const uid=(await env.DB.prepare("SELECT user_id FROM learner_password_credentials WHERE email=?").bind(email).first<{user_id:string}>())!.user_id;
  expect(uid).toBeTruthy();
  const audit = await env.DB.prepare(
    "SELECT details_json FROM audit_events WHERE subject_id=? AND action='learner_registered'"
  ).bind(uid).first<{details_json:string}>();
  expect(JSON.parse(audit!.details_json)).toEqual({acceptedTerms:learnerNoticeVersion});
  const state={devices:[{id:"existing"}],lease:{id:"previous"}};
  await env.DB.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,subject_type,subject_id,action,reason,details_json,occurred_at)
    VALUES(?,?,'study_device',?,'study_register','Learner device management',?,?)`)
    .bind(crypto.randomUUID(),uid,uid,JSON.stringify(state),clock.time).run();
  await csrf();
  const reset=await request(email,"reset");
  const result=await call("email",reset);
  expect(result.status).toBe(200);
  for (const cookie of cookies) expect(await activeStudentPage(env.DB,cookie)).toBe(false);
  const saved=await env.DB.prepare("SELECT details_json FROM audit_events WHERE subject_type='study_device' AND subject_id=? ORDER BY rowid DESC LIMIT 1").bind(uid).first<{details_json:string}>();
  expect(JSON.parse(saved!.details_json)).toEqual({...state,lease:null});
  await csrf();
  expect((await call("sign-in",account)).status).toBe(401);
  await csrf();
  expect((await call("sign-in",await result.json())).status).toBe(200);
});

it("pauses public signup if notices disappear before send or confirmation",async()=>{
  const {clock,service,pending,call,csrf,start,messages,email}=publicMailFixture("notice@example.org","198.51.100.109");
  await csrf();
  service.noticesReady=async()=>false;
  expect((await call("email",start)).status).toBe(503);
  expect(pending).toHaveLength(0);
  service.noticesReady=async()=>true;
  clock.time++;
  expect((await call("email",start)).status).toBe(200);
  await Promise.all(pending);
  const confirm={...start,action:"confirm",issued:clock.time,code:messages.get(email)};
  service.noticesReady=async()=>{throw Error("unavailable");};
  expect((await call("email",confirm)).status).toBe(503);
  expect(await env.DB.prepare("SELECT 1 FROM learner_password_credentials WHERE email=?").bind(email).first()).toBeNull();
  service.noticesReady=async()=>true;
  expect((await call("email",confirm)).status).toBe(201);
  service.noticesReady=async()=>false;
  clock.time++;
  expect((await call("email",{...start,purpose:"reset"})).status).toBe(200);
  await Promise.all(pending);
  expect(pending).toHaveLength(2);
});

it("bounds public email signup at 25 under contention",async()=>{
 const enroll=async(i:number)=>{
  const {csrf,call,start,pending,email,messages}=publicMailFixture("cap"+i+"@example.org","192.0.2."+i,"https://beta.certpath.uk");
  await csrf();
  const res=await call("email",start);
  expect(res.status).toBe(200);
  await Promise.all(pending);
  const {issued}=await res.json() as {issued:number};
  return (await call("email",{...start,action:"confirm",issued,code:messages.get(email)})).status;
 };
 // Earlier recovery cases can already occupy places on the shared issuer.
 const count=async()=> (await env.DB.prepare("SELECT count(*) AS n FROM auth_identities WHERE issuer=?")
   .bind("https://app.certpath.uk/auth/email").first<{n:number}>())!.n;
 const existing=await count();
 expect(existing).toBeLessThanOrEqual(24);
 for(let i=1;i<=24-existing;i++)expect(await enroll(i)).toBe(201);
 expect(await count()).toBe(24);
 expect((await Promise.all([enroll(25),enroll(26)])).sort()).toEqual([201,409]);
 expect(await count()).toBe(25);
},60000);
