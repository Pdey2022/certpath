import {useEffect,useState} from "react";

type Feedback={kind:string;topic:string;detail:string;n:number};
type Report={counts:Record<string,number>;feedback:Feedback[]};
function rate(n:number,d:number){
  return d ? Math.round(n/d*100)+"% · "+n+" of "+d : "No eligible learners yet";
}
export default function BetaInsights({request}:{request:(path:string)=>Promise<unknown>}){
  const [data,setData]=useState<Report>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    request("/insights").then(result=>{if(live)setData(result as Report);})
      .catch(()=>{if(live)setFailed(true);});
    return ()=>{live=false;};
  },[request]);
  if(failed)return <p role="alert">Beta insights are unavailable in this environment. No figures were loaded.</p>;
  if(!data)return <p role="status">Loading beta insights…</p>;
  const {counts:c,feedback}=data;
  const surveys=feedback.filter(f=>f.kind==="survey");
  const responses=surveys.reduce((a,f)=>a+f.n,0);
  const total=surveys.reduce((a,f)=>a+Number(f.detail[0])*f.n,0);
  const cards=[
    ["Opted-in registrations",c.members],["Active today",c.daily],["Active in seven days",c.weekly],
    ["Mean satisfaction",responses?(total/responses).toFixed(1)+" / 5":"No responses"]
  ];
  const ratios=[
    ["Registration",c.registrations,c.starts,"New accounts per opted-in attempt after ten minutes"],
    ["Onboarding",c.plans,c.members,"First study plan saved"],
    ["Practice completion",c.practiceDone,c.practice,"25 answers among practice starters"],
    ["Mock completion",c.mockDone,c.mock,"10 answers among mock starters"],
    ["Returned on day 7",c.retained7,c.eligible7,"Only complete day-seven windows"],
    ["Returned on day 30",c.retained30,c.eligible30,"Only complete day-30 windows"],
    ["Coupon redemption",c.claims,c.members,"Among opted-in registrations"],
    ["Studied after redemption",c.engaged,c.claims,"Activity after claiming a coupon"]
  ] as const;
  return <section>
    <h2>CISSP beta · Last 12 months</h2>
    <p>UTC · Voluntary usage data. An active learner saved an answer or marked a study day complete. A small, self-selected sample can skew these figures.</p>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,12rem),1fr))",gap:"1rem"}}>
      {cards.map(([label,value])=><div key={label} style={{padding:"1rem",background:"#edf6f4",color:"#153148",borderRadius:12}}>
        {label}<strong style={{display:"block",fontSize:"1.5rem"}}>{value}</strong></div>)}
    </div>
    <h3>Conversion and retention</h3>
    {ratios.map(([label,n,d,hint])=><div key={label} style={{borderBottom:"1px solid #cdd",padding:12}}>
      <b>{label}</b> · {d?rate(n,d):"No eligible data yet"}
      {d>0 && <progress style={{width:"100%",accentColor:"#075962"}} aria-label={label} value={n} max={d}/>}
      <div><small>{hint}</small></div>
    </div>)}
    <p>Retention uses the exact UTC day after registration. Learners who stop sharing may have unobserved activity. Registration counts attempts, including retries. Survey participation is independent.</p>
    <h3>Would learners consider paying for Standard?</h3>
    {!responses?<p>No survey responses yet.</p>:<ul>{["Yes","Unsure","No"].map(answer=>
      <li key={answer}>{answer} · {rate(surveys.filter(f=>f.detail.slice(2)===answer).reduce((n,f)=>n+f.n,0),responses)}</li>)}</ul>}
    {["feature","bug"].map(kind=>{
      const rows=feedback.filter(f=>f.kind===kind);
      return <section key={kind}><h3>{kind==="bug"?"Bug reports":"Feature requests"}</h3>
        {rows.length?<ul>{rows.map(r=><li key={r.topic+r.detail}>{r.topic}{r.detail?" · "+r.detail:""} · {r.n}</li>)}</ul>:<p>No submissions yet.</p>}
      </section>;
    })}
  </section>;
}
