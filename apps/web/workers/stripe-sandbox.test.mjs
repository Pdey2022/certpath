import assert from "node:assert/strict";
import test from "node:test";
import worker from "./stripe-sandbox.mjs";

const path = "/api/commerce/webhooks/stripe-test";
const url = "https://certpath-stripe-sandbox.certpath.workers.dev" + path;
const headers = { "Stripe-Signature": "t=123,v1=fixture", "Content-Type": "application/json",
  "Cookie": "test=private", "Authorization": "fixture", "X-Forwarded-For": "192.0.2.1" };
const body = ' { "hello": "world" }\n';
const options = { method: "POST", headers, body };
test("only the exact signed JSON POST can reach staging", async () => {
  let calls = 0;
  const env = { STAGING: { async fetch() { calls++; return new Response(null, { status: 500 }); } } };
  for (const req of [new Request(url), new Request(url + "/", options), new Request(url + "?x", options),
    new Request(url.replace(path,"/admin"), options), new Request(url.replace("sandbox","other"), options),
    new Request(url, {...options, headers:{}}), new Request(url, {...options, headers:{...headers,"Content-Length":"16385"}}),
    new Request(url, {...options, headers:{...headers,"Content-Type":"text/plain"}})]) {
    assert.equal((await worker.fetch(req, env)).status >= 400, true);
  }
  assert.equal(calls, 0);
});
test("fixed target, raw body, no browser credentials, no redirects or response leaks", async () => {
  for (const [upstream,expected] of [[200,200],[400,400],[401,401],[302,502],[503,503]]) {
    let forwarded;
    const res = await worker.fetch(new Request(url, options), {STAGING:{async fetch(/** @type {string} */ dest, /** @type {RequestInit} */ init) {
      forwarded = {dest, ...init, body: await new Response(init.body).text()};
      return new Response("internal", {status:upstream, headers:{"Set-Cookie":"private=1"}});
    }}});
    assert.deepEqual(forwarded, {dest:"https://learner-auth-staging.certpath.workers.dev"+path,
      method:"POST", redirect:"manual", body, headers:{"Content-Type":"application/json","Stripe-Signature":headers["Stripe-Signature"]}});
    assert.equal(res.status,expected);
    assert.equal(await res.text(),"");
    assert.equal(res.headers.has("Set-Cookie"),false);
  }
});
