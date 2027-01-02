import type {SecurityDatabase} from "./security/database.ts";
import {studyGuard} from "./security/study-lease.ts";
import {sha256} from "./cognito-learner-sandbox.ts";
import {member} from "./beta-membership.ts";
import {domains} from "./beta-plan.ts";

// V1 private preview. Three consecutive items per domain. Key first before display shuffle.
// Freeze positions, wording and ordering after activation.
const items:[string,string,string,string,string][]=[
  ["A business buys insurance for the financial impact of an outage. Which risk treatment does this illustrate?","Transfer","Avoidance","Mitigation","Acceptance"],
  ["Two divisions rate the same risks inconsistently. What should management agree first?","Shared risk rating criteria","A common monitoring platform","A centralised audit calendar","A risk reporting timetable"],
  ["Which measure best shows whether training changed behaviour?","Observed compliance before and after","Number of messages delivered","Percentage attending the course","Average time to complete the course"],
  ["A legal hold covers records due for disposal. What should the custodian do first?","Suspend disposal of held records","Delete copies on the usual schedule","Cancel all retention policies","Retain summaries in place of originals"],
  ["A team only needs sales totals by region. Which extract minimises personal data?","Totals grouped by region","Full records without names","Encrypted transaction histories","Customer identifiers by region"],
  ["What should drive the choice of sanitisation method for drives intended for reuse?","Media type and sensitivity of the data","The cost of replacing the drives","The operating system on the next device","The age of the current file system"],
  ["A portal denies new requests when it cannot check permissions. Which design principle does this illustrate?","Fail secure","Open design","Economy of mechanism","Least common mechanism"],
  ["A designer claims a system is safe because its design is secret. Which principle challenges this assumption?","Open design","Separation of duties","Complete mediation","Least privilege"],
  ["A service checks permissions for each resource request even after login. What principle is this?","Complete mediation","Least privilege","Separation of privilege","Economy of mechanism"],
  ["Which technology can secure all IP traffic between two office gateways over the internet?","An IPsec tunnel","A dedicated VLAN","A DNS filtering service","A web application firewall"],
  ["A switch must authenticate devices before admitting them to a wired network. Which standard fits?","IEEE 802.1X","IEEE 802.1Q","IEEE 802.3ad","IEEE 802.11ax"],
  ["Which component accepts web requests on behalf of internal servers and forwards them to those servers?","Reverse proxy","Forward proxy","Recursive resolver","Network tap"],
  ["A partner authenticates employees and sends trusted identity assertions to your service. What is this arrangement?","Identity federation","Password synchronisation","Local account replication","Session recording"],
  ["A contractor can log in and requests access to payroll. What should precede the role grant?","Approval by the resource owner","A successful password reset","A new identity proofing interview","An export of the current group list"],
  ["Several automation jobs share one identity. What best improves attribution of individual actions?","Give each job a distinct identity","Rotate the shared secret more often","Keep shared account logs for longer","Require a longer shared passphrase"],
  ["What best demonstrates that quarterly access reviews operated throughout the year?","Dated decisions from all quarters","A current access rights report","A signed copy of the review procedure","A demonstration of the review tool"],
  ["A fleet assessment samples only newly installed devices. What most threatens conclusions about the whole fleet?","Selection bias","False positives","Inconsistent risk scoring","Missing scanner signatures"],
  ["Reviewers disagree on whether a control passed a test. What should have been defined beforehand?","Measurable pass criteria","A remediation budget","An audit reporting template","The next assessment date"],
  ["After restoring a payment service, what best shows that all transactions were recovered?","Reconcile against a separate transaction log","Confirm the service starts normally","Review the time taken by the restore","Compare file sizes before and after restoration"],
  ["An emergency production change restored service. What preserves accountability afterwards?","Record the change and arrange review","Wait until the next upgrade to log it","Archive the incident ticket alone","Update the baseline without recording the change"],
  ["Which process best preserves incident ownership across shift changes?","Explicit handover of each open case","A weekly summary of alert volumes","A monthly review of response targets","One shared mailbox for incoming alerts"],
  ["What best identifies known vulnerabilities in third-party libraries during a build?","Software composition analysis","Dynamic application testing","Manual review of business logic","User acceptance testing"],
  ["Which approach keeps database query instructions separate from user-supplied values?","Parameterised queries","Database file encryption","Shorter session timeouts","Maximum input lengths"],
  ["How should a release pipeline verify that an approved signer supplied a package and it is unchanged?","Validate the signature with a trusted key","Compare its size to the previous version","Check the version against the roadmap","Download it over an encrypted connection"]
];
const back='<a href="/account">Back to account</a>';
async function answers(db:SecurityDatabase,id:string){
  return (await db.prepare("SELECT position,correct FROM beta_diagnostic WHERE user_id=? ORDER BY position")
    .bind(id).all<{position:number;correct:number}>()).results;
}
async function order(id:string,pos:number){
  const hash=await sha256("diagnostic-v1:"+id+":"+pos);
  const rank=(i:number)=>parseInt(hash.slice(i*8,i*8+8),16);
  return [0,1,2,3].sort((a,b)=>rank(a)-rank(b));
}
export async function diagnosticCard(db:SecurityDatabase,id:string){
  const n=(await answers(db,id)).length;
  return '<section><h2>Where should I start?</h2><p>Optional CISSP diagnostic · '+n+
    ' of 24 answered · About 15 minutes in total</p><p>Three questions per domain. Your answers are saved as you go. This is separate from your mock.</p>'+
    (n===24?'<a href="/sample/diagnostic">View my results</a>':
    '<form method="post" action="/devices"><input type="hidden" name="next" value="diagnostic"><button name="action" value="claim">'+
    (n?"Resume diagnostic":"Start diagnostic")+'</button></form>')+'</section>';
}
export async function diagnostic(db:SecurityDatabase,id:string,summaryOnly=false){
  const rows=await answers(db,id);
  if(rows.length===24){
    const scores=domains.map(([name,task],i)=>({name,task,
      count:rows.filter(r=>Math.floor((r.position-1)/3)===i && r.correct===1).length}));
    const first=[...scores].sort((a,b)=>a.count-b.count)[0];
    return back+'<h1>Your starting point</h1><p>Preliminary results from three questions per domain. These scores cannot predict a pass.</p>'+
      '<section><h2>'+(first.count===3?"Keep practising":"Suggested first review")+'</h2><strong>'+first.name+
      '</strong><p>'+first.task+'</p><a href="/plan">Review my study plan</a></section>'+
      scores.map(s=>'<h2>'+s.name+'</h2><p>'+s.count+' of 3 correct</p><progress aria-label="'+s.name+'" value="'+s.count+'" max="3"></progress>').join("");
  }
  if(summaryOnly)return "";
  const pos=rows.length+1,item=items[pos-1],indices=await order(id,pos);
  return back+'<h1>CISSP diagnostic</h1><p>Question '+pos+' of 24 · '+domains[Math.floor((pos-1)/3)][0]+
    '</p><progress aria-label="Questions saved" value="'+rows.length+'" max="24"></progress>'+
    '<form method="post" action="/sample/diagnostic"><input type="hidden" name="position" value="'+pos+'">'+
    '<fieldset><legend>'+item[0]+'</legend>'+indices.map((k,i)=>'<label><input type="radio" name="choice" required value="'+i+'"> '+item[k+1]+'</label>').join("")+
    '</fieldset><p>Saved answers are final. Leave and resume from your dashboard.</p><button>'+
    (pos===24?"Save and see results":"Save and continue")+'</button></form>';
}
export async function saveDiagnostic(db:SecurityDatabase,id:string,digest:string,form:URLSearchParams,now:number){
  const pos=form.get("position"),choice=form.get("choice");
  if(form.size!==2 || !pos || !/^([1-9]|1[0-9]|2[0-4])$/.test(pos) || choice===null || !/^[0-3]$/.test(choice))return false;
  const key=(await order(id,Number(pos)))[Number(choice)]===0?1:0;
  return !!await db.prepare(`INSERT INTO beta_diagnostic(user_id,position,choice,correct,answered_at)
    SELECT u.id,?3,?4,?5,?2 ${member} AND u.id=?6 AND ${studyGuard(db,"u.id")}
    AND ?3=(SELECT count(*)+1 FROM beta_diagnostic WHERE user_id=u.id)
    ON CONFLICT DO NOTHING RETURNING position`).bind(digest,now,Number(pos),Number(choice),key,id).first();
}
