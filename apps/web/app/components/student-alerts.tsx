import {useEffect,useState,type ReactNode} from "react";
import {alertReportSchema,learnerLookupResponseSchema,type AlertReport,type AlertQuery,type MaskedLearnerRecord} from "@certpath/contracts";

type Kind=AlertReport["rows"][number]["kind"];
const labels:Record<Kind,string>={
  access:"Access mismatch",payment:"Payment review",followUp:"Overdue follow-up",
  sessions:"Frequent sign-ins",expiry:"Expiring soon",duplicate:"Possible duplicate",inactive:"Inactive student",
};
const guidance:Record<Kind,string>={
  access:"Check Payments for missing or revoked grants and Standard coverage for Pro.",
  payment:"Review the provider event and receipt before changing access.",
  followUp:"Open Account management and support, then filter by Outstanding actions.",
  sessions:"Review sign-in history with the student. Several sessions can have a legitimate explanation.",
  expiry:"Check subscription history for renewals and any gap in coverage.",
  duplicate:"Compare accounts and verify order ownership. An alias alone cannot confirm identity.",
  inactive:"Review learning progress and any difficulties accessing the course.",
};
const date=(t:number)=>new Date(t).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"})+" UTC";
const money=(n:number,c:string)=>c.toUpperCase()+" "+(n/100).toFixed(2);
const kinds=Object.keys(labels) as Kind[];

export default function StudentAlerts({request,renderStudent}:{
 request:(path:string,body?:object)=>Promise<unknown>;
 renderStudent:(student:MaskedLearnerRecord,close:()=>void)=>ReactNode;
}){
 const [data,setData]=useState<AlertReport>();
 const [query,setQuery]=useState<AlertQuery>({page:1,days:30});
 const [revision,setRevision]=useState(0);
 const [error,setError]=useState("");
 const [student,setStudent]=useState<MaskedLearnerRecord>();
 const [opening,setOpening]=useState(false);
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
   if(student)return;
   let live=true;
   let timer:ReturnType<typeof setTimeout>;
   async function fetchRows(){
     setLoading(true);setError("");
     try{
       const report=alertReportSchema.parse(await request("/commerce/alerts",query));
       if(!live)return;
       const total=report.totals.filter(x=>!query.kind||x.kind===query.kind).reduce((n,t)=>n+t.n,0);
       if(query.page>1 && (query.page-1)*20>=total){setQuery({...query,page:1});return}
       setData(report);
     }catch{
       if(live){setData(undefined);setError("Alerts unavailable. Check staff access and retry.")}
     }finally{
       if(live){setLoading(false);timer=setTimeout(tick,300000)}
     }
   }
   function tick(){
     if(document.visibilityState==="hidden"){timer=setTimeout(tick,300000);return}
     void fetchRows();
   }
   void fetchRows();
   return ()=>{live=false;clearTimeout(timer)};
 },[request,query,revision,student]);
 function refresh(){setRevision(n=>n+1)}
 function choose(next:AlertQuery){setData(undefined);setQuery(next)}
 async function open(userId:string){
   setOpening(true);setError("");
   try{
     const record=learnerLookupResponseSchema.parse(await request("/learners/lookup",{userId})).items[0];
     if(!record || record.userId!==userId)throw Error();
     setStudent(record);
   }catch{setError("Could not verify the selected student. Refresh alerts before retrying.")}
   finally{setOpening(false)}
 }
 if(student)return <section>
   <button className="button-secondary" onClick={()=>{setData(undefined);setStudent(undefined)}}>Back to alerts</button>
   {renderStudent(student,()=>{setData(undefined);setStudent(undefined)})}
 </section>;
 const count=(kind?:Kind)=>data?.totals.filter(t=>!kind||kind===t.kind).reduce((n,t)=>n+t.n,0)??0;
 const pages=Math.ceil(count(query.kind)/20);
 return <>
 <section className="card section-block" aria-label="Operational alerts">
   <div className="sp-title">
     <h2>Operational alerts</h2>
     <button className="button-secondary" disabled={loading||opening} onClick={refresh}>Refresh alerts</button>
   </div>
   <p aria-live="polite">{loading?"Checking records…":data?"Checked "+date(data.asOf)+" · Automatic checks every five minutes while visible.":""}</p>
   {error && <p role="alert">{error}</p>}
   {data && <>
     <div role="group" aria-label="Filter alerts" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(9rem,1fr))",gap:8}}>
       {[undefined,...kinds].map(k=><button key={k??"all"} className={query.kind===k?"button-primary":"button-secondary"}
         style={{display:"grid",textAlign:"left",justifyContent:"stretch",whiteSpace:"normal",padding:"0.8rem"}}
         disabled={opening} aria-pressed={query.kind===k}
         onClick={()=>choose({page:1,days:query.days,...(k?{kind:k}:{})})}>
         <strong style={{fontSize:"1.45rem"}}>{count(k)}</strong><span>{k?labels[k]:"All alerts"}</span>
       </button>)}
     </div>
     <details style={{marginBlock:"1rem"}}><summary>How alerts are counted</summary>
       <p>One student can have multiple alerts. Checks include paid orders with access discrepancies, payments requiring support and failed checkouts in the past seven days without a later paid order for the same product.</p>
       <p>Follow-ups become overdue after their UTC due date. Expiry covers the next seven days including continuous extensions. Inactivity covers at least 14 days of Standard access without recorded study.</p>
       <p>Five or more session starts in one hour and matching email aliases are prompts for review. No account changes or messages are triggered.</p>
     </details>
     {!data.rows.length && <p>No alerts match this filter.</p>}
     {data.rows.map((row,i)=><article key={i} className="ot-record" style={{overflowWrap:"anywhere"}}>
       <div className="sp-title"><strong>{labels[row.kind]} · {row.title}</strong>
         <button disabled={opening||loading} className="button-secondary" onClick={()=>void open(row.userId)}>Review student</button></div>
       <p>{row.detail} · {date(row.at)}</p><small>{guidance[row.kind]}</small>
     </article>)}
     {pages>1 && <div className="button-row">
       <button className="button-secondary" disabled={opening||query.page===1} onClick={()=>choose({...query,page:query.page-1})}>Previous alerts</button>
       <span>Page {query.page} of {pages}</span>
       <button className="button-secondary" disabled={opening||query.page>=pages} onClick={()=>choose({...query,page:query.page+1})}>Next alerts</button>
     </div>}
   </>}
 </section>
 {data && <section className="card section-block">
   <div className="sp-title"><h2>Operational report</h2>
     <label>Reporting period <select value={query.days} onChange={e=>choose({...query,days:Number(e.target.value) as AlertQuery["days"]})}>
       {[7,30,90].map(n=><option key={n} value={n}>Last {n} days</option>)}</select></label></div>
   <p>{date(data.since)} to {date(data.asOf)}. Alert rules and current subscription counts stay fixed.</p>
   <dl className="sd-details">
     <div><dt>Current Standard students</dt><dd>{data.active}</dd></div>
     <div><dt>Students with study activity</dt><dd>{data.studied}</dd></div>
     <div><dt>Attempts started</dt><dd>{data.attempts}</dd></div>
     <div><dt>Attempts finished</dt><dd>{data.finished}</dd></div>
   </dl>
   <h3>Receipts and refunds</h3>
   <p>By receipt date, before fees. Test and sandbox amounts are simulated. Each provider and currency is reported separately.</p>
   {!data.cash.length?<p>No receipts in this period.</p>:<div className="ops-table" tabIndex={0}><table>
     <thead><tr><th>Provider</th><th>Purchases</th><th>Refunds</th><th>Net receipts</th></tr></thead>
     <tbody>{data.cash.map(c=><tr key={c.provider+c.currency}><th scope="row">{c.provider}</th>
       <td>{money(c.sales,c.currency)}</td><td>{money(c.refunds,c.currency)}</td><td>{money(c.sales-c.refunds,c.currency)}</td></tr>)}</tbody>
   </table></div>}
   <h3>Current subscriptions</h3>
   {!data.subscriptions.length?<p>No active grants.</p>:<div className="ops-table" tabIndex={0}><table>
     <thead><tr><th>Exam</th><th>Plan</th><th>Students</th><th>Due within 7 days</th></tr></thead>
     <tbody>{data.subscriptions.map((s,i)=><tr key={i}><th scope="row">{s.exam}</th><td>{s.feature}</td><td>{s.students}</td><td>{s.due}</td></tr>)}</tbody>
   </table></div>}
 </section>}
 </>;
}
