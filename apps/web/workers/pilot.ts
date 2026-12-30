import { verifyRehearsal } from "./pilot-access";
import { createRequestHandler, RouterContextProvider } from "react-router";
import { emailChallenge, publicLearnerPath } from "./learner-email";
import { api, activeStudentPage, stagingTesterGate } from "@certpath/api";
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

type PilotEnv = Env & { PILOT_ENTRY_MODE?: string; STAGING_TESTER_IPS?: string;
  PILOT_EMAIL_MODE?: string; LEARNER_REGISTRATION?: string; LEARNER_RECOVERY?:string;
  PILOT_COUPONS_ENABLED?:string; PILOT_PRACTICE_ENABLED?:string;
  PILOT_ACCESS_AUD?:string; PILOT_EMAIL_RECIPIENT?:string; PILOT_EMAIL_KEY?:string; PILOT_TURNSTILE_SECRET?:string; PILOT_TURNSTILE_SITE?:string;
  PILOT_MAIL?:{send(message:{from:string;to:string;subject:string;text:string}):Promise<{messageId:string}>};
  CSRF_HMAC_SECRET?:string;
};

// The rehearsal requires both signed Access identity and learner authentication for private pages.
export default {
  async fetch(request, env: PilotEnv, ctx) {
    if (env.PILOT_ENTRY_MODE==="learner-email") {
      const url=new URL(request.url);
      const recipient=env.PILOT_EMAIL_RECIPIENT?.trim().toLowerCase();
      if (!recipient || !/^[^\s@,;<>]+@[^\s@,;<>]+[.][^\s@,;<>]+$/.test(recipient)) return notFound();
      const access=publicLearnerPath(request.method,url.pathname,{
        coupons:env.PILOT_COUPONS_ENABLED==="true", practice:env.PILOT_PRACTICE_ENABLED==="true",
      });
      if (!access || url.origin!=="https://app.certpath.uk" || String(env.PUBLIC_SITE_ORIGIN)!==url.origin ||
          env.PILOT_EMAIL_MODE!=="public" || !env.PILOT_EMAIL_KEY || env.PILOT_EMAIL_KEY.length<32 ||
          !env.CSRF_HMAC_SECRET || env.CSRF_HMAC_SECRET.length<32 || env.CSRF_HMAC_SECRET===env.PILOT_EMAIL_KEY ||
          !env.PILOT_TURNSTILE_SECRET || !env.PILOT_TURNSTILE_SITE || !env.PILOT_MAIL || !env.DB) return notFound();
      if (!await verifyRehearsal(request,env.PILOT_ACCESS_AUD,recipient)) return notFound();
      if (access==="session" && !await activeStudentPage(env.DB,request.headers.get("Cookie"))) {
        return new Response(null,{status:url.pathname.startsWith("/api/")?401:302,
          headers:{"Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow",Location:"/sign-in"}});
      }
      const scoped={
        DB:env.DB, PUBLIC_SITE_ORIGIN:url.origin, CSRF_HMAC_SECRET:env.CSRF_HMAC_SECRET,
        PILOT_EMAIL_MODE:"public",
        PILOT_COUPONS_ENABLED:env.PILOT_COUPONS_ENABLED==="true"?"true":"false",
        publicLearner:{
          recipient,
          registration:env.LEARNER_REGISTRATION==="true", recovery:env.LEARNER_RECOVERY==="true",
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
