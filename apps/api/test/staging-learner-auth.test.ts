import { env } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import { activeStudentPage, stagingTesterGate, createApi } from "../src/index.ts";
import {
  stagingLearnerAuthOrigin,
  stagingPasswordIssuer,
} from "../src/local-learner-auth.ts";
import type { SecurityDatabase } from "../src/security/database.ts";
import {
  createLambdaPasswordVerifier,
} from "../src/security/lambda-password-verifier.ts";
import { hashLearnerPassword } from "../src/security/password-hashing.ts";
import { grantTestLearnerAccess } from "./factories.ts";
import {adminSales,publishSales} from "../src/commerce/sales.ts";
import { createContentScope,contentOperation,contentMfaPolicy } from "./content-fixtures.ts";

const database: SecurityDatabase = env.DB;
const testerIp = "198.51.100.57";
const functionUrl = "https://staging-test.lambda-url.eu-north-1.on.aws/";

describe("staging learner authentication", () => {
  it("gates early, signs in one synthetic learner, limits attempts, and revokes logout", async () => {
    const now = Date.now();
    const address = `staging-${crypto.randomUUID()}@example.test`;
    const password = `synthetic-${crypto.randomUUID()}-password`;
    const passwordHash = await hashLearnerPassword(password);
    const userId = crypto.randomUUID();
    const subject = crypto.randomUUID();
    await database
      .prepare(
        "INSERT INTO users (id, status, created_at, updated_at) VALUES (?, 'active', ?, ?)",
      )
      .bind(userId, now, now)
      .run();
    await database
      .prepare(
        `INSERT INTO auth_identities (issuer, subject, user_id, created_at)
         VALUES (?, ?, ?, ?)`,
      )
      .bind(stagingPasswordIssuer, subject, userId, now)
      .run();
    await database
      .prepare(
        `INSERT INTO learner_password_credentials (
           user_id, email, email_normalized, subject, password_hash,
           email_verified_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(userId, address, address, subject, passwordHash, now, now, now)
      .run();

    const scope = await createContentScope(database);
    await grantTestLearnerAccess(database, userId, scope.certificationId);

    const verifier = vi.fn(
      async (submittedPassword: string, encodedHash: string) =>
        submittedPassword === password && encodedHash === passwordHash,
    );
    const application = createApi(fetch, () => now, verifier);
    const bindings = {
      DB: database,
      PUBLIC_SITE_ORIGIN: stagingLearnerAuthOrigin,
      CSRF_HMAC_SECRET: "staging-test-csrf-secret-with-enough-entropy",
      STAGING_LEARNER_AUTH_ENABLED: "true",
      STAGING_TESTER_IPS: testerIp,
      STAGING_AUTH_RATE_LIMIT_HMAC_SECRET:
        "staging-test-rate-limit-secret-with-enough-entropy",
      STAGING_LEARNER_EMAIL: address,
      AWS_ACCESS_KEY_ID: "AKIAFIXTUREACCESS00",
      AWS_REGION: "eu-north-1",
      AWS_SECRET_ACCESS_KEY: "fixture-secret-access-key-not-real",
      AWS_SESSION_TOKEN: "fixture-session-token-not-real",
      LAMBDA_FUNCTION_URL: functionUrl,
    };

    async function request(
      path: string,
      options: {
        body?: unknown;
        headers?: Record<string, string>;
        method?: string;
      } = {},
    ) {
      const headers = new Headers(options.headers);
      headers.set("CF-Connecting-IP", testerIp);
      if (options.body !== undefined) {
        headers.set("Content-Type", "application/json");
      }
      return application.fetch(
        new Request(`${stagingLearnerAuthOrigin}/api${path}`, {
          body:
            options.body === undefined
              ? undefined
              : JSON.stringify(options.body),
          headers,
          method: options.method ?? "GET",
        }),
        bindings,
      );
    }

    const unauthorized = await application.fetch(
      new Request(`${stagingLearnerAuthOrigin}/api/auth/staging/preflight`, {
        headers: { "CF-Connecting-IP": "198.51.100.58" },
      }),
      bindings,
    );
    expect(unauthorized.status).toBe(403);
    expect(verifier.mock.calls.length).toBe(0);

    const invalidOrigin = await request("/auth/staging/sign-in", {
      body: { email: address, password },
      headers: { Origin: "https://untrusted.example" },
      method: "POST",
    });
    expect(invalidOrigin.status).toBe(403);
    expect(verifier.mock.calls.length).toBe(0);

    const missingCsrf = await request("/auth/staging/sign-in", {
      body: { email: address, password },
      headers: { Origin: stagingLearnerAuthOrigin },
      method: "POST",
    });
    expect(missingCsrf.status).toBe(400);
    expect(verifier.mock.calls.length).toBe(0);

    const csrfResponse = await request("/auth/staging/csrf", {
      headers: { Origin: stagingLearnerAuthOrigin },
    });
    expect(csrfResponse.status).toBe(200);
    const csrf = (await csrfResponse.json()) as { csrfToken: string };
    const csrfCookie = csrfResponse.headers
      .get("set-cookie")
      ?.match(/__Host-certpath_signin_csrf=([A-Za-z0-9_-]{43})/)?.[0];
    expect(Boolean(csrfCookie)).toBe(true);

    const signInHeaders = {
      Cookie: csrfCookie!,
      Origin: stagingLearnerAuthOrigin,
      "X-CSRF-Token": csrf.csrfToken,
    };
    const signedIn = await request("/auth/staging/sign-in", {
      body: { email: address, password },
      headers: signInHeaders,
      method: "POST",
    });
    expect(signedIn.status).toBe(200);
    expect(verifier.mock.calls.length).toBe(1);
    const sessionCookie = signedIn.headers
      .get("set-cookie")
      ?.match(/__Host-certpath_session=([A-Za-z0-9_-]{43})/)?.[0];
    expect(Boolean(sessionCookie)).toBe(true);
    expect(
      signedIn.headers.get("set-cookie")?.includes("Secure") ?? false,
    ).toBe(true);

    const dashboard = await request("/practice/dashboard", {
      headers: { Cookie: sessionCookie! },
    });
    expect(dashboard.status).toBe(200);
    expect(await dashboard.json()).toMatchObject({
      groups: [
        {
          certificationId: scope.certificationId,
          examVersionId: scope.examVersionId,
        },
      ],
    });

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const wrongPassword = await request("/auth/staging/sign-in", {
        body: { email: address, password: `${password}-wrong` },
        headers: signInHeaders,
        method: "POST",
      });
      expect(wrongPassword.status).toBe(401);
    }
    expect(verifier.mock.calls.length).toBe(5);

    const rateLimited = await request("/auth/staging/sign-in", {
      body: { email: address, password },
      headers: signInHeaders,
      method: "POST",
    });
    expect(rateLimited.status).toBe(429);
    expect(verifier.mock.calls.length).toBe(5);

    const sessionCsrfResponse = await request("/auth/session/csrf", {
      headers: { Cookie: sessionCookie! },
    });
    expect(sessionCsrfResponse.status).toBe(200);
    const sessionCsrf = (await sessionCsrfResponse.json()) as {
      csrfToken: string;
    };
    const logout = await request("/auth/session/logout", {
      headers: {
        Cookie: sessionCookie!,
        Origin: stagingLearnerAuthOrigin,
        "X-CSRF-Token": sessionCsrf.csrfToken,
      },
      method: "POST",
    });
    expect(logout.status).toBe(204);
    expect(logout.headers.get("set-cookie")).toContain(
      "__Host-certpath_session=; Path=/; Max-Age=0; HttpOnly; Secure;",
    );
    expect((await request("/practice/dashboard", {
      headers: { Cookie: sessionCookie! },
    })).status).toBe(401);
    const storedSession = await database
      .prepare(
        "SELECT revoked_at FROM app_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1",
      )
      .bind(userId)
      .first<{ revoked_at: number | null }>();
    expect(storedSession?.revoked_at).not.toBeNull();
    expect(verifier.mock.calls.length).toBe(5);
  }, 30_000);
});

describe("staging learner authentication configuration", () => {
  it("fails closed before CSRF when the Lambda verifier endpoint is missing", async () => {
    const application = createApi(fetch, () => Date.now(), async () => true);
    const bindings = {
      DB: database,
      PUBLIC_SITE_ORIGIN: stagingLearnerAuthOrigin,
      CSRF_HMAC_SECRET: "staging-test-csrf-secret-with-enough-entropy",
      STAGING_AUTH_RATE_LIMIT_HMAC_SECRET:
        "staging-test-rate-limit-secret-with-enough-entropy",
      STAGING_LEARNER_AUTH_ENABLED: "true",
      STAGING_LEARNER_EMAIL: "learner@example.test",
      STAGING_TESTER_IPS: testerIp,
      AWS_ACCESS_KEY_ID: "AKIAFIXTUREACCESS00",
      AWS_REGION: "eu-north-1",
      AWS_SECRET_ACCESS_KEY: "fixture-secret-access-key-not-real",
      AWS_SESSION_TOKEN: "fixture-session-token-not-real",
    };
    const send = (path: string) =>
      application.fetch(
        new Request(`${stagingLearnerAuthOrigin}/api${path}`, {
          headers: {
            "CF-Connecting-IP": testerIp,
            Origin: stagingLearnerAuthOrigin,
          },
        }),
        bindings,
      );

    const preflight = await send("/auth/staging/preflight");
    expect(preflight.status).toBe(200);
    expect(await preflight.json()).toEqual({
      localMailboxEnabled: false,
      signInEnabled: false,
    });

    const csrf = await send("/auth/staging/csrf");
    expect(csrf.status).toBe(503);
    expect(csrf.headers.get("set-cookie")).toBeNull();
  });
});

describe("staging Lambda password verifier", () => {
  it("uses only the explicitly supplied local Worker stub in local-test mode", async () => {
    let capturedHeaders: Headers | undefined;
    const stub = vi.fn<typeof fetch>(async (_input, init) => {
      capturedHeaders = new Headers(init?.headers);
      return Response.json({ operation: "verify", verified: true });
    });
    const outboundFetch = vi.fn<typeof fetch>(async () => {
      throw new Error("Local test must not make an outbound request");
    });
    const verifier = createLambdaPasswordVerifier(outboundFetch);
    const result = await verifier(
      "synthetic-only-password",
      "$scrypt$synthetic-encoded-hash",
      {
        AWS_ACCESS_KEY_ID: "AKIAFIXTUREACCESS00",
        AWS_REGION: "eu-north-1",
        AWS_SECRET_ACCESS_KEY: "fixture-secret-access-key-not-real",
        AWS_SESSION_TOKEN: "fixture-session-token-not-real",
        LAMBDA_FUNCTION_URL: functionUrl,
        STAGING_LOCAL_TEST: "true",
        STAGING_LAMBDA_TEST_STUB: {
          fetch: stub,
        },
      },
    );

    expect(result).toBe(true);
    expect(stub.mock.calls.length).toBe(1);
    expect(outboundFetch.mock.calls.length).toBe(0);
    expect(
      /^AWS4-HMAC-SHA256 Credential=AKIAFIXTUREACCESS00\/\d{8}\/eu-north-1\/lambda\/aws4_request,/.test(
        capturedHeaders?.get("authorization") ?? "",
      ),
    ).toBe(true);
    expect(
      capturedHeaders?.get("x-amz-security-token") ===
        "fixture-session-token-not-real",
    ).toBe(true);
  });

  it("sends one SigV4-signed Lambda request with temporary session credentials", async () => {
    const credentials = {
      AWS_ACCESS_KEY_ID: "AKIAFIXTUREACCESS00",
      AWS_REGION: "eu-north-1",
      AWS_SECRET_ACCESS_KEY: "fixture-secret-access-key-not-real",
      AWS_SESSION_TOKEN: "fixture-session-token-not-real",
      LAMBDA_FUNCTION_URL: functionUrl,
    };
    let capturedUrl: URL | undefined;
    let capturedInit: RequestInit | undefined;
    const fetcher = vi.fn(async (input: URL | RequestInfo, init?: RequestInit) => {
      capturedUrl = new URL(input instanceof Request ? input.url : String(input));
      capturedInit = init;
      return new Response(
        JSON.stringify({ operation: "verify", verified: true }),
        { status: 200 },
      );
    });
    const verifier = createLambdaPasswordVerifier(
      fetcher as unknown as typeof fetch,
      () => new Date("2026-11-13T14:00:00.000Z"),
    );
    const verified = await verifier(
      "synthetic-only-password",
      "$scrypt$synthetic-encoded-hash",
      credentials,
    );

    expect(verified).toBe(true);
    expect(fetcher.mock.calls.length).toBe(1);
    expect(capturedUrl?.href).toBe(
      "https://staging-test.lambda-url.eu-north-1.on.aws/verify",
    );
    expect(capturedInit?.method).toBe("POST");
    expect(capturedInit?.redirect).toBe("manual");
    const headers = new Headers(capturedInit?.headers);
    expect(
      headers.get("x-amz-security-token") === credentials.AWS_SESSION_TOKEN,
    ).toBe(true);
    expect(
      /^AWS4-HMAC-SHA256 Credential=AKIAFIXTUREACCESS00\/20261113\/eu-north-1\/lambda\/aws4_request,/.test(
        headers.get("authorization") ?? "",
      ),
    ).toBe(true);
    const body = JSON.parse(String(capturedInit?.body)) as {
      encodedHash?: string;
      operation?: string;
      password?: string;
    };
    expect(
      body.operation === "verify" &&
        body.password === "synthetic-only-password" &&
        body.encodedHash === "$scrypt$synthetic-encoded-hash",
    ).toBe(true);
  });
});

it("creates isolated synthetic learners and verifies generated credentials in D1 without Lambda", async () => {
  const verifier = vi.fn(async () => false);
  const app = createApi(fetch, Date.now, verifier);
  const countAccounts = async () => (await database.prepare(
    "SELECT count(*) AS n FROM auth_identities WHERE issuer=?",
  ).bind(stagingPasswordIssuer).first<{n:number}>())!.n;
  const capacity = (await countAccounts()) + 1;
  const bindings = {
    DB: database, PUBLIC_SITE_ORIGIN: stagingLearnerAuthOrigin,
    STAGING_LEARNER_AUTH_ENABLED: "true", STAGING_GENERATED_ACCOUNTS: "true", PILOT_REGISTRATION_LIMIT: String(capacity),
    STAGING_STUDENT_MOBILITY: "true", verifiedPilotAccess: false,
    STAGING_LEARNER_EMAIL: "learner@example.test", STAGING_TESTER_IPS: testerIp,
    CSRF_HMAC_SECRET: crypto.randomUUID(),
  };
  const headers = new Headers({ Origin: stagingLearnerAuthOrigin, "cf-connecting-ip": testerIp,
    "Content-Type": "application/json" });
  const call = (path: string, value?: unknown) => app.fetch(new Request(
    stagingLearnerAuthOrigin + "/api/auth/staging/" + path,
    { headers, method: value ? "POST" : "GET", body: JSON.stringify(value) }), bindings);
  const csrf = async () => {
    const res = await call("csrf");
    headers.set("Cookie", res.headers.get("set-cookie")!.split(";")[0]!);
    headers.set("X-CSRF-Token", (await res.json() as {csrfToken:string}).csrfToken);
  };
  headers.delete("cf-connecting-ip");
  expect((await call("register-pilot", {})).status).toBe(403);
  headers.set("cf-connecting-ip", testerIp);
  headers.set("Cf-Access-Authenticated-User-Email", "fake@example.test");
  expect((await call("register-pilot", {})).status).toBe(403);
  bindings.verifiedPilotAccess = true;
  expect((await call("register-pilot", {})).status).toBe(400);
  await csrf();
  bindings.STAGING_GENERATED_ACCOUNTS = "false";
  expect((await call("register-pilot", {})).status).toBe(503);
  bindings.STAGING_GENERATED_ACCOUNTS = "true";
  const created = await call("register-pilot", {email:"admin@example.test",role:"admin"});
  expect(created.status).toBe(201);
  expect(created.headers.get("cache-control")).toContain("no-store");
  const account = await created.json() as { email:string; password:string };
  expect(account.email).toMatch(/^pilot-.*@example\.test$/);
  expect(account.password).toHaveLength(43);
  await csrf();
  const full = await call("register-pilot", {});
  expect(full.status).toBe(409);
  expect(await countAccounts()).toBe(capacity);
  expect(await full.json()).toMatchObject({error:{code:"pilot_full"}});
  const row = await database.prepare("SELECT password_hash,user_id FROM learner_password_credentials WHERE email = ?")
    .bind(account.email).first<{password_hash:string;user_id:string}>();
  expect(row!.password_hash).not.toContain(account.password);
  headers.set("cf-connecting-ip", "203.0.113.13");
  bindings.STAGING_TESTER_IPS = "";
  await csrf();
  expect((await call("sign-in", {...account,password:"incorrect"})).status).toBe(401);
  const login = await call("sign-in", account);
  expect(login.status).toBe(200);
  expect(login.headers.get("set-cookie")).toContain("__Host-certpath_session=");
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  expect(await activeStudentPage(database, null)).toBe(false);
  expect(await activeStudentPage(database, cookie)).toBe(true);
  const { certificationId } = await createContentScope(database);
  const pilot = { ...bindings, STAGING_SANDBOX_EXAM: certificationId, COMMERCE_ENABLED: "true",
    PAYMENT_PROVIDER: "stripe-test", STRIPE_TEST_KEY: "rk_test_" + "x".repeat(32),
    COMMERCE_WEBHOOK_SECRET: "whsec_" + "y".repeat(32) };
  const studentHeaders = new Headers({ Origin: stagingLearnerAuthOrigin, Cookie: cookie, "Content-Type": "application/json" });
  const student = (path: string, input?: unknown) => app.fetch(new Request(stagingLearnerAuthOrigin + "/api/" + path,
    { headers: studentHeaders, method: input ? "POST" : "GET", body: JSON.stringify(input) }), pilot);
  expect((await student("commerce/offers?certificationId=" + certificationId)).status).toBe(200);
  expect((await student("commerce/offers?certificationId=" + crypto.randomUUID())).status).toBe(400);
  const csrfResult = await student("practice/csrf");
  studentHeaders.set("X-CSRF-Token", (await csrfResult.json() as {csrfToken:string}).csrfToken);
  const order = { certificationId, sku: "standard-3m", clientCheckoutKey: crypto.randomUUID() };
  expect((await student("commerce/checkouts", {...order, sku:"bundle-standard-3m-pro"})).status).toBe(400);
  expect((await student("commerce/checkouts", {...order, certificationId:crypto.randomUUID()})).status).toBe(400);
  const other=await createContentScope(database)
  const cert=other.certificationId
  const config=await adminSales(database,cert)
  const admin={actor:other.userId,token:other.tokenDigest,policy:contentMfaPolicy,now:contentOperation("sales").now}
  expect(await publishSales(database,cert,{...config,enabled:true,premium:true,premiumCents:7700,standard:config.standard.map((p,i)=>({...p,enabled:i===1,cents:9000,discount:10}))},admin)).toBe(true)
  expect(await (await student("commerce/shop")).json()).toMatchObject({items:expect.arrayContaining([expect.objectContaining({id:cert})])})
  const plans=()=>student("commerce/offers?certificationId="+cert)
  expect(await (await plans()).json()).toMatchObject({offers:[{sku:"standard-6m",amountMinor:8100},{sku:"pro-3m",amountMinor:7700,purchasable:false}]})
  const upgrade={certificationId:cert,sku:"pro-3m",clientCheckoutKey:crypto.randomUUID()}
  expect((await student("commerce/checkouts",{...order,certificationId:cert})).status).toBe(400)
  expect((await student("commerce/checkouts",upgrade)).ok).toBe(false)
  await grantTestLearnerAccess(database,row!.user_id,cert,{expiresAt:Date.now()+180*86400000})
  expect(await (await plans()).json()).toMatchObject({offers:[{sku:"standard-6m"},{sku:"pro-3m",purchasable:true}]})
  const transport = vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    const params = new URLSearchParams(String(init?.body));
    return Response.json({ id:"cs_test_sandbox", livemode:false, amount_total:5900, currency:"usd",
      client_reference_id:params.get("client_reference_id"), expires_at:Number(params.get("expires_at")),
      url:"https://checkout.stripe.com/c/pay/fixture" });
  });
  try {
    transport.mockImplementationOnce(async(_,init)=>{
      const params=new URLSearchParams(String(init?.body))
      return Response.json({id:"cs_test_premium",livemode:false,amount_total:Number(params.get("line_items[0][price_data][unit_amount]")),currency:"usd",client_reference_id:params.get("client_reference_id"),expires_at:Number(params.get("expires_at")),url:"https://checkout.stripe.com/c/pay/upgrade"})
    })
    expect(await (await student("commerce/checkouts",upgrade)).json()).toMatchObject({sku:"pro-3m",totalMinor:7700,status:"pending"})
    expect(transport).toHaveBeenCalledTimes(1);
    transport.mockClear();
    transport.mockResolvedValueOnce(new Response("sensitive provider detail", { status: 403 }));
    const denied = await student("commerce/checkouts", order);
    expect(denied.status).toBe(503);
    expect(denied.headers.get("X-Sandbox-Checkout")).toBe("permission");
    expect(await denied.text()).not.toContain("sensitive provider detail");
    expect((await student("commerce/checkouts", order)).status).toBe(200);
    const duplicate = await student("commerce/checkouts", {...order, clientCheckoutKey: crypto.randomUUID()});
    expect(duplicate.status).toBe(409);
    const {error} = await duplicate.json() as {error:{checkoutId:string}};
    const resume = await student("commerce/checkouts/" + error.checkoutId);
    expect(await resume.json()).toMatchObject({status:"pending",redirectUrl:"https://checkout.stripe.com/c/pay/fixture"});
    expect(transport).toHaveBeenCalledTimes(2);
  } finally { transport.mockRestore(); }
  const dashboard = (ip: string) => app.fetch(new Request(stagingLearnerAuthOrigin + "/api/practice/dashboard", {
    headers: { Cookie: cookie, "cf-connecting-ip": ip },
  }), bindings);
  expect((await dashboard("203.0.113.14")).status).toBe(200);
  await database.prepare("UPDATE users SET status='disabled', deactivation_operation_id=? WHERE id=?").bind(crypto.randomUUID(), row!.user_id).run();
  expect(await activeStudentPage(database, cookie)).toBe(false);
  expect((await dashboard("203.0.113.15")).status).toBe(401);
  await csrf();
  expect((await call("sign-in", account)).status).toBe(401);
  expect(verifier).not.toHaveBeenCalled();
});

it("opens only the student routes on the exact staging host", () => {
  const env = { PUBLIC_SITE_ORIGIN: stagingLearnerAuthOrigin, STAGING_LEARNER_AUTH_ENABLED: "true",
    STAGING_GENERATED_ACCOUNTS: "true", STAGING_STUDENT_MOBILITY: "true", verifiedPilotAccess: true, STAGING_TESTER_IPS: testerIp };
  const req = (path: string, method = "GET") => new Request(stagingLearnerAuthOrigin + path, { method });
  for (const r of [req("/sign-in"), req("/app/home.data?_routes=home"), req("/api/auth/staging/sign-in", "POST"),
    req("/app/adaptive/live"), req("/app/adaptive/live.data?_routes=adaptive"),
    req("/app/adaptive/live", "HEAD"), req("/api/practice/adaptive", "POST"),
    req("/api/auth/staging/register-pilot", "POST"), req("/api/practice/dashboard"), req("/api/auth/session/logout", "POST")]) {
    expect(stagingTesterGate(r, env)).toBeNull();
    expect(stagingTesterGate(r, {...env, verifiedPilotAccess:false})?.status).toBe(403);
    expect(stagingTesterGate(r, {...env, STAGING_STUDENT_MOBILITY:"false"})?.status).toBe(403);
  }
  expect(stagingTesterGate(req("/app/adaptive/live", "POST"), env)?.status).toBe(403);
  for (const path of ["/admin/sign-in","/admin.data","/api/admin/auth/sign-in","/api/admin",
    "/api/auth/local/test-inbox","/api/commerce/dev/fake-pay",
    "/api/commerce/webhooks/stripe-test","/api/health","/api/practice-extra","/app/home/admin","/app/prototype/reset","/app/exam/live/admin","/app/exams/cism/admin","/app/adaptive/live/admin","/app/adaptive/live-extra"]) {
    for (const method of ["GET","POST"]) expect(stagingTesterGate(req(path, method), env)?.status).toBe(403);
  }
  expect(stagingTesterGate(new Request("https://other.example/sign-in"), env)?.status).toBe(403);
});

it("keeps verified learner navigation available across network changes without a tester IP list", () => {
  const env = {
    PUBLIC_SITE_ORIGIN: stagingLearnerAuthOrigin,
    STAGING_LEARNER_AUTH_ENABLED: "true",
    STAGING_GENERATED_ACCOUNTS: "true",
    STAGING_STUDENT_MOBILITY: "true",
    verifiedPilotAccess: true,
  };
  const paths = [
    "/", "/_root.data", "/exams", "/sign-in", "/app", "/app/home",
    "/app/practice/live", "/app/mock/live", "/app/adaptive/live", "/app/exam/live",
    "/app/practice", "/app/practice/setup", "/app/practice/session",
    "/app/progress", "/app/account", "/app/exams", "/app/exams/cissp",
    "/app/exams/cism/mock/active", "/app/exams/cissp/pro/preview/session",
    "/api/practice/dashboard", "/api/commerce/shop", "/api/commerce/offers",
  ];
  for (const path of paths) {
    for (const ip of ["192.0.2.21", "2001:db8::1"]) {
      const headers = { "cf-connecting-ip": ip };
      const url = stagingLearnerAuthOrigin + path;
      const request = new Request(url, { headers });
      expect(stagingTesterGate(request, env), path).toBeNull();
      expect(stagingTesterGate(request, { ...env, verifiedPilotAccess: false })?.status).toBe(403);
      if (path.startsWith("/app")) {
        const data = new Request(url + ".data?_routes=learner", { headers, method: "HEAD" });
        expect(stagingTesterGate(data, env), path).toBeNull();
      }
    }
  }
  const post = new Request(stagingLearnerAuthOrigin + "/app/exam/live", { method: "POST" });
  expect(stagingTesterGate(post, env)).not.toBeNull();
});
