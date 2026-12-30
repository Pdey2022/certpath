import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import type { SecurityDatabase } from "../src/security/database.ts";
const database:SecurityDatabase=env.DB;
const clock=Date.now();

it("provisions only one separate staff owner with an unused MFA ticket",async()=>{
  const {provisionFirstPilotOwner}=await import("../src/pilot-owner-provisioning.ts");
  const {sha256Hex}=await import("../src/security/totp.ts");
  const learner=crypto.randomUUID();
  await database.prepare("INSERT INTO users(id,status,created_at,updated_at) VALUES (?,'active',?,?)")
    .bind(learner,clock,clock).run();
  expect(await database.prepare("SELECT count(*) n FROM staff_roles").first()).toEqual({n:0});
  const email="owner@example.org";
  const owner=await provisionFirstPilotOwner(database,email,clock);
  expect(owner.id).not.toBe(learner);
  expect(owner.ticket).not.toBe(owner.password);
  expect(await database.prepare(`SELECT r.role,c.email_normalized,t.expires_at
    FROM staff_roles r JOIN staff_password_credentials c ON c.user_id=r.user_id
    JOIN staff_mfa_enrolment_tickets t ON t.user_id=r.user_id
    WHERE r.user_id=? AND t.ticket_digest=? AND t.consumed_at IS NULL AND t.revoked_at IS NULL`)
    .bind(owner.id,await sha256Hex(owner.ticket)).first()).toEqual({
      role:"global_admin",email_normalized:email,expires_at:clock+86400000});
  await expect(provisionFirstPilotOwner(database,"other@example.org",clock)).rejects.toThrow("already provisioned");
  expect(await database.prepare("SELECT count(*) n FROM users").first()).toEqual({n:2});
  expect(await database.prepare("SELECT count(*) n FROM audit_events WHERE action='staff_provisioned'").first()).toEqual({n:1});
},30000);
