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

function week(p:Plan,now:number,rows:Evidence[],done=false){
  const days=schedule(p,now,rows);
  if(!days.length) return '<p>Your target date has arrived. Update it to continue planning.</p>';
  const today=days[0];
  if(done)return '<p>'+levels[p.experience]+' · '+p.hours+' hours per week · UTC</p>'+
    (days[1]?'<h3>Tomorrow · '+days[1].minutes+' min</h3><strong>'+domains[days[1].topic][0]+'</strong><p>'+domains[days[1].topic][1]+'</p>':
      '<p>Your last planned study day is complete.</p>');
  const task=["Read the core concepts, then explain them in your own words.",
    "Apply the concept to a situation you have seen at work.",
    "Compare two approaches and justify the trade-offs to a risk owner."][p.experience];
  return '<p>'+levels[p.experience]+' · '+p.hours+' hours per week · UTC</p>'+
    '<h3>Today · '+today.minutes+' min</h3><b>'+domains[today.topic][0]+'</b><p>'+today.reason+'</p><p>'+
    domains[today.topic][1]+' '+task+'</p>'+
    '<details><summary>Upcoming study sessions</summary><ol>'+days.map(d=>'<li>'+date(d.day)+' · '+d.minutes+' min · '+domains[d.topic][0]+'</li>').join("")+'</ol></details>'+
    '<small>Daily topics adapt to confidence and practice mistakes. The sample questions follow a fixed order.</small>';
}

// Calendar days match the server's UTC day and the plan's original seven-day cycle.
export function studyWeek(p:Plan,now:number,marked:Set<string>){
  const today=iso(now),start=Date.parse(p.anchor);
  const offset=Math.max(0,Math.floor((Date.parse(today)-start)/(7*day)));
  const first=start+offset*7*day;
  const days=Array.from({length:7},(_,i)=>iso(first+i*day)).filter(d=>!p.target || d<p.target);
  if(!days.length || (p.target && today>=p.target))return "";
  const completed=days.filter(d=>d<=today && marked.has(d)).length;
  const minutes=Math.floor(days.length*p.hours*60/7);
  const cells=days.map(d=>{
    const done=d<=today && marked.has(d);
    const status=done?"Completed":d===today?"Today":d<today?"Unmarked":"Upcoming";
    const label=new Date(d).toLocaleDateString("en-GB",{weekday:"short",timeZone:"UTC"});
    return '<li class="'+(done?"finished":"")+'"'+(d===today?' aria-current="date"':'')+
      '><time datetime="'+d+'">'+label+'<br>'+Number(d.slice(-2))+'</time>'+
      '<span aria-hidden="true">'+(done?"✓":d===today?"●":"–")+'</span><span class="sr">'+status+'</span></li>';
  });
  return '<section class="week"><h2>This study week</h2><p>'+date(days[0])+' – '+date(days[days.length-1])+
    ' · UTC</p><ol class="strip">'+cells.join("")+'</ol><strong>'+completed+' of '+days.length+
    ' sessions marked complete</strong><progress aria-label="Weekly sessions completed" value="'+completed+
    '" max="'+days.length+'"></progress><small>'+minutes+' minutes planned · Time spent is not tracked.</small></section>';
}

function practiceTrend(rows:Evidence[]){
  if(!rows.length)return "";
  const correct=(set:Evidence[])=>set.filter(row=>row.correct===1).length;
  const latest=rows.slice(-5),previous=rows.slice(-10,-5);
  return '<p><strong>'+correct(rows)+' of '+rows.length+' practice answers correct</strong></p>'+
    (rows.length>=10?'<p>Latest five · '+correct(latest)+'/5 &nbsp; Previous five · '+correct(previous)+'/5</p>':
      '<p>Answer '+(10-rows.length)+' more to compare two sets of five.</p>');
}

type DomainAnswer=Evidence & {confidence?:string|null;last_correct?:number|null};

export function domainSummary(rows:DomainAnswer[],diagnostic:Evidence[]=[],free=true){
  const practice=[...new Map(rows.filter(r=>Number.isInteger(r.position)&&r.position>=1&&r.position<=topics.length)
    .map(r=>[r.position,r] as const)).values()];
  const complete=diagnostic.length===24 && Array.from({length:24},(_,i)=>i+1)
    .every(pos=>diagnostic.some(r=>r.position===pos));
  const scores=domains.map(([name,task],index)=>{
    const sample=practice.filter(r=>topics[r.position-1]===index);
    const baseline=complete?diagnostic.filter(r=>Math.floor((r.position-1)/3)===index):[];
    const count=sample.length+baseline.length;
    const correct=(set:Evidence[])=>set.filter(r=>r.correct===1).length;
    const right=correct(sample)+correct(baseline);
    const uncertain=sample.filter(r=>r.correct && (r.confidence==="guess"||r.confidence==="unsure")).length;
    const retries=sample.filter(r=>r.last_correct!=null);
    const label=count<4?"More evidence needed":right/count<0.6?"Review first":
      right/count>=0.8 && !uncertain?"Early strength":"Keep practising";
    return {name,task,count,right,label,uncertain,sample,baseline,retries,correct};
  });
  const covered=scores.filter(s=>s.count>=4).length;
  const focus=[...scores].sort((a,b)=>
    (b.count-b.right)-(a.count-a.right)||b.uncertain-a.uncertain||a.count-b.count)[0];
  const guidance=focus.count>focus.right?
    'Review your missed answers in '+focus.name+' first. Standard adds fresh practice questions so you can check whether the reasoning transfers.':
    focus.uncertain?'Explain your uncertain answers in '+focus.name+' before trying fresh questions with Standard.':
    practice.length===topics.length?'You have finished the free practice set. Standard timed mocks let you practise pacing across a longer session.':
    'Continue free practice to cover more domains. Standard adds timed mocks when you want to practise under a time limit.';
  const tiles=scores.map(({name,task,count,right,label,uncertain,sample,baseline,retries,correct})=>
    '<div><details><summary><strong>'+name+'</strong><br>'+label+' · '+right+'/'+count+
    '</summary><p>Practice · '+correct(sample)+' of '+sample.length+' correct'+
    (complete?'<br>Diagnostic · '+correct(baseline)+' of 3 correct':'')+
    '<br>Correct but uncertain · '+uncertain+' (practice only)'+
    (retries.length?'<br>Latest retries · '+retries.filter(r=>r.last_correct===1).length+' of '+retries.length+' correct, excluded from score':'')+
    '</p><p>'+task+'</p></details></div>').join("");
  return '<section id="progress"><h2>Practice by domain</h2><p>'+
    scores.filter(s=>s.count).length+' of '+domains.length+' domains attempted · '+covered+
    ' of 8 with enough answers for an early indication.</p>'+
    '<progress aria-label="Domains with four or more answers" max="8" value="'+covered+'"></progress>'+
    '<p>Exam readiness · Insufficient evidence. This sample is too small to estimate exam readiness.</p>'+
    (practice.length||complete?'<p><strong>Suggested focus · '+focus.name+'</strong><br>'+focus.task+'</p>':
      '<p><a href="#free">Start practice</a> to find your first focus area.</p>')+
    '<details><summary>How these suggestions work</summary><p>Each first practice answer counts once.'+
    (complete?' Your completed diagnostic also counts.':'')+
    ' Mocks and retries are excluded. Below four answers we show counts only. From four answers, below 60% suggests review. At least 80% suggests an early strength unless you guessed or felt unsure on a correct practice answer. Otherwise keep practising.</p>'+
    '<p>Focus starts with the most missed questions, then uncertain correct answers, then the least coverage. These are study suggestions, not exam cut-offs.</p></details>'+
    practiceTrend(practice)+'<div class="domains">'+tiles+'</div>'+
    (free && (practice.length>=5 || complete)?'<p>'+guidance+'</p><a href="#standard">Compare CISSP plans</a>':'')+'</section>';
}

type Activity={stamp:string;answers:number;reviews:number;planned:number};

async function momentum(db:SecurityDatabase,id:string,now:number){
  const history=await db.prepare(`SELECT stamp,sum(a) answers,sum(r) reviews,max(p) planned FROM (
    SELECT day stamp,0 a,0 r,1 p FROM beta_plan_days WHERE user_id=?
    UNION ALL SELECT date(answered_at/1000,'unixepoch'),1,0,0 FROM beta_answers WHERE user_id=? AND answered_at<=?
    UNION ALL SELECT date(answered_at/1000,'unixepoch'),1,0,0 FROM beta_diagnostic WHERE user_id=? AND answered_at<=?
    UNION ALL SELECT date(reviewed_at/1000,'unixepoch'),0,1,0 FROM beta_reviews WHERE user_id=? AND reviewed_at<=?
  ) WHERE stamp<=? GROUP BY stamp ORDER BY stamp`)
    .bind(id,id,now,id,now,id,now,iso(now)).all<Activity>();
  return activityCard(history.results,now);
}

export function activityCard(history:Activity[],now:number){
  const today=iso(now);
  const days=new Map(history.filter(row=>row.stamp<=today).map(row=>[row.stamp,row]));
  let previous="",run=0,best=0,week=0,retries=0;
  for(const stamp of [...days.keys()].sort()){
    run=previous===iso(Date.parse(stamp)-day)?run+1:1;
    best=Math.max(best,run);
    previous=stamp;
    if(stamp>=iso(now-6*day))week++;
    retries+=days.get(stamp)!.reviews;
  }
  const current=previous>=iso(now-day)?run:0;
  const badges:[string,boolean][]=[
    ["First study day",days.size>0],["Three days in a row",best>=3],
    ["First revision retry",retries>0],["Ten study days",days.size>=10]
  ];
  const next=[1,3,5,10,20,30].find(n=>n>days.size)??(Math.floor(days.size/10)+1)*10;
  const cells=Array.from({length:28},(_,index)=>{
    const stamp=iso(now-(27-index)*day),row=days.get(stamp);
    const label=new Date(stamp).toLocaleDateString("en-GB",{weekday:"short",timeZone:"UTC"});
    return '<li class="'+(row?"finished":"")+'"'+(stamp===today?' aria-current="date"':'')+
      '><time datetime="'+stamp+'">'+label+'<br>'+Number(stamp.slice(-2))+'</time>'+
      '<span class="sr">'+date(stamp)+(row?" studied":" no activity")+'</span>'+(row?" ✓":"")+'</li>';
  });
  const entries=[...days.keys()].filter(d=>d>=iso(now-27*day)).sort().reverse().map(d=>{
    const row=days.get(d)!;
    return '<details><summary>'+date(d)+'</summary><p>New answers · '+row.answers+
      ' · Retries · '+row.reviews+(row.planned?' · Plan session completed':'')+'</p></details>';
  });
  const duration=(n:number)=>n+(n===1?" day":" days");
  return '<section id="momentum"><h2>Study momentum</h2><p><strong>Current streak · '+duration(current)+
    '</strong> · Personal best · '+duration(best)+'</p><p>Weekly challenge · Study on 3 different days in the last 7 (UTC). '+week+
    ' active'+(week>=3?' · Goal reached':'')+'</p><progress aria-label="Active days towards three-day goal" max="3" value="'+Math.min(week,3)+'"></progress>'+
    '<p>Study days · '+days.size+' · Next milestone · '+next+'</p>'+
    '<details><summary>My badges · '+badges.filter(([,earned])=>earned).length+' of 4 earned</summary><ul>'+
    badges.map(([name,earned])=>'<li>'+(earned?"✓ Earned":"In progress")+' · '+name+'</li>').join("")+'</ul></details>'+
    '<details><summary>Study calendar · Last 28 days</summary><p>'+date(iso(now-27*day))+' – '+date(today)+
    ' · UTC. A tick marks a day with a sample or diagnostic answer, a retry or a completed plan session. Each day counts once.</p>'+
    '<ol class="strip">'+cells.join("")+'</ol>'+(entries.length?'<p>Choose a date below to see your activity.</p>'+entries.join(""):'<a href="#free">Explore practice</a>')+'</details></section>';
}

export async function planCard(db:SecurityDatabase,id:string,now:number){
  const p=await read(db,id);
  const activity=await momentum(db,id,now);
  if(!p) return '<section><h2>Welcome to CertPath</h2><p>Set your weekly hours and tell us which domains need attention. An exam date is optional.</p><a href="/plan">Create my study plan</a> · <a href="#free">Skip to practice</a></section>'+activity;
  const rows=(await evidence(db,id)).results;
  const today=iso(now);
  const stats=await db.prepare("SELECT count(*) total,max(day) latest FROM beta_plan_days WHERE user_id=?").bind(id).first<{total:number;latest:string|null}>();
  const done=stats?.latest===today;
  const recent=await db.prepare("SELECT day FROM beta_plan_days WHERE user_id=? AND day BETWEEN ? AND ?")
    .bind(id,iso(now-6*day),today).all<{day:string}>();
  const calendar=studyWeek(p,now,new Set(recent.results.map(r=>r.day)));
  const left=p.target?Math.round((Date.parse(p.target)-Date.parse(today))/day):null;
  const active=left===null||left>0;
  return '<div class="daily"><section class="focus"><h2>My study plan</h2>'+
    (p.target?'<p>Target · '+date(p.target)+(active?' · '+left+(left===1?' day left':' days left'):left===0?' · Exam today':' · Exam date passed')+'</p>':'')+
    (active && p.reminders && !done?'<p role="status">Reminder · Today’s study session is still open.</p>':'')+
    week(p,now,rows,done)+
    (active && !done?'<form action="/plan/done" method="post"><input type="hidden" name="day" value="'+today+'"><input type="hidden" name="revision" value="'+p.revision+'"><button>Mark today complete</button></form>':done?'<p role="status">Today’s session completed.</p>':'')+
    '<a href="/plan">Edit study plan</a></section><div>'+calendar+'<section><h3>Milestones</h3><p>Study days completed · '+(stats?.total??0)+'</p><progress max="25" value="'+rows.length+'" aria-label="Practice answers"></progress><p>'+
    (rows.length===25?"Practice set complete":rows.length+" of 25 practice answers saved. Next goal · "+([5,10,15,20,25].find(n=>n>rows.length)))+
    '</p></section></div></div>'+activity;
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
