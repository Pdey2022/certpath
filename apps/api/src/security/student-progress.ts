import type { StudentProfileData } from "@certpath/contracts";
import { canPurchasePro, isProOffered } from "../pricing.ts";
import type { SecurityDatabase } from "./database.ts";
import { readProEnablement } from "./pro-enablement.ts";
import { loadLatestReadiness } from "./readiness-snapshots.ts";

type Progress = NonNullable<StudentProfileData["progress"]>;
type Summary = NonNullable<Progress["summary"]>;

// Collapse each run to counts inside D1. No answer keys or question payloads
// cross the database boundary. Scores are final only after submission.
const runs = `WITH runs(kind, tie, updated, finished, deadline, assigned, answered, correct, score) AS (
 SELECT 'Practice',id,updated_at,completed_at,NULL,question_count,
 (SELECT count(*) FROM practice_answer_events WHERE attempt_id=p.id),correct_count,
 round(100.0*correct_count/question_count)
 FROM practice_attempts p WHERE user_id=?1 AND exam_version_id=?2 AND state!='creating'
 UNION ALL
 SELECT 'Timed mock',id,updated_at,completed_at,deadline_at,question_count,
 (SELECT count(*) FROM timed_mock_answers WHERE attempt_id=t.id),correct_count,
 round(100.0*correct_count/question_count)
 FROM timed_mock_attempts t WHERE user_id=?1 AND exam_version_id=?2 AND state!='creating'
 UNION ALL
 SELECT CASE mode WHEN 'fixed' THEN 'Fixed exam' ELSE 'Adaptive exam' END,
 id,coalesce(finished,started),finished,deadline,json_extract(data,'$.settings.count'),
 (SELECT count(*) FROM json_each(e.data,'$.answers') WHERE type='object'),
 (SELECT count(*) FROM json_each(e.data,'$.answers') WHERE json_extract(value,'$.right')=1),score
 FROM exam_engine_runs e WHERE user_id=?1 AND version_id=?2
 UNION ALL
 SELECT 'Adaptive drill',id,coalesce(finished,started),finished,deadline,10,json_array_length(answers),
 (SELECT count(*) FROM json_each(a.answers) WHERE json_extract(value,'$.right')=1),NULL
 FROM adaptive_runs a WHERE user_id=?1 AND exam_version_id=?2
)`;

// First exposure is determined per question across completed attempts.
// Engine snapshots only timestamp the whole run, so use finish order.
const domains = `WITH responses(revision, right_answer, ended, tie, pos) AS (
 SELECT i.question_revision_id,a.is_correct,p.completed_at,p.id,i.position
 FROM practice_attempts p JOIN practice_attempt_items i ON i.attempt_id=p.id
 JOIN practice_answer_events a ON a.attempt_id=i.attempt_id AND a.item_position=i.position
 WHERE p.user_id=?1 AND p.exam_version_id=?2 AND p.state='completed'
 UNION ALL
 SELECT i.question_revision_id,a.is_correct,t.completed_at,t.id,i.position
 FROM timed_mock_attempts t JOIN timed_mock_items i ON i.attempt_id=t.id
 JOIN timed_mock_answers a ON a.attempt_id=i.attempt_id AND a.position=i.position
 WHERE t.user_id=?1 AND t.exam_version_id=?2 AND t.state='completed'
 UNION ALL
 SELECT json_extract(e.data,'$.sequence['||j.key||']'),json_extract(j.value,'$.right'),e.finished,e.id,j.key
 FROM exam_engine_runs e,json_each(e.data,'$.answers') j
 WHERE e.user_id=?1 AND e.version_id=?2 AND e.finished IS NOT NULL AND j.type='object'
 UNION ALL
 SELECT json_extract(j.value,'$.revision'),json_extract(j.value,'$.right'),a.finished,a.id,j.key
 FROM adaptive_runs a,json_each(a.answers) j
 WHERE a.user_id=?1 AND a.exam_version_id=?2 AND a.finished IS NOT NULL
), ranked AS (
 SELECT q.domain_id,right_answer,row_number() OVER(PARTITION BY q.question_id ORDER BY ended,tie,pos) AS n
 FROM responses JOIN question_revisions q ON q.id=responses.revision
)
SELECT d.title AS name,count(*) AS answered,sum(right_answer) AS correct,
 sum(n=1) AS uniqueQuestions,sum(CASE WHEN n=1 THEN right_answer ELSE 0 END) AS firstCorrect
 FROM ranked JOIN domains d ON d.id=ranked.domain_id
 WHERE d.exam_version_id=?2 GROUP BY d.id ORDER BY 1.0*sum(right_answer)/count(*),d.title`;

export async function readStudentProgress(
 db: SecurityDatabase, userId: string, now: number, version: string | undefined,
 periods: StudentProfileData["history"],
): Promise<Progress> {
 const session = db.withSession("first-primary");
 const {results} = await session.prepare(`WITH scopes(version) AS (
 SELECT exam_version_id FROM practice_attempts WHERE user_id=?1 AND state!='creating'
 UNION SELECT exam_version_id FROM timed_mock_attempts WHERE user_id=?1 AND state!='creating'
 UNION SELECT version_id FROM exam_engine_runs WHERE user_id=?1
 UNION SELECT exam_version_id FROM adaptive_runs WHERE user_id=?1
 UNION SELECT v.id FROM exam_versions v JOIN learner_access_grants g ON g.certification_id=v.certification_id WHERE g.user_id=?1
 )
 SELECT v.id AS version,c.id AS exam,c.display_name||' · '||v.version_key AS label
 FROM scopes s JOIN exam_versions v ON v.id=s.version JOIN certifications c ON c.id=v.certification_id
 ORDER BY c.display_name,v.version_key DESC,v.id`).bind(userId).all<{version:string;exam:string;label:string}>();
 const versions = results.map(({version,label})=>({version,label}));
 const selected = version ? results.find(row=>row.version===version) : results[0];
 if (!selected) return {versions,summary:null};
 const {exam,version:examVersionId}=selected;
 const query = (sql:string)=>session.prepare(sql).bind(userId,examVersionId);
 const stats = await query(runs+` SELECT count(*) AS total,count(finished) AS completed,max(updated) AS latest,
 coalesce(sum(answered) FILTER(WHERE finished IS NOT NULL),0) AS answered,
 coalesce(sum(correct) FILTER(WHERE finished IS NOT NULL),0) AS correct,
 coalesce(sum(assigned) FILTER(WHERE finished IS NOT NULL),0) AS assigned FROM runs`)
 .first<Pick<Summary,"total"|"completed"|"latest"|"answered"|"correct"|"assigned">>();
 if (!stats) throw Error("Missing progress summary");
 const attempts = await query(runs+` SELECT kind,updated,finished,deadline,answered,assigned,
 CASE WHEN finished IS NOT NULL THEN score END AS score FROM runs ORDER BY updated DESC,tie DESC LIMIT 10`)
 .all<Summary["attempts"][number]>();
 const breakdown = await query(domains).all<Summary["domains"][number]>();
 const snapshot = await loadLatestReadiness(db,{userId,certificationId:exam,examVersionId},now);
 const offers = await readProEnablement(db,[exam]);
 const decision = canPurchasePro({
   now, proOffered:isProOffered(offers.get(exam)??null),
   grants: periods.flatMap(p=>p.examId!==exam || p.plan==="trial" ? [] : [{
     feature:p.plan, startsAt:p.start, expiresAt:p.end, revokedAt:p.cancelled,
   }]),
 });
 return {versions,summary:{
   ...stats,version:examVersionId,domains:breakdown.results,attempts:attempts.results,
   pro:decision.allowed?"eligible":decision.reason,
   readiness:snapshot ? {current:snapshot.isCurrent,ready:snapshot.isReady,
     computed:snapshot.computedAt,band:snapshot.band,mocks:snapshot.basis.mocks} : null,
 }};
}
