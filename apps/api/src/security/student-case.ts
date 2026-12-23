import {studentCaseSchema,type studentCaseCommandSchema,type studentCaseQuerySchema,type StudentCaseData} from "@certpath/contracts";
import type {SecurityDatabase} from "./database.ts";
import type {StaffRequester} from "./staff-request.ts";
import type {StaffMfaPolicy} from "./mfa.ts";
import {globalAdminGuard} from "./capabilities.ts";
import {holdUntil} from "./student-hold.ts";

type Command=ReturnType<typeof studentCaseCommandSchema.parse>;
type Query=ReturnType<typeof studentCaseQuerySchema.parse>;
type Context={actor:StaffRequester;userId:string;now:number;policy:StaffMfaPolicy};
const actionNames={note:"student_note",suspend:"student_suspended",resume:"student_resumed",revoke:"student_sessions_revoked"};
const newest = `NOT EXISTS(SELECT 1 FROM audit_events n WHERE n.subject_type='user'
 AND n.subject_id=e.subject_id AND n.action='student_note' AND json_extract(n.details_json,'$.previous')=e.operation_id)`;

export async function changeCase(db:SecurityDatabase,ctx:Context,command:Command){
 const {actor,userId,now,policy}=ctx;
 const guard=globalAdminGuard(actor.tokenDigest,now,policy);
 const operation="case:"+crypto.randomUUID();
 const isNote=command.action==="note";
 const details=isNote ? {note:command.note,previous:command.previous} :
   command.action==="suspend" ? {until:now+command.days*86400000} :
   command.action==="resume" ? {previous:command.previous} : {};
 let condition="1";
 const values:(string|number)[]=[];
 if(isNote && command.previous){
   condition=`EXISTS(SELECT 1 FROM audit_events e WHERE e.subject_id=? AND e.subject_type='user'
     AND e.action='student_note' AND e.operation_id=? AND ${newest})`;
   values.push(userId,command.previous);
 } else if(command.action==="resume" || command.action==="suspend"){
   condition=holdUntil("u.id")+(command.action==="resume"?">?":"<=?");
   values.push(now);
   if(command.action==="resume"){
     condition+=` AND ?=(SELECT operation_id FROM audit_events WHERE subject_type='user'
       AND subject_id=u.id AND action IN ('student_suspended','student_resumed') ORDER BY rowid DESC LIMIT 1)`;
     values.push(command.previous);
   }
 }
 const write=db.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,details_json,occurred_at)
 SELECT ?,?,?,'user',u.id,?,?,? FROM users u WHERE u.id=? AND (?=1 OR u.status='active')
 AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=u.id)
 AND ${guard.sql} AND ${condition}`).bind(operation,actor.userId,actionNames[command.action],
   isNote?"Internal support note":command.reason,JSON.stringify(details),now,userId,isNote?1:0,...guard.values,...values);
 const statements=[write];
 if(command.action==="suspend" || command.action==="revoke"){
   statements.push(db.prepare(`UPDATE app_sessions SET revoked_at=?,revoked_by_user_id=?,
    revocation_operation_id=?||':'||hex(randomblob(16))
    WHERE user_id=? AND revoked_at IS NULL AND expires_at>? AND EXISTS(
     SELECT 1 FROM audit_events WHERE operation_id=? AND subject_id=?)`)
    .bind(now,actor.userId,operation,userId,now,operation,userId));
 }
 const result=await db.batch(statements);
 return result[0]?.meta.changes===1;
}

export async function readCase(db:SecurityDatabase,ctx:Context,query:Query){
 const {actor,userId,now,policy}=ctx;
 const guard=globalAdminGuard(actor.tokenDigest,now,policy);
 const filters={
   notes:"e.action='student_note'",
   outstanding:`e.action='student_note' AND ${newest} AND json_extract(e.details_json,'$.note.status')!='resolved'`,
   account:"e.subject_type='user' AND e.action NOT LIKE '%viewed' AND e.action!='student_note'",
   access:"g.id IS NOT NULL",
   views:"e.action LIKE '%viewed'",
 };
 const results=await db.batch([
   db.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
     SELECT ?,?,'student_case_viewed','user',u.id,'Student support review',? FROM users u
     WHERE u.id=? AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=u.id) AND ${guard.sql}`)
    .bind("case:"+crypto.randomUUID(),actor.userId,now,userId,...guard.values),
   db.prepare(`SELECT operation_id AS key,json_extract(details_json,'$.until') AS until FROM audit_events
    WHERE subject_type='user' AND subject_id=?1 AND action='student_suspended' AND ${holdUntil("?1")}>?2
    ORDER BY rowid DESC LIMIT 1`).bind(userId,now),
   db.prepare("SELECT count(*) AS total FROM app_sessions WHERE user_id=? AND expires_at>? AND revoked_at IS NULL").bind(userId,now),
   db.prepare("SELECT created_at AS start,expires_at AS end,revoked_at AS revoked FROM app_sessions WHERE user_id=? ORDER BY created_at DESC LIMIT 10").bind(userId),
   db.prepare(`SELECT g.id AS key,c.display_name AS exam,g.feature,g.starts_at AS start,g.expires_at AS end
    FROM learner_access_grants g JOIN certifications c ON c.id=g.certification_id
    WHERE g.user_id=? AND g.revoked_at IS NULL AND g.expires_at>? ORDER BY g.expires_at DESC`).bind(userId,now),
   db.prepare(`SELECT e.rowid AS seq,e.operation_id AS key,e.occurred_at AS at,e.actor_user_id AS actor,
    e.action,e.reason,CASE WHEN e.action='student_note' THEN json_extract(e.details_json,'$.note') END AS payload,
    CASE WHEN e.action='student_note' THEN ${newest} ELSE 0 END AS latest,
    CASE WHEN g.id IS NOT NULL THEN c.display_name||' · '||g.feature||' · '||date(g.starts_at/1000,'unixepoch')||' to '||date(g.expires_at/1000,'unixepoch')
      WHEN e.action='student_suspended' THEN 'Sign-in suspended until '||datetime(json_extract(e.details_json,'$.until')/1000,'unixepoch')||' UTC'
      WHEN e.action='student_resumed' THEN 'Suspended → sign-in restored'
      WHEN e.action='learner_deactivated' THEN 'Active → permanently deactivated'
      WHEN e.action='learner_contact_corrected' THEN 'Contact changed · addresses withheld'
      WHEN e.action='student_note' AND json_extract(e.details_json,'$.previous') IS NOT NULL THEN 'Updated note'
    END AS change
    FROM audit_events e LEFT JOIN learner_access_grants g ON e.subject_type IN ('access','learner_access_grant') AND g.id=e.subject_id AND g.user_id=?1
    LEFT JOIN certifications c ON c.id=g.certification_id
    WHERE ((e.subject_type='user' AND e.subject_id=?1 AND (e.action LIKE 'learner_%' OR e.action LIKE 'student_%')) OR g.id IS NOT NULL
    OR (e.subject_type='study_device' AND e.subject_id=?1 AND e.action!='study_renew'))
    AND (?2 IS NULL OR e.rowid<?2) AND ${query.filter?filters[query.filter]:"1"}
    ORDER BY e.rowid DESC LIMIT 41`).bind(userId,query.before??null),
   db.prepare(`SELECT json_extract(b.value,'$.label') AS label,json_extract(b.value,'$.registered') AS registered,
    json_extract(b.value,'$.last') AS last,CASE WHEN json_extract(d.details_json,'$.lease.owner')=json_extract(b.value,'$.id')
    AND json_extract(d.details_json,'$.lease.until')>?2 THEN json_extract(d.details_json,'$.lease.until') END AS until
    FROM (SELECT details_json FROM audit_events WHERE subject_id=?1 AND subject_type='study_device' ORDER BY rowid DESC LIMIT 1) d,
    json_each(d.details_json,'$.devices') b`).bind(userId,now),
 ]);
 if(results[0]?.meta.changes!==1) return null;
 const rows=results[5]?.results as (Omit<StudentCaseData["events"][number],"note"|"current">&{payload:string|null;latest:number})[];
 return studentCaseSchema.parse({
   browsers:results[6]?.results,userId,hold:results[1]?.results?.[0]??null,sessions:(results[2]?.results?.[0] as {total:number}).total,
   recent:results[3]?.results,grants:results[4]?.results,
   events:rows.slice(0,40).map(({payload,latest,...e})=>({...e,note:payload?JSON.parse(payload):null,current:!!latest})),
   next:rows.length>40?rows[39]!.seq:null,
 });
}
