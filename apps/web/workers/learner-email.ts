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
  features: { coupons?: boolean; practice?: boolean } = {}) {
  if (features.coupons === true && method === "POST" && path === "/api/practice/coupon") return "session";
  if (features.practice === true) {
    if (method === "GET" && (path === "/app/practice/live" || path === "/app/practice/live.data" ||
        /^\/api\/practice\/attempts(?:\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})?$/.test(path))) return "session";
    if (method === "POST" && (path === "/api/practice/attempts" ||
        /^\/api\/practice\/attempts\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/answers$/.test(path))) return "session";
  }
  if (method==="GET") {
    if (["/sign-in","/sign-in.data","/__manifest","/api/auth/learner/preflight",
      "/api/auth/learner/csrf","/api/auth/learner/email"].includes(path)) return "anonymous";
    if (["/app/home","/app/home.data","/api/auth/session/csrf","/api/practice/dashboard",
      "/api/practice/devices","/api/practice/csrf","/api/practice/scopes"].includes(path)) return "session";
  }
  if (method==="POST") {
    if (["/api/auth/learner/sign-in","/api/auth/learner/email"].includes(path)) return "anonymous";
    if (["/api/auth/session/logout","/api/practice/devices"].includes(path)) return "session";
  }
  return null;
}
