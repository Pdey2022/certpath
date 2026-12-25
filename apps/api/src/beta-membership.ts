import {studyGuard} from "./security/study-lease.ts";
import type { SecurityDatabase } from "./security/database.ts";
import { holdUntil } from "./security/student-hold.ts";
import { samples } from "./beta-samples.ts";
import { sha256 } from "./cognito-learner-sandbox.ts";

type Mode = keyof typeof samples;
type Answer = {body:string;status:string|null;position:number;choice:number;correct:number};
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
  return (await db.prepare("SELECT a.position,a.choice,a.correct,i.body,f.state status FROM beta_answers a JOIN beta_items i USING(mode,position,revision) LEFT JOIN beta_flags f USING(user_id,mode,position,revision) WHERE a.user_id=? AND a.mode=? ORDER BY a.position")
    .bind(id,mode).all<Answer>()).results;
}

export async function canStartSample(db:SecurityDatabase,mode:Mode,count:number){
  return count===samples[mode].length || !!await db.prepare(
    "SELECT 1 FROM beta_current WHERE mode=? AND position=? AND state='published'"
  ).bind(mode,count+1).first();
}

export async function dashboard(db:SecurityDatabase,a:Access,now:number,plan="",summarise?:(rows:Answer[])=>string) {
  let cards="",progress="",answered=0;
  const total=samples.practice.length+samples.mock.length;
  for(const mode of ["practice","mock"] as const) {
    const rows=await answers(db,a.user_id,mode);
    const size=samples[mode].length;
    const available=await canStartSample(db,mode,rows.length);
    answered+=rows.length;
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
  if(!a.until) html+='<details><summary>Explore Standard</summary><p><strong>Free</strong> · Practice and one introductory mock.</p><p>Standard adds the full practice bank and timed mocks. Paid upgrades are closed during beta. Your free progress stays on this account.</p><p><strong>Premium</strong> · Adaptive exam simulation is planned. Unavailable during beta.</p></details>';
  return html;
}

// Vary option order consistently for each learner. Store original option indexes.
async function order(id:string,mode:Mode,pos:number) {
  const hash=await sha256(id+":"+mode+":"+pos);
  return [0,1,2,3].sort((i,j)=>parseInt(hash.slice(i*4,i*4+4),16)-parseInt(hash.slice(j*4,j*4+4),16));
}

export async function save(db:SecurityDatabase,digest:string,a:Access,mode:Mode,pos:number,choice:number,now:number,revision:number) {
  if(!Number.isInteger(pos)||pos<1||pos>samples[mode].length||
      !Number.isInteger(choice)||choice<0||choice>3) return false;
  const original=(await order(a.user_id,mode,pos))[choice];
  const row=await db.prepare(`INSERT INTO beta_answers(user_id,mode,position,choice,correct,answered_at,revision)
    SELECT u.id,?3,?4,?5,(SELECT json_extract(body,'$[5]')=?5 FROM beta_current
      WHERE mode=?3 AND position=?4),?2,?6 ${member} AND u.id=?7 AND ${studyGuard(db,"u.id")}
    AND EXISTS(SELECT 1 FROM beta_current WHERE mode=?3 AND position=?4 AND revision=?6 AND state='published')
    AND ?4=(SELECT count(*)+1 FROM beta_answers WHERE user_id=u.id AND mode=?3)
    ON CONFLICT DO NOTHING RETURNING position`)
    .bind(digest,now,mode,pos,original,revision,a.user_id).first();
  return !!row;
}

function escape(value:string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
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
        (r.status?'<p>Report status · '+escape(r.status)+'</p>':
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
