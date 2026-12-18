import { accessRevision } from "./staff-access.ts";
import { toolPageSchema, type ToolQuery } from "@certpath/contracts";
import type { SecurityDatabase } from "./security/database.ts";
import type { StaffRequester } from "./security/staff-request.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";
import { globalAdminGuard } from "./security/capabilities.ts";
import { maskEmail } from "./security/learner-access.ts";

// A disabled identity and a revoked staff role both have no effective exam access.
const directory = `WITH exams AS (
 SELECT c.id,c.slug,COALESCE((SELECT title FROM exam_profile_revisions WHERE certification_id=c.id AND scope_key='' ORDER BY revision DESC LIMIT 1),c.display_name) name FROM certifications c
), people AS (
 SELECT s.user_id id,s.role,s.changed_at at,u.created_at joined,
 CASE WHEN u.status='disabled' THEN 'disabled' WHEN s.active=0 THEN 'inactive' ELSE 'active' END state,
 CASE WHEN t.confirmed_at IS NOT NULL THEN 'enrolled' WHEN t.credential_id IS NOT NULL THEN 'pending' ELSE 'none' END mfa
 FROM staff_roles s JOIN users u ON u.id=s.user_id
 LEFT JOIN staff_totp_credentials t ON t.user_id=s.user_id AND t.revoked_at IS NULL
)`;
export async function staffDirectory(
  db: SecurityDatabase,
  q: ToolQuery,
  now: number,
  actor: StaffRequester,
  policy: StaffMfaPolicy,
) {
  const session = db.withSession("first-primary"),
    guard = globalAdminGuard(actor.tokenDigest, now, policy);
  const f = q.staff ?? {};
  const where: string[] = [],
    values: string[] = [];
  for (const [column, value] of [
    ["role", f.role],
    ["state", f.state],
    ["mfa", f.mfa],
    ["id", f.member],
  ] as const) {
    if (column === "state" && value === "unavailable")
      where.push("p.state<>'active'");
    else if (value) {
      where.push("p." + column + "=?");
      values.push(value);
    }
  }
  const assigned =
    "SELECT 1 FROM manager_certification_assignments a WHERE a.manager_user_id=p.id AND a.active=1";
  if (f.unassigned)
    where.push(
      `p.role='manager' AND p.state='active' AND NOT EXISTS(${assigned})`,
    );
  if (f.examId) {
    where.push(
      `p.state='active' AND EXISTS(SELECT 1 FROM exams e WHERE e.id=? AND (p.role='global_admin' OR EXISTS(${assigned} AND a.certification_id=e.id)))`,
    );
    values.push(f.examId);
  }
  if (q.search) {
    const text = q.search.trim().toLowerCase();
    if (/^[a-z0-9:_-]{8}…[a-z0-9:_-]{4}$/.test(text)) {
      where.push("lower(substr(p.id,1,8)||'…'||substr(p.id,-4))=?");
      values.push(text);
    } else if (text.includes("@")) {
      // Exact contact lookup only. Never persist search terms in audit events.
      where.push(
        "EXISTS(SELECT 1 FROM staff_password_credentials c WHERE c.user_id=p.id AND c.email_normalized=?)",
      );
      values.push(text);
    } else {
      where.push(
        `(instr(lower(p.id),?)>0 OR instr(replace(p.role,'_',' '),?)>0 OR (p.state='active' AND EXISTS(SELECT 1 FROM exams e WHERE instr(lower(e.slug||' '||e.name),?)>0 AND (p.role='global_admin' OR EXISTS(${assigned} AND a.certification_id=e.id)))))`,
      );
      values.push(text, text.replaceAll("_", " ").replace(/\s+/g, " "), text);
    }
  }
  const filtered =
    directory +
    ", matches AS (SELECT * FROM people p WHERE " +
    (where.join(" AND ") || "1") +
    ")";
  const totals = await session
    .prepare(
      filtered +
        ` SELECT count(*) total,count(*) FILTER(WHERE state='active' AND role='global_admin') admins,
 count(*) FILTER(WHERE state='active' AND role='manager') managers,count(*) FILTER(WHERE state!='active') inactive,(SELECT count(*) FROM matches) matched FROM people`,
    )
    .bind(...values)
    .first();
  const exams = await session
    .prepare(directory + " SELECT id,name FROM exams ORDER BY name,id")
    .all();
  const data = await session
    .prepare(
      filtered +
        `
 SELECT p.*,c.email,(SELECT ${accessRevision} FROM staff_roles s WHERE s.user_id=p.id) revision,
 (SELECT json_group_array(a.certification_id) FROM manager_certification_assignments a WHERE a.manager_user_id=p.id AND a.active=1 AND p.role='manager' AND (p.state='active' OR (p.state='inactive' AND ?=1))) assignments,
 (SELECT max(created_at) FROM app_sessions WHERE user_id=p.id) lastSession,
 (SELECT count(*) FROM app_sessions WHERE user_id=p.id AND revoked_at IS NULL AND expires_at>?) sessions
 FROM matches p LEFT JOIN staff_password_credentials c ON c.user_id=p.id WHERE ${guard.sql} ORDER BY p.at DESC,p.id LIMIT 21 OFFSET ?`,
    )
    .bind(...values, f.member?1:0, now, ...guard.values, (q.page - 1) * 20)
    .all<{
      id: string;
      email: string | null;
      at: number;
      revision: string | null;
      assignments: string;
      role: string;
      state: string;
      mfa: string;
      joined: number;
      lastSession: number | null;
      sessions: number;
    }>();
  const subject =
    f.member || q.search.includes("@") ? data.results[0]?.id : undefined;
  const audit = await db
    .prepare(
      `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 SELECT ?,?,?,?,?,'Masked staff details viewed',? WHERE ${guard.sql}`,
    )
    .bind(
      crypto.randomUUID(),
      actor.userId,
      f.member
        ? "staff_profile_viewed"
        : q.search.includes("@")
          ? "staff_contact_lookup"
          : "staff_directory_viewed",
      subject ? "staff" : "report",
      subject ?? "Staff",
      now,
      ...guard.values,
    )
    .run();
  if (!audit.meta.changes) throw Error("Session expired");
  const rows = data.results
    .slice(0, 20)
    .map(({ id, email, at, assignments, revision, ...info }) => ({
      id,
      title: email ? maskEmail(email) : "Staff account",
      detail: id,
      at,
      status: info.state === "active" ? info.role : "inactive",
      assigned: JSON.parse(assignments),
      editable: id !== actor.userId,
      staff: {
        ...info,
        ...(f.member && revision ? { revision } : {}),
        self: actor.userId === id,
      },
    }));
  return toolPageSchema.parse({
    staffTotals: totals,
    rows,
    exams: exams.results,
    more: data.results.length > 20,
  });
}
