import type { SecurityDatabase } from "./security/database.ts";
import {member} from "./beta-membership.ts";

const day=86400000;
const cutoff="CAST(strftime('%s',?1/1000,'unixepoch','-12 months') AS INTEGER)*1000";
const excluded=`NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=o.user_id)
  AND NOT EXISTS(SELECT 1 FROM beta_test_accounts WHERE user_id=o.user_id)`;

export const invitation='<label><input type="checkbox" name="measure" value="yes"> Optional for new accounts · Share registration, study and coupon activity to improve CertPath. We keep recorded events for 12 months. You can stop future tracking in your account.</label>';

export async function begin(db:SecurityDatabase,key:string,now:number){
  await db.prepare("INSERT OR IGNORE INTO beta_activity VALUES (?,'start',0,?)").bind(key,now).run();
}

export async function registered(db:SecurityDatabase,key:string,id:string,now:number){
  await db.batch([
    db.prepare(`INSERT INTO beta_opt_in SELECT user_id,?, ?,1 FROM beta_members
      WHERE user_id=? AND accepted_at=? AND EXISTS(SELECT 1 FROM beta_activity WHERE participant=? AND kind='start')
      ON CONFLICT DO NOTHING`).bind(key,now,id,now,key),
    db.prepare(`INSERT OR IGNORE INTO beta_activity SELECT participant,'registered',0,?
      FROM beta_opt_in o WHERE participant=? AND enabled=1 AND ${excluded}`).bind(now,key)
  ]);
}

type Activity="plan"|"study"|"practice"|"mock"|"practice_done"|"mock_done"|"coupon";
export async function record(db:SecurityDatabase,digest:string,kind:Activity,now:number){
  // Read consent at insert time. Never copy a session identifier into analytics.
  await db.prepare(`INSERT INTO beta_activity
    SELECT o.participant,?3,?4,?2 FROM beta_opt_in o
    WHERE enabled=1 AND since<=?2 AND ${excluded}
    AND o.user_id IN (SELECT u.id ${member})
    ON CONFLICT(participant,kind,bucket) DO UPDATE SET occurred=max(occurred,excluded.occurred) WHERE excluded.kind='study'`)
    .bind(digest,now,kind,kind==="study"?Math.floor(now/day):0).run();
}

const areas=["Account","Study plan","Practice","Mock","Explanations","Coupon","Accessibility"];
const bugs=["Cannot start","Does not save","Incorrect display","Unexpected error","Hard to navigate"];
const features=["More questions","Better explanations","More filters","Progress charts","Study reminders","Mobile improvements"];
const reasons=["Free is enough","Need more time","Price concerns","Need more content","Unsure about quality","Other"];
const intent=["Yes","Unsure","No"];
function select(name:string,values:string[]){
  return '<select name="'+name+'" required><option value="">Choose one</option>'+
    values.map(v=>'<option>'+v+'</option>').join("")+'</select>';
}
export async function feedbackPage(db:SecurityDatabase,id:string){
  const preference=await db.prepare("SELECT enabled FROM beta_opt_in WHERE user_id=?").bind(id).first<{enabled:number}>();
  const on=preference?.enabled===1;
  return '<a href="/account">Back to account</a><h1>Feedback and privacy</h1>'+
    '<p>Feedback is voluntary and separate from analytics. We keep your latest rating and one report per category and topic for up to 12 months. No written comments are collected.</p>'+
    '<section><h2>Rate your experience</h2><form method="post"><input type="hidden" name="kind" value="survey">'+
    '<label>Satisfaction (1 very dissatisfied, 5 very satisfied)'+select("rating",["1","2","3","4","5"])+'</label>'+
    '<label>Would you consider paying for Standard?'+select("detail",intent)+'</label>'+
    '<label>If unsure or declining, what is the main reason? (optional)<select name="reason"><option value="">Prefer not to say</option>'+
    reasons.map(r=>'<option>'+r+'</option>').join("")+'</select></label><button>Save response</button></form></section>'+
    '<section><h2>Report a bug</h2><form method="post"><input type="hidden" name="kind" value="bug">'+
    '<label>Where did it happen?'+select("topic",areas)+'</label><label>What went wrong?'+select("detail",bugs)+'</label><button>Report issue</button></form></section>'+
    '<section><h2>Request a feature</h2><form method="post"><input type="hidden" name="kind" value="feature">'+
    '<label>What would help most?'+select("topic",features)+'</label><button>Submit request</button></form></section>'+
    '<h2>Optional usage analytics · '+(on?"On":"Off")+'</h2><p>Share study and coupon activity to improve CertPath. Switching off stops future collection. Recorded events remain for 12 months. Your access is unchanged.</p>'+
    '<form method="post"><input type="hidden" name="kind" value="consent"><button name="value" value="'+(on?0:1)+'">'+(on?"Stop sharing":"Allow analytics")+'</button></form>';
}

export async function respond(db:SecurityDatabase,digest:string,form:URLSearchParams,now:number){
  const kind=form.get("kind"),topic=form.get("topic")??"",detail=form.get("detail")??"",rating=form.get("rating")??"";
  if([...form.keys()].some(k=>form.getAll(k).length!==1))return false;
  const reason=form.get("reason")??"";
  if(reason && (kind!=="survey" || !reasons.includes(reason)))return false;
  if(kind==="consent"){
    const value=form.get("value");
    if(value!=="0" && value!=="1")return false;
    return !!await db.prepare(`INSERT INTO beta_opt_in(user_id,participant,since,enabled)
      SELECT u.id,?3,?2,?4 ${member}
      AND (?4=0 OR NOT EXISTS(SELECT 1 FROM beta_erasure WHERE user_id=u.id AND state IN ('requested','review')))
      ON CONFLICT(user_id) DO UPDATE SET enabled=excluded.enabled,since=excluded.since
      RETURNING enabled`).bind(digest,now,crypto.randomUUID(),Number(value)).first();
  }
  if(!((kind==="survey" && /^[1-5]$/.test(rating) && intent.includes(detail)) ||
    (kind==="feature" && features.includes(topic)) ||
    (kind==="bug" && areas.includes(topic) && bugs.includes(detail))))return false;
  return !!await db.prepare(`INSERT INTO beta_feedback(user_id,kind,topic,detail,submitted)
    SELECT u.id,?3,?4,?5,?2 ${member}
    ON CONFLICT(user_id,kind,topic) DO UPDATE SET detail=excluded.detail,submitted=excluded.submitted
    RETURNING kind`).bind(digest,now,kind,kind==="survey"?"rating":topic,
      kind==="survey"?rating+" "+detail+(reason && detail!=="Yes"?" · "+reason:""):kind==="bug"?detail:"").first();
}

export async function pruneInsights(db:SecurityDatabase,now:number){
  await db.batch(["beta_activity","beta_feedback"].map((table,i)=>
    db.prepare("DELETE FROM "+table+" WHERE "+(i?"submitted":"occurred")+" < "+cutoff).bind(now)));
}

export async function insights(db:SecurityDatabase,now:number){
  const today=Math.floor(now/day);
  const counts=await db.prepare(`WITH events AS (
    SELECT a.* FROM beta_activity a LEFT JOIN beta_opt_in o USING(participant)
    WHERE occurred BETWEEN ${cutoff} AND ?1 AND ${excluded}
  ), people AS (
    SELECT participant,
      min(CASE WHEN kind='start' THEN occurred END) started,
      min(CASE WHEN kind='registered' THEN occurred END) signup,
      min(CASE WHEN kind='plan' THEN occurred END) plan,
      min(CASE WHEN kind='coupon' THEN occurred END) coupon,
      min(CASE WHEN kind='practice' THEN occurred END) practice,
      min(CASE WHEN kind='mock' THEN occurred END) mock,
      min(CASE WHEN kind='practice_done' THEN occurred END) pd,
      min(CASE WHEN kind='mock_done' THEN occurred END) md,
      max(CASE WHEN kind='study' THEN bucket END) last_day
    FROM events GROUP BY participant
  ), mature AS (
    SELECT participant,signup,coupon,CAST(signup/86400000 AS INTEGER)+7 boundary
    FROM people WHERE CAST(signup/86400000 AS INTEGER)+7<=?2
  ), cohort AS (
    SELECT m.*,EXISTS(SELECT 1 FROM events e WHERE e.participant=m.participant
      AND kind='study' AND occurred>=m.signup AND bucket<m.boundary) activated,
      CASE WHEN coupon>=signup AND coupon<boundary*86400000 THEN 1 ELSE 0 END claimed
    FROM mature m
  ) SELECT
    (SELECT count(*) FROM cohort) eligibleWeek,
    (SELECT count(*) FROM cohort WHERE activated=1) activatedWeek,
    (SELECT count(*) FROM cohort WHERE claimed=1) claimedWeek,
    (SELECT count(*) FROM cohort WHERE activated=1 AND claimed=1) bothWeek,
    count(CASE WHEN started<=?1-600000 THEN 1 END) starts,
    count(CASE WHEN started<=?1-600000 THEN signup END) registrations,
    count(signup) members,count(CASE WHEN signup IS NOT NULL THEN plan END) plans,
    count(CASE WHEN last_day=?2 THEN 1 END) daily,
    count(CASE WHEN last_day>=?2-6 THEN 1 END) weekly,
    count(practice) practice,count(CASE WHEN practice IS NOT NULL THEN pd END) practiceDone,
    count(mock) mock,count(CASE WHEN mock IS NOT NULL THEN md END) mockDone,
    count(CASE WHEN signup IS NOT NULL THEN coupon END) claims,
    count(CASE WHEN signup IS NOT NULL AND coupon IS NOT NULL AND EXISTS(
      SELECT 1 FROM events e WHERE e.participant=p.participant AND kind='study' AND occurred>coupon
    ) THEN 1 END) engaged,
    ${[7,30].map(n=>`
      count(CASE WHEN CAST(signup/86400000 AS INTEGER)+${n}<?2 THEN 1 END) eligible${n},
      count(CASE WHEN CAST(signup/86400000 AS INTEGER)+${n}<?2 AND EXISTS(
        SELECT 1 FROM events e WHERE e.participant=p.participant AND kind='study'
        AND bucket=CAST(signup/86400000 AS INTEGER)+${n}
      ) THEN 1 END) retained${n}`).join(",")}
    FROM people p`).bind(now,today).first<Record<string,number>>();
  const feedback=await db.prepare(`SELECT kind,topic,detail,count(*) n FROM beta_feedback o
    WHERE submitted BETWEEN ${cutoff} AND ?1 AND ${excluded}
    GROUP BY kind,topic,detail ORDER BY n DESC,topic`).bind(now).all();
  const rate=(n:number,d:number)=>d?Math.round(1000*n/d)/10:null;
  const c=counts??{eligibleWeek:0,activatedWeek:0,claimedWeek:0,bothWeek:0,eligible7:0,eligible30:0,retained7:0,retained30:0};
  const survey=feedback.results as {kind:string;detail:string;n:number}[];
  const interest=intent.map(answer=>({answer,responses:survey.filter(r=>
    r.kind==="survey" && r.detail.split(" · ")[0].slice(2)===answer).reduce((n,r)=>n+r.n,0)}));
  return {counts,feedback:feedback.results,interest,
    funnel:{
      window:"Signup UTC date and next six dates, completed windows only. Opted-in registrations.",
      registrations:c.eligibleWeek,studied:c.activatedWeek,complimentaryClaims:c.claimedWeek,
      studiedAndClaimed:c.bothWeek,studiedWithoutClaim:c.activatedWeek-c.bothWeek,
      activationPct:rate(c.activatedWeek,c.eligibleWeek),
      complimentaryClaimPct:rate(c.claimedWeek,c.eligibleWeek),
      day7ReturnPct:rate(c.retained7,c.eligible7),day30ReturnPct:rate(c.retained30,c.eligible30),
      paidConversionPct:null,checkoutAbandonmentPct:null,
      note:"Paid checkout closed. Claims are free. No claim does not establish abandonment. Interest is separate voluntary survey feedback."
    }};
}
