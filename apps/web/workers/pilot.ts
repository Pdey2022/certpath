import staffApp from "./app";
import { staffSession } from "./staff-session";
import { isAdminSurfacePath, provisionFirstPilotOwner } from "@certpath/api";
import { verifyRehearsal, verifyPilotStaff, pilotStaffOrigin } from "./pilot-access";
import { createRequestHandler, RouterContextProvider } from "react-router";
import { matchesEntryOrigin, registrationEnabled, publishedNoticesReady, emailChallenge, learnerEntry, learnerRetentionDue, publicLearnerPath, pilotMockAvailable } from "./learner-email";
import { api, activeStudentPage, expireInactiveLearners, stagingTesterGate } from "@certpath/api";
import { cloudflareContext } from "../app/lib/cloudflare-context";
import {
  pathMatchesPrefix,
  pilotExcludedPaths,
} from "../app/lib/worker-routes";

const requestHandler = createRequestHandler(
  () => import("virtual:react-router/server-build"),
  import.meta.env.MODE,
);

function notFound(): Response {
  return new Response(
    JSON.stringify({ error: { code: "not_available_in_pilot" } }),
    {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
        "X-Robots-Tag": "noindex, nofollow",
      },
    },
  );
}

type PilotEnv = Env & { LEARNER_RETENTION_ENABLED?:string; PUBLIC_LEARNER_RELEASE?:string; PILOT_REGISTRATION_LIMIT?:string; PILOT_ENTRY_MODE?: string; STAGING_TESTER_IPS?: string;
  PILOT_EMAIL_MODE?: string; LEARNER_REGISTRATION?: string; LEARNER_RECOVERY?:string;
  PILOT_COUPONS_ENABLED?:string; PILOT_PRACTICE_ENABLED?:string; PILOT_MOCKS_ENABLED?:string;
  PILOT_ACCESS_AUD?:string; PILOT_EMAIL_RECIPIENT?:string; PILOT_TEST_RECIPIENT?:string; PILOT_EMAIL_KEY?:string; PILOT_TURNSTILE_SECRET?:string; PILOT_TURNSTILE_SITE?:string;
  PILOT_MAIL?:{send(message:{from:string;to:string;subject:string;text:string}):Promise<{messageId:string}>};
  STAFF_OWNER?:string; STAFF_MFA_SEAL_KEY?:string; STAFF_RATE_LIMIT_HMAC_SECRET?:string;
  CSRF_HMAC_SECRET?:string;
};

// The rehearsal requires both signed Access identity and learner authentication for private pages.
export default {
  scheduled(controller, env: PilotEnv, ctx) {
    if (learnerRetentionDue(env, controller.cron)) {
      ctx.waitUntil(expireInactiveLearners(env.DB));
    }
  },
  async fetch(request, env: PilotEnv, ctx) {
    if (env.PILOT_ENTRY_MODE==="pilot-staff") {
      const url=new URL(request.url);
      const owner=env.STAFF_OWNER;
      if (String(env.PUBLIC_SITE_ORIGIN)!==pilotStaffOrigin || !owner || !env.DB ||
          String(env.STAFF_MFA_ALLOWED_METHODS)!=="totp" || String(env.STAFF_MFA_MAX_AGE_MS)!=="1800000" ||
          ![env.STAFF_MFA_SEAL_KEY,env.STAFF_RATE_LIMIT_HMAC_SECRET,env.CSRF_HMAC_SECRET].every(v=>v && v.length>=32) ||
          !await verifyPilotStaff(request,owner)) return notFound();
      const path=url.pathname;
      if (path==="/first-owner") {
        const page=(body:string,status=200)=>new Response(
          '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CertPath staff setup</title>'+
          '<style>body{font:17px/1.6 system-ui;color:#16324a;background:#f2f6fa;margin:8vh auto;padding:1rem;max-width:38rem}main{background:white;padding:2rem;border-radius:1rem}code{display:block;overflow-wrap:anywhere;background:#eef5fa;padding:.7rem}button,a{background:#075e65;color:white;border:0;padding:.8rem;border-radius:.4rem;font:inherit}</style>'+
          '<main><strong>CertPath · Staff</strong><h1>Global Admin setup</h1>'+body+'</main></html>',
          {status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store",
            "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'",
            "Referrer-Policy":request.method==="GET"?"same-origin":"no-referrer","X-Robots-Tag":"noindex, nofollow"}});
        const login='<p><a href="/admin/sign-in">Staff sign in</a></p>';
        if(request.method==="GET"){
          const exists=await env.DB.prepare("SELECT 1 FROM staff_roles LIMIT 1").first();
          return exists ? page('<p>Staff setup is closed.</p>'+login) :
            page('<p>Create a separate staff identity for your verified Access email. Have your password manager and authenticator ready. The password and ticket appear once.</p><form method="post"><button>Create Global Admin</button></form>');
        }
        if(request.method!=="POST" || request.headers.get("Origin")!==pilotStaffOrigin ||
            request.headers.get("Sec-Fetch-Site")!=="same-origin")return page('<p>We could not verify this form submission. No account was created.</p><p><a href="/first-owner">Open a fresh setup form</a></p>',403);
        try {
          const {password,ticket}=await provisionFirstPilotOwner(env.DB,owner,Date.now());
          return page('<p>Save both values now. Use your Access email and this password to sign in. Then use the ticket to enrol your authenticator within 24 hours.</p><p>Staff password</p><code>'+password+'</code><p>Enrolment ticket</p><code>'+ticket+'</code>'+login);
        } catch {return page('<p>Setup could not complete. Check the existing staff account before trying again.</p>'+login,409);}
      }
      if(!isAdminSurfacePath(path) && !["/__manifest","/api/auth/session/csrf","/api/auth/session/logout"].includes(path))return notFound();
      const scoped={...env,verifiedPilotStaff:true};
      const result=await staffSession(request,async input=>staffApp.fetch(input as typeof request,scoped,ctx));
      const response=new Response(result.body,result);
      response.headers.set("Cache-Control","private, no-store");
      response.headers.set("X-Robots-Tag","noindex, nofollow");
      return response;
    }
    if (env.PILOT_ENTRY_MODE==="learner-email" || env.PILOT_ENTRY_MODE==="learner-public") {
      const url=new URL(request.url);
      const entry=learnerEntry(env);
      if (!entry) return notFound();
      const access=publicLearnerPath(request.method,url.pathname,{
        coupons:env.PILOT_COUPONS_ENABLED==="true", practice:env.PILOT_PRACTICE_ENABLED==="true", mocks:pilotMockAvailable(env,url.origin),
      });
      if (!access || !matchesEntryOrigin(env,url.origin) || String(env.PUBLIC_SITE_ORIGIN)!==url.origin ||
          env.PILOT_EMAIL_MODE!=="public" || !env.PILOT_EMAIL_KEY || env.PILOT_EMAIL_KEY.length<32 ||
          !env.CSRF_HMAC_SECRET || env.CSRF_HMAC_SECRET.length<32 || env.CSRF_HMAC_SECRET===env.PILOT_EMAIL_KEY ||
          !env.PILOT_TURNSTILE_SECRET || !env.PILOT_TURNSTILE_SITE || !env.PILOT_MAIL || !env.DB) return notFound();
      if (entry.kind==="rehearsal" && !await verifyRehearsal(request,env.PILOT_ACCESS_AUD,entry.recipient)) return notFound();
      if (access==="session" && !await activeStudentPage(env.DB,request.headers.get("Cookie"),true)) {
        return new Response(null,{status:url.pathname.startsWith("/api/")?401:302,
          headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow",Location:"/sign-in"}});
      }
      const scoped={
        DB:env.DB, PUBLIC_SITE_ORIGIN:url.origin, CSRF_HMAC_SECRET:env.CSRF_HMAC_SECRET,
        PILOT_EMAIL_MODE:"public",
        PILOT_COUPONS_ENABLED:env.PILOT_COUPONS_ENABLED==="true"?"true":"false",
        publicLearner:{
          ...(entry.kind==="rehearsal" ? {recipient:entry.recipient,...("testRecipient" in entry ? {testRecipient:entry.testRecipient} : {})} : {}),
          registration:registrationEnabled(env), noticesReady:publishedNoticesReady, recovery:env.LEARNER_RECOVERY==="true",
          key:env.PILOT_EMAIL_KEY,site:env.PILOT_TURNSTILE_SITE,mail:env.PILOT_MAIL,
          check:emailChallenge(env.PILOT_TURNSTILE_SECRET,url.hostname),
          defer:(task:Promise<void>)=>ctx.waitUntil(task),
        },
      };
      const context=new RouterContextProvider();
      context.set(cloudflareContext,{env,ctx});
      const res=url.pathname.startsWith("/api/")
        ? await api.fetch(request,scoped,ctx) : await requestHandler(request,context);
      const safe=new Response(res.body,res);
      safe.headers.set("Cache-Control","private, no-store");
      safe.headers.set("X-Robots-Tag","noindex, nofollow");
      return safe;
    }
    // Missing or closed configuration must stop before any session or D1 access.
    if (env.PILOT_ENTRY_MODE !== "private-tester") return notFound();
    const rejected = stagingTesterGate(request, env);
    if (rejected) return rejected;

    const { pathname } = new URL(request.url);
    if (pathMatchesPrefix(pathname, pilotExcludedPaths)) return notFound();

    if (pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }

    const loadContext = new RouterContextProvider();
    loadContext.set(cloudflareContext, { env, ctx });
    return requestHandler(request, loadContext);
  },
} satisfies ExportedHandler<PilotEnv>;
