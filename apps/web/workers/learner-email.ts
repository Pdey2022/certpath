import { learnerNoticeVersion } from "@certpath/contracts";

// Shared by the signed private invite flow and the separately gated learner origin.
export function emailChallenge(secret:string, hostname:string) {
  return async (token:string, ip:string) => {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      // The staging compatibility date rejects redirect "error" before sending.
      // Never forward proof or secret to a redirect target. Reject 3xx below.
      method:"POST", redirect:"manual", signal:AbortSignal.timeout(8000),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({secret:secret,response:token,remoteip:ip}),
    });
    if (!response.ok) return "provider" as const;
    const result = await response.json() as {success?:boolean;hostname?:string;action?:string;"error-codes"?:string[]};
    if (result.success !== true) {
      if (result["error-codes"]?.includes("invalid-input-secret")) return "configuration" as const;
      return "challenge" as const;
    }
    if (result.hostname !== hostname) return "hostname" as const;
    if (result.action !== "pilot_email") return "action" as const;
    return true as const;
  };
}

export function publicLearnerPath(method:string,path:string,
  features: { coupons?: boolean; practice?: boolean; mocks?: boolean } = {}) {
  if (features.coupons === true && method === "POST" && path === "/api/practice/coupon") return "session";
  if (features.practice === true && features.mocks === true) {
    const attempt = /^\/api\/practice\/mocks\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    if (method === "GET" && (["/app/mock/live", "/app/mock/live.data", "/api/practice/mocks"].includes(path) || attempt.test(path))) return "session";
    if (method === "POST" && (path === "/api/practice/mocks" || /^\/api\/practice\/mocks\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/(answers|position|submit)$/.test(path))) return "session";
  }
  if (features.practice === true) {
    if ((method === "GET" || method === "POST") && path === "/api/practice/study-plan") return "session";
    if (method === "GET" && (path === "/app/practice/live" || path === "/app/practice/live.data" ||
        /^\/api\/practice\/attempts(?:\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/.test(path))) return "session";
    if (method === "POST" && (path === "/api/practice/attempts" ||
        /^\/api\/practice\/attempts\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/answers$/.test(path))) return "session";
  }
  if (method==="GET") {
    if (["/sign-in","/sign-in.data","/__manifest","/api/auth/learner/preflight",
      "/api/auth/learner/csrf","/api/auth/learner/email"].includes(path)) return "anonymous";
    if (["/app/home","/app/home.data","/api/auth/session/csrf","/api/practice/dashboard",
      "/api/practice/devices","/api/practice/csrf","/api/practice/scopes","/api/practice/account"].includes(path)) return "session";
  }
  if (method==="POST") {
    if (["/api/auth/learner/sign-in","/api/auth/learner/email"].includes(path)) return "anonymous";
    if (["/api/auth/session/logout","/api/practice/devices"].includes(path)) return "session";
  }
  return null;
}

export function matchesEntryOrigin(env: EntryConfig, origin?: string) {
  const entry=learnerEntry(env);
  return entry !== null && (origin==="https://app.certpath.uk" ||
    (entry.kind==="public" && origin==="https://beta.certpath.uk"));
}

type EntryConfig = {
  LEARNER_NOTICE_RELEASE?: string;
  LEARNER_RETENTION_ENABLED?: string;
  PILOT_ENTRY_MODE?: string;
  PUBLIC_LEARNER_RELEASE?: string;
  PILOT_REGISTRATION_LIMIT?: string;
  LEARNER_REGISTRATION?: string;
  LEARNER_RECOVERY?: string;
  PILOT_EMAIL_RECIPIENT?: string;
  PILOT_TEST_RECIPIENT?: string;
  PILOT_ACCESS_AUD?: string;
  STAFF_OWNER?: string;
};

export function learnerEntry(env: EntryConfig) {
  if (env.PILOT_ENTRY_MODE === "learner-email") {
    const recipient = env.PILOT_EMAIL_RECIPIENT?.trim().toLowerCase();
    if (!recipient || !/^[^\s@,;<>]+@[^\s@,;<>]+[.][^\s@,;<>]+$/.test(recipient) ||
        !env.PILOT_ACCESS_AUD || env.PUBLIC_LEARNER_RELEASE !== undefined) return null;
    if (env.PILOT_TEST_RECIPIENT !== undefined) {
      const testRecipient=env.PILOT_TEST_RECIPIENT.trim().toLowerCase();
      if (testRecipient===recipient || !/^[^\s@,;<>]+@[^\s@,;<>]+[.][^\s@,;<>]+$/.test(testRecipient)) return null;
      return {kind:"rehearsal" as const,recipient,testRecipient};
    }
    return { kind: "rehearsal" as const, recipient };
  }
  if (env.PILOT_ENTRY_MODE !== "learner-public" ||
      env.PUBLIC_LEARNER_RELEASE !== "approved" || env.PILOT_REGISTRATION_LIMIT !== "25" ||
      env.PILOT_TEST_RECIPIENT !== undefined || env.PILOT_EMAIL_RECIPIENT !== undefined || env.PILOT_ACCESS_AUD !== undefined ||
      env.STAFF_OWNER !== undefined ||
      ![env.LEARNER_REGISTRATION, env.LEARNER_RECOVERY].every(v => v === "true" || v === "false")) return null;
  return { kind: "public" as const };
}

// The dashboard must expose coupon entry for the same valid learner entry
// modes as the protected API, including a separately approved public release.
export function learnerCouponVisible(env: EntryConfig & { PILOT_COUPONS_ENABLED?:string; PUBLIC_SITE_ORIGIN?:string }, origin:string) {
  if (env.PILOT_COUPONS_ENABLED !== "true" || env.PUBLIC_SITE_ORIGIN !== origin) return false;
  if (origin === "https://learner-auth-staging.certpath.workers.dev") return true;
  return matchesEntryOrigin(env,origin);
}

// Route visibility is shared with the UI. The API checks Standard per certification.
export function pilotMockAvailable(
  env: EntryConfig & {
    PILOT_MOCKS_ENABLED?: string;
    PILOT_PRACTICE_ENABLED?: string;
    PUBLIC_SITE_ORIGIN?: string;
  },
  origin: string,
) {
  return (
    matchesEntryOrigin(env,origin) &&
    env.PUBLIC_SITE_ORIGIN === origin &&
    env.PILOT_PRACTICE_ENABLED === "true" &&
    env.PILOT_MOCKS_ENABLED === "true" &&
    learnerEntry(env) !== null
  );
}

export function learnerRetentionDue(env: EntryConfig & {
  PUBLIC_SITE_ORIGIN?:string; PILOT_EMAIL_MODE?:string; LEARNER_RETENTION_ENABLED?:string;
}, cron:string) {
  return cron === "15 * * * *" && env.LEARNER_RETENTION_ENABLED === "true" &&
    matchesEntryOrigin(env,env.PUBLIC_SITE_ORIGIN) && env.PILOT_EMAIL_MODE === "public" &&
    learnerEntry(env)?.kind === "public";
}

export function registrationEnabled(env:EntryConfig) {
  if (env.LEARNER_REGISTRATION!=="true") return false;
  const entry=learnerEntry(env);
  if (!entry) return false;
  return entry.kind==="rehearsal" ||
    (env.LEARNER_NOTICE_RELEASE===learnerNoticeVersion && env.LEARNER_RETENTION_ENABLED==="true");
}

// Only registration calls this check. No learner input, cookies or tokens leave the app.
export async function publishedNoticesReady(request:typeof fetch=fetch) {
  try {
    const checks=await Promise.all(["terms","privacy","cookies"].map(async page=>{
      const response=await request("https://certpath.uk/"+page,{
        method:"HEAD",redirect:"manual",signal:AbortSignal.timeout(4000),
      });
      return response.status===200 && response.headers.get("X-CertPath-Notice")===learnerNoticeVersion;
    }));
    return checks.every(Boolean);
  } catch {
    return false;
  }
}
