import {studyGuard} from "./security/study-lease.ts";
import type { SecurityDatabase } from "./security/database.ts";
import { holdUntil } from "./security/student-hold.ts";
import { samples } from "./beta-samples.ts";
import { sha256 } from "./cognito-learner-sandbox.ts";

type Mode = keyof typeof samples;
type Answer = {answered_at:number;revision:number;available:number;attempt:number|null;streak:number|null;
  last_correct:number|null;last_choice:number|null;due_day:string|null;confidence:string|null;bookmarked:number;body:string;status:string|null;position:number;choice:number;correct:number};
type Access = {user_id:string;until:number|null;promo:number|null;claimed:number};
export const member = `FROM app_sessions s JOIN users u ON u.id=s.user_id
 JOIN beta_members b ON b.user_id=u.id WHERE s.token_digest=?1
 AND s.revoked_at IS NULL AND s.expires_at>?2 AND u.status='active'
 AND b.exam='CISSP' AND ${holdUntil("u.id")}<=?2
 AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=u.id)`;

export function access(db:SecurityDatabase,digest:string,now:number) {
  return db.prepare(`SELECT u.id user_id,
    (SELECT max(g.expires_at) FROM learner_access_grants g JOIN certifications c ON g.certification_id=c.id
      WHERE c.slug='cissp' AND g.user_id=u.id AND g.feature='standard' AND g.revoked_at IS NULL
      AND g.starts_at<=?2 AND g.expires_at>?2) until,
    (SELECT g.expires_at FROM beta_redemptions r JOIN learner_access_grants g ON g.id=r.grant_id
      WHERE r.user_id=u.id AND g.revoked_at IS NULL AND g.starts_at<=?2) promo,
    EXISTS(SELECT 1 FROM beta_redemptions WHERE user_id=u.id) claimed ${member}`)
    .bind(digest,now).first<Access>();
}

export function membership(a:Access,now:number) {
  const days=(time:number)=>Math.ceil((time-now)/86400000);
  const expiry=a.promo && a.promo>now ? `<p role="status">${days(a.promo)<=7?"Ending soon · ":""}Complimentary access ends in ${days(a.promo)} day${days(a.promo)===1?"":"s"} on ${new Date(a.promo).toUTCString()}. No automatic renewal.</p>`
    : a.claimed ? "<p>Your complimentary access has ended. Your results are saved.</p>" : "";
  return "<h1>CISSP · "+(a.until?"Standard":"Free")+"</h1>"+expiry+
    (a.until ? "<p>Standard access until "+new Date(a.until).toUTCString()+".</p>" :
      "<p>Your free account has no expiry. Keep your results when you upgrade.</p>");
}

async function answers(db:SecurityDatabase,id:string,mode:Mode) {
  return (await db.prepare(`SELECT a.confidence,a.bookmarked,a.position,a.choice,a.correct,a.answered_at,a.revision,i.body,f.state status,
      r.attempt,r.streak,r.correct last_correct,r.choice last_choice,r.due_day,
      EXISTS(SELECT 1 FROM beta_current c WHERE c.mode=a.mode AND c.position=a.position
        AND c.revision=a.revision AND c.state='published') available
    FROM beta_answers a JOIN beta_items i USING(mode,position,revision)
    LEFT JOIN beta_flags f USING(user_id,mode,position,revision)
    LEFT JOIN beta_reviews r ON r.user_id=a.user_id AND r.mode=a.mode AND r.position=a.position AND
      r.attempt=(SELECT max(v.attempt) FROM beta_reviews v WHERE v.user_id=a.user_id AND v.mode=a.mode AND v.position=a.position)
    WHERE a.user_id=? AND a.mode=? ORDER BY a.position`)
    .bind(id,mode).all<Answer>()).results;
}

export async function canStartSample(db:SecurityDatabase,mode:Mode,count:number){
  return count===samples[mode].length || !!await db.prepare(
    "SELECT 1 FROM beta_current WHERE mode=? AND position=? AND state='published'"
  ).bind(mode,count+1).first();
}

type CompletedSession={kind:string;question_count:number};

// A recommendation to explore a different format, never an exam prediction or entitlement.
export function comparePlans(active:boolean,recent:CompletedSession[],offerOpen=false){
  const enough=active && recent.filter(r=>r.kind==="Practice" && r.question_count>=10).length>=2 &&
    recent.some(r=>r.kind==="Timed mock" && r.question_count>=25);
  const offer=!active && offerOpen;
  return '<details id="standard"><summary>Compare CISSP plans</summary>'+
    '<h3>Free'+(active?'':' · Current plan')+'</h3><p>25 practice questions and one 10-question introductory mock. No expiry.</p>'+
    '<h3>Standard'+(active?' · Current plan':'')+'</h3><p>Full practice bank and timed mocks. Your free results stay on this account.</p>'+
    (offer?'<p>Try 30 days with a valid beta coupon. No card or automatic renewal. After the trial you return to Free and keep your results.</p><a href="#coupon">Review coupon</a>':'')+
    '<p>Paid upgrades are closed during beta.</p>'+
    '<h3>Premium · Planned</h3><p>Adaptive exam simulation is unavailable during beta.</p>'+
    (enough?'<p>You have practised in both formats. When Premium launches, consider an adaptive simulation to practise adjusting your pace as question difficulty changes.</p>':'')+
    '</details>';
}

export async function dashboard(db:SecurityDatabase,a:Access,now:number,plan="",summarise?:(rows:Answer[])=>string,offerOpen=false) {
  let cards="",progress="",answered=0;
  const queue:Review[]=[];
  const total=samples.practice.length+samples.mock.length;
  for(const mode of ["practice","mock"] as const) {
    const rows=await answers(db,a.user_id,mode);
    const size=samples[mode].length;
    const available=await canStartSample(db,mode,rows.length);
    answered+=rows.length;
    queue.push(...eligible(rows,mode));
    if(mode==="practice" && summarise) progress=summarise(rows);
    cards+='<section><h3>'+(mode==="practice"?"Practice":"Introductory mock")+'</h3><p>'+
      rows.length+' of '+size+' answered · '+(mode==="mock"?"One untimed attempt":"Feedback after each answer")+
      '</p><progress aria-label="'+mode+' completion" value="'+rows.length+'" max="'+size+'"></progress>'+(available?'<form method="post" action="/devices"><input type="hidden" name="next" value="'+mode+'"><button name="action" value="claim">'+(rows.length===size?"Review results":rows.length?"Continue":"Start")+'</button></form>':'<p class="pending">Next question under review. '+(rows.length?'Your progress is saved.':'Check back later.')+'</p>')+'</section>';
  }
  let html='<nav aria-label="Study"><strong>CertPath</strong><a href="#free">Study</a>'+
    (progress?'<a href="#progress">Progress</a>':'')+'<a href="#account">Account</a></nav>'+
    '<header>'+membership(a,now)+'<strong>'+answered+' of '+total+' free questions answered</strong>'+
    '<progress aria-label="Free study completion" value="'+answered+'" max="'+total+'"></progress></header>'+
    plan+'<h2 id="free">Free study</h2><div class="cards">'+cards+'</div>'+progress;
  if(queue.length) html+='<section><h2>Smart revision</h2>'+reviewSummary(queue,now)+
    '<form method="post" action="/devices"><input type="hidden" name="next" value="revision">'+
    '<button name="action" value="claim">Review saved questions</button></form></section>';
  const past=await db.prepare(`SELECT * FROM (
    SELECT 'Practice' AS kind,completed_at,correct_count,question_count FROM practice_attempts
      WHERE user_id=?1 AND completed_at IS NOT NULL AND certification_id IN (SELECT id FROM certifications WHERE slug='cissp')
    UNION ALL SELECT 'Timed mock',completed_at,correct_count,question_count FROM timed_mock_attempts
      WHERE user_id=?1 AND completed_at IS NOT NULL AND certification_id IN (SELECT id FROM certifications WHERE slug='cissp')
    ) ORDER BY completed_at DESC LIMIT 10`).bind(a.user_id)
    .all<{kind:string;completed_at:number;correct_count:number;question_count:number}>();
  if(past.results.length) html+="<h2>Recent Standard results</h2>"+past.results.map(r=>
    "<p>"+r.kind+" · "+r.correct_count+"/"+r.question_count+" · "+new Date(r.completed_at).toUTCString()+"</p>").join("");
  html+='<h2 id="account">My account</h2>';
  html+=comparePlans(!!a.until,past.results,offerOpen);
  return html;
}

// Vary option order consistently for each learner. Store original option indexes.
async function order(id:string,mode:Mode,pos:number) {
  const hash=await sha256(id+":"+mode+":"+pos);
  return [0,1,2,3].sort((i,j)=>parseInt(hash.slice(i*4,i*4+4),16)-parseInt(hash.slice(j*4,j*4+4),16));
}

export async function save(db:SecurityDatabase,digest:string,a:Access,mode:Mode,pos:number,choice:number,now:number,revision:number,confidence:string|null=null) {
  if(!Number.isInteger(pos)||pos<1||pos>samples[mode].length||
      !Number.isInteger(choice)||choice<0||choice>3) return false;
  if(confidence!==null && !levels.includes(confidence))return false;
  const original=(await order(a.user_id,mode,pos))[choice];
  const row=await db.prepare(`INSERT INTO beta_answers(user_id,mode,position,choice,correct,answered_at,revision,confidence)
    SELECT u.id,?3,?4,?5,(SELECT json_extract(body,'$[5]')=?5 FROM beta_current
      WHERE mode=?3 AND position=?4),?2,?6,?8 ${member} AND u.id=?7 AND ${studyGuard(db,"u.id")}
    AND EXISTS(SELECT 1 FROM beta_current WHERE mode=?3 AND position=?4 AND revision=?6 AND state='published')
    AND ?4=(SELECT count(*)+1 FROM beta_answers WHERE user_id=u.id AND mode=?3)
    ON CONFLICT DO NOTHING RETURNING position`)
    .bind(digest,now,mode,pos,original,revision,a.user_id,confidence).first();
  return !!row;
}

function escape(value:string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
const levels=["confident","unsure","guess"];
const labels=["Confident","Somewhat confident","Guessing"];
const prompts=[
  "Which service would cause the greatest harm if it stayed offline for another day? Check its dependencies before agreeing the recovery order.",
  "Who can commit the organisation to the remaining risk? Check delegated authority before recording acceptance.",
  "What is the smallest dataset that still answers the business question? Consider whether totals alone would work.",
  "Who understands the business impact of disclosure and who applies the handling rules? Separate those responsibilities.",
  "Could one person complete the entire transaction without independent approval? Look for a control that intervenes before payment.",
  "Which permissions would remain if the new role were simply added? Compare actual entitlements with current duties.",
  "Which conditions can change after a role is assigned? Consider both the requester and the environment.",
  "Count independent types of evidence. Would compromising one type undermine both checks?",
  "What decision remains after proving identity? Consider the specific resource and action requested.",
  "Draw a timeline from the last recoverable transaction to the outage. What quantity does the business need to limit?",
  "When must payroll be usable again? Distinguish the service deadline from the amount of data at risk.",
  "What evidence would let the service owner sign off on recovery? Check the usefulness of the restored records.",
  "Trace both systems back to their dependencies. Where do the supposedly independent paths meet?",
  "What stops an unwanted connection? Ask where the traffic policy is enforced.",
  "Identify what changed in the business record. Would the impact still exist if nobody else could read it?",
  "Which alternative can keep serving users while maintenance is in progress? Ask when the team last tested it.",
  "How would you establish which event came first if two regions reported different times?",
  "Can you account for every handover as well as the contents of the evidence?",
  "Does the exercise need to test decisions or interrupt real services? Choose the least disruptive format that meets the goal.",
  "Who owns each follow-up action and how will you verify completion?",
  "At what point can the team identify trust boundaries without waiting for executable code?",
  "Who can challenge the assumptions of the person who wrote the change?",
  "Are you checking the original fix or looking for a recurrence in a later release?",
  "What approved settings should a new device meet before its owner receives it?",
  "Put both figures on the same annual basis. Which cost must the risk owner deduct from the gross saving?",
  "What proportion of all departures met the removal deadline? Consider whether ticket closure proves removal.",
  "What evidence shows the supplier can meet the business deadline in a real handover?",
  "Who has authority to decide whether the business can accept this risk?",
  "Check both the scope of the work and the time window. Which permissions would still be excessive?",
  "When does the control act relative to the event? Distinguish noticing, blocking and repairing.",
  "Could a single incident affect the primary service and every backup? Check independence as well as recovery testing.",
  "Which services must work before the business can use the restored application?",
  "Who will reconsider the exception and when? Check whether the decision can lapse unnoticed.",
  "Does the assessment require a running application or only access to its source or components?",
  "What fresh evidence would persuade an independent auditor that the original issue has been resolved?"
];
function needsReview(r:Answer){
  return !!r.bookmarked || !r.correct || r.confidence==="guess" || r.confidence==="unsure";
}
export function reflection(correct:number,confidence:string|null){
  if(!confidence)return correct?"Explain your reasoning without looking at the answer.":"Revisit the key decision before trying a similar scenario.";
  if(confidence==="guess")return correct?"Correct on a guess. Try explaining why the other options fall short.":"Start with the core concept, then rule out one option at a time.";
  if(confidence==="unsure")return correct?"You chose correctly. Explain why your second choice was weaker.":"Compare your choice with the stated objective before revising.";
  return correct?"You were confident and correct. What change would make a different option stronger?":"High-confidence mistake. Recheck the assumption behind your decision first.";
}
// Bind topic changes to the actual saved stem. Earlier attempts keep their own coaching.
const revisedPrompts=new Map<string,string>([
  ["Logs from three regions use UTC, but clock drift obscures whether access grants precede exports. What best improves timestamp comparability for future investigations?","How would you limit future drift and check the sequence of events already recorded?"],
  ["A storage provider will resell retired drives that held confidential records. Policy permits reuse after verified sanitisation. What evidence should the data owner require before release?","What evidence ties a successful sanitisation result to each drive before release?"],
  ["A gateway normally authorises each request to a restricted service. Its policy engine fails and no cached decision is valid. Policy forbids access without a current grant. Which design preserves that rule?","What should happen to a new request if no current authorisation can be verified?"],
  ["A branch needs to initiate HTTPS sessions to a central server. No new sessions may start from the server towards the branch. Which firewall policy permits the exchange with least exposure?","What distinguishes a reply to an authorised connection from a new inbound session?"],
  ["A team receives a six-month exception to an encryption policy for a legacy archive. Which arrangement best prevents the exception from continuing by default?","What happens if the owner takes no action by the expiry date?"],
]);
function coaching(r:Answer,mode:Mode,review=false){
  const prompt=revisedPrompts.get(JSON.parse(r.body)[0]) ?? prompts[(mode==="mock"?25:0)+r.position-1];
  return '<p class="coach">'+(r.confidence?'<strong>'+labels[levels.indexOf(r.confidence)]+'</strong> · ':"")+
    (review?"First attempt · ":"")+reflection(r.correct,r.confidence)+'</p><details><summary>Think like a security manager</summary><p>'+prompt+'</p></details>'+
    '<form method="post" action="/sample/'+(review?"revision":mode)+'">'+
    '<input type="hidden" name="mode" value="'+mode+'"><input type="hidden" name="position" value="'+r.position+'">'+
    '<button class="bookmark" name="bookmark" value="'+(r.bookmarked?0:1)+'">'+(r.bookmarked?"Remove bookmark":"Bookmark question")+'</button></form>';
}

export async function bookmark(db:SecurityDatabase,digest:string,form:URLSearchParams,now:number){
  const mode=form.get("mode"),position=form.get("position"),value=form.get("bookmark");
  if(form.size!==3 || (mode!=="practice" && mode!=="mock") || !position || !/^[1-9][0-9]?$/.test(position)
    || (value!=="1" && value!=="0"))return false;
  return !!await db.prepare(`UPDATE beta_answers SET bookmarked=?5
    WHERE user_id IN (SELECT u.id ${member} AND ${studyGuard(db,"u.id")})
    AND mode=?3 AND position=?4 AND (?3='practice' OR
    (SELECT count(*) FROM beta_answers m WHERE m.user_id=beta_answers.user_id AND m.mode='mock')=10)
    RETURNING position`).bind(digest,now,mode,Number(position),Number(value)).first();
}

type Review={r:Answer;mode:Mode;due:string};
const utcDay=(ms:number)=>new Date(ms).toISOString().slice(0,10);
const dayMs=86400000;
export function nextReview(now:number,streak:number){
  return utcDay(now+dayMs*[1,3,7,14,30][Math.min(streak,4)]);
}

function eligible(rows:Answer[],mode:Mode):Review[]{
  if(mode==="mock" && rows.length!==samples.mock.length)return [];
  const completed=mode==="mock"?Math.max(...rows.map(r=>r.answered_at)):0;
  return rows.filter(needsReview).map(r=>({r,mode,due:r.due_day??nextReview(Math.max(completed,r.answered_at),0)}));
}
function reviewSummary(queue:Review[],now:number){
  const live=queue.filter(item=>item.r.available);
  const today=utcDay(now);
  const due=live.filter(item=>item.due<=today);
  const next=live.map(item=>item.due).sort()[0];
  const tried=queue.filter(item=>item.r.attempt);
  const missed=tried.filter(item=>!item.r.correct);
  return '<p><strong>'+due.length+' due today or overdue</strong> · '+queue.length+' saved</p>'+
    (!due.length && next?'<p>Next review · '+next+' UTC</p>':'')+
    (tried.length?'<p>Latest retry correct on '+tried.filter(item=>item.r.last_correct).length+' of '+tried.length+' reviewed questions.</p>':'')+
    (missed.length?'<p>Original mistakes answered correctly on the latest retry · '+missed.filter(item=>item.r.last_correct).length+' of '+missed.length+'</p>':'')+
    (live.length<queue.length?'<p>Some saved questions are unavailable for another attempt.</p>':'');
}
async function retryOrder(id:string,mode:Mode,pos:number,attempt:number){
  return order(id+":review:"+attempt,mode,pos);
}
export async function retry(db:SecurityDatabase,digest:string,id:string,form:URLSearchParams,now:number){
  const mode=form.get("mode"),pos=form.get("position"),attempt=form.get("attempt"),choice=form.get("choice");
  if(form.size!==4 || (mode!=="practice" && mode!=="mock") || !pos || !/^[1-9][0-9]?$/.test(pos) ||
    !attempt || !/^[1-9][0-9]{0,6}$/.test(attempt) || choice===null || !/^[0-3]$/.test(choice))return false;
  const item=eligible(await answers(db,id,mode),mode).find(item=>item.r.position===Number(pos));
  if(!item || !item.r.available || item.due>utcDay(now) || (item.r.attempt??0)+1!==Number(attempt))return false;
  const original=(await retryOrder(id,mode,Number(pos),Number(attempt)))[Number(choice)];
  const correct=Number(original===JSON.parse(item.r.body)[5]);
  const streak=correct?(item.r.streak??0)+1:0;
  // Recheck the current publication, membership and device lease in the write.
  // The immutable attempt key prevents simultaneous submissions from double scoring.
  return !!await db.prepare(`INSERT INTO beta_reviews(user_id,mode,position,attempt,choice,correct,streak,reviewed_at,due_day)
    SELECT u.id,?3,?4,?5,?6,?7,?8,?2,?9 ${member} AND u.id=?10 AND ${studyGuard(db,"u.id")}
    AND EXISTS(SELECT 1 FROM beta_answers a JOIN beta_current c USING(mode,position,revision)
      WHERE a.user_id=u.id AND a.mode=?3 AND a.position=?4 AND c.state='published'
      AND (a.bookmarked=1 OR a.correct=0 OR a.confidence IN ('guess','unsure')))
    ON CONFLICT DO NOTHING RETURNING attempt`)
    .bind(digest,now,mode,Number(pos),Number(attempt),original,correct,streak,nextReview(now,streak),id).first();
}

export async function revisionPage(db:SecurityDatabase,id:string,now=Date.now(),focus="",topic?:(pos:number)=>string){
  const queue:Review[]=[];
  for(const mode of ["practice","mock"] as const)queue.push(...eligible(await answers(db,id,mode),mode));
  const rank=(r:Answer)=>r.last_correct===0?0:!r.correct?(r.confidence==="confident"?1:2):r.confidence==="guess"?3:4;
  queue.sort((a,b)=>Number(b.r.available)-Number(a.r.available)||a.due.localeCompare(b.due)||rank(a.r)-rank(b.r));
  let html='<a href="/account">Back to account</a><h1>Review saved questions</h1><p>Mistakes and uncertain answers stay here even if you remove a bookmark. Reviewing does not change your score.</p>';
  if(!queue.length)return html+"<p>No questions to review yet.</p>";
  const today=utcDay(now);
  const due=queue.filter(x=>x.r.available && x.due<=today);
  const first=due[0];
  if(focus==="next" && first){
    const {r,mode}=first;
    const attempt=(r.attempt??0)+1;
    const q=JSON.parse(r.body) as typeof samples.practice[number];
    const indices=await retryOrder(id,mode,r.position,attempt);
    return '<a href="/sample/revision">Back to revision</a><h1>Recall practice</h1><p>'+due.length+' remaining today</p>'+
      '<form method="post" action="/sample/revision"><input type="hidden" name="mode" value="'+mode+'">'+
      '<input type="hidden" name="position" value="'+r.position+'"><input type="hidden" name="attempt" value="'+attempt+'">'+
      '<fieldset><legend>'+escape(q[0])+'</legend>'+indices.map((k,i)=>'<label><input required type="radio" name="choice" value="'+i+'"> '+escape(String(q[k+1]))+'</label>').join("")+
      '</fieldset><button>Check my recall</button></form>';
  }
  html+=reviewSummary(queue,now);
  if(first)html+='<p>Start with '+(first.mode==="practice" && topic?escape(topic(first.r.position)):"your saved "+first.mode+" question")+
    ' · '+(first.r.last_correct===0?"missed on the last retry":!first.r.correct?"missed on the first attempt":"due for another look")+
    '</p><a href="/sample/revision?review=next">Start next review</a>';
  for(const {r,mode,due:date} of queue){
    const q=JSON.parse(r.body) as typeof samples.practice[number];
    const key=mode+"-"+r.position;
    html+='<section id="'+key+'"><small>'+(mode==="practice"?"Practice":"Mock")+' · '+r.position+(r.bookmarked?" · Bookmarked":"")+
      '</small><p>'+(r.available?(date<=today?"Due now":"Next review · "+date+" UTC"):"Retry unavailable")+'</p>'+
      (r.attempt?'<p><strong>Latest retry · '+(r.last_correct?"Correct":"Incorrect")+'</strong> · '+r.streak+' correct in a row</p>':'')+
      '<h2>'+escape(q[0])+'</h2>'+(focus===key && r.last_choice!==null?'<p>Your retry · '+escape(String(q[1+r.last_choice]))+'</p>':'<p>Recall your answer before revealing the explanation.</p>')+
      '<details'+(focus===key?' open':'')+'><summary>Reveal answer</summary><p>Original choice · '+escape(String(q[1+r.choice]))+'</p><strong>'+
      escape(String(q[1+q[5]]))+'</strong><p>'+escape(q[6])+'</p></details>'+(focus===key && first?'<a href="/sample/revision?review=next">Continue reviewing</a>':'')+coaching(r,mode,true)+'</section>';
  }
  return html;
}

export async function study(db:SecurityDatabase,id:string,mode:Mode) {
  const rows=await answers(db,id,mode);
  const items=samples[mode], pos=rows.length+1;
  const done=rows.length===items.length;
  let html='<a href="/account">Back to account</a><h1>'+(mode==="mock"?"Introductory mock":"Practice")+'</h1>';
  if(done) html+="<h2>"+rows.reduce((sum,r)=>sum+r.correct,0)+" of "+items.length+" correct</h2><p>This short exercise does not predict your exam result.</p>";
  if(done || mode==="practice") {
    for(const r of done?rows:rows.slice(-1)) {
      const q=JSON.parse(r.body) as typeof items[number];
      html+='<section><h3>'+r.position+'. '+escape(q[0])+'</h3><p>'+(r.correct?"Correct":"Incorrect")+
        ' · You chose '+escape(String(q[1+r.choice]))+'</p><p>Answer: '+escape(String(q[1+q[5]]))+'</p><p>'+escape(q[6])+'</p>'+
        coaching(r,mode)+(r.status?'<p>Report status · '+escape(r.status)+'</p>':
        '<details><summary>Report this question</summary><form method="post" action="/sample/report">'+
        '<input type="hidden" name="mode" value="'+mode+'"><input type="hidden" name="position" value="'+r.position+'">'+
        '<label>Issue<select name="reason" required><option value="">Choose an issue</option><option value="answer">Incorrect answer</option><option value="ambiguous">Ambiguous wording</option><option value="outdated">Outdated material</option><option value="explanation">Inaccurate explanation</option></select></label><button>Send report</button></form></details>')+'</section>';
    }
  }
  if(!done) {
    const current=await db.prepare("SELECT body,revision FROM beta_current WHERE mode=? AND position=? AND state='published'")
      .bind(mode,pos).first<{body:string;revision:number}>();
    if(!current) return html+"<p>The next question is under review. Your progress is saved.</p>";
    const q=JSON.parse(current.body) as typeof items[number];
    html+='<p>Question '+pos+' of '+items.length+'</p><progress value="'+rows.length+'" max="'+items.length+'"></progress>'+
      (mode==="mock"?"<p>One attempt. Answers are final and saved as you go. Return any time to finish. Feedback appears at the end.</p>":"")+
      '<form method="post"><input type="hidden" name="revision" value="'+current.revision+'"><input type="hidden" name="position" value="'+pos+'"><fieldset><legend>'+escape(q[0])+'</legend>'+
      (await order(id,mode,pos)).map((index,i)=>'<label><input type="radio" required name="choice" value="'+i+'"> '+escape(String(q[index+1]))+'</label>').join("")+
      '</fieldset><fieldset class="confidence"><legend>How confident are you? (optional)</legend>'+
      levels.map((value,i)=>'<label><input type="radio" name="confidence" value="'+value+'"> '+labels[i]+'</label>').join("")+
      '</fieldset><button>Save answer</button></form>';
  }
  return html;
}

export async function flag(db:SecurityDatabase,digest:string,form:URLSearchParams,now:number){
  const mode=form.get("mode"),pos=form.get("position"),reason=form.get("reason");
  if(!mode || !["practice","mock"].includes(mode) || !pos || !/^[1-9][0-9]?$/.test(pos) ||
    !reason || !["answer","ambiguous","outdated","explanation"].includes(reason)) return false;
  return !!await db.prepare(`INSERT INTO beta_flags(id,user_id,mode,position,revision,reason,created)
    SELECT ?3,u.id,?4,?5,(SELECT revision FROM beta_answers WHERE user_id=u.id AND mode=?4 AND position=?5),?6,?2
    ${member} AND EXISTS(SELECT 1 FROM beta_answers WHERE user_id=u.id AND mode=?4 AND position=?5)
    AND (?4='practice' OR (SELECT count(*) FROM beta_answers WHERE user_id=u.id AND mode='mock')=10)
    ON CONFLICT DO NOTHING RETURNING id`).bind(digest,now,crypto.randomUUID(),mode,Number(pos),reason).first();
}
