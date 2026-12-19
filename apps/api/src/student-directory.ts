import { toolPageSchema, type ToolQuery } from "@certpath/contracts";
import { globalAdminGuard } from "./security/capabilities.ts";
import type { SecurityDatabase } from "./security/database.ts";
import { maskEmail } from "./security/learner-access.ts";
import type { StaffRequester } from "./security/staff-request.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";

const day = 86400000;
const orders = {
  newest: "at DESC",
  oldest: "at",
  activity: "activity DESC NULLS LAST",
  expiry: "next_end NULLS LAST",
};
export async function studentDirectory(
  db: SecurityDatabase,
  q: ToolQuery,
  now: number,
  actor: StaffRequester,
  policy: StaffMfaPolicy,
) {
  const f = q.students ?? {};
  const order = orders[f.sort ?? "newest"];
  // All related filters apply to the same exam and feature. Fold adjacent
  // extensions before selecting the current, next or most recent period.
  // Plus tags are a review hint only. Never change identity or grant access from an alias.
  const sql = `WITH
 params AS (SELECT ? AS t, ? AS soon, ? AS past, ? AS filters, ? AS term),
 accounts AS (
 SELECT u.id,u.created_at AS at,u.status,COALESCE(p.email_normalized,i.email_normalized,'') AS contact,
 NULLIF(max(COALESCE((SELECT MAX(created_at) FROM app_sessions WHERE user_id=u.id),0),
 COALESCE((SELECT MAX(updated_at) FROM practice_attempts WHERE user_id=u.id),0),
 COALESCE((SELECT MAX(updated_at) FROM timed_mock_attempts WHERE user_id=u.id),0),
 COALESCE((SELECT MAX(COALESCE(finished,started)) FROM exam_engine_runs WHERE user_id=u.id),0)),0) AS activity
 FROM users u LEFT JOIN learner_password_credentials p ON p.user_id=u.id
 LEFT JOIN learner_email_sign_in_invites i ON i.user_id=u.id
 WHERE NOT EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=u.id)),
 grants AS (
 SELECT user_id,certification_id,feature,starts_at,expires_at FROM learner_access_grants WHERE revoked_at IS NULL
 UNION ALL SELECT user_id,certification_id,'trial',started,expires FROM exam_trials),
 spans AS (
 SELECT *,max(expires_at) OVER (PARTITION BY user_id,certification_id,feature ORDER BY starts_at,expires_at ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev FROM grants),
 islands AS (
 SELECT *,sum(CASE WHEN prev>=starts_at THEN 0 ELSE 1 END) OVER (PARTITION BY user_id,certification_id,feature ORDER BY starts_at,expires_at) AS grp FROM spans),
 periods AS (
 SELECT user_id,certification_id,feature,min(starts_at) AS first_at,max(expires_at) AS ends FROM islands GROUP BY user_id,certification_id,feature,grp
 UNION ALL SELECT user_id,certification_id,feature,NULL,NULL FROM learner_access_grants WHERE revoked_at IS NOT NULL),
 ranked AS (
 SELECT user_id,certification_id,feature,ends,CASE WHEN ends IS NULL THEN 'cancelled' WHEN ends<=t THEN 'expired' WHEN first_at>t THEN 'scheduled' ELSE 'active' END AS state,
 row_number() OVER(PARTITION BY user_id,certification_id,feature ORDER BY
 CASE WHEN ends IS NULL THEN 3 WHEN ends<=t THEN 2 WHEN first_at>t THEN 1 ELSE 0 END,
 CASE WHEN first_at>t THEN first_at END, ends DESC) AS priority
 FROM periods CROSS JOIN params),
 people AS (
 SELECT a.*,contact<>'' AND count(*) OVER(PARTITION BY
 CASE WHEN instr(contact,'+')>1 AND instr(contact,'+')<instr(contact,'@')
 THEN substr(contact,1,instr(contact,'+')-1)||substr(contact,instr(contact,'@'))
 ELSE contact END)>1 AS duplicate,
 (SELECT status FROM commerce_checkouts WHERE user_id=a.id ORDER BY created_at DESC,id LIMIT 1) AS payment,
 EXISTS(SELECT 1 FROM commerce_checkouts WHERE user_id=a.id AND status='needs_support') AS issue,
 min(m.ends) FILTER(WHERE m.state='active') AS next_end,
 max(CASE WHEN feature<>'trial' AND state='active' THEN 1 ELSE 0 END) AS subscribed,
 max(CASE WHEN feature<>'trial' AND state='active' AND ends<=soon THEN 1 ELSE 0 END) AS due,
 max(CASE WHEN feature<>'trial' AND state='expired' THEN 1 ELSE 0 END) AS ended,
 json_group_array(json_object('exam',c.display_name,'plan',feature,'state',state,'end',ends)) FILTER(WHERE m.user_id IS NOT NULL) AS memberships,
 max(CASE WHEN (filters->>'exam' IS NULL OR m.certification_id=filters->>'exam')
 AND (filters->>'plan' IS NULL OR m.feature=filters->>'plan')
 AND (filters->>'expiresFrom' IS NULL OR m.ends>=filters->>'expiresFrom')
 AND (filters->>'expiresUntil' IS NULL OR m.ends<filters->>'expiresUntil')
 AND CASE filters->>'access' WHEN 'none' THEN m.user_id IS NULL WHEN 'expiring' THEN (m.state='active' AND m.ends<=soon)
 ELSE (filters->>'access' IS NULL OR m.state=filters->>'access') END
 AND (filters->>'paidOnly' IS NULL OR m.feature<>'trial') THEN 1 ELSE 0 END) AS eligible
 FROM accounts a CROSS JOIN params p LEFT JOIN ranked m ON m.user_id=a.id AND m.priority=1
 LEFT JOIN certifications c ON c.id=m.certification_id GROUP BY a.id),
 pool AS (SELECT *, (duplicate OR issue) AS attention FROM people),
 matches AS (
 SELECT a.* FROM pool a CROSS JOIN params
 WHERE eligible AND  (term='' OR instr(lower(id),lower(term))>0)
 AND (filters->>'account' IS NULL OR status=filters->>'account')
 AND (filters->>'payment' IS NULL OR payment=filters->>'payment')
 AND (filters->>'joinedFrom' IS NULL OR at>=filters->>'joinedFrom')
 AND (filters->>'joinedUntil' IS NULL OR at<filters->>'joinedUntil')
 AND CASE filters->>'activity' WHEN 'recent' THEN activity>=past WHEN 'inactive' THEN activity<past WHEN 'never' THEN activity IS NULL ELSE 1 END
 AND CASE filters->>'review' WHEN 'attention' THEN attention WHEN 'duplicate' THEN duplicate ELSE 1 END
),
 page AS (SELECT id,contact,status,at,activity,duplicate,attention,payment,memberships,next_end FROM matches ORDER BY ${order},id LIMIT 20 OFFSET ?),
 totals AS (SELECT count(*) AS total,total(subscribed) AS active,total(due) AS expiring,total(ended) AS expired,total(attention) AS flagged,
 (SELECT count(*) FROM matches) AS matched FROM pool)
 SELECT totals.*,page.*
 FROM totals LEFT JOIN page ON 1 ORDER BY ${order},id`;
  const primary = db.withSession("first-primary");
  const { results } = await primary
    .prepare(sql)
    .bind(
      now,
      now + 30 * day,
      now - 30 * day,
      JSON.stringify(f),
      q.search,
      (q.page - 1) * 20,
    )
    .all<{
      total: number;
      active: number;
      expiring: number;
      expired: number;
      flagged: number;
      matched: number;
      id: string | null;
      contact: string;
      status: string;
      at: number;
      activity: number | null;
      duplicate: number;
      attention: number;
      payment: string | null;
      memberships: string;
    }>();
  const exams = (
    await primary
      .prepare(
        "SELECT id,display_name AS name FROM certifications ORDER BY display_name,id",
      )
      .all()
  ).results;
  const guard = globalAdminGuard(actor.tokenDigest, now, policy);
  const audit = await db
    .prepare(
      `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 SELECT ?,?,'admin_list_viewed','report','Directory','Masked account list viewed',? WHERE ${guard.sql}`,
    )
    .bind(crypto.randomUUID(), actor.userId, now, ...guard.values)
    .run();
  if (!audit.meta.changes) throw Error("Session expired");
  const { total, active, expiring, expired, flagged, matched } = results[0]!;
  return toolPageSchema.parse({
    exams,
    studentTotals: {
      total,
      active,
      expiring,
      expired,
      attention: flagged,
      matched,
    },
    more: matched > q.page * 20,
    rows: results
      .filter((r) => r.id !== null)
      .map((r) => ({
        id: r.id,
        title: r.contact ? maskEmail(r.contact) : "Account",
        detail: r.id,
        status: r.status,
        at: r.at,
        student: {
          activity: r.activity,
          duplicate: !!r.duplicate,
          attention: !!r.attention,
          lastPayment: r.payment,
          memberships: JSON.parse(r.memberships),
        },
      })),
  });
}
