import {candidateFor} from "./beta-candidates.ts";
import type { SecurityDatabase } from "./security/database.ts";
import { certificationGuard } from "./security/capabilities.ts";
import type { StaffMfaPolicy } from "./security/mfa.ts";

type Command={mode:string;position:number;revision:number;action:string;id?:string;body?:unknown[]};
export const qualitySchema={
  safeParse(value:unknown){
    const c=value as Command,b=c?.body;
    const invalid={success:false as const,error:{issues:[{path:["action"],code:"custom"}]}};
    if(!c || !["mock","practice"].includes(c.mode) || !Number.isSafeInteger(c.position) ||
      !Number.isSafeInteger(c.revision) || !["review","publish","withdraw","revise","investigating","confirmed","dismissed"].includes(c.action))return invalid;
    if(c.action==="revise" && (!Array.isArray(b) || b.length!==7 ||
      b.some((item,i)=>i===5 ? typeof item!=="number" || ![0,1,2,3].includes(item):
      typeof item!=="string" || !item.trim() || item.length>1200) ||
      new Set(b.slice(1,5).map(v=>String(v).trim().toLowerCase())).size!==4))return invalid;
    return {success:true as const,data:c};
  }
};

export async function decide(db:SecurityDatabase,actor:string,digest:string,cert:string,policy:StaffMfaPolicy,now:number,c:Command){
  if(!qualitySchema.safeParse(c).success)return false;
  const guard=certificationGuard(digest,cert,null,now,policy);
  const keys=[c.mode,c.position,c.revision];
  if(["investigating","confirmed","dismissed"].includes(c.action)){
    if(typeof c.id!=="string")return false;
    return !!await db.prepare(`UPDATE beta_flags SET state=?,actor=?,changed=?
      WHERE id=? AND mode=? AND position=? AND revision=? AND state=? AND ${guard.sql}
      RETURNING id`).bind(c.action,actor,now,c.id,...keys,c.action==="investigating"?"open":"investigating",...guard.values).first();
  }
  if(c.action==="revise"){
    return !!await db.prepare(`INSERT INTO beta_items(mode,position,revision,body,author,changed)
      SELECT mode,position,revision+1,?,?,? FROM beta_current
      WHERE mode=? AND position=? AND revision=? AND state IN ('draft','withdrawn')
      AND ${guard.sql} RETURNING revision`).bind(JSON.stringify(c.body),actor,now,...keys,...guard.values).first();
  }
  const state=c.action==="review"?"reviewed":c.action==="publish"?"published":"withdrawn";
  return !!await db.prepare(`UPDATE beta_items SET state=?,actor=?,changed=?,
    reviewer=CASE WHEN ?='reviewed' THEN ? ELSE reviewer END,
    publisher=CASE WHEN ?='published' THEN ? ELSE publisher END
    WHERE mode=? AND position=? AND revision=? AND
      ((?='reviewed' AND state='draft') OR (?='published' AND state='reviewed' AND reviewer IS NOT NULL)
        OR (?='withdrawn' AND state IN ('published','reviewed')))
      AND revision=(SELECT max(v.revision) FROM beta_items v WHERE v.mode=beta_items.mode AND v.position=beta_items.position)
      AND ${guard.sql} RETURNING revision`).bind(state,actor,now,state,actor,state,actor,...keys,state,state,state,...guard.values).first();
}

export async function qualityReport(db:SecurityDatabase){
  const items=await db.prepare(`SELECT i.mode,i.position,i.revision,i.state,i.body,i.changed,
    count(a.choice) n,coalesce(sum(a.correct),0) correct,
    count(CASE WHEN a.choice=0 THEN 1 END) a,count(CASE WHEN a.choice=1 THEN 1 END) b,
    count(CASE WHEN a.choice=2 THEN 1 END) c,count(CASE WHEN a.choice=3 THEN 1 END) d
    FROM beta_items i LEFT JOIN beta_answers a USING(mode,position,revision)
    GROUP BY i.mode,i.position,i.revision ORDER BY i.mode DESC,i.position,i.revision DESC`).bind().all<Parameters<typeof candidateFor>[0]>();
  const reports=await db.prepare(`SELECT id,mode,position,revision,reason,state,created FROM beta_flags
    ORDER BY CASE state WHEN 'investigating' THEN 0 WHEN 'open' THEN 1 ELSE 2 END,created LIMIT 100`).bind().all();
  return {items:items.results.map(row=>({...row,candidate:candidateFor(row)})),reports:reports.results};
}
