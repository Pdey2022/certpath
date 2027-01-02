import { learnerNoticeVersion } from "@certpath/contracts";
import { useEffect, useRef, useState } from "react";

type Widget = { render:(el:HTMLElement, options:Record<string,unknown>)=>string;
  remove:(id:string)=>void };

export function EmailPilot({onReady,live=false,registration=true,recovery=true,view}:{live?:boolean;registration?:boolean;recovery?:boolean;view?:"register"|"reset";onReady:(address:string,password:string)=>void}) {
  const [purpose,choose]=useState(view ?? (registration?"register":"reset"));
  const [address,setAddress]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,fail]=useState("");
  const [proof,setProof]=useState<{issued:number;csrf:string} | null>(null);
  const [challenge,verify]=useState("");
  const [attempt,restart]=useState(0);
  const holder=useRef<HTMLDivElement>(null);
  const base=live?"/api/auth/learner":"/api/auth/staging";
  const root=base+"/email";
  useEffect(()=>{
    if(proof) return;
    let active=true, id:string|undefined;
    const widget=()=> (window as Window & {turnstile?:Widget}).turnstile;
    const script=document.createElement("script");
    const unavailable=()=>{if(active) fail("Verification is unavailable. Try again later.");};
    const render=async()=>{
      const res=await fetch(root,{cache:"no-store"});
      if(!res.ok) throw Error();
      const {site}=await res.json() as {site:string};
      const mount=()=>{
        if(!active || !holder.current) return;
        id=widget()?.render(holder.current,{sitekey:site,action:"pilot_email",
          ...(view?{size:"flexible"}:{}),
          callback:(token:string)=>{if(active) verify(token);},
          "expired-callback":()=>verify(""),"error-callback":()=>{verify("");unavailable();}});
      };
      if(!active) return;
      if(widget()) return mount();
      script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.onload=mount;
      script.onerror=unavailable;
      document.head.appendChild(script);
    };
    void render().catch(unavailable);
    return ()=>{active=false;if(id) widget()?.remove(id);script.remove();};
  },[attempt,proof,root,view]);
  function again(){setProof(null);verify("");restart(n=>n+1);}
  return <form className="editor-form" onSubmit={async event=>{
    event.preventDefault();
    if(busy) return;
    const form=new FormData(event.currentTarget);
    if (!proof && view && !form.has("emailConsent")) return;
    const registering = live && purpose === "register";
    if (registering && !proof && !form.has("acceptTerms")) return;
    const code=form.get("code");
    setBusy(true);fail("");
    try {
      let csrf=proof?.csrf;
      if(!csrf) {
        const session=await fetch(base+"/csrf",{cache:"no-store"});
        if(!session.ok) { again();fail("Your sign-in session is unavailable. Reload the page.");return; }
        csrf=(await session.json() as {csrfToken:string}).csrfToken;
      }
      const data=proof?{action:"confirm",issued:proof.issued,code:String(code).trim()}:{action:"start",challenge};
      const res=await fetch(root,{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json","X-CSRF-Token":csrf},
        body:JSON.stringify({...data,email:address,purpose,consent:true,
          ...(registering ? { acceptedTerms: learnerNoticeVersion } : {})})});
      if(!res.ok) {
        if(!proof) again();
        const messages = new Map([
          ["notices","Registration is paused while we check the learner notices. Please try again later."],
          ["terms","Reload the page and review the latest learner terms before registering."],
          ["invite","Use the same invited email address you used for Cloudflare Access."],
          ["session","Your sign-in session changed. Reload the page."],
          ["provider","The verification service could not be reached."],
          ["configuration","The verification service needs a new server key."],
          ["hostname","The verification service rejected this hostname."],
          ["action","The verification service rejected this action."],
          ["challenge","The security check was rejected. Complete the new check."],
          ["delivery","The mail service could not confirm delivery. Check your inbox before retrying."],
        ]);
        const detail=await res.json().catch(()=>null) as {reason?:string}|null;
        fail(messages.get(detail?.reason??"") ?? (res.status===429?"Too many requests. Please try later.":
          res.status===409?"Registration is full or this account already exists.":
          proof?"The verification code is invalid or expired.":"Registration service unavailable ("+res.status+")."));
        return;
      }
      if(!proof) {
        const result=await res.json() as {issued:number};
        setProof({issued:result.issued,csrf});
      } else {
        const result=await res.json() as {email:string;password:string};
        onReady(result.email,result.password);
      }
    } catch {if(!proof) again();fail("Could not confirm the request. Check your connection and try again.");}
    finally {setBusy(false);}
  }}>
    {view ? <>
      <div className="cp-auth-progress" aria-label="Verification progress"><span aria-current={!proof?"step":undefined}>1. Email</span><span aria-hidden="true">→</span><span aria-current={proof?"step":undefined}>2. Verify</span><span aria-hidden="true">→</span><span>3. Sign in</span></div>
      <h2>{proof?"Check your inbox":view==="register"?"Create your free account":"Reset your password"}</h2>
      {!proof && <p className="cp-auth-muted">{view==="register"?"Start with your email address. We’ll send a verification code to help secure your account.":"Enter your learner email address to request a verification code."}</p>}
    </> : <><h2>{live?"Learner account":"Private learner access"}</h2>
    <label>Action<select disabled={busy||!!proof} value={purpose} onChange={e=>{const next=e.target.value;if((next==="register"&&registration)||(next==="reset"&&recovery)) choose(next);}}>
      {registration&&<option value="register">Create an account</option>}{recovery&&<option value="reset">Reset password</option>}
    </select></label></>}
    <label>{view?"Email address":live?"Email address for verification":"Invited email"}<input required type="email" autoComplete="email" disabled={busy||!!proof}
      value={address} onChange={e=>setAddress(e.target.value)} /></label>
    {proof?<><p className={view?"cp-auth-muted":undefined}>If eligible, you’ll receive a code. Enter it here within ten minutes. Check your spam or junk folder if necessary.</p>
      <label>Email code<input autoFocus name="code" maxLength={24} autoCapitalize="none" spellCheck={false} autoComplete="one-time-code" required /></label>
      <button type="button" disabled={busy} className={view?"cp-auth-text-button":undefined} onClick={()=>{again();fail("");}}>{view?"Change email or request a new code":"Start again"}</button></>:
      <><label className={view?"cp-auth-consent":undefined}><input type="checkbox" name="emailConsent" required /> {purpose==="register"?(live?"Use my email for my learner account and password recovery.":"Use my email for my private learner account and recovery."):"Replace my password and sign out all sessions."}</label>
      {live && purpose === "register" && <label className="cp-auth-consent">
        <input type="checkbox" name="acceptTerms" required />
        <span>I agree to the <a href="https://certpath.uk/terms" target="_blank" rel="noreferrer">learner terms</a> ({learnerNoticeVersion}).</span>
      </label>}
      <div className={view?"cp-auth-security":undefined} ref={holder} /></>}
    {error && !proof && !busy && <button type="button" onClick={()=>{again();fail("");}}>Retry verification</button>}
    {error && <p className={view?"cp-auth-error":undefined} role="alert">{error}</p>}
    <button className="button-primary" disabled={busy||(!proof&&!challenge)}>{busy?"Please wait…":proof?"Verify email":view?"Continue with email":"Send verification code"}</button>
    {view==="register" && !proof && <p className="cp-auth-legal">See how we use your information in the <a href="https://certpath.uk/privacy" target="_blank" rel="noreferrer">privacy notice</a> and <a href="https://certpath.uk/cookies" target="_blank" rel="noreferrer">cookie notice</a>. No payment details are needed to create an account.</p>}
  </form>;
}
