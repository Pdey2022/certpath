import {useEffect,useState} from "react";
import {
  learnerLookupResponseSchema, learnerContactCorrectionResponseSchema,
  studentCaseCommandSchema, studentCaseSchema,
  type MaskedLearnerRecord, type StudentCaseData,
} from "@certpath/contracts";

type Request=(path:string,body?:object)=>Promise<unknown>;
type Entry=StudentCaseData["events"][number];
type Note=NonNullable<Entry["note"]>;
const blank:Note={category:"access",priority:"normal",status:"open",followUp:null,text:""};
const date=(ms:number)=>new Date(ms).toLocaleString("en-GB",{timeZone:"UTC",dateStyle:"medium",timeStyle:"short"})+" UTC";
const today=()=>new Date().toISOString().slice(0,10);
const caution="Do not enter names, contact details, passwords or payment details.";

function Comparison({student,request}:{student:MaskedLearnerRecord;request:Request}){
  const [kind,setKind]=useState("checkoutId");
  const [term,setTerm]=useState("");
  const [match,setMatch]=useState<MaskedLearnerRecord>();
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  function reset(){setMatch(undefined);setNotice("")}
  async function search(){
    reset();setBusy(true);
    try{
      const found=learnerLookupResponseSchema.parse(await request("/learners/lookup",{[kind]:term.trim()})).items[0];
      if(!found) setNotice("No matching student. Verify the reference and the payment environment.");
      else if(found.userId===student.userId) setNotice(kind==="checkoutId"?"This order belongs to the selected student. Check Payments for settlement and access.":"This is the selected student.");
      else{
        setMatch(found);
        setNotice(kind==="checkoutId"?"Another account owns this order. Verify the sign-in account and review its payment before changing access.":"Different student IDs. Verify ownership before changing either record.");
      }
      setTerm("");
    }catch{setNotice("Could not verify the reference. Check your permissions and retry.")}
    finally{setBusy(false)}
  }
  return <details className="section-block">
    <summary>Compare accounts and check purchase ownership</summary>
    <form className="ops-tools" onSubmit={e=>{e.preventDefault();void search()}}>
      <label>Compare using <select disabled={busy} value={kind} onChange={e=>{reset();setTerm("");setKind(e.target.value)}}>
        <option value="checkoutId">Order ID</option><option value="userId">Student ID</option><option value="email">Email</option>
      </select></label>
      <label>Exact reference <input required autoComplete="off" disabled={busy} value={term}
        maxLength={kind==="email"?254:128} onChange={e=>{reset();setTerm(e.target.value)}}/></label>
      <button className="button-secondary" disabled={busy || !term.trim()}>Compare</button>
    </form>
    <p role="status">{notice}</p>
    {match && <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,16rem),1fr))",gap:"1rem"}}>
      {[student,match].map((s,i)=><article className="card" key={s.userId} style={{overflowWrap:"anywhere"}}>
        <h4>{i?kind==="checkoutId"?"Order owner":"Comparison account":"Selected student"}</h4>
        <strong>{s.maskedContact??"No contact"} · {s.suspendedUntil?"Suspended until "+date(s.suspendedUntil):s.accountStatus}</strong>
        <p>{s.userId}</p><p>Joined {date(s.createdAt)}</p>
        <p>Last activity · {s.lastActivityAt?date(s.lastActivityAt):"Not recorded"}</p>
        {s.memberships.map((m,j)=><p key={j}>{m.certificationId} · {m.feature} · {m.state}</p>)}
        {!s.memberships.length && <p>No subscriptions recorded</p>}
        {s.membershipsTruncated && <small>More subscriptions on full profile</small>}
      </article>)}
    </div>}
  </details>;
}

type Intent={title:string;detail:string;action:"suspend"|"resume"|"revoke"|"contact"|"extend"|"cancel";grant?:StudentCaseData["grants"][number]};
export default function StudentCase({student,request,refresh}:{
  student:MaskedLearnerRecord;request:Request;refresh:()=>void;
}){
  const base="/learners/"+encodeURIComponent(student.userId);
  const [data,setData]=useState<StudentCaseData>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [filter,setFilter]=useState("");
  const [search,setSearch]=useState("");
  const [note,setNote]=useState<Note>(blank);
  const [previous,setPrevious]=useState<string|null>(null);
  const [intent,setIntent]=useState<Intent>();
  const [reason,setReason]=useState("");
  const [email,setEmail]=useState("");
  const [days,setDays]=useState(7);
  const active=student.accountStatus==="active";
  async function load(group:string,before?:number){
    const params=new URLSearchParams();
    if(group)params.set("filter",group);
    if(before)params.set("before",String(before));
    const result=studentCaseSchema.parse(await request(base+"/case"+(params.size?"?"+params:"")));
    if(result.userId!==student.userId)throw Error();
    setData(old=>before && old ? {...result,events:[...old.events,...result.events]}:result);
  }
  async function show(group:string,before?:number){
    setBusy(true);setMessage("");setFilter(group);
    if(!before){setData(undefined);setSearch("")}
    try{await load(group,before)}
    catch{setMessage("Could not load support history. Refresh to retry.")}
    finally{setBusy(false)}
  }
  useEffect(()=>{void show("")},[student.userId]);
  function review(next?:Intent){setIntent(next);setReason("");setEmail("");setMessage("")}
  async function save(action?:Intent){
    if(busy || !data)return;
    let path=base+"/case";
    let body:object;
    if(action?.grant){
      path="/commerce/tools/change";
      body={target:action.grant.key,action:action.action,reason,...(action.action==="extend"?{until:action.grant.end}:{})};
    }else if(action?.action==="contact"){
      path=base+"/contact";body={email:email.trim(),reason:reason.trim()};
    }else{
      const parsed=studentCaseCommandSchema.safeParse(action?
        {action:action.action,reason,...(action.action==="suspend"?{days}:action.action==="resume"?{previous:data.hold?.key}:{})}:
        {action:"note",previous,note});
      if(!parsed.success){setMessage("Use at least four characters and remove sensitive information.");return}
      body=parsed.data;
    }
    setBusy(true);setMessage("");
    try{
      const response=await request(path,body);
      if(action?.action==="contact"){
        if(learnerContactCorrectionResponseSchema.parse(response).userId!==student.userId)throw Error();
      }else if(!response || typeof response!=="object" || !("applied" in response) || response.applied!==true ||
        (!action?.grant && (!("userId" in response)||response.userId!==student.userId)))throw Error();
      review();
      if(!action){setNote(blank);setPrevious(null)}
      setMessage(action?"Change recorded.":"Support note saved.");
      if(action)refresh();
      setFilter("");setSearch("");setData(undefined);
      try{await load("")}catch{setMessage("Saved. Refresh to reload the timeline.")}
    }catch{setMessage("Could not confirm the change. Refresh and check the audit history before retrying.")}
    finally{setBusy(false)}
  }
  return <section className="card" style={{overflowWrap:"anywhere"}}>
    <div className="sp-title"><h3>Account and support</h3>
      <button className="button-secondary" disabled={busy} onClick={()=>{review();void show(filter)}}>Refresh case</button>
    </div>
    <p role="status">{busy?"Checking records…":message}</p>
    {data && <>
      {data.hold && active && <p role="alert">Sign-in suspended until {date(data.hold.until)}. Subscription dates continue to run.</p>}
      <details><summary>Sign-in history · {data.sessions} active sessions</summary>
        <h4>Registered study browsers · {data.browsers.length} of 2</h4>
        {data.browsers.map((browser,i)=><p key={i}>{browser.label} · Registered {date(browser.registered)}
          {" · "}Last active {date(browser.last)}{browser.until && " · Reserved until "+date(browser.until)}</p>)}
        <p>Latest 10 recorded sessions</p>
        {data.recent.map((s,i)=><p key={i}>{date(s.start)} · {s.revoked?"Revoked "+date(s.revoked):s.end>Date.now()?"Expires "+date(s.end):"Expired "+date(s.end)}</p>)}
        {!data.recent.length && <p>No recorded sessions</p>}
      </details>
      <Comparison student={student} request={request}/>
      {active && !intent && <fieldset disabled={busy}>
        <legend>Account controls</legend>
        <div className="button-row">
          {data.hold ? <button className="button-secondary" onClick={()=>review({action:"resume",title:"Restore sign-in",detail:"The student must sign in again. Revoked sessions stay revoked."})}>Restore sign-in</button> :
            <button className="button-secondary" onClick={()=>review({action:"suspend",title:"Suspend sign-in",detail:"End all sessions and temporarily block new sign-ins. Subscription dates remain unchanged."})}>Suspend sign-in</button>}
          <button className="button-secondary" disabled={!data.sessions} onClick={()=>review({action:"revoke",title:"End all sessions",detail:"The student will need to sign in again on every device."})}>End all sessions</button>
          {student.contactKind==="password-credential" && <button className="button-secondary" onClick={()=>review({action:"contact",title:"Correct email",detail:"Verify ownership of the new address independently. This changes the sign-in address and invalidates old email links."})}>Correct email</button>}
        </div>
        <details><summary>Manage current and scheduled access</summary>
          {!data.grants.length && <p>No current or scheduled grants.</p>}
          {data.grants.map(g=><article className="ot-record" key={g.key}>
            <strong>{g.exam} · {g.feature}</strong><p>{date(g.start)} to {date(g.end)}</p>
            <div className="button-row">
              {g.feature==="standard" && !data.grants.some(x=>x.exam===g.exam && x.feature===g.feature && x.end>g.end) &&
                <button className="button-secondary" onClick={()=>review({action:"extend",grant:g,title:"Extend Standard by 30 days",detail:g.exam+" · "+date(g.end)+" → "+date(g.end+2592000000)+". No charge."})}>Extend 30 days</button>}
              <button className="button-secondary" onClick={()=>review({action:"cancel",grant:g,title:"Cancel grant",detail:g.exam+" · "+g.feature+" ending "+date(g.end)+". This removes this grant immediately. No refund is issued."})}>Cancel grant</button>
            </div>
          </article>)}
        </details>
      </fieldset>}
      {intent && <form onSubmit={e=>{e.preventDefault();void save(intent)}}>
        <h4>{intent.title} · {student.maskedContact??student.userId}</h4>
        <p>{intent.detail}</p>
        {intent.action==="suspend" && <label>Duration <select value={days} onChange={e=>setDays(Number(e.target.value))}>{[1,7,30].map(n=><option key={n} value={n}>{n} {n===1?"day":"days"}</option>)}</select></label>}
        {intent.action==="contact" && <label>Verified new email <input required type="email" autoComplete="off" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>}
        <label>Audit reason {intent.grant?<select required value={reason} onChange={e=>setReason(e.target.value)}>
          <option value="">Choose reason</option><option value="support">Support</option><option value="correction">Correction</option>
        </select>:<input required minLength={4} maxLength={200} value={reason} onChange={e=>setReason(e.target.value)}/>}</label>
        <p>{caution}</p><label><input required type="checkbox"/> I verified the student and the requested change.</label>
        <div className="button-row"><button className="button-primary" disabled={busy||reason.trim().length<4||reason.includes("@")}>Confirm change</button>
          <button className="button-secondary" type="button" disabled={busy} onClick={()=>review()}>Go back</button></div>
      </form>}

      {!intent && <form className="section-block" onSubmit={e=>{e.preventDefault();void save()}}>
        <h4>{previous?"Update support note":"New internal note"}</h4>
        <p>{caution} Earlier versions remain in the audit history.</p>
        <div className="ops-tools">
          <label>Category <select value={note.category} onChange={e=>setNote({...note,category:e.target.value as Note["category"]})}>
            {["access","billing","learning","security","other"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Priority <select value={note.priority} onChange={e=>setNote({...note,priority:e.target.value as Note["priority"]})}>
            {["normal","high","urgent"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Resolution <select value={note.status} onChange={e=>setNote({...note,status:e.target.value as Note["status"],followUp:e.target.value==="resolved"?null:note.followUp})}>
            {["open","waiting","resolved"].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Follow-up <input type="date" disabled={note.status==="resolved"} value={note.followUp??""} onChange={e=>setNote({...note,followUp:e.target.value||null})}/></label>
        </div>
        <label>Internal note<textarea style={{display:"block",width:"100%"}} rows={3} required minLength={4} maxLength={400} value={note.text} onChange={e=>setNote({...note,text:e.target.value})}/></label>
        <div className="button-row"><button className="button-primary" disabled={busy || !studentCaseCommandSchema.safeParse({action:"note",previous,note}).success}>Save note</button>
          {previous && <button type="button" className="button-secondary" onClick={()=>{setNote(blank);setPrevious(null)}}>Discard update</button>}</div>
      </form>}
      <h4>Audit timeline</h4>
      <div className="ops-tools">
        <label>Event type <select disabled={busy||!!intent} value={filter} onChange={e=>void show(e.target.value)}>
          <option value="">All events</option><option value="outstanding">Outstanding actions</option>
          <option value="notes">Note history</option><option value="account">Account changes</option>
          <option value="access">Subscription changes</option><option value="views">Record views</option>
        </select></label>
        <label>Search loaded events <input value={search} onChange={e=>setSearch(e.target.value)}/></label>
      </div>
      <Timeline events={data.events} search={search} edit={intent||busy?undefined:entry=>{
        if(entry.note){setPrevious(entry.key);setNote(entry.note);setMessage("Update the note above and save a new version.")}
      }}/>
      {data.next!==null && <button className="button-secondary" disabled={busy} onClick={()=>void show(filter,data.next!)}>Load older events</button>}
    </>}
  </section>
}

function Timeline({events,search,edit}:{events:Entry[];search:string;edit:((entry:Entry)=>void)|undefined}){
  const visible=events.filter(e=>[e.action.replaceAll("_"," "),e.reason,e.actor,e.change,e.note?.text,e.note?.category,e.note?.priority,e.note?.status,e.note?.followUp]
    .join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <>{!visible.length && <p>No matching events loaded.</p>}
    {visible.map(e=><article className="ot-record" key={e.key}>
      <div className="sp-title"><strong>{e.action.replaceAll("_"," ")}</strong><small>{date(e.at)}</small></div>
      <small>{e.actor?"Actor ID "+e.actor:"System"}</small>
      {e.change && <p>{e.change}</p>}
      {e.note ? <>
        <p><strong>{e.note.priority} · {e.note.category} · {e.note.status}</strong>{!e.current && " · Earlier version"}</p>
        <p style={{whiteSpace:"pre-wrap"}}>{e.note.text}</p>
        {e.note.followUp && <p>{e.current && e.note.status!=="resolved" && e.note.followUp<today()?"Overdue":"Follow-up"} · {e.note.followUp}</p>}
        {e.current && <button className="button-secondary" disabled={!edit} onClick={()=>edit?.(e)}>Update note</button>}
      </>:<p>{e.reason}</p>}
    </article>)}
  </>;
}
