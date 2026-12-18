import { staffAccessSchema, type StaffAccessChange } from "@certpath/contracts";
import { globalAdminGuard } from "./security/capabilities.ts";
import type { SecurityDatabase } from "./security/database.ts";
import type { StaffRequester } from "./security/staff-request.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";

// Both role and assignment triggers append events, including changes made outside the directory.
export const accessRevision = `(SELECT ev.operation_id FROM audit_events ev WHERE ev.subject_id=s.user_id
 AND ev.subject_type IN ('staff_role','manager_assignment') ORDER BY ev.rowid DESC LIMIT 1)`;

export async function changeStaffAccess(
  db: SecurityDatabase,
  actor: StaffRequester,
  policy: StaffMfaPolicy,
  now: number,
  input: StaffAccessChange,
) {
  if (
    !staffAccessSchema.safeParse(input).success ||
    actor.userId === input.target ||
    actor.role !== "global_admin"
  )
    return false;
  const { target, previousRole, role, reason, revision, exams } = input;
  const guard = globalAdminGuard(actor.tokenDigest, now, policy);
  const selected = JSON.stringify(exams),
    op = "access:" + crypto.randomUUID();
  // A unique audit marker gates every write in the same D1 transaction. A failed
  // comparison writes nothing and an exception rolls back the entire batch.
  const allowed = "EXISTS(SELECT 1 FROM audit_events WHERE operation_id=?)";
  const statements = [
    db
      .prepare(
        `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 SELECT ?,?,?,'staff',s.user_id,?,? FROM staff_roles s JOIN users u ON u.id=s.user_id
 WHERE s.user_id=? AND s.active=1 AND u.status='active' AND s.role=? AND ${accessRevision}=?
 AND ${guard.sql}
 AND EXISTS(SELECT 1 FROM app_sessions WHERE token_digest=? AND user_id=? AND user_id<>s.user_id)
 AND (s.role<>'global_admin' OR EXISTS(SELECT 1 FROM staff_roles a JOIN users au ON au.id=a.user_id WHERE a.user_id<>s.user_id AND a.active=1 AND a.role='global_admin' AND au.status='active'))
 AND (SELECT count(*) FROM certifications WHERE id IN (SELECT value FROM json_each(?)))=?
 AND (s.role<>? OR EXISTS(SELECT certification_id FROM manager_certification_assignments WHERE manager_user_id=s.user_id AND active=1 EXCEPT SELECT value FROM json_each(?))
 OR EXISTS(SELECT value FROM json_each(?) EXCEPT SELECT certification_id FROM manager_certification_assignments WHERE manager_user_id=s.user_id AND active=1))`,
      )
      .bind(
        op,
        actor.userId,
        previousRole === role
          ? "staff_scope_changed"
          : role === "manager"
            ? "staff_demoted_to_manager"
            : "staff_promoted_to_global_admin",
        reason,
        now,
        target,
        previousRole,
        revision,
        ...guard.values,
        actor.tokenDigest,
        actor.userId,
        selected,
        exams.length,
        role,
        selected,
        selected,
      ),
    db
      .prepare(
        `UPDATE manager_certification_assignments SET active=0,changed_by_user_id=?,changed_at=?,reason=?,operation_id=?||':remove:'||hex(randomblob(16))
 WHERE manager_user_id=? AND active=1 AND certification_id NOT IN (SELECT value FROM json_each(?)) AND ${allowed}`,
      )
      .bind(actor.userId, now, reason, op, target, selected, op),
  ];
  if (role !== previousRole) {
    statements.push(
      db
        .prepare(
          `UPDATE staff_roles SET role=?,changed_by_user_id=?,changed_by_ref=NULL,operation_id=?,changed_at=?,reason=? WHERE user_id=? AND ${allowed}`,
        )
        .bind(role, actor.userId, op + ":role", now, reason, target, op),
      db
        .prepare(
          `UPDATE app_sessions SET revoked_at=?,revoked_by_user_id=?,revocation_operation_id=?||':session:'||hex(randomblob(16)) WHERE user_id=? AND revoked_at IS NULL AND expires_at>? AND ${allowed}`,
        )
        .bind(now, actor.userId, op, target, now, op),
    );
  }
  if (role === "manager" && exams.length)
    statements.push(
      db
        .prepare(
          `INSERT INTO manager_certification_assignments(manager_user_id,certification_id,active,changed_by_user_id,operation_id,reason,changed_at)
 SELECT ?,value,1,?,?||':add:'||hex(randomblob(16)),?,? FROM json_each(?) WHERE ${allowed}
 ON CONFLICT(manager_user_id,certification_id) DO UPDATE SET active=1,changed_by_user_id=excluded.changed_by_user_id,operation_id=excluded.operation_id,reason=excluded.reason,changed_at=excluded.changed_at WHERE manager_certification_assignments.active=0`,
        )
        .bind(target, actor.userId, op, reason, now, selected, op),
    );
  const [saved] = await db.batch(statements);
  return saved?.meta.changes === 1;
}
