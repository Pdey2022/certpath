import {alertReportSchema,type AlertQuery,type AlertReport} from "@certpath/contracts";
import {globalAdminGuard} from "./security/capabilities.ts";
import {maskEmail} from "./security/learner-access.ts";
import type {SecurityDatabase} from "./security/database.ts";
import type {StaffRequester} from "./security/staff-request.ts";
import type {StaffMfaPolicy} from "./security/mfa.ts";

const day=86400000;
const students=`students AS (
 SELECT u.id,u.status,u.created_at FROM users u
 WHERE NOT EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=u.id)
)`;
// Combine adjacent and overlapping grants before deciding a subscription is due.
const periods=`spans AS (
 SELECT g.user_id,g.certification_id,g.feature,g.starts_at,g.expires_at,
 max(g.expires_at) OVER (PARTITION BY g.user_id,g.certification_id,g.feature ORDER BY g.starts_at,g.expires_at,g.id
 ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING) AS prev,g.id
 FROM learner_access_grants g JOIN students s ON s.id=g.user_id WHERE g.revoked_at IS NULL
), islands AS (
 SELECT *,sum(CASE WHEN prev>=starts_at THEN 0 ELSE 1 END) OVER (
 PARTITION BY user_id,certification_id,feature ORDER BY starts_at,expires_at,id) AS grp FROM spans
), current_plans AS (
 SELECT user_id,certification_id,feature,min(starts_at) AS start,max(expires_at) AS ends
 FROM islands GROUP BY user_id,certification_id,feature,grp HAVING min(starts_at)<=?1 AND max(expires_at)>?1
)`;
const activity=`activity(uid,started,updated,finished) AS (
 SELECT user_id,created_at,updated_at,completed_at FROM practice_attempts WHERE state!='creating'
 UNION ALL SELECT user_id,started_at,updated_at,completed_at FROM timed_mock_attempts WHERE state!='creating'
 UNION ALL SELECT user_id,started,coalesce(finished,started),finished FROM exam_engine_runs
 UNION ALL SELECT user_id,started,coalesce(finished,started),finished FROM adaptive_runs
)`;

// Counts are computed before filtering. Only one page of masked results leaves the Worker.
const contacts=`
 contacts AS (
 SELECT s.id,coalesce(p.email_normalized,i.email_normalized,'') AS contact
 FROM students s LEFT JOIN learner_password_credentials p ON p.user_id=s.id
 LEFT JOIN learner_email_sign_in_invites i ON i.user_id=s.id
 ), aliases AS (
 SELECT id,count(*) OVER(PARTITION BY CASE WHEN instr(contact,'+')>1 AND instr(contact,'+')<instr(contact,'@')
 THEN substr(contact,1,instr(contact,'+')-1)||substr(contact,instr(contact,'@')) ELSE contact END) AS copies
 FROM contacts WHERE contact<>''
 )`;
const urgent=`WITH ${students},alerts(uid,kind,detail,at,ranked,tie) AS (
 SELECT o.user_id,'access',c.display_name||' · '||o.sku||' · '||o.id,o.paid_at,1,o.id
 FROM commerce_checkouts o JOIN certifications c ON c.id=o.certification_id
 WHERE o.status='paid' AND (
 NOT EXISTS(SELECT 1 FROM commerce_checkout_lines l WHERE l.checkout_id=o.id)
 OR EXISTS(SELECT 1 FROM commerce_checkout_lines l LEFT JOIN learner_access_grants g
 ON g.user_id=o.user_id AND g.certification_id=o.certification_id AND g.feature=l.grants_feature
 AND g.operation_id=o.id||':'||l.grants_feature WHERE l.checkout_id=o.id AND
 (g.id IS NULL OR (g.revoked_at IS NOT NULL AND g.expires_at>?1)
 OR (g.feature='pro' AND g.starts_at<=?1 AND g.expires_at>?1 AND NOT EXISTS(
 SELECT 1 FROM learner_access_grants p WHERE p.user_id=o.user_id AND p.certification_id=o.certification_id AND p.feature='standard' AND p.starts_at<=?1 AND p.expires_at>?1 AND p.revoked_at IS NULL)))))
 UNION ALL
 SELECT o.user_id,'payment',c.display_name||' · '||o.provider||' · '||replace(o.status,'_',' ')||' · '||o.id,o.updated_at,2,o.id
 FROM commerce_checkouts o JOIN certifications c ON c.id=o.certification_id
 WHERE o.status='needs_support' OR (o.status='failed' AND o.updated_at>=?1-604800000 AND NOT EXISTS(
 SELECT 1 FROM commerce_checkouts x WHERE x.user_id=o.user_id AND x.certification_id=o.certification_id
 AND x.sku=o.sku AND x.status='paid' AND x.paid_at>=o.updated_at))
 UNION ALL
 SELECT e.subject_id,'followUp',json_extract(e.details_json,'$.note.priority')||' · '||json_extract(e.details_json,'$.note.category'),
 CAST(strftime('%s',json_extract(e.details_json,'$.note.followUp')) AS INTEGER)*1000,3,e.operation_id
 FROM audit_events e WHERE e.subject_type='user' AND e.action='student_note'
 AND json_extract(e.details_json,'$.note.status')!='resolved'
 AND json_extract(e.details_json,'$.note.followUp')<date(?1/1000,'unixepoch')
 AND NOT EXISTS(SELECT 1 FROM audit_events n WHERE n.subject_id=e.subject_id AND n.subject_type='user'
 AND n.action='student_note' AND json_extract(n.details_json,'$.previous')=e.operation_id)
 UNION ALL
 SELECT user_id,'sessions',count(*)||' sessions started in the last hour',max(created_at),4,user_id
 FROM app_sessions WHERE created_at BETWEEN ?1-3600000 AND ?1 GROUP BY user_id HAVING count(*)>=5
 )`;
const routine=`WITH ${students},${periods},${activity},${contacts},
 last_study AS (SELECT uid,max(updated) AS at FROM activity WHERE updated<=?1 GROUP BY uid),
 alerts(uid,kind,detail,at,ranked,tie) AS (
 SELECT p.user_id,'expiry',c.display_name||' · '||p.feature,p.ends,5,c.id||p.feature
 FROM current_plans p JOIN certifications c ON c.id=p.certification_id WHERE p.ends<=?1+604800000
 UNION ALL
 SELECT a.id,'duplicate','Matching address or plus alias',s.created_at,6,a.id
 FROM aliases a JOIN students s ON s.id=a.id WHERE a.copies>1
 UNION ALL
 SELECT s.id,'inactive',CASE WHEN l.at IS NULL THEN 'No study recorded since access began' ELSE 'No recent study' END,
 max(coalesce(l.at,0),min(p.start)),7,s.id
 FROM students s JOIN current_plans p ON p.user_id=s.id AND p.feature='standard'
 LEFT JOIN last_study l ON l.uid=s.id WHERE s.status='active'
 GROUP BY s.id HAVING max(coalesce(l.at,0),min(p.start))<=?1-1209600000
 )`;
const counts=` SELECT kind,count(*) AS n FROM alerts a JOIN students s ON s.id=a.uid GROUP BY kind ORDER BY min(ranked)`;
const page=` SELECT a.uid AS userId,a.kind,a.detail,a.at,coalesce(p.email_normalized,i.email_normalized,'') AS contact
 FROM alerts a JOIN students s ON s.id=a.uid
 LEFT JOIN learner_password_credentials p ON p.user_id=s.id
 LEFT JOIN learner_email_sign_in_invites i ON i.user_id=s.id
 WHERE ?2 IS NULL OR a.kind=?2 ORDER BY a.ranked,a.at,a.uid,a.tie LIMIT ?3 OFFSET ?4`;

export async function studentAlerts(db:SecurityDatabase,q:AlertQuery,now:number,actor:StaffRequester,policy:StaffMfaPolicy){
 const guard=globalAdminGuard(actor.tokenDigest,now,policy);
 const since=now-q.days*day;
 const [audit,first,second,plans,study,cash]=await db.batch([
   db.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
    SELECT ?,?,'admin_list_viewed','report','Alerts','Operational alerts viewed',? WHERE ${guard.sql}`)
    .bind(crypto.randomUUID(),actor.userId,now,...guard.values),
   db.prepare(urgent+counts).bind(now), db.prepare(routine+counts).bind(now),
   db.prepare(`WITH ${students},${periods}
    SELECT c.display_name AS exam,p.feature,count(*) AS students,sum(p.ends<=?1+604800000) AS due
    FROM current_plans p JOIN certifications c ON c.id=p.certification_id
    GROUP BY c.id,p.feature ORDER BY exam,p.feature`).bind(now),
   db.prepare(`WITH ${students},${periods},${activity}
    SELECT (SELECT count(DISTINCT user_id) FROM current_plans WHERE feature='standard') AS active,
    count(DISTINCT a.uid) FILTER(WHERE a.updated BETWEEN ?2 AND ?1) AS studied,
    count(*) FILTER(WHERE a.started BETWEEN ?2 AND ?1) AS attempts,
    count(*) FILTER(WHERE a.finished BETWEEN ?2 AND ?1) AS finished
    FROM activity a JOIN students s ON s.id=a.uid`).bind(now,since),
   db.prepare(`WITH ${students} SELECT r.provider,r.currency,
    sum(CASE WHEN r.kind='purchase' THEN r.total_minor ELSE 0 END) AS sales,
    sum(CASE WHEN r.kind='refund' THEN r.total_minor ELSE 0 END) AS refunds
    FROM commerce_receipts r JOIN students s ON s.id=r.user_id WHERE r.issued_at BETWEEN ? AND ?
    GROUP BY r.provider,r.currency ORDER BY r.provider,r.currency`).bind(since,now),
 ]);
 if(audit?.meta.changes!==1)return null;
 const firstCounts=first?.results as AlertReport["totals"];
 const totals=[...firstCounts,...second?.results as AlertReport["totals"]];
 const offset=(q.page-1)*20;
 const urgentCount=firstCounts.filter(t=>!q.kind || t.kind===q.kind).reduce((n,t)=>n+t.n,0);
 // Page across the two ordered groups without fetching earlier pages or exposing full contacts.
 const take=Math.max(0,Math.min(20,urgentCount-offset));
 const selected=await db.batch([
   db.prepare(urgent+page).bind(now,q.kind??null,take,offset),
   db.prepare(routine+page).bind(now,q.kind??null,20-take,Math.max(0,offset-urgentCount)),
 ]);
 const rows=selected.flatMap(result=>result.results??[]) as Array<Omit<AlertReport["rows"][number],"title">&{contact:string}>;
 return alertReportSchema.parse({asOf:now,since,totals,
   rows:rows.map(({contact,...row})=>({...row,title:contact?maskEmail(contact):"Student"})),
   subscriptions:plans?.results,...(study?.results?.[0] as object),cash:cash?.results});
}
