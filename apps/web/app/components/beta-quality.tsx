import {useEffect,useState} from "react";

type Key={mode:string;position:number;revision:number;state:string};
type Item=Key & {candidate?:[string,string,string,string,string,number,string];body:string;n:number;correct:number;a:number;b:number;c:number;d:number;changed:number|null};
type Flag=Key & {id:string;reason:string;created:number};
type Report={items:Item[];reports:Flag[]};
const same=(a:Key,b:Key)=>a.mode===b.mode && a.position===b.position;
const pending=(f:Flag)=>["open","investigating"].includes(f.state);

export default function BetaQuality({request}:{request:(path:string,body?:object)=>Promise<unknown>}){
  const [data,setData]=useState<Report>();
  const [message,setMessage]=useState("Loading CISSP samples…");
  const [busy,setBusy]=useState(false);
  const [filter,setFilter]=useState("all");
  useEffect(()=>{
    let live=true;
    request("/quality").then(result=>{if(live){setData(result as Report);setMessage("");}})
      .catch(()=>{if(live)setMessage("The CISSP review queue is unavailable for this account or environment.");});
    return ()=>{live=false;};
  },[request]);
  async function change(row:Key,action:string,body?:unknown[]){
    if(busy || !window.confirm("Confirm "+action+" for "+row.mode+" question "+row.position+", revision "+row.revision+"?"))return;
    setBusy(true);
    try{
      setData(await request("/quality",{mode:row.mode,position:row.position,revision:row.revision,
        action,id:"id" in row?row.id:undefined,body}) as Report);
      setMessage("Decision saved.");
    }catch{setMessage("Decision not confirmed. Check the fields and refresh before retrying.");}
    finally{setBusy(false);}
  }
  const button=(row:Key,action:string,label:string)=><button key={action} disabled={busy} className="button-secondary"
    onClick={()=>void change(row,action)}>{label}</button>;
  if(!data)return <p role="status">{message}</p>;
  const current=data.items.filter((item,i)=>data.items.findIndex(v=>same(v,item))===i);
  const published=(mode:string)=>current.filter(i=>i.mode===mode && i.state==="published").length;
  const flags=(item:Item)=>data.reports.filter(f=>same(f,item)&&f.revision===item.revision);
  return <section><h2>CISSP · Free question bank</h2>
    <p>Practice {published("practice")}/25 published · Mock {published("mock")}/10 published · {data.reports.filter(pending).length} pending in this queue</p>
    <p>Review the answer and explanation before publishing. Withdrawing a question pauses learners at that position until a replacement is published.</p>
    <label>Show <select value={filter} onChange={e=>setFilter(e.target.value)}>
      <option value="all">All current questions</option><option value="reports">Pending reports across revisions</option>
      <option value="draft">Drafts</option><option value="reviewed">Ready to publish</option>
      <option value="withdrawn">Withdrawn</option><option value="history">All revisions</option>
    </select></label>
    <p role="status">{message}</p>
    {(filter==="history"||filter==="reports"?data.items:current).filter(i=>filter==="reports"?flags(i).some(pending):
      filter==="all"||filter==="history"||filter===i.state).map(i=>{
      const q=JSON.parse(i.body) as [string,string,string,string,string,number,string];
      const counts=[i.a,i.b,i.c,i.d];
      const latest=current.includes(i);
      return <details key={i.mode+i.position+"-"+i.revision} style={{padding:"1rem",borderBottom:"1px solid #b9c9ce"}}>
        <summary style={{cursor:"pointer"}}>{i.mode} {i.position} · v{i.revision} · {latest?i.state:"historical"} · {flags(i).filter(pending).length} pending · {q[0]}</summary>
        <ol type="A">{counts.map((n,k)=><li key={k}>{q[k+1]} {k===q[5]?"✓ Correct":""} · {n} selections
          {i.n>=20 && k!==q[5] && n===0?" · Review unused alternative":""}</li>)}</ol>
        <p>{q[6]}</p><p>{i.correct} of {i.n} correct · {i.n<20?"Too few answers to assess difficulty":
          Math.round(i.correct/i.n*100)+"% correct · "+(i.correct/i.n<0.4?"Challenging":i.correct/i.n>=0.85?"Easier":"Moderate")}</p>
        {i.changed && <p>Last decision · {new Date(i.changed).toUTCString()}</p>}
        {flags(i).map(f=><div key={f.id}><strong>{f.reason} · {f.state}</strong> · {new Date(f.created).toUTCString()}
          {f.state==="open" && button(f,"investigating","Investigate")}
          {f.state==="investigating" && <>{button(f,"confirmed","Confirm issue")}{button(f,"dismissed","Dismiss")}</>}</div>)}
        {latest && <>
          {i.state==="draft" && i.candidate && <details>
            <summary>Compare proposed revision</summary>
            <p>{i.candidate[0]}</p>
            <ol type="A">{counts.map((_,k)=><li key={k}>{i.candidate![k+1]} {k===i.candidate![5]?"✓ Correct":""}</li>)}</ol>
            <p>{i.candidate[6]}</p>
            <p>Saving creates a new draft. Review and publication are separate decisions.</p>
            <button disabled={busy} className="button-secondary" onClick={()=>void change(i,"revise",i.candidate)}>Save proposal as new draft</button>
          </details>}
          {i.state==="draft" && button(i,"review","Mark reviewed")}
          {i.state==="reviewed" && button(i,"publish","Publish")}
          {["published","reviewed"].includes(i.state) && button(i,"withdraw","Withdraw")}
          {["draft","withdrawn"].includes(i.state) && <details><summary>Create a corrected revision</summary>
            <form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);
              void change(i,"revise",q.map((_,k)=>k===5?Number(form.get(String(k))):form.get(String(k))));}}>
              {["Question","A","B","C","D","Correct option","Explanation"].map((label,k)=><label key={label} style={{display:"block"}}>{label}
                {k===5?<select name="5" defaultValue={q[5]}>{counts.map((_,n)=><option key={n} value={n}>{"ABCD"[n]}</option>)}</select>:
                  <textarea style={{display:"block",width:"100%"}} name={String(k)} required maxLength={1200} defaultValue={String(q[k])}/>}</label>)}
              <button disabled={busy} className="button-primary">Save new draft</button>
            </form></details>}
        </>}
      </details>;
    })}
  </section>;
}
