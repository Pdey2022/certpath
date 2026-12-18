import type {
  SecurityQuery,
  StaffAuditPage,
  StaffReview,
} from "@certpath/contracts";
import type { SecurityDatabase } from "./security/database.ts";
import type { StaffRequester } from "./security/staff-request.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";
import { globalAdminGuard } from "./security/capabilities.ts";
import { maskEmail } from "./security/learner-access.ts";
import { sha256Hex } from "./security/totp.ts";

export async function recordStaffFailure(
  db: SecurityDatabase,
  now: number,
  user: string | null,
  kind: "password" | "mfa" | "recovery",
) {
  await db
    .prepare(
      `INSERT INTO audit_events(operation_id,actor_ref,action,subject_type,subject_id,reason,occurred_at)
 VALUES (?,'staff-auth',?,'staff',?,'security',?)`,
    )
    .bind(
      crypto.randomUUID(),
      "staff_" + kind + "_failed",
      user ?? "unknown",
      now,
    )
    .run();
}
const failure =
  "action IN ('staff_password_failed','staff_mfa_failed','staff_recovery_failed')";
const sessionKey = (digest: string) =>
  sha256Hex("staff-session-review:" + digest);
export async function staffSecurity(
  db: SecurityDatabase,
  actor: StaffRequester,
  policy: StaffMfaPolicy,
  now: number,
  q: SecurityQuery,
) {
  if (actor.role !== "global_admin") return null;
  const g = globalAdminGuard(actor.tokenDigest, now, policy);
  const reader = db.withSession("first-primary");
  if (q.action === "end") {
    if (q.target === actor.userId) return null;
    const open = await reader
      .prepare(
        `SELECT token_digest FROM app_sessions WHERE user_id=? AND revoked_at IS NULL AND expires_at>? AND ${g.sql}`,
      )
      .bind(q.target, now, ...g.values)
      .all<{ token_digest: string }>();
    for (const { token_digest } of open.results) {
      if ((await sessionKey(token_digest)) !== q.session) continue;
      const result = await db
        .prepare(
          `UPDATE app_sessions SET revoked_at=?,revoked_by_user_id=?,revocation_operation_id=? WHERE user_id=? AND token_digest=? AND revoked_at IS NULL AND expires_at>? AND EXISTS(SELECT 1 FROM staff_roles WHERE user_id=?) AND ${g.sql} RETURNING user_id`,
        )
        .bind(
          now,
          actor.userId,
          "staff-end:" + crypto.randomUUID(),
          q.target,
          token_digest,
          now,
          q.target,
          ...g.values,
        )
        .first<{ user_id: string }>();
      return result?.user_id === q.target ? { ended: true } : null;
    }
    return null;
  }
  if (q.action === "audit") {
    // Exclude free text, session identifiers and non-staff subjects.
    const events = await reader
      .prepare(
        `WITH history AS (
 SELECT e.rowid seq,e.occurred_at at,e.action,COALESCE(a.user_id,'System') actor,
 COALESCE(t.user_id,CASE WHEN e.subject_id='unknown' THEN 'Unknown account' ELSE '—' END) target
 FROM audit_events e LEFT JOIN staff_roles a ON a.user_id=e.actor_user_id LEFT JOIN staff_roles t ON t.user_id=e.subject_id
 WHERE (a.user_id IS NOT NULL OR t.user_id IS NOT NULL OR e.subject_type='staff') AND e.rowid<? AND (?=0 OR (${failure} AND occurred_at>=?)))
 SELECT * FROM history WHERE ${g.sql} AND instr(lower(replace(action,'_',' ')||' '||actor||' '||target),lower(replace(?,'_',' ')))>0 ORDER BY seq DESC LIMIT 31`,
      )
      .bind(
        q.before ?? Number.MAX_SAFE_INTEGER,
        +q.failures,
        now - 86400000,
        ...g.values,
        q.search,
      )
      .all<StaffAuditPage["events"][number]>();
    return {
      events: events.results.slice(0, 30),
      more: events.results.length > 30,
    };
  }
  const cutoff = now - 86400000;
  const [logged, people, live, counts] = await db.batch([
    db
      .prepare(
        `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 SELECT ?,?,?,'staff','directory','security',? WHERE ${g.sql}`,
      )
      .bind(
        crypto.randomUUID(),
        actor.userId,
        q.action === "export"
          ? "staff_export_requested"
          : "staff_security_viewed",
        now,
        ...g.values,
      ),
    db
      .prepare(
        `WITH failed AS (SELECT subject_id,count(*) n FROM audit_events WHERE ${failure} AND occurred_at>=? GROUP BY subject_id)
 SELECT s.user_id id,c.email,s.role,u.created_at joined,
 CASE WHEN u.status='disabled' THEN 'Disabled' WHEN s.active=0 THEN 'Suspended' ELSE 'Active' END state,
 CASE WHEN t.confirmed_at IS NOT NULL THEN 'Enrolled' WHEN t.credential_id IS NOT NULL THEN 'Pending' ELSE 'Not enrolled' END mfa,
 (SELECT max(created_at) FROM app_sessions WHERE user_id=s.user_id) last,
 coalesce(f.n,0) failed,
 (SELECT json_group_array(certification_id) FROM manager_certification_assignments WHERE active=1 AND manager_user_id=s.user_id) exams
 FROM staff_roles s JOIN users u ON u.id=s.user_id LEFT JOIN staff_password_credentials c ON c.user_id=s.user_id
 LEFT JOIN staff_totp_credentials t ON t.user_id=s.user_id AND t.revoked_at IS NULL
 LEFT JOIN failed f ON f.subject_id=s.user_id WHERE ${g.sql} ORDER BY failed DESC,last,s.user_id`,
      )
      .bind(cutoff, ...g.values),
    db
      .prepare(
        `SELECT user_id user,token_digest,created_at started,expires_at expires,mfa_method method,mfa_verified_at checked FROM app_sessions WHERE revoked_at IS NULL AND expires_at>? AND user_id IN(SELECT user_id FROM staff_roles) AND ${g.sql} ORDER BY created_at DESC`,
      )
      .bind(now, ...g.values),
    db
      .prepare(
        `SELECT count(*) n FROM audit_events WHERE ${failure} AND occurred_at>=? AND ${g.sql}`,
      )
      .bind(cutoff, ...g.values),
  ]);
  if (!logged?.meta.changes) return null;
  const members = people!.results as (Omit<
    StaffReview["members"][number],
    "exams"
  > & { exams: string })[];
  const sessions = live!.results as {
    user: string;
    token_digest: string;
    started: number;
    expires: number;
    method: StaffMfaPolicy["allowedMethods"][number] | null;
    checked: number | null;
  }[];
  return {
    at: now,
    build: policy.allowedMethods.includes("cloudflare-access"),
    failed: (counts!.results![0] as { n: number }).n,
    members: members.map((m) => ({
      ...m,
      email: m.email ? maskEmail(m.email) : "Staff account",
      exams: JSON.parse(m.exams),
    })),
    sessions: await Promise.all(
      sessions.map(
        async ({ user, token_digest, started, expires, method, checked }) => ({
          user,
          started,
          expires,
          key: await sessionKey(token_digest),
          self: user === actor.userId,
          method: method ?? "Pending",
          verified:
            !!method &&
            policy.allowedMethods.includes(method) &&
            checked !== null &&
            checked <= now &&
            checked >= now - policy.maxAgeMs,
        }),
      ),
    ),
  } satisfies StaffReview;
}
