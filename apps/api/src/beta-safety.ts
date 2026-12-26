import {canStartSample} from "./beta-membership.ts";
import { studyDeviceCommand } from "@certpath/contracts";
import { studyDevice } from "./security/study-lease.ts";
import type { SecurityDatabase } from "./security/database.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";

type Limiter={limit(input:{key:string}):Promise<{success:boolean}>};
type Warning="identity_limit"|"challenge_failed"|"coupon_limit"|"study_limit"|"device_limit"|"service_error";
export async function warning(db:SecurityDatabase,limit:Limiter,kind:Warning,now:number){
  // Coalesce before storage, so repeated denials cannot drive a write per request.
  try {
    if((await limit.limit({key:"warning:"+kind})).success)
      await db.prepare("INSERT OR IGNORE INTO beta_warnings VALUES (?,?)")
        .bind(kind,Math.floor(now/300000)*300000).run();
  } catch { /* a monitoring failure cannot change an access decision */ }
}

export async function intake(db:SecurityDatabase){
  return !!await db.prepare("SELECT 1 FROM beta_brake WHERE id=1 AND paused=0").first();
}

export const brakeSchema={
  safeParse(value:unknown){
    const v=value as {paused:boolean;revision:number};
    return typeof v?.paused==="boolean" && Number.isSafeInteger(v.revision) && v.revision>=0
      ? {success:true as const,data:v}
      : {success:false as const,error:{issues:[{path:["revision"],code:"custom"}]}};
  }
};

export async function brake(db:SecurityDatabase,digest:string,actor:string,policy:StaffMfaPolicy,now:number,paused:boolean,revision:number){
  if(!policy.allowedMethods.length)return false;
  return !!await db.prepare(`UPDATE beta_brake SET paused=?,actor=?,changed=?,revision=revision+1
    WHERE id=1 AND revision=? AND paused!=? AND EXISTS(
      SELECT 1 FROM app_sessions s JOIN users u ON u.id=s.user_id JOIN staff_roles r ON r.user_id=u.id
      WHERE s.token_digest=? AND s.user_id=? AND s.revoked_at IS NULL AND s.expires_at>?
      AND u.status='active' AND r.active=1 AND r.role='global_admin'
      AND s.mfa_verified_at BETWEEN ? AND ? AND s.mfa_method IN (${policy.allowedMethods.map(()=>"?").join(",")}))
    RETURNING revision`).bind(Number(paused),actor,now,revision,Number(paused),digest,actor,now,
      now-policy.maxAgeMs,now,...policy.allowedMethods).first();
}

export async function safetyReport(db:SecurityDatabase,now:number){
  const since=now-86400000;
  const state=await db.prepare(`SELECT paused,revision,changed,
    (SELECT count(*) FROM beta_members) members,
    (SELECT count(*) FROM beta_redemptions WHERE redeemed_at>=?1) claims,
    (SELECT count(*) FROM beta_answers WHERE answered_at>=?1) answers,
    (SELECT count(*) FROM beta_logins WHERE expires_at>?2) pending,
    (SELECT count(*) FROM beta_current WHERE state='published') published
    FROM beta_brake WHERE id=1`).bind(since,now).first();
  if(!state)throw Error("Missing intake control");
  const alerts=await db.prepare("SELECT kind,count(*) windows,max(bucket) latest FROM beta_warnings WHERE bucket>=? GROUP BY kind ORDER BY latest DESC")
    .bind(since).all();
  return {state,alerts:alerts.results};
}

export async function manageDevices(db:SecurityDatabase,req:Request,userId:string,tokenDigest:string,secret:string,now:number,diagnostic=false){
  const headers=new Headers();
  const principal={userId,tokenDigest,csrfSecret:new TextEncoder().encode(secret)};
  const browser={cookies:req.headers.get("Cookie"),agent:req.headers.get("User-Agent")??"",set:(value:string)=>headers.append("Set-Cookie",value)};
  const result=await studyDevice(db,principal,browser,{action:"status"},now);
  const fail=(message:string)=>({headers,status:409,body:message+' <a href="/devices">Review study devices</a>'});
  if(!result.ok)return fail("Sign in again.");
  if(req.method==="POST"){
    const length=Number(req.headers.get("Content-Length"));
    if(!(length>0 && length<=256) || req.headers.get("Content-Type")?.split(";")[0]!=="application/x-www-form-urlencoded")return fail("Invalid submission.");
    const form=new URLSearchParams(await req.text());
    const next=form.get("next");
    if(next==="diagnostic" && !diagnostic)return fail("Diagnostic unavailable.");
    if((next==="practice" || next==="mock") && ["claim","transfer"].includes(form.get("action")??"")){
      const saved=await db.prepare("SELECT count(*) n FROM beta_answers WHERE user_id=? AND mode=?")
        .bind(userId,next).first<{n:number}>();
      if(!saved || !await canStartSample(db,next,saved.n))
        return fail('Next question under review. <a href="/account">Back to account</a>');
    }
    form.delete("next");
    const command=studyDeviceCommand.safeParse(Object.fromEntries(form));
    if(!command.success || command.data.action==="renew")return fail("Invalid device change.");
    const update=await studyDevice(db,principal,browser,command.data,now);
    if(!update.ok)return {...fail(update.error==="device_limit"?"Two browsers already registered. Remove one first.":
      update.error==="verify_device"?"Sign in again to verify this browser.":"Study is active elsewhere or the device list changed."),error:update.error};
    headers.set("Location",next==="practice"||next==="mock"||next==="revision"||next==="diagnostic"?"/sample/"+next:"/devices");
    return {headers,status:303,body:""};
  }
  const state=result.data;
  const action=(name:string,label:string,field:string,value:string)=>
    '<form method="post"><input type="hidden" name="'+field+'" value="'+value+'"><button name="action" value="'+name+'">'+label+'</button></form>';
  return {headers,status:200,body:'<a href="/account">Back to account</a><h1>Study devices</h1><p>Two browsers can be registered. Only one study session can be active. Removing a browser stops its study session. Sign in again to manage devices after 15 minutes.</p>'+
    (state.lease?action(state.mine?"release":"transfer",state.mine?"End study session":"Transfer study here","lease",state.lease):"<p>No active study session.</p>")+
    state.devices.map(d=>'<section><b>'+d.label+'</b>'+(d.current?" · This browser":"")+(d.owner?" · Active":"")+
      '<p>Last active · '+new Date(d.last).toUTCString()+'</p>'+action("remove","Remove browser","device",d.id)+'</section>').join("")};
}
