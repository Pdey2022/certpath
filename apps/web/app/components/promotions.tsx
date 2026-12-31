import { useEffect, useState } from "react";

type Campaign = {code:string;revision:number;capacity:number;used:number;starts_at:number;ends_at:number;status:string};
type Report = {intake?:{used:number;limit:number|null;coupons:boolean};campaigns:Campaign[];history:{code:string;member:string;redeemed_at:number;expires_at:number;status:string}[]};
const date=(t:number)=>new Date(t).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"});

export default function Promotions({request}:{request:(path:string,body?:object)=>Promise<unknown>}) {
  const [report,setReport]=useState<Report>();
  const [message,setMessage]=useState("Loading campaigns…");
  const [busy,setBusy]=useState(false);
  const [code,setCode]=useState("FOUNDING100");
  useEffect(()=>{
    let live=true;
    request("/promotions").then(data=>{
      if(live){setReport(data as Report);setMessage("");}
    }).catch(()=>{if(live)setMessage("Coupon management is unavailable in this environment. No changes were made.");});
    return ()=>{live=false;};
  },[request]);

  const days = (name:string) => report?.intake && name.trim().toUpperCase()==="FOUNDING100" ? 30 : 45;
  async function change(action:string,name:string,revision:number) {
    if(busy || !window.confirm(action==="create" ?
      "Start "+name+" now for "+days(name)+" days with 25 places?" :
      action==="expand" ? "Raise "+name+" to 100 places? Registration limits remain separate." :
      action==="expire" ? "Permanently close "+name+"? Existing grants will continue." :
      "Confirm "+action+" for "+name+"?")) return;
    setBusy(true);
    try {
      setReport(await request("/promotions",{action,code:name,revision}) as Report);
      setMessage(name+" updated.");
    } catch {
      setMessage("Change could not be confirmed. Refresh and check the campaign before retrying.");
    } finally {setBusy(false);}
  }

  return <section>
    <h2>CISSP Standard</h2>
    <p>Each learner can redeem one 30-day offer. No card or renewal. Closing a campaign preserves existing access.</p>
    <p role="status">{message}</p>
    {report && <>
      {report.intake && <section className="od-box">
        <h3>Private pilot capacity</h3>
        <p>{report.intake.used} learner accounts · {report.intake.limit === null
          ? "Registration limit invalid. New registrations are blocked."
          : Math.max(0, report.intake.limit - report.intake.used) + " places remaining under the registration cap."}</p>
        <p>Coupon redemption is {report.intake.coupons ? "enabled" : "disabled"}. Expanding a campaign does not change the registration cap or open public sign-up.</p>
      </section>}
      <form onSubmit={e=>{e.preventDefault();void change("create",code.trim().toUpperCase(),0);}}>
        <label>New coupon code <input required pattern="[a-zA-Z0-9_\-]{4,32}" value={code} maxLength={32} onChange={e=>setCode(e.target.value)}/></label>{" "}
        <button className="button-primary" disabled={busy}>Start {days(code)}-day campaign</button>
      </form>
      <h2>Campaigns</h2>
      {!report.campaigns.length && <p>No campaigns yet.</p>}
      {report.campaigns.map(c=><article key={c.code}>
        <h3>{c.code} · {c.status}</h3>
        <p>{c.used} of {c.capacity} redeemed · {c.status === "open" ? c.capacity - c.used : 0} available · {date(c.starts_at)} to {date(c.ends_at)}</p>
        {c.status!=="expired" && [c.status==="paused"?"resume":"pause",...(c.capacity===25 && days(c.code)!==30?["expand"]:[]),"expire"].map(action=>
          <button type="button" className="button-secondary" disabled={busy} key={action} onClick={()=>void change(action,c.code,c.revision)}>
            {action==="expand"?"Expand to 100":action[0].toUpperCase()+action.slice(1)}
          </button>)}
      </article>)}
      <h2>Recent redemptions</h2>
      {!report.history.length ? <p>No redemptions yet.</p> : <div style={{overflowX:"auto"}}><table>
        <thead><tr><th>Coupon</th><th>Learner reference</th><th>Redeemed</th><th>Access ends</th><th>Status</th></tr></thead>
        <tbody>{report.history.map(r=><tr key={r.code+r.member+r.redeemed_at}><td>{r.code}</td><td>{r.member}</td><td>{date(r.redeemed_at)}</td><td>{date(r.expires_at)}</td><td>{r.status}</td></tr>)}</tbody>
      </table></div>}
    </>}
  </section>;
}
