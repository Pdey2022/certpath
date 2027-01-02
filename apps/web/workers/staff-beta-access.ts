import {createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey} from "jose";

const issuer="https://royal-wave-d584.cloudflareaccess.com";
const keys=createRemoteJWKSet(new URL("/cdn-cgi/access/certs",issuer));
const origin="https://staff-beta.certpath.uk";
const reads=new Set([
  "/", "/admin", "/admin/question-editor", "/admin/quality", "/admin/sign-in", "/admin/mfa/enrol", "/admin/mfa/verify",
  "/api/admin/auth/preflight", "/api/admin/auth/session", "/api/admin/capabilities",
  "/api/admin/csrf", "/api/admin/quality", "/api/auth/session/csrf", "/__manifest"
]);
const writes=new Set([
  "/api/admin/auth/sign-in", "/api/admin/auth/mfa/enrol", "/api/admin/auth/mfa/enrol/confirm",
  "/api/admin/auth/mfa/verify", "/api/admin/quality", "/api/auth/session/logout"
]);
export type StaffSettings={
  STAFF_BETA_ENABLED?:string;
  STAFF_ACCESS_AUD?:string;
  ADMIN_TESTER_IPS?:string;
  STAFF_MFA_ALLOWED_METHODS?:string;
  STAFF_MFA_MAX_AGE_MS?:string;
};
export async function allowStaff(req:Request,env:StaffSettings,resolve:JWTVerifyGetKey=keys){
  const url=new URL(req.url), audience=env.STAFF_ACCESS_AUD;
  if(url.origin!==origin || env.STAFF_BETA_ENABLED!=="true" ||
    !audience || !/^[a-f0-9]{64}$/.test(audience) ||
    audience==="e5e3f522222d765034187a003181d75a152d23b68a2f96e6671720fed4970f32" ||
    env.STAFF_MFA_ALLOWED_METHODS!=="totp" || env.STAFF_MFA_MAX_AGE_MS!=="900000")return false;
  const ip=req.headers.get("CF-Connecting-IP");
  if(!ip || !env.ADMIN_TESTER_IPS?.split(",").some(entry=>entry.trim()===ip))return false;
  const asset=/^\/assets\/[a-zA-Z0-9_.\/-]+$/.test(url.pathname);
  if(req.method==="GET"){
    if(!reads.has(url.pathname) && !asset)return false;
  }else if(req.method!=="POST" || !writes.has(url.pathname) || req.headers.get("Origin")!==origin)return false;
  const token=req.headers.get("Cf-Access-Jwt-Assertion");
  if(!token)return false;
  try{
    const {payload}=await jwtVerify(token,resolve,{issuer,audience,algorithms:["RS256"],requiredClaims:["exp","sub","email"]});
    return payload.type==="app" && typeof payload.sub==="string" && !!payload.sub &&
      typeof payload.email==="string" && !!payload.email.trim();
  }catch{return false;}
}
