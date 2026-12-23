import {useEffect,useState} from "react";
type Row={id:string;user_id:string;requested:number;state:string};
export default function BetaPrivacy({request}:{request:(path:string,body?:object)=>Promise<unknown>}){
  const [rows,setRows]=useState<Row[]>();
  const [message,setMessage]=useState("Loading requests…");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    request("/privacy-requests").then(data=>{if(live){setRows(data as Row[]);setMessage("");}})
      .catch(()=>{if(live)setMessage("Privacy requests unavailable in this environment.");});
    return ()=>{live=false;};
  },[request]);
  async function act(row:Row){
    const erase=row.state==="review";
    const confirmation=erase?window.prompt("Confirm that identity checks, retention review and provider handling are complete. This permanently disables the account, revokes sessions and deletes beta study records. Type ERASE "+row.id):undefined;
    if(busy || (erase && confirmation!=="ERASE "+row.id))return;
    setBusy(true);
    try{
      setRows(await request("/privacy-requests",{id:row.id,action:erase?"purged":"review",confirmation}) as Row[]);
      setMessage(erase?"Local beta records purged. Verify remaining systems and notify the learner through the agreed channel.":"Review started.");
    }catch{setMessage("Action unconfirmed. Refresh and check the request and recent MFA before retrying.");}
    finally{setBusy(false);}
  }
  return <section><h2>Account deletion requests</h2>
    <p>Check identity, any exceptions, external providers and backups before local erasure. Confirm the outcome separately. Changes require MFA within ten minutes.</p>
    <p role="status">{message}</p>
    {rows?.length===0 && <p>No open deletion requests.</p>}
    {rows?.map(row=><article key={row.id} style={{overflowWrap:"anywhere"}}>
      <h3>{row.state} · {new Date(row.requested).toUTCString()}</h3>
      <p>Request {row.id}</p><p>Learner {row.user_id}</p>
      <button disabled={busy} className="button-secondary" onClick={()=>void act(row)}>
        {row.state==="review"?"Confirm permanent local erasure":"Start review"}</button>
    </article>)}
  </section>;
}
