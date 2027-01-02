import type {SecurityDatabase} from "./security/database.ts";
import type {StaffMfaPolicy} from "./security/mfa.ts";
import {member} from "./beta-membership.ts";

const fresh=member+" AND s.created_at BETWEEN ?2-600000 AND ?2";
export async function privacyPage(db:SecurityDatabase,id:string,measuring:boolean){
  const current=await db.prepare(`SELECT policy,accepted_at,
    (SELECT enabled FROM beta_opt_in WHERE user_id=b.user_id) enabled,
    (SELECT state FROM beta_erasure WHERE user_id=b.user_id ORDER BY rowid DESC LIMIT 1) state
    FROM beta_members b WHERE user_id=?`).bind(id).first<{policy:string;accepted_at:number;enabled:number;state:string}>();
  if(!current)throw Error("Missing membership");
  const pending=current.state==="requested" || current.state==="review";
  return '<a href="/account">Back to account</a><h1>Privacy and data</h1>'+
    '<p>Terms accepted on '+new Date(current.accepted_at).toUTCString()+' · '+current.policy.replace(/[^a-zA-Z0-9_-]/g,"")+'</p>'+
    '<p><a href="https://certpath.uk/privacy">Privacy notice</a> · <a href="https://certpath.uk/cookies">Cookie information</a> · <a href="https://certpath.uk/terms">Beta terms</a></p>'+
    '<h2>Usage analytics</h2><p>Sharing preference · '+(current.enabled?"On":"Off")+'. Switching off stops future collection. We normally keep recorded events for 12 months.</p>'+
    (current.enabled?'<form method="post"><button name="action" value="withdraw">Stop sharing</button></form>':measuring&&!pending?'<a href="/feedback">Manage optional analytics</a>':"")+
    '<h2>Download my data</h2><p>Export your beta records in JSON. This excludes login secrets, question content and provider records. Keep the file private.</p>'+
    '<p>For downloads and deletion requests, <a href="/sign-in">sign in again</a> if more than ten minutes have passed.</p>'+
    '<form method="post"><button name="action" value="export">Download JSON</button></form>'+
    '<h2>Delete my account</h2>'+
    (pending?'<p>Your deletion request is '+(current.state==="review"?"under review":"pending")+'.</p><form method="post"><button name="action" value="cancel">Cancel deletion request</button></form>':
    '<p>Staff will review your request. Sharing stops immediately. When approved, you lose access and saved beta progress permanently. Some audit and transaction records may be retained. Download your copy first.</p>'+
    '<form method="post"><label>Type DELETE to request deletion <input required name="confirm" autocomplete="off" pattern="DELETE"></label><button name="action" value="request">Request account deletion</button></form>');
}

const exportsByArea={
  membership:"SELECT exam,policy,accepted_at FROM beta_members WHERE user_id=?",
  plan:"SELECT target,hours,experience,confidence,reminders,anchor,revision FROM beta_plans WHERE user_id=?",
  studyDays:"SELECT day FROM beta_plan_days WHERE user_id=?",
  reviews:"SELECT mode,position,attempt,choice,correct,streak,reviewed_at,due_day FROM beta_reviews WHERE user_id=? ORDER BY reviewed_at",
  progress:"SELECT mode,position,revision,choice,confidence,bookmarked,answered_at FROM beta_answers WHERE user_id=?",
  reports:"SELECT mode,position,revision,reason,state,created FROM beta_flags WHERE user_id=?",
  coupon:"SELECT code,redeemed_at FROM beta_redemptions WHERE user_id=?",
  grants:"SELECT feature,source,starts_at,expires_at,revoked_at FROM learner_access_grants WHERE user_id=?",
  feedback:"SELECT kind,topic,detail,submitted FROM beta_feedback WHERE user_id=?",
  preference:"SELECT enabled,since FROM beta_opt_in WHERE user_id=?",
  changes:"SELECT recorded,enabled,policy FROM beta_consent_changes WHERE user_id=?",
  analytics:"SELECT kind,occurred FROM beta_activity WHERE participant IN(SELECT participant FROM beta_opt_in WHERE user_id=?)",
  requests:"SELECT requested,state,updated FROM beta_erasure WHERE user_id=?"
};

export async function privacyAction(db:SecurityDatabase,digest:string,form:URLSearchParams,now:number){
  const action=form.get("action");
  if(form.getAll("action").length!==1)return false;
  if(action==="withdraw"){
    return !!await db.prepare(`UPDATE beta_opt_in SET enabled=0,since=?2
      WHERE user_id IN(SELECT u.id ${member}) RETURNING enabled`).bind(digest,now).first();
  }
  if(action==="request" && form.get("confirm")==="DELETE" && form.getAll("confirm").length===1){
    return !!await db.prepare(`INSERT INTO beta_erasure(id,user_id,requested,state,updated,actor)
      SELECT ?3,u.id,?2,'requested',?2,u.id ${fresh}
      ON CONFLICT DO NOTHING RETURNING id`).bind(digest,now,crypto.randomUUID()).first();
  }
  if(action==="cancel"){
    return !!await db.prepare(`UPDATE beta_erasure SET state='cancelled',updated=?2,actor=user_id
      WHERE user_id IN(SELECT u.id ${member}) AND state IN ('review','requested') RETURNING id`)
      .bind(digest,now).first();
  }
  if(action!=="export")return false;
  const owner=await db.prepare("SELECT u.id "+fresh).bind(digest,now).first<{id:string}>();
  if(!owner)return false;
  const data:Record<string,unknown>={format:"certpath-beta-v1",exportedAt:new Date(now).toISOString(),
    notes:"Timestamps are Unix milliseconds in UTC. Choice is a zero-based option index. This export covers beta data held in the learner application."};
  if(await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='beta_diagnostic'").bind().first()){
    data.diagnosticV1=(await db.prepare("SELECT position,choice,correct,answered_at FROM beta_diagnostic WHERE user_id=? ORDER BY position").bind(owner.id).all()).results;
  }
  for(const [name,sql] of Object.entries(exportsByArea)){
    data[name]=(await db.prepare(sql).bind(owner.id).all()).results;
  }
  if(!await db.prepare("SELECT u.id "+fresh).bind(digest,Date.now()).first())return false;
  return Response.json(data,{headers:{"Content-Disposition":'attachment; filename="certpath-data.json"',
    "Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex"}});
}

export const privacySchema={
  safeParse(input:unknown){
    const v=input as {id:string;action:string;confirmation?:string};
    return typeof v?.id==="string" && /^[a-f0-9-]{36}$/.test(v.id) &&
      (v.action==="review" || (v.action==="purged" && v.confirmation==="ERASE "+v.id))
      ? {success:true as const,data:v}
      : {success:false as const,error:{issues:[{path:["action"],code:"custom"}]}};
  }
};
export async function processRequest(db:SecurityDatabase,digest:string,actor:string,policy:StaffMfaPolicy,now:number,input:unknown){
  const parsed=privacySchema.safeParse(input);
  if(!parsed.success || !policy.allowedMethods.length)return false;
  const {id,action}=parsed.data;
  return !!await db.prepare(`UPDATE beta_erasure SET state=?,actor=?,updated=?
    WHERE id=? AND state=? AND user_id!=? AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=beta_erasure.user_id)
    AND EXISTS(SELECT 1 FROM app_sessions s JOIN users u ON s.user_id=u.id JOIN staff_roles r ON r.user_id=u.id
    WHERE s.token_digest=? AND s.user_id=? AND u.status='active' AND r.active=1 AND r.role='global_admin'
    AND s.revoked_at IS NULL AND s.expires_at>? AND s.mfa_verified_at BETWEEN ? AND ?
    AND s.mfa_method IN (${policy.allowedMethods.map(()=>"?").join(",")})) RETURNING id`)
    .bind(action,actor,now,id,action==="review"?"requested":"review",actor,digest,actor,now,
      now-Math.min(600000,policy.maxAgeMs),now,...policy.allowedMethods).first();
}

export async function privacyQueue(db:SecurityDatabase){
  return (await db.prepare(`SELECT id,user_id,requested,state,updated FROM beta_erasure
    WHERE state IN ('requested','review') ORDER BY requested LIMIT 100`).bind().all()).results;
}
