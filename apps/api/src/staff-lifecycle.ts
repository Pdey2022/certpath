import type { Lifecycle } from "@certpath/contracts";
import { accessRevision } from "./staff-access.ts";
import { globalAdminGuard } from "./security/capabilities.ts";
import type { SecurityDatabase } from "./security/database.ts";
import type { StaffRequester } from "./security/staff-request.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";
import { createEnrolmentTicket, sha256Hex } from "./security/totp.ts";
import { maskEmail } from "./security/learner-access.ts";
import { hashLearnerPassword } from "./security/password-hashing.ts";

const activeAdmin =
  "s.active=1 AND s.role='global_admin' AND EXISTS(SELECT 1 FROM users WHERE id=s.user_id AND status='active')";
const issuerValid = `EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=issuer AND ${activeAdmin} AND ${accessRevision}=issuer_revision)`;
const targetValid = `EXISTS(SELECT 1 FROM staff_roles s JOIN users u ON u.id=s.user_id JOIN staff_password_credentials c ON c.user_id=u.id WHERE s.user_id=target AND c.email_normalized=staff_requests.email AND s.active=1 AND u.status='active' AND ${accessRevision}=target_revision)`;
const unregistered = (email: string) =>
  [
    "staff_password_credentials",
    "learner_password_credentials",
    "learner_email_sign_in_invites",
  ]
    .map(
      (table) =>
        `NOT EXISTS(SELECT 1 FROM ${table} x WHERE x.email_normalized=${email})`,
    )
    .join(" AND ");
const marker = "EXISTS(SELECT 1 FROM audit_events WHERE operation_id=?)";
function logout(
  db: SecurityDatabase,
  now: number,
  op: string,
  target: string,
  actor: string,
) {
  return db
    .prepare(
      `UPDATE app_sessions SET revoked_at=?,revoked_by_user_id=?,revocation_operation_id=?||hex(randomblob(16)) WHERE user_id=? AND revoked_at IS NULL AND expires_at>? AND ${marker}`,
    )
    .bind(now, actor, op, target, now, op);
}
export async function lifecycle(
  db: SecurityDatabase,
  actor: StaffRequester,
  policy: StaffMfaPolicy,
  now: number,
  x: Lifecycle,
) {
  if (actor.role !== "global_admin") return null;
  const g = globalAdminGuard(actor.tokenDigest, now, policy),
    op = crypto.randomUUID(),
    who = actor.userId;
  const read = db.withSession("first-primary");
  if (x.action === "activity") {
    const rows = await read
      .prepare(
        `SELECT action,occurred_at at,CASE WHEN actor_user_id=? THEN 'By staff member' ELSE 'On account' END direction FROM audit_events WHERE (actor_user_id=? OR subject_id=?) AND ${g.sql} ORDER BY occurred_at DESC,rowid DESC LIMIT 50`,
      )
      .bind(x.target, x.target, x.target, ...g.values)
      .all();
    return { rows: rows.results };
  }
  if (x.action === "pending") {
    const rows = await read
      .prepare(
        `SELECT id,email,role,purpose,expires,exams FROM staff_requests WHERE closed IS NULL AND ${g.sql} ORDER BY created DESC`,
      )
      .bind(...g.values)
      .all<{ email: string; exams: string }>();
    return {
      rows: rows.results.map((r) => ({
        ...r,
        email: maskEmail(r.email),
        exams: JSON.parse(r.exams),
      })),
    };
  }
  const audit =
    "INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)";
  if ("target" in x && x.target === who) return null;
  if (x.action === "suspend" || x.action === "reactivate") {
    const suspend = x.action === "suspend";
    const [changed] = await db.batch([
      db
        .prepare(
          `${audit} SELECT ?,?,?,'staff',s.user_id,'staffing',? FROM staff_roles s JOIN users u ON u.id=s.user_id WHERE s.user_id=? AND s.active=? AND u.status='active' AND ${accessRevision}=? AND ${g.sql}
 AND EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=? AND ${activeAdmin})`,
        )
        .bind(
          op,
          who,
          suspend ? "staff_suspended" : "staff_reactivated",
          now,
          x.target,
          +suspend,
          x.revision,
          ...g.values,
          who,
        ),
      db
        .prepare(
          `UPDATE staff_roles SET active=?,changed_by_user_id=?,changed_by_ref=NULL,changed_at=?,operation_id=?,reason='staffing' WHERE user_id=? AND ${marker}`,
        )
        .bind(+!suspend, who, now, op + ":role", x.target, op),
      logout(db, now, op, x.target, who),
      db
        .prepare(
          `UPDATE staff_requests SET closed=id WHERE closed IS NULL AND (target=? OR issuer=?) AND ${marker}`,
        )
        .bind(x.target, x.target, op),
      db
        .prepare(
          `UPDATE staff_mfa_enrolment_tickets SET revoked_at=? WHERE user_id=? AND consumed_at IS NULL AND revoked_at IS NULL AND ${marker}`,
        )
        .bind(now, x.target, op),
    ]);
    return changed?.meta.changes ? { ok: true } : null;
  }
  const token = createEnrolmentTicket(),
    digest = await sha256Hex(token),
    id = crypto.randomUUID();
  const expires = now + 86400000,
    short = now + 1800000;
  if (x.action === "revoke" || x.action === "replace") {
    const revoke = x.action === "revoke";
    const [changed, result] = await db.batch([
      db
        .prepare(
          `${audit} SELECT ?,?,?,'staff',target,'security',? FROM staff_requests WHERE id=? AND closed IS NULL AND ${g.sql} AND (? OR (target<>? AND ${issuerValid} AND (purpose='invite' OR ${targetValid})))`,
        )
        .bind(
          op,
          who,
          revoke ? "staff_link_revoked" : "staff_link_replaced",
          now,
          x.id,
          ...g.values,
          +revoke,
          who,
        ),
      revoke
        ? db
            .prepare(
              `UPDATE staff_requests SET closed=? WHERE id=? AND ${marker}`,
            )
            .bind(op, x.id, op)
        : db
            .prepare(
              `UPDATE staff_requests SET id=?,digest=?,created=?,expires=CASE WHEN purpose='invite' THEN ? ELSE ? END WHERE id=? AND ${marker} RETURNING expires`,
            )
            .bind(id, digest, now, expires, short, x.id, op),
    ]);
    return !changed?.meta.changes
      ? null
      : revoke
        ? { ok: true }
        : {
            token,
            expires: (result?.results?.[0] as { expires: number }).expires,
          };
  }
  const insert =
    "INSERT INTO staff_requests(id,email,purpose,role,exams,target,issuer,issuer_revision,target_revision,digest,created,expires)";
  const revision = `(SELECT ${accessRevision} FROM staff_roles s WHERE s.user_id=?)`;
  let issue;
  if (x.action === "invite") {
    const exams = JSON.stringify(x.exams);
    if (x.role === "global_admin" && x.exams.length) return null;
    issue = db
      .prepare(
        `${insert} SELECT ?,?,'invite',?,?,?,?,${revision},NULL,?,?,? WHERE ${g.sql} AND ${unregistered("?")} AND (SELECT count(*) FROM certifications WHERE id IN (SELECT value FROM json_each(?)))=? ON CONFLICT DO NOTHING`,
      )
      .bind(
        id,
        x.email,
        x.role,
        exams,
        crypto.randomUUID(),
        who,
        who,
        digest,
        now,
        expires,
        ...g.values,
        x.email,
        x.email,
        x.email,
        exams,
        x.exams.length,
      );
  } else if (x.action === "reset") {
    issue = db
      .prepare(
        `${insert} SELECT ?,c.email_normalized,'reset',s.role,'[]',s.user_id,?,${revision},${accessRevision},?,?,? FROM staff_roles s JOIN staff_password_credentials c ON c.user_id=s.user_id JOIN users u ON u.id=s.user_id WHERE s.user_id=? AND s.active=1 AND u.status='active' AND ${accessRevision}=? AND ${g.sql} ON CONFLICT DO NOTHING`,
      )
      .bind(
        id,
        who,
        who,
        digest,
        now,
        short,
        x.target,
        x.revision,
        ...g.values,
      );
  } else return null;
  const [made] = await db.batch([
    issue,
    db
      .prepare(
        `${audit} SELECT ?,?,?,'staff',target,'security',? FROM staff_requests WHERE id=?`,
      )
      .bind(
        op,
        who,
        x.action === "invite" ? "staff_invited" : "staff_password_requested",
        now,
        id,
      ),
  ]);
  return made?.meta.changes
    ? { token, expires: x.action === "invite" ? expires : short }
    : null;
}
export async function redeemStaff(
  db: SecurityDatabase,
  now: number,
  input: { email: string; token: string; password: string },
) {
  const digest = await sha256Hex(input.token),
    op = crypto.randomUUID();
  const valid = `digest=? AND email=? AND closed IS NULL AND expires>? AND ${issuerValid} AND ((purpose='invite' AND ${unregistered("staff_requests.email")}) OR (purpose='reset' AND ${targetValid}))`;
  const row = await db
    .withSession("first-primary")
    .prepare(`SELECT target,issuer,purpose FROM staff_requests WHERE ${valid}`)
    .bind(digest, input.email, now)
    .first<{ target: string; issuer: string; purpose: string }>();
  if (!row) return false;
  const hash = await hashLearnerPassword(input.password);
  const source = " FROM staff_requests WHERE closed=?";
  const statements = [
    db
      .prepare(`UPDATE staff_requests SET closed=? WHERE ${valid}`)
      .bind(op, digest, input.email, now),
    db
      .prepare(
        "INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at) SELECT ?,issuer,?,'staff',target,'security',?" +
          source,
      )
      .bind(
        op,
        row.purpose === "invite"
          ? "staff_invite_accepted"
          : "staff_password_changed",
        now,
        op,
      ),
  ];
  if (row.purpose === "invite")
    statements.push(
      db
        .prepare(
          "INSERT INTO users(id,status,created_at,updated_at) SELECT target,'active',?,?" +
            source,
        )
        .bind(now, now, op),
      db
        .prepare(
          "INSERT INTO staff_roles(user_id,role,active,changed_by_user_id,operation_id,reason,changed_at) SELECT target,role,1,issuer,?,'staffing',?" +
            source,
        )
        .bind(op + ":role", now, op),
      db
        .prepare(
          "INSERT INTO staff_password_credentials(user_id,email,email_normalized,password_hash,created_at,updated_at) SELECT target,email,email,?,?,?" +
            source,
        )
        .bind(hash, now, now, op),
      db
        .prepare(
          "INSERT INTO manager_certification_assignments(manager_user_id,certification_id,active,changed_by_user_id,operation_id,reason,changed_at) SELECT target,value,1,issuer,?||hex(randomblob(16)),'staffing',? FROM staff_requests,json_each(exams) WHERE closed=?",
        )
        .bind(op, now, op),
    );
  else
    statements.push(
      db
        .prepare(
          `UPDATE staff_password_credentials SET password_hash=?,updated_at=? WHERE user_id=? AND ${marker}`,
        )
        .bind(hash, now, row.target, op),
      logout(db, now, op, row.target, row.issuer),
    );
  const [changed] = await db.batch(statements);
  return changed?.meta.changes === 1;
}
