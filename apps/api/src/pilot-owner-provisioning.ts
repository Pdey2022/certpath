// Operator-only primitive. Never register this function on a learner route.
// The operator must verify the target and authenticated owner before calling.
// Return credentials once to the owner over a private channel. Never log them.
import type { SecurityDatabase } from "./security/database.ts";
import { hashLearnerPassword } from "./security/password-hashing.ts";
import { createEnrolmentTicket, enrolmentTicketLifetimeMs, sha256Hex } from "./security/totp.ts";

export async function provisionFirstPilotOwner(db:SecurityDatabase, verifiedEmail:string, now:number) {
  const email=verifiedEmail.trim().toLowerCase();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+[.][^\s@,;<>]+$/.test(email) ||
      !Number.isSafeInteger(now) || now<=0) throw Error("Invalid owner inputs");
  const id=crypto.randomUUID();
  const op=crypto.randomUUID();
  const password=createEnrolmentTicket();
  const ticket=createEnrolmentTicket();
  const hash=await hashLearnerPassword(password);
  const digest=await sha256Hex(ticket);
  // D1 batch is atomic. Only the first insert can create this fresh identity.
  // No existing learner ID is selected or promoted.
  const [created]=await db.batch([
    db.prepare(`INSERT INTO users(id,status,created_at,updated_at)
      SELECT ?,'active',?,? WHERE NOT EXISTS(SELECT 1 FROM staff_roles)
      AND NOT EXISTS(SELECT 1 FROM staff_password_credentials)`).bind(id,now,now),
    db.prepare(`INSERT INTO staff_roles(user_id,role,active,changed_by_user_id,changed_by_ref,operation_id,reason,changed_at)
      SELECT id,'global_admin',1,NULL,'owner-provisioning-script',?,'First pilot owner',? FROM users WHERE id=?`).bind(op+":role",now,id),
    db.prepare(`INSERT INTO staff_password_credentials(user_id,email,email_normalized,password_hash,created_at,updated_at)
      SELECT user_id,?,?,?,?,? FROM staff_roles WHERE user_id=? AND operation_id=?`).bind(email,email,hash,now,now,id,op+":role"),
    db.prepare(`INSERT INTO staff_mfa_enrolment_tickets(ticket_digest,user_id,created_by_user_id,created_by_ref,created_at,expires_at)
      SELECT ?,user_id,NULL,'owner-provisioning-script',?,? FROM staff_roles WHERE user_id=? AND operation_id=?`).bind(digest,now,now+enrolmentTicketLifetimeMs,id,op+":role"),
    db.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,actor_ref,action,subject_type,subject_id,reason,occurred_at)
      SELECT ?,NULL,'owner-provisioning-script','staff_provisioned','user',user_id,'First pilot owner',? FROM staff_roles WHERE user_id=? AND operation_id=?`).bind(op+":audit",now,id,op+":role"),
  ]);
  if (created?.meta.changes!==1) throw Error("Staff already provisioned");
  return {id,password,ticket};
}
