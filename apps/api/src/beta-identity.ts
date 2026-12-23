import {begin,registered,record,feedbackPage,respond,invitation,pruneInsights} from "./beta-insights.ts";
import {flag} from "./beta-membership.ts";
import { wizard, updatePlan, planCard } from "./beta-plan.ts";
import {access,dashboard,save,study} from "./beta-membership.ts";
import { redeem } from "./promotions.ts";
// Dedicated entry point. Never mount on a staging or marketing router.
import { randomToken, sha256, verifyIdToken } from "./cognito-learner-sandbox.ts";
import type { SecurityDatabase } from "./security/database.ts";
import { holdUntil } from "./security/student-hold.ts";
import { opaqueCookieToken, sessionDigest, sessionCookie, STAGING_SESSION_COOKIE as hostCookie } from "./security/http-session.ts";

const origin = "https://app.certpath.uk";
const callback = origin + "/identity/callback";
const binding = "__Host-certpath_beta";
export interface BetaEnv {
  BETA_DB: SecurityDatabase;
  BETA_ENABLED: string;
  BETA_INSIGHTS?:string;
  BETA_REDEMPTION?: string;
  BETA_REGISTRATION: string;
  BETA_ISSUER: string;
  BETA_DOMAIN: string;
  BETA_CLIENT: string;
  BETA_POLICY: string;
  BETA_EMAIL_KEY: string;
  TURNSTILE_SITE: string;
  TURNSTILE_SECRET: string;
  BETA_LIMIT: { limit(input: {key: string}): Promise<{success: boolean}> };
}

function reply(status: number, body: string, headers: Headers = new Headers()) {
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Content-Security-Policy", "default-src 'none'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  return new Response(body, {status, headers});
}

function page(content: string) {
  return reply(200, '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CertPath | CISSP beta</title><style>select,input[type=date],input[type=number]{display:block;width:100%;box-sizing:border-box;padding:.6rem;border:1px solid #678992;border-radius:.5rem;font:inherit;color:inherit;background:white}fieldset{min-width:0}li{margin-bottom:.6rem}section,details,fieldset{border:1px solid #c7d9db;border-radius:12px;padding:1rem;margin:1rem 0}summary,a{color:#075962;font-weight:650;cursor:pointer}progress{width:100%;accent-color:#075962}legend{font-weight:650}body{margin:4vh auto;padding:1rem;max-width:32rem;font:18px/1.55 system-ui;color:#153148}button{display:block;background:#075962;color:white;padding:.8rem;border:none;border-radius:.5rem;margin:1rem 0;font:inherit;cursor:pointer}label{display:block;margin:1rem 0}</style><main><b>CertPath · CISSP</b>'+content+'</main></html>');
}

const denied = () => reply(403, 'Unable to continue. <a href="/sign-in">Return to sign in</a>');
const paused = () => reply(503, "Sign-in is temporarily unavailable.");
const open = (env: BetaEnv) => env.BETA_REGISTRATION === "open";

export async function enrol(env: BetaEnv, subject: string, email: string, policy: string | null, now: number) {
  const db = env.BETA_DB;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.BETA_EMAIL_KEY),
    {name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const emailKey = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign(
    "HMAC",key,enc.encode(email.trim().toLowerCase())))));
  const existing = await db.prepare(
    "SELECT a.user_id, b.email_key FROM auth_identities a LEFT JOIN beta_members b ON b.user_id=a.user_id WHERE a.issuer=? AND a.subject=?"
  ).bind(env.BETA_ISSUER,subject).first<{user_id:string;email_key:string}>();
  if (existing) return existing.email_key === emailKey ? existing.user_id : null;
  if (!open(env) || !policy || policy !== env.BETA_POLICY) return null;
  const id = crypto.randomUUID();
  // Unique email, issuer/subject and capacity checks roll back this entire batch.
  await db.batch([
    db.prepare("INSERT INTO users(id,status,created_at,updated_at) VALUES (?,'active',?,?)").bind(id,now,now),
    db.prepare("INSERT INTO auth_identities(issuer,subject,user_id,created_at) VALUES (?,?,?,?)").bind(env.BETA_ISSUER,subject,id,now),
    db.prepare("INSERT INTO beta_members(user_id,email_key,exam,policy,accepted_at) VALUES (?,?,'CISSP',?,?)").bind(id,emailKey,policy,now),
    db.prepare("INSERT INTO audit_events(operation_id,actor_ref,action,subject_type,subject_id,reason,occurred_at) VALUES (?,'learner-self-registration','learner_registered','user',?,'CISSP beta registration',?)").bind(crypto.randomUUID(),id,now)
  ]);
  return id;
}

async function handle(req: Request, env: BetaEnv, send: typeof fetch) {
  const url = new URL(req.url);
  if (url.origin !== origin || env.BETA_ENABLED !== "true" || !env.BETA_DB ||
      !env.BETA_LIMIT || !env.TURNSTILE_SECRET || !env.BETA_EMAIL_KEY || env.BETA_EMAIL_KEY.length < 32 ||
      ![env.BETA_CLIENT,env.TURNSTILE_SITE,env.BETA_POLICY].every(v=>v && /^[\w-]{1,128}$/.test(v)) ||
      !/^https:\/\/cognito-idp\.([\w-]+)\.amazonaws\.com\/\1_[a-zA-Z0-9]+$/.test(env.BETA_ISSUER) ||
      !/^https:\/\/[a-z0-9-]+\.auth\.[a-z0-9-]+\.amazoncognito\.com$/.test(env.BETA_DOMAIN)) return paused();
  const db = env.BETA_DB;
  const cookie = req.headers.get("Cookie");
  const now = Date.now();
  const path = url.pathname;
  const measuring=env.BETA_INSIGHTS==="live";
  if (req.method === "GET" && path === "/sign-in") {
    return page('<h1>Join the CISSP beta</h1><form method="post" action="/identity/start">' +
      (open(env) ? '<label><input required type="checkbox" name="policy" value="'+env.BETA_POLICY+'"> I accept the <a href="https://certpath.uk/terms">terms</a> and have read the <a href="https://certpath.uk/privacy">privacy notice</a>.</label>' : '<p>Registration is closed. Existing learners can still sign in.</p>') +
      (open(env) && measuring ? invitation : "")+
      '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script><div class="cf-turnstile" data-action="identity" data-sitekey="'+env.TURNSTILE_SITE+'"></div><button name="method" value="email">Continue with email</button><button name="method" value="google">Continue with Google</button></form><p>Choose email to reset a forgotten password.</p>');
  }
  if (req.method === "POST" && req.headers.get("Origin") !== origin) return denied();
  const planning=(req.method==="GET" && path==="/plan") ||
    (req.method==="POST" && ["/plan/preview","/plan/save","/plan/done"].includes(path));
  if(measuring && path==="/feedback" && ["GET","POST"].includes(req.method)){
    const token=opaqueCookieToken(cookie,hostCookie);
    if(!token)return denied();
    const digest=await sessionDigest(token);
    const learner=await access(db,digest,now);
    if(!learner)return denied();
    if(req.method==="GET")return page(await feedbackPage(db,learner.user_id));
    const length=Number(req.headers.get("Content-Length"));
    if(!(length>0 && length<=512) || req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded")return denied();
    const form=new URLSearchParams(await req.text());
    if(!await respond(db,digest,form,Date.now()))return denied();
    return page('<h1>'+ (form.get("kind")==="consent"?"Preference saved":"Thank you for your feedback")+'</h1><a href="/account">Back to account</a> · <a href="/feedback">Feedback and privacy</a>');
  }
  if ((path==="/sample/report" && req.method==="POST") || planning || (path==="/account" && req.method==="GET") ||
      ((path==="/sample/practice" || path==="/sample/mock") && ["GET","POST"].includes(req.method))) {
    const token=opaqueCookieToken(cookie,hostCookie);
    if (!token) return denied();
    const digest=await sessionDigest(token);
    const learner=await access(db,digest,now);
    if (!learner) return denied();
    if(planning){
      if(req.method==="GET") return page(await wizard(db,learner.user_id,now));
      const length=Number(req.headers.get("Content-Length"));
      if(!(length>0 && length<=1024) ||
        req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded") return denied();
      const planForm=new URLSearchParams(await req.text());
      const result=await updatePlan(db,learner.user_id,digest,path,planForm,Date.now());
      if(typeof result==="string") return page(result);
      if(result===null) return reply(400,'Check the future exam date, study hours and confidence levels. <a href="/plan">Review plan</a>');
      if(!result) return reply(409,'Your plan or study day has changed. <a href="/account">Reload account</a>');
      if(measuring && (path==="/plan/done" || planForm.get("revision")==="0")) await record(db,digest,path==="/plan/done"?"study":"plan",now).catch(()=>{});
      return reply(303,"",new Headers({Location:"/account"}));
    }
    if(path!=="/account") {
      const mode=path==="/sample/mock"?"mock":"practice";
      if(req.method==="GET") return page(await study(db,learner.user_id,mode));
      const length=Number(req.headers.get("Content-Length"));
      if(!(length>0 && length<=256) ||
        req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded") return denied();
      const form=new URLSearchParams(await req.text());
      if(path==="/sample/report"){
        if(!await flag(db,digest,form,Date.now())) return reply(409,'Report unavailable or already submitted. <a href="/account">Return to account</a>');
        return reply(303,"",new Headers({Location:"/sample/"+form.get("mode")}));
      }
      const revision=form.get("revision");
      if(!revision || !/^[1-9][0-9]{0,8}$/.test(revision)) return denied();
      const pos=form.get("position"), choice=form.get("choice");
      if(!pos || !/^[1-9][0-9]?$/.test(pos) || choice===null || !/^[0-3]$/.test(choice)
        || form.getAll("position").length!==1 || form.getAll("choice").length!==1) return denied();
      if(!await save(db,digest,learner,mode,Number(pos),Number(choice),Date.now(),Number(revision)))
        return reply(409,'Your progress has changed. <a href="'+path+'">Resume from the last saved answer</a>');
      if(measuring){
        await record(db,digest,"study",now).catch(()=>{});
        if(pos==="1")await record(db,digest,mode,now).catch(()=>{});
        if(Number(pos)===(mode==="mock"?10:25))await record(db,digest,mode==="mock"?"mock_done":"practice_done",now).catch(()=>{});
      }
      return reply(303,"",new Headers({Location:path}));
    }
    const offer=env.BETA_REDEMPTION==="open" && !learner.claimed && !learner.until ?
      '<form method="post" action="/redeem"><h2>30 days of CISSP Standard</h2><p>No card required. No automatic renewal.</p><label>Coupon code <input name="code" value="FOUNDING100" required maxlength="32"></label><button>Redeem free access</button></form>' : "";
    return page(await dashboard(db,learner,now,await planCard(db,learner.user_id,now))+offer+(measuring?'<p><a href="/feedback">Feedback and privacy</a></p>':"")+'<form method="post" action="/logout"><button>Sign out</button></form>');
  }
  if (path==="/redeem" && req.method==="POST") {
    const token=opaqueCookieToken(cookie,hostCookie);
    const length=Number(req.headers.get("Content-Length"));
    const ip=req.headers.get("CF-Connecting-IP");
    if (env.BETA_REDEMPTION!=="open" || !token || !ip || !(length>0 && length<=512)
      || req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded") return denied();
    if (!(await env.BETA_LIMIT.limit({key:"coupon:"+ip})).success) return reply(429,"Please try later.");
    const form=new URLSearchParams(await req.text());
    if (form.getAll("code").length!==1 || !await redeem(db,await sessionDigest(token),form.get("code"),now))
      return reply(409,'This offer is unavailable or your account already has access. <a href="/account">Return to account</a>');
    if(measuring)await record(db,await sessionDigest(token),"coupon",now).catch(()=>{});
    return reply(303,"",new Headers({Location:"/account"}));
  }
  if (path === "/logout" && req.method === "POST") {
    const token = opaqueCookieToken(cookie,hostCookie);
    if (token) await db.prepare("UPDATE app_sessions SET revoked_at=?,revocation_operation_id=?,revoked_by_user_id=user_id WHERE token_digest=? AND revoked_at IS NULL").bind(now,crypto.randomUUID(),await sessionDigest(token)).run();
    return reply(303,"",new Headers({Location:"/sign-in","Set-Cookie":sessionCookie("",0,true,hostCookie)}));
  }
  const start = path === "/identity/start" && req.method === "POST";
  if (!start && !(path === "/identity/callback" && req.method === "GET")) return reply(404,"Not found");
  const ip = req.headers.get("CF-Connecting-IP");
  if (!ip || !(await env.BETA_LIMIT.limit({key:path+":"+ip})).success) return reply(429,"Please try later.");
  if (start) {
    const length = Number(req.headers.get("Content-Length"));
    if (!(length > 0 && length <= 8192) || req.headers.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded") return denied();
    const form = new URLSearchParams(await req.text());
    const token = form.get("cf-turnstile-response");
    const method = form.get("method");
    if (!token || token.length > 2048 || !["email","google"].includes(method ?? "") ||
        (open(env) && form.get("policy") !== env.BETA_POLICY)) return denied();
    const check = await send("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
      method:"POST",redirect:"error",body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,remoteip:ip})
    });
    const result = await check.json() as {success:boolean;hostname:string;action:string};
    if (!check.ok || result.success !== true || result.hostname !== url.hostname || result.action !== "identity") return denied();
    const measurement=measuring && open(env) && form.getAll("measure").length===1 && form.get("measure")==="yes" ? crypto.randomUUID():null;
    const verifier = randomToken(), state = randomToken(), nonce = randomToken();
    const challenge = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
    await db.batch([
      db.prepare("DELETE FROM beta_logins WHERE expires_at<=?").bind(now),
      db.prepare("INSERT INTO beta_logins(state_hash,verifier_hash,nonce_hash,policy,expires_at,measurement) VALUES(?,?,?,?,?,?)").bind(await sha256(state),await sha256(verifier),await sha256(nonce),open(env)?env.BETA_POLICY:null,now+600000,measurement)
    ]);
    if(measurement)await begin(db,measurement,now).catch(()=>{});
    const query = new URLSearchParams({client_id:env.BETA_CLIENT,redirect_uri:callback,response_type:"code",scope:"openid email",state,nonce,code_challenge:challenge,code_challenge_method:"S256",prompt:"login"});
    if (method === "google") query.set("identity_provider","Google");
    return reply(303,"",new Headers({Location:env.BETA_DOMAIN+"/oauth2/authorize?"+query,"Set-Cookie":binding+"="+verifier+"; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=600"}));
  }
  const verifier = opaqueCookieToken(cookie,binding);
  const code = url.searchParams.get("code"), state = url.searchParams.get("state");
  if (!verifier || !code || code.length > 4096 || !state || state.length !== 43) return denied();
  const tx = await db.prepare("DELETE FROM beta_logins WHERE state_hash=? AND verifier_hash=? AND expires_at>? RETURNING nonce_hash,policy,measurement")
    .bind(await sha256(state),await sha256(verifier),now).first<{nonce_hash:string;policy:string|null;measurement:string|null}>();
  if (!tx) return denied();
  const response = await send(env.BETA_DOMAIN+"/oauth2/token",{
    method:"POST",redirect:"error",body:new URLSearchParams({grant_type:"authorization_code",client_id:env.BETA_CLIENT,redirect_uri:callback,code,code_verifier:verifier})
  });
  if (!response.ok) return denied();
  const data = await response.json() as {id_token?:string};
  if (typeof data.id_token !== "string") return denied();
  const result = await verifyIdToken(data.id_token,{issuer:env.BETA_ISSUER},env.BETA_CLIENT,tx.nonce_hash,send,Date.now());
  if (!result.ok) return denied();
  const {email,sub} = result.claims;
  if (typeof email !== "string" || email.length > 254 || !/^[^@\s]+@[^@\s]+$/.test(email)) return denied();
  const id = await enrol(env,sub,email,tx.policy,now).catch(()=>null);
  if (!id) return denied();
  if(measuring && tx.measurement)await registered(db,tx.measurement,id,now).catch(()=>{});
  const raw = randomToken();
  const insert = await db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) SELECT ?,id,?,? FROM users WHERE id=? AND status='active' AND "+holdUntil("users.id")+"<=? AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=users.id)")
    .bind(await sessionDigest(raw),now,now+3600000,id,now).run();
  if (insert.meta.changes !== 1) return denied();
  const headers = new Headers({Location:"/account"});
  headers.append("Set-Cookie",binding+"=; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
  headers.append("Set-Cookie",sessionCookie(raw,3600,true,hostCookie));
  return reply(303,"",headers);
}

export function betaRequest(req: Request, env: BetaEnv, send: typeof fetch = fetch) {
  return handle(req,env,send).catch(paused);
}

export default {
  async scheduled(_event:unknown,env:BetaEnv){await pruneInsights(env.BETA_DB,Date.now());},
  fetch(req: Request, env: BetaEnv) { return betaRequest(req,env); }};
