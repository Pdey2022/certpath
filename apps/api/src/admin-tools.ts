import {
  toolPageSchema,
  type ToolQuery,
  type ToolAction,
  type ToolPage,
} from "@certpath/contracts";
import { sandboxPrices, managedPlans } from "./commerce/admin-prices.ts";
import { priceList } from "./pricing.ts";
import type {
  SecurityDatabase,
  D1PreparedStatement,
} from "./security/database.ts";
import { globalAdminGuard } from "./security/capabilities.ts";
import { maskEmail } from "./security/learner-access.ts";
import {
  assignManagerCertification,
  revokeManagerCertification,
} from "./security/mutations.ts";
import type { StaffRequester } from "./security/staff-request.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";

type Row = ToolPage["rows"][number];
const queries = {
  Directory: `SELECT u.id,COALESCE(p.email,i.email_normalized,'') AS contact,u.status,u.created_at AS at,
 u.id AS detail FROM users u LEFT JOIN learner_password_credentials p ON p.user_id=u.id
 LEFT JOIN learner_email_sign_in_invites i ON i.user_id=u.id
 WHERE NOT EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=u.id)`,
  Access: `SELECT g.id,c.display_name||' · '||g.feature AS title,g.expires_at AS at,
 g.user_id AS detail, CASE WHEN g.revoked_at IS NOT NULL THEN 'cancelled' WHEN g.expires_at<=?1 THEN 'expired'
 WHEN g.starts_at>?1 THEN 'scheduled' ELSE 'active' END AS status
 FROM learner_access_grants g JOIN certifications c ON c.id=g.certification_id
 WHERE NOT EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=g.user_id)`,
  Refunds: `SELECT o.id,c.display_name||' · '||o.sku AS title,o.paid_at AS at,o.id AS detail,
 o.total_minor AS cents,COALESCE(d.seq,0) AS version,
 CASE WHEN o.status='refunded' THEN 'refunded' WHEN d.action='review' THEN 'in review'
 WHEN d.action='close' THEN 'closed' ELSE 'paid' END AS status
 FROM commerce_checkouts o JOIN certifications c ON c.id=o.certification_id
 LEFT JOIN admin_decisions d ON d.seq=(SELECT MAX(seq) FROM admin_decisions WHERE target=o.id
 AND certification_id=o.certification_id AND action IN ('review','close'))
 WHERE o.provider='stripe-test' AND o.currency='USD' AND o.status IN ('paid','refunded')`,
  Staff: `SELECT s.user_id AS id,COALESCE(p.email,'') AS contact,
 CASE WHEN s.active=1 THEN s.role ELSE 'inactive' END AS status,s.changed_at AS at,s.user_id AS detail,
 (SELECT json_group_array(a.certification_id) FROM manager_certification_assignments a
 WHERE a.manager_user_id=s.user_id AND a.active=1) AS assignments
 FROM staff_roles s LEFT JOIN staff_password_credentials p ON p.user_id=s.user_id`,
  Audit: `SELECT operation_id AS id,action AS title,subject_type AS status,
 'Actor '||COALESCE(actor_user_id,'system')||' · '||subject_id||
 CASE WHEN reason IN ('support','correction','promotion','catalogue','staffing','security')
 THEN ' · '||reason ELSE '' END AS detail,occurred_at AS at FROM audit_events`,
};
export async function readTools(
  db: SecurityDatabase,
  q: ToolQuery,
  now: number,
  exam: string | undefined,
  actor: StaffRequester,
  policy: StaffMfaPolicy,
) {
  const primary = db.withSession("first-primary");
  const exams =
    q.view === "Staff" || q.view === "Prices"
      ? (
          await primary
            .prepare(
              "SELECT id,display_name AS name FROM certifications ORDER BY display_name,id",
            )
            .all<{ id: string; name: string }>()
        ).results
      : [];
  if (q.view === "Prices") {
    const name = exams.find((e) => e.id === exam)?.name;
    const rows =
      exam && name
        ? (await sandboxPrices(db, exam)).map(({ amount, ...p }) => ({
            ...p,
            examId: exam,
            title: priceList[p.id].label,
            status: name,
            detail: "USD " + (amount / 100).toFixed(2) + " at checkout",
          }))
        : [];
    return toolPageSchema.parse({ rows, exams: [], more: false });
  }
  const guard = globalAdminGuard(actor.tokenDigest, now, policy);
  // Contact search uses the existing exact, audited lookup. Never filter on a hidden address.
  const fields =
    q.view === "Directory" || q.view === "Staff"
      ? "id||' '||status"
      : "id||' '||status||' '||title||' '||detail";
  const query = `SELECT * FROM (${queries[q.view]}) WHERE instr(lower(${fields}),lower(?))>0 ORDER BY at DESC,id LIMIT 21 OFFSET ?`;
  const result = await primary
    .prepare(query)
    .bind(...(q.view === "Access" ? [now] : []), q.search, (q.page - 1) * 20)
    .all<Row & { contact?: string; assignments?: string }>();
  if (q.view === "Directory" || q.view === "Access") {
    const audit = await db
      .prepare(
        `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 SELECT ?,?,'admin_list_viewed','report',?,'Masked account list viewed',? WHERE ${guard.sql}`,
      )
      .bind(crypto.randomUUID(), actor.userId, q.view, now, ...guard.values)
      .run();
    if (!audit.meta.changes) throw Error("Session expired");
  }
  const rows = result.results
    .slice(0, 20)
    .map(({ contact, assignments, ...row }) => ({
      ...row,
      ...(contact !== undefined
        ? { title: contact ? maskEmail(contact) : "Account" }
        : {}),
      ...(assignments
        ? {
            assigned: JSON.parse(assignments),
            editable: row.id !== actor.userId,
          }
        : {}),
    }));
  return toolPageSchema.parse({
    rows,
    exams,
    more: result.results.length > 20,
  });
}

export async function writeTool(
  db: SecurityDatabase,
  input: ToolAction,
  now: number,
  exam: string | undefined,
  actor: StaffRequester,
  policy: StaffMfaPolicy,
) {
  const { target, action, reason } = input;
  const op = "admin:" + crypto.randomUUID();
  const guard = globalAdminGuard(actor.tokenDigest, now, policy);
  const by = actor.userId;
  if (input.action === "assign" || input.action === "unassign") {
    const mutation =
      input.action === "assign"
        ? assignManagerCertification
        : revokeManagerCertification;
    return (
      await mutation(
        db,
        actor.tokenDigest,
        target,
        input.examId,
        { operationId: op, now, reason },
        policy,
      )
    ).applied;
  }
  let change: D1PreparedStatement;
  if (input.action === "price") {
    if (
      !exam ||
      input.examId !== exam ||
      !managedPlans.some((s) => s === target)
    )
      return false;
    change = db
      .prepare(
        `INSERT INTO admin_decisions(operation_id,actor_id,certification_id,target,action,cents,discount,created_at)
 SELECT ?,?,?,?,'price',?,?,? WHERE COALESCE((SELECT MAX(seq) FROM admin_decisions WHERE certification_id=? AND target=? AND action='price'),0)=? AND ${guard.sql}`,
      )
      .bind(
        op,
        by,
        exam,
        target,
        input.cents,
        input.discount,
        now,
        exam,
        target,
        input.version,
        ...guard.values,
      );
  } else if (input.action === "review" || input.action === "close") {
    change = db
      .prepare(
        `INSERT INTO admin_decisions(operation_id,actor_id,certification_id,target,action,created_at)
 SELECT ?,?,o.certification_id,o.id,?,? FROM commerce_checkouts o
 WHERE o.id=? AND o.status='paid' AND o.provider='stripe-test' AND o.currency='USD'
 AND COALESCE((SELECT MAX(seq) FROM admin_decisions WHERE target=o.id AND certification_id=o.certification_id AND action IN ('review','close')),0)=?
 AND COALESCE((SELECT action FROM admin_decisions WHERE seq=? AND target=o.id),'close')<>? AND ${guard.sql}`,
      )
      .bind(
        op,
        by,
        action,
        now,
        target,
        input.version,
        input.version,
        action,
        ...guard.values,
      );
  } else if (input.action === "logout") {
    if (target === by) return false;
    change = db
      .prepare(
        `UPDATE app_sessions SET revoked_at=?,revocation_operation_id=?||':'||hex(randomblob(16)),revoked_by_user_id=?
 WHERE user_id=? AND revoked_at IS NULL AND expires_at>? AND EXISTS(SELECT 1 FROM staff_roles WHERE user_id=?) AND ${guard.sql}`,
      )
      .bind(now, op, by, target, now, target, ...guard.values);
  } else if (input.action === "extend") {
    change = db
      .prepare(
        `INSERT INTO learner_access_grants(id,user_id,certification_id,feature,starts_at,expires_at,created_at,sku,source,operation_id,created_by_user_id)
 SELECT ?,g.user_id,g.certification_id,'standard',g.expires_at,g.expires_at+2592000000,?,'standard-extension-30d','extension',?,?
 FROM learner_access_grants g JOIN users u ON u.id=g.user_id
 WHERE g.id=? AND g.expires_at=? AND g.expires_at>? AND g.feature='standard' AND g.revoked_at IS NULL AND u.status='active'
 AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=u.id)
 AND NOT EXISTS(SELECT 1 FROM learner_access_grants x WHERE x.user_id=g.user_id AND x.certification_id=g.certification_id AND x.feature='standard' AND x.revoked_at IS NULL AND x.expires_at>g.expires_at)
 AND ${guard.sql}`,
      )
      .bind(
        crypto.randomUUID(),
        now,
        op,
        by,
        target,
        input.until,
        now,
        ...guard.values,
      );
  } else if (input.action === "cancel") {
    change = db
      .prepare(
        `UPDATE learner_access_grants SET revoked_at=?,revocation_operation_id=?,revoked_by_user_id=?
 WHERE id=? AND revoked_at IS NULL AND expires_at>? AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=learner_access_grants.user_id)
 AND (feature='pro' OR NOT EXISTS(SELECT 1 FROM learner_access_grants p WHERE p.user_id=learner_access_grants.user_id AND p.certification_id=learner_access_grants.certification_id AND p.feature='pro' AND p.revoked_at IS NULL AND p.expires_at>?))
 AND ${guard.sql}`,
      )
      .bind(now, op, by, target, now, now, ...guard.values);
  } else return false;
  const audit = db
    .prepare(
      `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 SELECT ?,?,?,?, ?,?,? WHERE changes()>0`,
    )
    .bind(
      op + ":decision",
      by,
      "admin_" + action,
      action === "price"
        ? "plan"
        : action === "logout"
          ? "staff"
          : action === "review" || action === "close"
            ? "refund_review"
            : "access",
      target,
      reason,
      now,
    );
  const results = await db.batch([change, audit]);
  return Boolean(results[0]?.meta.changes && results[1]?.meta.changes);
}
