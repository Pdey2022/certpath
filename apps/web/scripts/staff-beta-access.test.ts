import {afterAuthentication} from "../app/lib/staff-return";
import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPair,SignJWT} from "jose";
import {allowStaff} from "../workers/staff-beta-access";

test("staff beta requires a dedicated signed Access token, IP, origin and restricted routes",async()=>{
  const {privateKey,publicKey}=await generateKeyPair("RS256");
  const resolve=async()=>publicKey;
  const origin="https://staff-beta.certpath.uk",aud="b".repeat(64);
  const env={STAFF_BETA_ENABLED:"true",STAFF_ACCESS_AUD:aud,ADMIN_TESTER_IPS:"192.0.2.1",
    STAFF_MFA_ALLOWED_METHODS:"totp",STAFF_MFA_MAX_AGE_MS:"900000"};
  const sign=(changes={})=>new SignJWT({aud,iss:"https://royal-wave-d584.cloudflareaccess.com",
    sub:"staff",email:"editor@example.invalid",type:"app",exp:Math.floor(Date.now()/1000)+60,...changes})
    .setProtectedHeader({alg:"RS256"}).sign(privateKey);
  const valid=await sign();
  const req=(path:string,method="GET",token=valid,source=origin)=>new Request(new URL(path,origin),{method,
    headers:{"CF-Connecting-IP":"192.0.2.1","Cf-Access-Jwt-Assertion":token,Origin:source}});
  assert.ok(await allowStaff(req("/admin/question-editor"),env,resolve));
  assert.equal(await allowStaff(req("/admin/question-editor","POST"),env,resolve),false);
  assert.equal(await allowStaff(req("/api/admin/question-editor"),env,resolve),false);
  for(const path of ["/admin/quality","/admin/sign-in","/api/admin/quality","/assets/entry.js"])
    assert.ok(await allowStaff(req(path),env,resolve));
  assert.ok(await allowStaff(req("/api/admin/quality","POST"),env,resolve));
  for(const changes of [{STAFF_BETA_ENABLED:"false"},{ADMIN_TESTER_IPS:""},{STAFF_ACCESS_AUD:""},
    {STAFF_MFA_ALLOWED_METHODS:""},{STAFF_MFA_MAX_AGE_MS:"0"}])
    assert.equal(await allowStaff(req("/admin/quality"),{...env,...changes},resolve),false);
  for(const path of ["/account","/admin/customers","/api/admin/staff","/api/admin/quality/","https://app.certpath.uk/admin/quality"])
    assert.equal(await allowStaff(req(path),env,resolve),false);
  for(const token of ["",await sign({aud:"other"}),await sign({exp:1}),await sign({type:"org"})])
    assert.equal(await allowStaff(req("/admin/quality","GET",token),env,resolve),false);
  assert.equal(await allowStaff(req("/api/admin/quality","POST",valid,"https://example.invalid"),env,resolve),false);
});

test("beta login keeps MFA and sends the owner only to quality",()=>{
  for(const search of ["","?returnTo=/admin/customers","?returnTo=https://example.org","?returnTo=/admin/question-editor"]){
    for(const end of ["/admin","/admin/question-editor"])
      assert.equal(afterAuthentication(end,search,true),"/admin/quality");
    for(const step of ["/admin/mfa/enrol","/admin/mfa/verify"])
      assert.equal(afterAuthentication(step,search,true),step+"?returnTo=%2Fadmin%2Fquality");
  }
  assert.equal(afterAuthentication("/admin/question-editor","",false),"/admin/question-editor");
  assert.equal(afterAuthentication("/admin","?returnTo=/admin/customers",false),"/admin/customers");
});
