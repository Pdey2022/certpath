import {studyDeviceSchema,type StudyDeviceCommand} from "@certpath/contracts";
import {opaqueCookieToken,sessionDigest,createCsrfToken} from "./http-session.ts";
import type {SecurityDatabase} from "./database.ts";

const cookie="__Host-certpath_browser";
const minute=60000;
type Device={id:string; fingerprint:string; label:string; registered:number; last:number; session:string};
type Snapshot={devices:Device[];lease:{id:string;owner:string;until:number;session:string}|null;removed?:string};
type Principal={userId:string;tokenDigest:string;csrfSecret:Uint8Array};
type Browser={cookies:string|null;agent:string;set:(cookie:string)=>void};
const latest=`SELECT operation_id FROM audit_events WHERE subject_type='study_device' AND subject_id=? ORDER BY rowid DESC LIMIT 1`;

function browserName(agent:string){
 const app=/Edg/.test(agent)?"Edge":/Firefox|FxiOS/.test(agent)?"Firefox":/Chrome|CriOS/.test(agent)?"Chrome":/Safari/.test(agent)?"Safari":"Browser";
 const os=/Android/.test(agent)?"Android":/iPhone|iPad/.test(agent)?"iOS":/Windows/.test(agent)?"Windows":/Macintosh/.test(agent)?"macOS":/Linux/.test(agent)?"Linux":"";
 return os?app+" on "+os:app;
}

// The browser cookie cannot authenticate an account. Only account-scoped
// HMACs are retained. Parallel first requests derive the same browser cookie.
export async function studyDevice(db:SecurityDatabase,p:Principal,b:Browser,
 command:StudyDeviceCommand|{action:"status"|"read"|"study"},now=Date.now()){
 const {userId,tokenDigest,csrfSecret}=p;
 const existing=opaqueCookieToken(b.cookies,cookie);
 const token=existing??(await createCsrfToken("study-browser",tokenDigest,csrfSecret)).slice(3);
 const fingerprint=await createCsrfToken("browser:"+userId,await sessionDigest(token),csrfSecret);
 const session=await createCsrfToken("study-session:"+userId,tokenDigest,csrfSecret);
 const fail=(error:string)=>({ok:false as const,error});
 for(let attempt=0;attempt<3;attempt++){
  const row=await db.withSession("first-primary").prepare(`SELECT s.created_at,s.expires_at,
    e.operation_id,e.details_json,EXISTS(SELECT 1 FROM audit_events r WHERE r.subject_type='study_device'
    AND r.subject_id=s.user_id AND r.action='study_remove' AND json_extract(r.details_json,'$.removed')=?) AS removed
    FROM app_sessions s JOIN users u ON u.id=s.user_id
    LEFT JOIN audit_events e ON e.operation_id=(${latest})
    WHERE s.user_id=? AND s.token_digest=? AND s.expires_at>? AND s.revoked_at IS NULL AND u.status='active'
    AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=s.user_id AND active=1)`)
    .bind(session,userId,userId,tokenDigest,now).first<{created_at:number;expires_at:number;operation_id:string|null;details_json:string|null;removed:number}>();
  if(!row)return fail("session_expired");
  const state:Snapshot=row.details_json?JSON.parse(row.details_json):{devices:[],lease:null};
  delete state.removed;
  if(state.lease && state.lease.until<=now)state.lease=null;
  let device=state.devices.find(d=>d.fingerprint===fingerprint);
  const fresh=now-row.created_at<=15*minute && !row.removed;
  const own=()=>!!device && state.lease?.owner===device.id && state.lease.session===session;
  const success=()=>{
    if(device && !existing && command.action!=="status" && command.action!=="read")
      b.set(cookie+"="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000");
    const data=studyDeviceSchema.parse({
      devices:state.devices.map(d=>({id:d.id,label:d.label,registered:d.registered,last:d.last,
        current:d.id===device?.id,owner:d.id===state.lease?.owner})),
      lease:state.lease?.id??null,until:state.lease?.until??null,mine:own(),fresh,
    });
    return {ok:true as const,data};
  };
  if(command.action==="status")return success();
  if(row.removed)return fail("verify_device");
  if(command.action==="read")return own()?success():fail("study_elsewhere");
  let action:string=command.action;
  if(command.action==="remove"){
    const target=state.devices.find(d=>d.id===command.device);
    if(!target)return fail("devices_changed");
    if(!fresh)return fail("verify_device");
    state.removed=target.session;
    state.devices=state.devices.filter(d=>d!==target);
    if(state.lease?.owner===target.id)state.lease=null;
    if(device===target)device=undefined;
  }else if(command.action==="release"){
    if(!own() || state.lease?.id!==command.lease)return fail("devices_changed");
    state.lease=null;
  }else{
    if(command.action==="transfer" && state.lease?.id!==command.lease)return fail("devices_changed");
    if(command.action==="renew" && (!own() || state.lease?.id!==command.lease))return fail("study_elsewhere");
    if(state.lease && !own() && command.action!=="transfer")return fail("study_elsewhere");
    if(!device){
      if(!fresh)return fail("verify_device");
      if(state.devices.length>=2)return fail("device_limit");
      device={id:crypto.randomUUID(),label:browserName(b.agent),registered:now,last:now,fingerprint,session};
      state.devices.push(device);
    }
    if(own() && state.lease && state.lease.until>now+10*minute)return success();
    if(own() && state.lease && state.lease.until===row.expires_at)return success();
    const renewing=own() && state.lease;
    if(command.action==="study")action=renewing?"renew":"claim";
    device.last=now;device.session=session;
    state.lease={id:renewing?renewing.id:crypto.randomUUID(),owner:device.id,
      until:Math.min(now+20*minute,row.expires_at),session};
  }
  // Compare and append under the same D1 write lock. A losing writer
  // re-reads the winner and must still satisfy the original command.
  const result=await db.prepare(`INSERT INTO audit_events(operation_id,actor_user_id,subject_type,subject_id,action,reason,details_json,occurred_at)
    SELECT ?,?,'study_device',?,?,'Learner device management',?,?
    WHERE (${latest}) IS ? AND EXISTS(SELECT 1 FROM app_sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_digest=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expires_at>? AND u.status='active')`)
    .bind(crypto.randomUUID(),userId,userId,"study_"+action,JSON.stringify(state),now,userId,row.operation_id,tokenDigest,userId,now).run();
  if(result.meta.changes===1)return success();
 }
 return fail("devices_changed");
}

// Only a server-generated lease UUID may enter this condition. Check the
// latest owner again in each attempt write, including writes racing a transfer.
export function studyGuard(db:SecurityDatabase,subject:string){
 const key=db.studyLease;
 if(!key)return "1";
 if(!/^[a-f0-9-]{36}$/.test(key))throw Error("Invalid study lease");
 return `(SELECT json_extract(d.details_json,'$.lease.id')='${key}' AND
   json_extract(d.details_json,'$.lease.until')>CAST(strftime('%s','now') AS INTEGER)*1000
   FROM audit_events d WHERE d.subject_type='study_device' AND d.subject_id=${subject}
   ORDER BY d.rowid DESC LIMIT 1)`;
}
export function leasedDatabase(db:SecurityDatabase,key:string):SecurityDatabase{
 return {studyLease:key,prepare:q=>db.prepare(q),batch:s=>db.batch(s),withSession:c=>db.withSession(c)};
}
