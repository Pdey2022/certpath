import { describe, expect, it } from "vitest";
import { adminTesterGate, isAdminSurfacePath } from "../src/security/admin-gate.ts";

function request(path: string, clientIp?: string): Request {
  const headers = new Headers();
  if (clientIp) headers.set("cf-connecting-ip", clientIp);
  return new Request(`https://localhost${path}`, { headers });
}

describe("admin tester gate", () => {
  it("covers every admin page and admin API path only", () => {
    for (const path of [
      "/admin",
      "/admin/",
      "/admin/question-editor",
      "/admin/sign-in",
      "/api/admin",
      "/api/admin/auth/sign-in",
      "/api/admin/content/certifications",
      "/api/admin/csrf",
      "/api/admin/capabilities",
      "/api/admin/learners/lookup",
      `/api/admin/learners/${crypto.randomUUID()}/contact-reveal`,
      `/api/admin/learners/${crypto.randomUUID()}/support-history`,
    ]) {
      expect(isAdminSurfacePath(path)).toBe(true);
    }
    for (const path of [
      "/",
      "/exams",
      "/api/health",
      "/api/practice/dashboard",
      "/administrator",
      "/api/administrator",
      "/app/home",
    ]) {
      expect(isAdminSurfacePath(path)).toBe(false);
    }
  });

  it("closes the admin surface when no allowlist is configured", () => {
    const rejected = adminTesterGate(request("/admin", "203.0.113.10"), {});
    expect(rejected?.status).toBe(503);
    expect(
      adminTesterGate(request("/admin", "203.0.113.10"), {
        ADMIN_TESTER_IPS: " , ",
      })?.status,
    ).toBe(503);
  });

  it("allows only listed client addresses", () => {
    const bindings = { ADMIN_TESTER_IPS: "203.0.113.10, 203.0.113.11" };
    expect(adminTesterGate(request("/admin", "203.0.113.11"), bindings)).toBeNull();
    expect(adminTesterGate(request("/admin", "198.51.100.5"), bindings)?.status).toBe(
      403,
    );
    expect(adminTesterGate(request("/admin"), bindings)?.status).toBe(403);
  });

  it("lets a loopback request through only with the explicit local opt-in", () => {
    const allowlisted = { ADMIN_TESTER_IPS: "203.0.113.10" };
    expect(adminTesterGate(request("/admin"), allowlisted)?.status).toBe(403);
    expect(
      adminTesterGate(request("/admin"), {
        ...allowlisted,
        ADMIN_TESTER_LOCAL: "true",
      }),
    ).toBeNull();
    expect(
      adminTesterGate(
        new Request("https://admin.example/admin"),
        { ...allowlisted, ADMIN_TESTER_LOCAL: "true" },
      )?.status,
    ).toBe(403);
  });

  it("marks rejections private and non-indexable", () => {
    const rejected = adminTesterGate(request("/admin", "198.51.100.5"), {
      ADMIN_TESTER_IPS: "203.0.113.10",
    });
    expect(rejected?.headers.get("cache-control")).toBe("no-store");
    expect(rejected?.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });
});

import { sandboxOrigin, stagingTesterGate } from "../src/security/staging-gate.ts";

describe("Access-protected staff staging", () => {
  const env = {
    PUBLIC_SITE_ORIGIN: sandboxOrigin,
    STAGING_LEARNER_AUTH_ENABLED: "true",
    STAGING_ADMIN_ACCESS: "true",
    verifiedPilotAccess: true,
  };
  for (const gate of [stagingTesterGate, adminTesterGate]) {
    it(`${gate.name} requires verified Access and an approved staff IP`, () => {
      for (const path of ["/admin", "/admin.data", "/admin/sign-in", "/admin/mfa/enrol", "/api/admin/auth/sign-in", "/api/admin/commerce"]) {
        const req = new Request(sandboxOrigin + path, {
          method: path.endsWith("auth/sign-in") ? "POST" : "GET",
          headers: { "cf-connecting-ip": "192.0.2.5", "Cf-Access-Jwt-Assertion": "unverified" },
        });
        const allowed = { ...env, ADMIN_TESTER_IPS: "192.0.2.5" };
        expect(gate(req, allowed)).toBeNull();
        expect(gate(req, env)?.status).toBe(503);
        expect(gate(req, { ...allowed, ADMIN_TESTER_IPS: "192.0.2.6",
          STAGING_TESTER_IPS: "192.0.2.5" })?.status).toBe(403);
        const missing = new Request(req.url, { headers: { "X-Forwarded-For": "192.0.2.5" } });
        expect(gate(missing, allowed)?.status).toBe(403);
        const dedicated = { ...allowed, STAGING_STAFF_ACCESS_AUD: "a".repeat(64) };
        expect(gate(req, dedicated)?.status).toBe(403);
        const verified = { ...dedicated, verifiedStaffAccess: true };
        expect(gate(missing, verified)).toBeNull();
        expect(gate(req, { ...verified, verifiedPilotAccess: false })?.status).toBe(403);
        for (const verifiedPilotAccess of [false, undefined]) {
          expect(gate(req, { ...env, verifiedPilotAccess,
            STAGING_TESTER_IPS: "192.0.2.5", ADMIN_TESTER_IPS: "192.0.2.5",
          })?.status).toBe(403);
        }
        expect(gate(req, { ...allowed, STAGING_ADMIN_ACCESS: "false" })?.status).toBe(403);
      }
    });

    it(`${gate.name} keeps other hosts and unrelated routes closed`, () => {
      for (const url of ["https://other.example/admin", sandboxOrigin + "/admin-extra",
        sandboxOrigin + "/api/adminish", sandboxOrigin + "/api/health"]) {
        expect(gate(new Request(url), env)?.status).toBe(503);
      }
    });
  }
});
