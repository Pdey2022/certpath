import {answers as diagnosticAnswers,diagnostic,diagnosticCard,saveDiagnostic} from "./beta-diagnostic.ts";
import {Hono} from "hono";
import {learnerPracticeApi} from "./learner-practice.ts";
declare const __BETA_JS__:string;
declare const __BETA_CSS__:string;
const practice=new Hono().route("/api/practice",learnerPracticeApi);
import {privacyAction,privacyPage} from "./beta-privacy.ts";
import {warning,intake,manageDevices} from "./beta-safety.ts";
import {studyDevice,leasedDatabase} from "./security/study-lease.ts";
import {createCsrfToken} from "./security/http-session.ts";
import {begin,registered,record,feedbackPage,respond,invitation,pruneInsights} from "./beta-insights.ts";
import {flag,bookmark,revisionPage,retry} from "./beta-membership.ts";
import { domains, topics, wizard, updatePlan, domainSummary, planCard } from "./beta-plan.ts";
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
  BETA_DIAGNOSTIC?:string;
  BETA_PRIVATE_DASHBOARD?:string;
  BETA_DB: SecurityDatabase;
  BETA_ENABLED: string;
  BETA_TEST_SUBJECT?: string;
  BETA_DEVICE_SECRET:string;
  BETA_ALERT_LIMIT:BetaEnv["BETA_LIMIT"];
  BETA_STUDY_LIMIT:BetaEnv["BETA_LIMIT"];
  BETA_INSIGHTS?:string;
  BETA_STANDARD_ENABLED?:string;
  BETA_REDEMPTION?: string;
  BETA_REGISTRATION: string;
  BETA_ISSUER: string;
  BETA_DOMAIN: string;
  BETA_GOOGLE?:string;
  BETA_CLIENT: string;
  BETA_POLICY: string;
  BETA_APPROVED_POLICY?:string;
  BETA_EMAIL_KEY: string;
  TURNSTILE_SITE: string;
  TURNSTILE_SECRET: string;
  BETA_LIMIT: { limit(input: {key: string}): Promise<{success: boolean}> };
}

function reply(status: number, body: string, headers: Headers = new Headers()) {
  headers.set("Cache-Control", "no-store");
  // Preserve Origin on same-origin form submissions.
  headers.set("Referrer-Policy", "same-origin");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Content-Security-Policy", "default-src 'none'; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  return new Response(body, {status, headers});
}

const dashboardStyle=`
body:has(.cards){max-width:60rem;background:#f3f7fa;font-size:1rem;margin:0 auto;padding:clamp(1rem,4vw,3rem);overflow-wrap:anywhere}
main:has(.cards)>b{display:none}
.daily{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:1rem}
.daily .focus{border-left:5px solid #087a75}
.daily .focus h3{color:#075962;font-size:1.45rem}
.daily .focus details{box-shadow:none;background:#f5fafb;padding:.85rem}
.strip{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.22rem;padding:0;list-style:none}
.strip li{padding:.5rem 0;text-align:center;background:#edf3f7;border-radius:.55rem;font-size:clamp(.7rem,2.5vw,.88rem);font-weight:650}
.strip time{display:block}
.strip li[aria-current]{outline:2px solid #087a75;outline-offset:1px}
.strip .finished{background:#075962;color:white}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.week progress,.domains progress{display:block;margin:.55rem 0}
.cards .pending{background:#faf3df;color:#654816;border-radius:.6rem;padding:.85rem;margin-bottom:0}
@media(max-width:52rem){.daily{display:block}}
@media(max-width:24rem){main:has(.cards) .week{padding:.8rem}}

nav{display:flex;flex-wrap:wrap;align-items:center;gap:1rem;margin-bottom:1.5rem}
nav strong{margin-right:auto;font-size:1.4rem;letter-spacing:-.04em;border-left:6px solid #07867e;padding-left:.6rem}
nav a{padding:.7rem 0}
header{background:linear-gradient(115deg,#102b45,#08545c);color:white;padding:clamp(1.25rem,4vw,2.5rem);border-radius:1.25rem}
header h1{font-size:clamp(2rem,5vw,3rem);letter-spacing:-.04em;margin:0}
header progress{accent-color:#58e4bd;display:block;margin-top:.5rem}
.cards,.domains{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}
main:has(.cards) :is(section,details,.offer){background:white;padding:1.4rem;border:1px solid #d6e2e9;border-radius:1rem;box-shadow:0 4px 14px #102b4508}
:is(section,.offer)>:first-child{margin-top:0}
.cards section{display:flex;flex-direction:column;margin:0;border-top:4px solid #087a75!important}
.cards section+section{border-top-color:#5263ad!important}
.cards progress{margin-top:auto}
.cards button,.offer button{width:100%;font-weight:700;margin-bottom:0}
.domains div{border-top:1px solid #d6e2e9;padding-top:.75rem;color:#486276}
.domains strong{color:#153148}
.offer input{display:block;width:100%;box-sizing:border-box;font:inherit;padding:.75rem;border:1px solid #678992;border-radius:.5rem}
button:hover{background:#103852}
:focus-visible{outline:3px solid #bb5600;outline-offset:4px}
@media(max-width:42rem){.cards,.domains{grid-template-columns:1fr}nav strong{width:100%}}
`;

function page(content: string) {
  return reply(200, '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CertPath | CISSP beta</title><style>select,input[type=date],input[type=number]{display:block;width:100%;box-sizing:border-box;padding:.6rem;border:1px solid #678992;border-radius:.5rem;font:inherit;color:inherit;background:white}fieldset{min-width:0}li{margin-bottom:.6rem}section,details,fieldset{border:1px solid #c7d9db;border-radius:12px;padding:1rem;margin:1rem 0}summary,a{color:#075962;font-weight:650;cursor:pointer}progress{width:100%;accent-color:#075962}legend{font-weight:650}body{margin:4vh auto;padding:1rem;max-width:32rem;font:18px/1.55 system-ui;color:#153148}button{display:block;background:#075962;color:white;padding:.8rem;border:none;border-radius:.5rem;margin:1rem 0;font:inherit;cursor:pointer}label{display:block;margin:1rem 0}.coach{background:#edf7f5;border-left:4px solid #087a75;padding:1rem}.confidence label{padding:.65rem;border:1px solid #c7d9db;border-radius:.6rem;cursor:pointer}.confidence label:has(:checked){background:#e1f6f0;border-color:#08655e}.confidence input{accent-color:#075962}.bookmark{background:white;color:#075962;border:1px solid #075962}'+(content.includes('<div class="cards">')?dashboardStyle:"")+'</style><main><b>CertPath · CISSP</b>'+content+'</main></html>');
}

const denied = () => reply(403, 'Unable to continue. <a href="/sign-in">Return to sign in</a>');
const paused = () => reply(503, "Sign-in is temporarily unavailable.");
const open = (env: BetaEnv) => env.BETA_REGISTRATION === "open" && !!env.BETA_POLICY && env.BETA_APPROVED_POLICY===env.BETA_POLICY;

export async function enrol(env: BetaEnv, subject: string, email: string, policy: string | null, now: number) {
  const rehearsal=env.BETA_ENABLED==="private";
  if(rehearsal && (!env.BETA_TEST_SUBJECT || subject!==env.BETA_TEST_SUBJECT))return null;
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
  if(rehearsal){
    if(policy!=="private-test-v1" || !await intake(db))return null;
  }else if (!open(env) || !policy || policy !== env.BETA_POLICY) return null;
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
  const rehearsal=env.BETA_ENABLED==="private";
  if(rehearsal && (!env.BETA_TEST_SUBJECT || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(env.BETA_TEST_SUBJECT)
      || env.BETA_REGISTRATION!=="closed" || env.BETA_GOOGLE!=="off" || env.BETA_REDEMPTION!=="closed"
      || env.BETA_STANDARD_ENABLED!=="false" || env.BETA_INSIGHTS!=="off"))return paused();
  if (url.origin !== origin || (!rehearsal && env.BETA_ENABLED !== "true") || !env.BETA_DB ||
      !env.BETA_LIMIT || !env.BETA_ALERT_LIMIT || !env.BETA_STUDY_LIMIT || !env.BETA_DEVICE_SECRET || env.BETA_DEVICE_SECRET.length<32 || !env.TURNSTILE_SECRET || !env.BETA_EMAIL_KEY || env.BETA_EMAIL_KEY.length < 32 ||
      ![env.BETA_CLIENT,env.TURNSTILE_SITE,env.BETA_POLICY].every(v=>v && /^[\w-]{1,128}$/.test(v)) ||
      !/^https:\/\/cognito-idp\.([\w-]+)\.amazonaws\.com\/\1_[a-zA-Z0-9]+$/.test(env.BETA_ISSUER) ||
      !/^https:\/\/[a-z0-9-]+\.auth\.[a-z0-9-]+\.amazoncognito\.com$/.test(env.BETA_DOMAIN)) return paused();
  const db = env.BETA_DB;
  const cookie = req.headers.get("Cookie");
  const now = Date.now();
  const path = url.pathname;
  if(req.method==="GET" && path==="/")return reply(303,"",new Headers({Location:"/sign-in"}));
  if(rehearsal && !["/sign-in","/identity/start","/identity/callback"].includes(path)){
    const raw=opaqueCookieToken(cookie,hostCookie);
    if(!raw || !await db.prepare(`SELECT 1 FROM app_sessions s JOIN auth_identities a ON a.user_id=s.user_id
      JOIN beta_members b ON b.user_id=s.user_id WHERE s.token_digest=? AND s.revoked_at IS NULL
      AND s.expires_at>? AND a.issuer=? AND a.subject=? AND b.policy='private-test-v1'`)
      .bind(await sessionDigest(raw),now,env.BETA_ISSUER,env.BETA_TEST_SUBJECT!).first())return denied();
  }
  const signal=(kind:Parameters<typeof warning>[2])=>warning(db,env.BETA_ALERT_LIMIT,kind,now);
  const secret=new TextEncoder().encode(env.BETA_DEVICE_SECRET);
  const throttled=async(kind:Parameters<typeof warning>[2])=>{
    await signal(kind);
    return reply(429,"Too many attempts. Please try again shortly.",new Headers({"Retry-After":"60"}));
  };
  const standard=env.BETA_STANDARD_ENABLED==="true";
  const privateDashboard=rehearsal && env.BETA_PRIVATE_DASHBOARD==="preview";
  const home=privateDashboard && path==="/app/home";
  const screen=home || path==="/app/practice/live" || path==="/app/mock/live";
  const asset=path==="/study.js" || path==="/study.css";
  if(screen || asset || path.startsWith("/api/practice/")){
    const endpoint=path.slice("/api/practice".length);
    const allowed=req.method==="GET" ? screen || asset ||
      /^\/(csrf|scopes|devices|(?:attempts|mocks)(?:\/[\w-]+)?)$/.test(endpoint)
      : req.method==="POST" && /^\/(devices|attempts|mocks|attempts\/[\w-]+\/answers|mocks\/[\w-]+\/(answers|position|submit))$/.test(endpoint);
    const previewRead=privateDashboard && req.method==="GET" &&
      (home || asset || endpoint==="/dashboard");
    if(!previewRead && (!standard || !allowed))return reply(404,"Not found");
    const address=req.headers.get("CF-Connecting-IP");
    if(!address || !(await env.BETA_STUDY_LIMIT.limit({key:"study-ip:"+address})).success)return throttled("study_limit");
    const token=opaqueCookieToken(cookie,hostCookie);
    const learner=token && await access(db,await sessionDigest(token),now);
    if(!learner || (!previewRead && !learner.until))return denied();
    // Rehearse identity continuity only. No access grants or study permissions.
    if(previewRead && await db.prepare("SELECT 1 FROM learner_access_grants WHERE user_id=? AND revoked_at IS NULL LIMIT 1")
      .bind(learner.user_id).first())return denied();
    const key=await createCsrfToken("study-rate",learner.user_id,secret);
    if(!(await env.BETA_STUDY_LIMIT.limit({key})).success)return throttled("study_limit");
    if(await db.prepare(`SELECT 1 FROM learner_access_grants g JOIN certifications c ON c.id=g.certification_id
      WHERE g.user_id=? AND (c.slug!='cissp' OR g.feature!='standard') AND g.revoked_at IS NULL
      AND g.starts_at<=? AND g.expires_at>?`).bind(learner.user_id,now,now).first())return denied();
    if(!screen && !asset)return practice.fetch(req,{DB:db,PUBLIC_SITE_ORIGIN:origin,CSRF_HMAC_SECRET:env.BETA_DEVICE_SECRET});
    const js=path==="/study.js";
    const content=asset ? (js ? (typeof __BETA_JS__==="string" && __BETA_JS__) :
      (typeof __BETA_CSS__==="string" && __BETA_CSS__)) :
      '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CISSP Standard | CertPath</title><link rel="stylesheet" href="/study.css"><nav><a href="/account">My account</a>'+(home?'':'<a href="/app/practice/live">Practice</a><a href="/app/mock/live">Timed mock</a>')+'</nav><main id="study">Loading CISSP study tools…</main><script defer src="/study.js"></script></html>';
    if(!content)return paused();
    return new Response(content,{headers:{
      "Content-Type":(screen?"text/html":js?"text/javascript":"text/css")+"; charset=utf-8",
      "Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow",
      "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
      "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    }});
  }
  const measuring=env.BETA_INSIGHTS==="live";
  if (req.method === "GET" && path === "/sign-in") {
    const accepting=open(env) && await intake(db);
    const scriptNonce=crypto.randomUUID().replaceAll("-","");
    const formPage=page((rehearsal?'<h1>Private CISSP sign-in</h1>':'<h1>Join the CISSP beta</h1>')+'<form method="post" action="/identity/start">' +
      (rehearsal ? '<p>Public registration is closed.</p><label><input required type="checkbox" name="policy" value="private-test-v1"> I agree to create or use my private test account and store my test activity.</label>' : accepting ? '<label><input required type="checkbox" name="policy" value="'+env.BETA_POLICY+'"> I accept the <a href="https://certpath.uk/terms">beta terms and acceptable use rules</a>. See our <a href="https://certpath.uk/privacy">privacy notice</a> and <a href="https://certpath.uk/cookies">cookie information</a>.</label>' : '<p>Registration is closed. Existing learners can still sign in.</p>') +
      (accepting && measuring ? invitation : "")+
      `<p role="status" id="verification">Checking your browser…</p>
      <noscript>Enable JavaScript to complete verification.</noscript>
      <div class="cf-turnstile" data-action="identity" data-sitekey="${env.TURNSTILE_SITE}"
        data-callback="verified" data-expired-callback="expired" data-error-callback="failed" data-timeout-callback="expired"></div>
      <button disabled name="method" value="email">Continue with email</button>
      ${env.BETA_GOOGLE==="on"?'<button disabled name="method" value="google">Continue with Google</button>':""}
      </form>${accepting && !rehearsal ? '<p>New learner? Choose Continue with email, then Sign up. Verify your email before returning to CertPath.</p>' : ''}
      <p>Forgot your password? Choose Continue with email, then Forgot your password on the sign-in page.</p>
      <script nonce="${scriptNonce}">
      (function(){
        const status=document.getElementById("verification");
        const buttons=document.querySelectorAll("button[name=method]");
        function display(ok,message){
          status.textContent=message;
          buttons.forEach(button=>button.disabled=!ok);
        }
        window.verified=function(){display(true,"Browser verified. You can continue.");};
        window.expired=function(){display(false,"Verification expired. Refresh the page to try again.");};
        window.failed=function(){display(false,"Verification failed. Refresh the page or try a standard browser with JavaScript enabled.");};
        setTimeout(function(){
          if(buttons[0].disabled && !document.querySelector(".cf-turnstile iframe"))
            display(false,"If verification does not appear, open this page in Edge or Chrome.");
        },15000);
        window.addEventListener("pageshow",function(event){if(event.persisted)location.reload();});
      })();
      </script>
      <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" defer></script>`);
    const csp=formPage.headers.get("Content-Security-Policy")!;
    formPage.headers.set("Content-Security-Policy",csp.replace("script-src ","script-src 'nonce-"+scriptNonce+"' "));
    return formPage;
  }
  if (req.method === "POST" && req.headers.get("Origin") !== origin) return denied();
  if(path==="/privacy" && ["GET","POST"].includes(req.method)){
    const token=opaqueCookieToken(cookie,hostCookie);
    if(!token)return denied();
    const digest=await sessionDigest(token);
    const learner=await access(db,digest,now);
    if(!learner)return denied();
    if(req.method==="GET")return page(await privacyPage(db,learner.user_id,measuring));
    const size=Number(req.headers.get("Content-Length"));
    if(!(size>0 && size<=256) || req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded")return denied();
    if(!(await env.BETA_LIMIT.limit({key:await createCsrfToken("privacy",learner.user_id,secret)})).success)
      return reply(429,"Please try again later.");
    const result=await privacyAction(db,digest,new URLSearchParams(await req.text()),Date.now());
    if(result instanceof Response)return result;
    if(!result)return reply(409,'Check your request or <a href="/sign-in">sign in again</a>. <a href="/privacy">Return to privacy settings</a>');
    return reply(303,"",new Headers({Location:"/privacy"}));
  }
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
  const preview=rehearsal && env.BETA_DIAGNOSTIC==="preview";
  const assessment=preview && path==="/sample/diagnostic";
  const devices=path==="/devices" && ["GET","POST"].includes(req.method);
  if(devices || path.startsWith("/sample/")){
    const address=req.headers.get("CF-Connecting-IP");
    if(!address || !(await env.BETA_STUDY_LIMIT.limit({key:"study-ip:"+address})).success)return throttled("study_limit");
  }
  if (devices || (path==="/sample/report" && req.method==="POST") || planning || (path==="/account" && req.method==="GET") ||
      ((assessment || path==="/sample/revision" || path==="/sample/practice" || path==="/sample/mock") && ["GET","POST"].includes(req.method))) {
    const token=opaqueCookieToken(cookie,hostCookie);
    if (!token) return denied();
    const digest=await sessionDigest(token);
    const learner=await access(db,digest,now);
    if (!learner) return denied();
    if(devices || path.startsWith("/sample/")){
      const key=await createCsrfToken("study-rate",learner.user_id,secret);
      if(!(await env.BETA_STUDY_LIMIT.limit({key})).success)return throttled("study_limit");
    }
    if(devices){
      const out=await manageDevices(db,req,learner.user_id,digest,env.BETA_DEVICE_SECRET,now,preview);
      if("error" in out && out.error==="device_limit")await signal("device_limit");
      return reply(out.status,out.body,out.headers);
    }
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
      if(assessment && req.method==="GET"){
        const summary=await diagnostic(db,learner.user_id,true);
        if(summary)return page(summary);
      }
      const mode=path==="/sample/mock"?"mock":"practice";
      const device=await studyDevice(db,{userId:learner.user_id,tokenDigest:digest,csrfSecret:secret},
        {cookies:cookie,agent:req.headers.get("User-Agent")??"",set:()=>{}},{action:"read"},now);
      if(!device.ok || !device.data.lease)return reply(409,'Start or transfer your session from <a href="/account">your account</a> or <a href="/devices">manage study devices</a>.');
      if(req.method==="POST" && device.data.until && device.data.until<=now+600000){
        const renewal=await studyDevice(db,{userId:learner.user_id,tokenDigest:digest,csrfSecret:secret},
          {cookies:cookie,agent:req.headers.get("User-Agent")??"",set:()=>{}},{action:"renew",lease:device.data.lease},now);
        if(!renewal.ok)return denied();
      }
      const active=leasedDatabase(db,device.data.lease);
      if(path==="/sample/revision" && req.method==="GET")return page(await revisionPage(active,learner.user_id,now,url.searchParams.get("review")??"",pos=>domains[topics[pos-1]][0]));
      if(assessment && req.method==="GET")return page(await diagnostic(active,learner.user_id));
      if(req.method==="GET") return page(await study(active,learner.user_id,mode));
      const length=Number(req.headers.get("Content-Length"));
      if(!(length>0 && length<=256) ||
        req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded") return denied();
      const form=new URLSearchParams(await req.text());
      if(assessment){
        if(!await saveDiagnostic(active,learner.user_id,digest,form,Date.now()))
          return reply(409,'Answer not saved. <a href="/sample/diagnostic">Resume diagnostic</a>');
        if(measuring)await record(db,digest,"study",Date.now()).catch(()=>{});
        return reply(303,"",new Headers({Location:path}));
      }
      if(path==="/sample/report"){
        if(!await flag(db,digest,form,Date.now())) return reply(409,'Report unavailable or already submitted. <a href="/account">Return to account</a>');
        return reply(303,"",new Headers({Location:"/sample/"+form.get("mode")}));
      }
      if(path==="/sample/revision" && form.has("attempt")){
        if(!await retry(active,digest,learner.user_id,form,Date.now()))
          return reply(409,'Review unavailable or already saved. <a href="/sample/revision">Refresh my queue</a>');
        if(measuring)await record(db,digest,"study",Date.now()).catch(()=>{});
        const key=form.get("mode")+"-"+form.get("position");
        return reply(303,"",new Headers({Location:"/sample/revision?review="+key+"#"+key}));
      }
      if(form.has("bookmark") || path==="/sample/revision"){
        if((path!=="/sample/revision" && form.get("mode")!==mode) ||
           !await bookmark(active,digest,form,Date.now()))return denied();
        return reply(303,"",new Headers({Location:path}));
      }
      if(form.getAll("confidence").length>1 || form.getAll("revision").length!==1)return denied();
      const revision=form.get("revision");
      if(!revision || !/^[1-9][0-9]{0,8}$/.test(revision)) return denied();
      const pos=form.get("position"), choice=form.get("choice");
      if(!pos || !/^[1-9][0-9]?$/.test(pos) || choice===null || !/^[0-3]$/.test(choice)
        || form.getAll("position").length!==1 || form.getAll("choice").length!==1) return denied();
      if(!await save(active,digest,learner,mode,Number(pos),Number(choice),Date.now(),Number(revision),form.get("confidence")))
        return reply(409,'Your progress has changed. <a href="'+path+'">Resume from the last saved answer</a>');
      if(measuring){
        await record(db,digest,"study",now).catch(()=>{});
        if(pos==="1")await record(db,digest,mode,now).catch(()=>{});
        if(Number(pos)===(mode==="mock"?10:25))await record(db,digest,mode==="mock"?"mock_done":"practice_done",now).catch(()=>{});
      }
      return reply(303,"",new Headers({Location:path}));
    }
    const baseline=preview?await diagnosticAnswers(db,learner.user_id):[];
    const offer=standard && env.BETA_REDEMPTION==="open" && !learner.claimed && !learner.until && await intake(db) ?
      '<form method="post" action="/redeem" id="coupon" class="offer"><h2>30 days of CISSP Standard</h2><p>No card required. No automatic renewal.</p><label>Coupon code <input name="code" autocomplete="off" value="FOUNDING100" required maxlength="32"></label><button>Redeem free access</button></form>'+ (measuring?'<p><a href="/feedback">Passing for now? Share why (optional)</a></p>':'') : "";
    return page(await dashboard(db,learner,now,(preview?diagnosticCard(baseline.length):"")+await planCard(db,learner.user_id,now),rows=>domainSummary(rows,baseline,!learner.until),!!offer)+(privateDashboard?'<p><a href="/app/home">Open learning dashboard</a></p>':"")+offer+(standard && learner.until?'<p><a href="/app/practice/live">Standard practice</a> · <a href="/app/mock/live">Timed mock</a></p>':"")+'<p><a href="/devices">Manage study devices</a> · <a href="/privacy">Privacy and data</a></p>'+(measuring?'<p><a href="/feedback">Feedback and privacy</a></p>':"")+'<form method="post" action="/logout"><button>Sign out</button></form>');
  }
  if (path==="/redeem" && req.method==="POST") {
    const token=opaqueCookieToken(cookie,hostCookie);
    const length=Number(req.headers.get("Content-Length"));
    const ip=req.headers.get("CF-Connecting-IP");
    if (!standard || env.BETA_REDEMPTION!=="open" || !token || !ip || !(length>0 && length<=512)
      || req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded") return denied();
    if (!(await env.BETA_LIMIT.limit({key:"coupon:"+ip})).success) return throttled("coupon_limit");
    const buyer=await access(db,await sessionDigest(token),now);
    if(!buyer || !await intake(db))return denied();
    if(!(await env.BETA_LIMIT.limit({key:await createCsrfToken("coupon-rate",buyer.user_id,secret)})).success)
      return throttled("coupon_limit");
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
  if (!ip || !(await env.BETA_LIMIT.limit({key:path+":"+ip})).success) return throttled("identity_limit");
  if (start) {
    const accepting=open(env) && await intake(db);
    const length = Number(req.headers.get("Content-Length"));
    if (!(length > 0 && length <= 8192) || req.headers.get("Content-Type")?.split(";")[0] !== "application/x-www-form-urlencoded") return denied();
    const form = new URLSearchParams(await req.text());
    const token = form.get("cf-turnstile-response");
    const method = form.get("method");
    if (!token || token.length > 2048 || form.getAll("cf-turnstile-response").length!==1) return reply(403,'Browser verification is missing or expired. <a href="/sign-in">Verify again</a>');
    if ( (method!=="email" && !(method==="google" && env.BETA_GOOGLE==="on")) ||
        (rehearsal && (form.getAll("policy").length!==1 || form.get("policy")!=="private-test-v1" || method!=="email")) ||
        (accepting && (form.getAll("policy").length!==1 || form.get("policy") !== env.BETA_POLICY))) return denied();
    const check = await send("https://challenges.cloudflare.com/turnstile/v0/siteverify",{
      method:"POST",redirect:"error",body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,remoteip:ip})
    });
    const result = await check.json() as {success:boolean;hostname:string;action:string};
    if (!check.ok || result.success !== true || result.hostname !== url.hostname || result.action !== "identity") {await signal("challenge_failed");return reply(403,'Browser verification failed. <a href="/sign-in">Verify again</a>');}
    const measurement=measuring && accepting && form.getAll("measure").length===1 && form.get("measure")==="yes" ? crypto.randomUUID():null;
    const verifier = randomToken(), state = randomToken(), nonce = randomToken();
    const challenge = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier))))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
    await db.batch([
      db.prepare("DELETE FROM beta_logins WHERE expires_at<=?").bind(now),
      db.prepare("INSERT INTO beta_logins(state_hash,verifier_hash,nonce_hash,policy,expires_at,measurement) VALUES(?,?,?,?,?,?)").bind(await sha256(state),await sha256(verifier),await sha256(nonce),rehearsal?"private-test-v1":accepting?env.BETA_POLICY:null,now+600000,measurement)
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
  if (!result.ok) return reply(403,'<h1>Sign-in could not be completed</h1><p>CertPath requires a verified email. If you already verified yours, start a fresh sign-in. If this continues, contact support@certpath.uk.</p><a href="/sign-in">Return to sign in</a>');
  const {email,sub} = result.claims;
  if (typeof email !== "string" || email.length > 254 || !/^[^@\s]+@[^@\s]+$/.test(email)) return denied();
  if(rehearsal && tx.policy!=="private-test-v1")return denied();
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
  return handle(req,env,send).catch(async()=>{
    await warning(env.BETA_DB,env.BETA_ALERT_LIMIT,"service_error",Date.now());
    return paused();
  });
}

export default {
  async scheduled(_event:unknown,env:BetaEnv){await env.BETA_DB.prepare("DELETE FROM beta_warnings WHERE bucket<?").bind(Date.now()-7*86400000).run();
    await env.BETA_DB.prepare("DELETE FROM beta_logins WHERE expires_at<=?").bind(Date.now()).run();
    await pruneInsights(env.BETA_DB,Date.now());},
  fetch(req: Request, env: BetaEnv) { return betaRequest(req,env); }};
