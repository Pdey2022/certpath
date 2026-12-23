import {useEffect,useState} from "react";

type Report={state:{paused:number;revision:number;changed:number|null;members:number;claims:number;answers:number;pending:number;published:number};
  alerts:{kind:string;windows:number;latest:number}[]};
const labels:Record<string,string>={identity_limit:"Sign-in attempts limited",challenge_failed:"Bot challenge failed",
  coupon_limit:"Coupon attempts limited",study_limit:"Study requests limited",device_limit:"Device limit reached",service_error:"Service error"};

export default function BetaSafety({request}:{request:(path:string,body?:object)=>Promise<unknown>}){
  const [data,setData]=useState<Report>();
  const [message,setMessage]=useState("Checking beta controls…");
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    request("/beta-safety").then(result=>{if(live){setData(result as Report);setMessage("");}})
      .catch(()=>{if(live)setMessage("Beta controls are unavailable. Intake status is unknown.");});
    return ()=>{live=false;};
  },[request]);
  if(!data)return <p role="status">{message}</p>;
  const s=data.state;
  async function toggle(){
    if(busy || !window.confirm(s.paused?"Release the pause? Registration and coupon claims may resume immediately if enabled.":"Pause new memberships and coupon claims? Existing access will continue."))return;
    setBusy(true);
    try{
      setData(await request("/beta-safety",{paused:!s.paused,revision:s.revision}) as Report);
      setMessage("Control updated and recorded.");
    }catch{setData(undefined);setMessage("Change unconfirmed. Refresh to check the latest state.");}
    finally{setBusy(false);}
  }
  return <section>
    <h2>CISSP emergency controls</h2>
    <p role="status">{message}</p>
    <p><strong>{s.paused?"Registration and redemption paused":"No emergency pause"}</strong> · {s.changed?new Date(s.changed).toUTCString():"No changes yet"}</p>
    <p>Deployment settings still apply. This control preserves current learners and grants. Identity provider sign-up is managed separately.</p>
    <button className="button-primary" disabled={busy} onClick={toggle}>{s.paused?"Release emergency pause":"Pause registration and coupons"}</button>
    <h3>Operational alerts · Last 24 hours</h3>
    <p>Counts show five-minute windows with a recorded warning. They do not identify individual learners or prove misuse.</p>
    {data.alerts.length?<ul>{data.alerts.map(a=><li key={a.kind}><strong>{labels[a.kind]}</strong> · {a.windows} windows · latest window {new Date(a.latest).toUTCString()}</li>)}</ul>:<p>No recent warnings recorded.</p>}
    <h3>Resource indicators</h3>
    <ul><li>{s.members} of 25 initial places used</li><li>{s.published} of 35 samples published</li>
    <li>{s.pending} pending identity transactions</li><li>{s.claims} coupon claims and {s.answers} answers saved in 24 hours</li></ul>
    <p>Check Worker requests, CPU usage, D1 reads, writes and billing in the <a href="https://dash.cloudflare.com/" rel="noreferrer">Cloudflare dashboard</a>. These activity counts do not measure spend.</p>
  </section>;
}
