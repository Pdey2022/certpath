import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { verifyStaffAccess, verifyPilotAccess, verifiedRecoveryIdentity } from "../workers/pilot-access";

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
