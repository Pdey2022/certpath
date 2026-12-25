import type { SecurityDatabase } from "./security/database.ts";
import { member } from "./beta-membership.ts";

const day=86400000;
const iso=(time:number)=>new Date(time).toISOString().slice(0,10);
const date=(value:string)=>new Date(value).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const levels=["New to security","Some practical experience","Experienced practitioner"];
export const domains=[
  ["Security and Risk Management","Explain who owns a risk and how to document acceptance."],
  ["Asset Security","Trace a customer record from collection to disposal."],
  ["Security Architecture and Engineering","Sketch a resilient design and identify shared failure points."],
  ["Communication and Network Security","Draw a boundary between two networks and list permitted flows."],
  ["Identity and Access Management","Compare the access needs of a new starter and a leaver."],
  ["Security Assessment and Testing","Describe the evidence needed to verify a control fix."],
  ["Security Operations","Put incident response activities in order and explain the handovers."],
  ["Software Development Security","Map a data flow and identify where to review changes."]
];
// One primary topic for each immutable V1 practice position.
export const topics=[0,0,1,1,4,4,4,4,4,0,0,6,2,3,2,2,6,6,6,6,7,7,5,6,0];
type Plan={target:string|null;hours:number;experience:number;confidence:string;reminders:number;anchor:string;revision:number};
type Evidence={position:number;correct:number};
type Entry={day:string;minutes:number;topic:number;reason:string};

export function schedule(p:Plan,now:number,rows:Evidence[]):Entry[] {
  const start=Date.parse(iso(now));
  const elapsed=Math.max(0,Math.round((start-Date.parse(p.anchor))/day));
  const remaining=p.target?Math.round((Date.parse(p.target)-start)/day):Infinity;
  const ranked=domains.map((_,index)=>{
    const seen=rows.filter(r=>topics[r.position-1]===index);
    const misses=seen.filter(r=>!r.correct).length;
    const confidence=Number(p.confidence[index]);
    return {index,score:3-confidence+3*misses/(seen.length+1),
      reason:misses ? "Review "+misses+" missed practice "+(misses===1?"answer":"answers")+" in this domain." :
        confidence===1?"You marked this domain as low confidence.":"Scheduled for regular review."};
  }).sort((a,b)=>b.score-a.score||a.index-b.index);
  // A ten-day rotation covers every domain and repeats the two priorities.
  const cycle=[0,1,2,3,0,4,5,1,6,7];
  const result:Entry[]=[];
  for(let i=0;i<Math.min(7,remaining);i++){
    const slot=(i+elapsed)%7;
    const minutes=Math.floor((slot+1)*p.hours*60/7)-Math.floor(slot*p.hours*60/7);
    const rank=remaining-i<=3 ? (Math.min(remaining,3)-(remaining-i)) : cycle[(elapsed+i)%cycle.length];
    const focus=ranked[rank];
    result.push({day:iso(start+i*day),minutes,topic:focus.index,reason:focus.reason});
  }
  return result;
}

function parse(form:URLSearchParams,now:number):Plan|null {
  const get=(k:string)=>form.getAll(k).length===1?form.get(k):null;
  const target=get("target"),hours=get("hours"),experience=get("experience"),revision=get("revision");
  const confidence=domains.map((_,i)=>get("d"+i)).join("");
  if(target===null || (target!=="" && (!/^\d{4}-\d{2}-\d{2}$/.test(target) ||
      !Number.isFinite(Date.parse(target)) || iso(Date.parse(target))!==target || target<=iso(now))) ||
      !hours || !/^([1-9]|[1-3]\d|40)$/.test(hours) || !experience || !/^[012]$/.test(experience) ||
      !revision || !/^\d{1,9}$/.test(revision) || !/^[123]{8}$/.test(confidence) ||
      domains.some((_,i)=>!/^[123]$/.test(get("d"+i)??"")) ||
      (form.has("reminders") && get("reminders")!=="1")) return null;
  return {target:target||null,hours:+hours,experience:+experience,confidence,
    revision:+revision,anchor:iso(now),reminders:Number(form.has("reminders"))};
}

function read(db:SecurityDatabase,id:string){
  return db.prepare("SELECT * FROM beta_plans WHERE user_id=?").bind(id).first<Plan>();
}
function evidence(db:SecurityDatabase,id:string){
  return db.prepare("SELECT position,correct FROM beta_answers WHERE user_id=? AND mode='practice' ORDER BY position").bind(id).all<Evidence>();
}
function options(labels:string[],value:number,base=0){
  return labels.map((label,i)=>'<option value="'+(base+i)+'"'+(value===i+base?' selected':'')+'>'+label+'</option>').join("");
}
const back='<a href="/account">Back to account</a>';
export async function wizard(db:SecurityDatabase,id:string,now:number){
  const p=await read(db,id);
  return back+'<h1>Plan your CISSP study</h1><p>Step 1 of 2 · Choose a pace. You can change it later.</p>'+
    '<form method="post" action="/plan/preview"><input type="hidden" name="revision" value="'+(p?.revision??0)+'">'+
    '<label>Exam date (optional)<input name="target" type="date" min="'+iso(now+day)+'" value="'+(p?.target??"")+'"></label>'+
    '<label>Hours per week<input type="number" name="hours" required min="1" max="40" value="'+(p?.hours??5)+'"></label>'+
    '<label>Experience<select name="experience">'+options(levels,p?.experience??0)+'</select></label>'+
    '<fieldset><legend>How confident are you?</legend>'+domains.map(([name],i)=>
      '<label>'+name+'<select name="d'+i+'" required><option value="">Choose a level</option>'+
      options(["Low","Moderate","High"],Number(p?.confidence[i]),1)+'</select></label>').join("")+'</fieldset>'+
    '<label><input type="checkbox" name="reminders" value="1" '+(p?.reminders?"checked":"")+'> Show study reminders on my dashboard</label>'+
    '<button>Preview my week</button></form><a href="/account">Skip for now</a>';
}

function week(p:Plan,now:number,rows:Evidence[]){
  const days=schedule(p,now,rows);
  if(!days.length) return '<p>Your target date has arrived. Update it to continue planning.</p>';
  const today=days[0];
  const task=["Read the core concepts, then explain them in your own words.",
    "Apply the concept to a situation you have seen at work.",
    "Compare two approaches and justify the trade-offs to a risk owner."][p.experience];
  return '<p>'+levels[p.experience]+' · '+p.hours+' hours per week · UTC</p>'+
    '<h3>Today · '+today.minutes+' min</h3><b>'+domains[today.topic][0]+'</b><p>'+today.reason+'</p><p>'+
    domains[today.topic][1]+' '+task+'</p>'+
    '<ol>'+days.map(d=>'<li>'+date(d.day)+' · '+d.minutes+' min · '+domains[d.topic][0]+'</li>').join("")+'</ol>'+
    '<small>Daily topics adapt to confidence and practice mistakes. The sample questions follow a fixed order.</small>';
}

export function domainSummary(rows:Evidence[]){
  const scores=domains.map(([name],index)=>{
    const seen=rows.filter(row=>topics[row.position-1]===index);
    const right=seen.filter(row=>row.correct===1).length;
    return '<div><strong>'+name+'</strong><br>'+
      (seen.length ? right+' of '+seen.length+' correct' : 'No answers yet')+'</div>';
  });
  return '<section id="progress"><h2>Practice by domain</h2><p>'+
    new Set(rows.map(row=>topics[row.position-1])).size+' of '+domains.length+
    ' domains attempted. This sample is too small to estimate exam readiness.</p>'+
    '<div class="domains">'+scores.join("")+'</div></section>';
}

export async function planCard(db:SecurityDatabase,id:string,now:number){
  const p=await read(db,id);
  if(!p) return '<section><h2>Welcome to CertPath</h2><p>Set your weekly hours and tell us which domains need attention. An exam date is optional.</p><a href="/plan">Create my study plan</a> · <a href="#free">Skip to practice</a></section>';
  const rows=(await evidence(db,id)).results;
  const today=iso(now);
  const stats=await db.prepare("SELECT count(*) total,max(day) latest FROM beta_plan_days WHERE user_id=?").bind(id).first<{total:number;latest:string|null}>();
  const done=stats?.latest===today;
  const left=p.target?Math.round((Date.parse(p.target)-Date.parse(today))/day):null;
  const active=left===null||left>0;
  return '<section><h2>My study plan</h2>'+
    (p.target?'<p>Target · '+date(p.target)+(active?' · '+left+(left===1?' day left':' days left'):'')+'</p>':'')+
    (active && p.reminders && !done?'<p role="status">Reminder · Today’s study session is still open.</p>':'')+
    week(p,now,rows)+
    (active && !done?'<form action="/plan/done" method="post"><input type="hidden" name="day" value="'+today+'"><input type="hidden" name="revision" value="'+p.revision+'"><button>Mark today complete</button></form>':done?'<p>Today’s session completed.</p>':'')+
    '<h3>Milestones</h3><p>Study days completed · '+(stats?.total??0)+'</p><progress max="25" value="'+rows.length+'" aria-label="Practice answers"></progress><p>'+
    (rows.length===25?"Practice set complete":rows.length+" of 25 practice answers saved. Next goal · "+([5,10,15,20,25].find(n=>n>rows.length)))+
    '</p><a href="/plan">Edit study plan</a></section>';
}

export async function updatePlan(db:SecurityDatabase,id:string,digest:string,path:string,form:URLSearchParams,now:number){
  if(path==="/plan/done"){
    if(form.get("day")!==iso(now)) return false;
    return !!await db.prepare(`INSERT INTO beta_plan_days(user_id,day)
      SELECT u.id,?3 ${member} AND u.id=?4 AND EXISTS(
        SELECT 1 FROM beta_plans p WHERE p.user_id=u.id AND p.revision=?5 AND (target IS NULL OR target>?3))
      ON CONFLICT DO NOTHING RETURNING day`).bind(digest,now,iso(now),id,form.get("revision")).first();
  }
  const p=parse(form,now);
  if(!p) return null;
  if(path==="/plan/preview"){
    const fields:Record<string,string|number>={revision:p.revision,target:p.target??"",hours:p.hours,experience:p.experience};
    if(p.reminders) fields.reminders=1;
    domains.forEach((_,i)=>fields["d"+i]=p.confidence[i]);
    return back+'<h1>Preview your plan</h1><p>Step 2 of 2 · '+(p.target?'Exam on '+date(p.target):'No target date')+'</p>'+
      week(p,now,(await evidence(db,id)).results)+
      '<form method="post" action="/plan/save">'+Object.entries(fields).map(([key,value])=>
      '<input type="hidden" name="'+key+'" value="'+value+'">').join("")+
      '<button>Save study plan</button></form><a href="/plan">Start again</a>';
  }
  if(path!=="/plan/save") return null;
  return !!await db.prepare(`INSERT INTO beta_plans(user_id,target,hours,experience,confidence,reminders,anchor,revision)
    SELECT u.id,?3,?4,?5,?6,?7,?8,1 ${member} AND u.id=?9
      AND (?10=0 OR EXISTS(SELECT 1 FROM beta_plans WHERE user_id=u.id AND revision=?10))
    ON CONFLICT(user_id) DO UPDATE SET target=excluded.target,hours=excluded.hours,
      experience=excluded.experience,confidence=excluded.confidence,reminders=excluded.reminders,
      anchor=excluded.anchor,revision=revision+1 WHERE revision=?10 RETURNING revision`)
    .bind(digest,now,p.target,p.hours,p.experience,p.confidence,p.reminders,p.anchor,id,p.revision).first();
}
