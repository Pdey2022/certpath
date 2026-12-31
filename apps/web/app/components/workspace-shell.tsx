import { useMobileMenu } from "./use-mobile-menu";
import { useState, useEffect } from "react";
import { CertPathBrand } from "./certpath-brand";
import { signOutLearner } from "../lib/learner-practice-api";
import { Icon } from "../routes/operations-overview";
import { Link, NavLink, useLocation, useNavigate } from "react-router";

export interface WorkspaceLink {
  label: string;
  to: string;
}

export function WorkspaceShell({
  title,
  mobileNavigation,
  links,
  children,
  limitedRelease = false,
  mockAvailable = !limitedRelease,
}: {
  title: string;
  mobileNavigation: "learner" | "admin";
  links: WorkspaceLink[];
  children: React.ReactNode;
  limitedRelease?: boolean;
  mockAvailable?: boolean;
}) {
  const { mobile, setMobile, menu: menuRef, toggle, escape } = useMobileMenu();
  const [compact, collapse] = useState(false);
  const learner = mobileNavigation === "learner";
  const live =
    learner &&
    (!links.length || links.some((link) => link.to === "/app/practice/live"));
  const menu = live && limitedRelease
    ? [{ label: "Dashboard", to: "/app/home" }, { label: "Practice questions", to: "/app/practice/live" }, ...(mockAvailable ? [{label:"Mock exams",to:"/app/mock/live"}] : []), { label: "My account & support", to: "/app/home#my-account" }]
    : live
    ? [
        { label: "Dashboard", to: "/app/home" },
        { label: "Practice", to: "/app/practice/live" },
        { label: "Timed mock", to: "/app/mock/live" },
        { label: "Full exams", to: "/app/exam/live" },
        { label: "Adaptive · Pro", to: "/app/adaptive/live" },
        { label: "Practice demo", to: "/app/practice" },
      ]
    : links;
  return (
    <div
      className={
        "od-shell cp-workspace" + (limitedRelease ? " cp-learner-brand" : "") +
        (mobile ? " od-expanded" : "") +
        (compact ? " od-compact" : "")
      }
      onKeyDown={escape}
    >
      <a className="skip-link" href="#workspace-main">
        Skip to workspace
      </a>
      <aside className="od-side" aria-label={title + " navigation"}>
        <div
          className="od-brand workspace-header"
          style={{
            background: "transparent",
            padding: "0 12px",
            border: 0,
            justifyContent: "flex-start",
          }}
        >
          {limitedRelease ? <CertPathBrand href="https://certpath.uk/" /> : <><Icon i={11} /><span className="brand" style={{color:"inherit"}}>CertPath</span></>}
        </div>
        <nav ref={menuRef} id="cp-menu" aria-label={title + " sections"}>
          {menu.map((link, i) => link.to.includes("#") ? (
            <Link key={link.to} to={link.to} onClick={() => setMobile(false)}><Icon i={5}/><span>{link.label}</span></Link>
          ) : (
            <NavLink
              key={link.to}
              to={link.to}
              end
              title={link.label}
              aria-label={link.label}
              onClick={() => setMobile(false)}
            >
              <Icon i={[0, 12, 13, 4, 5][i] ?? 2} />
              <span>{link.label}</span>
            </NavLink>
          ))}
        </nav>
        {limitedRelease ? <a className="od-sidefoot" href="https://certpath.uk/" aria-label="CertPath home"><Icon i={8}/><span>CertPath home</span></a> : <Link className="od-sidefoot" to="/" aria-label="CertPath home"><Icon i={8}/><span>CertPath home</span></Link>}
      </aside>
      <div className="od-body">
        <header className="od-top">
          <button
            ref={toggle}
            className="od-mobile"
            aria-label="Toggle navigation"
            aria-controls="cp-menu"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            <Icon i={6} />
          </button>
          <button
            className="od-desktop"
            aria-label="Toggle sidebar"
            aria-controls="cp-menu"
            aria-expanded={!compact}
            onClick={() => collapse(!compact)}
          >
            <Icon i={6} />
          </button>
          <strong>{title}</strong>
          {limitedRelease ? <LearnerAccountMenu /> : <span className="od-role">{live ? "Student" : "Preview"}</span>}
        </header>
        <main tabIndex={-1} id="workspace-main" className="cp-content">
          {children}
        </main>
      </div>
    </div>
  );
}

// The display address comes from the current application session, not Cloudflare Access or a browser-stored identity.
function LearnerAccountMenu() {
 const {pathname,search}=useLocation();
 const navigate=useNavigate();
 const [email,setEmail]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const home=pathname==="/app/home";
 const requested=home && new URLSearchParams(search).get("signout")==="1";
 useEffect(()=>{
   const controller=new AbortController();
   let current=true;
   setEmail(null);
   fetch("/api/practice/account",{cache:"no-store",credentials:"same-origin",signal:controller.signal})
    .then(async res=>{if(!res.ok || res.redirected) return; const data:unknown=await res.json();
      if(current && data && typeof data==="object" && "email" in data && typeof data.email==="string" && data.email.length<=254 && /^[^\\s@]+@[^\\s@]+$/.test(data.email)) setEmail(data.email);
    }).catch(()=>{});
   return ()=>{current=false;controller.abort()};
 },[pathname]);
 async function logout(){
   if(busy || !home)return;
   setBusy(true);setError("");
   try{await signOutLearner();setEmail(null);await navigate("/sign-in",{replace:true});}
   catch{setError("Unable to sign out. Please try again.");}
   finally{setBusy(false);}
 }
 return <details className="learner-account-menu" open={requested || undefined}>
   <summary aria-label={email ? `Account menu for ${email}` : "Account menu"}>
     <span className="learner-avatar" aria-hidden="true">{email ? email[0].toUpperCase() : "A"}</span>
     <span className="learner-account-label">{email ?? "My account"}</span><span aria-hidden="true">⌄</span>
   </summary>
   <div className="learner-account-popover">
     {email && <p className="learner-account-address">{email}</p>}
     <Link to="/app/home#my-account">Account settings & support</Link>
     {home ? <button type="button" className="button-secondary" disabled={busy} onClick={()=>void logout()}>{busy?"Signing out…":"Sign out"}</button> : <Link to="/app/home?signout=1">Sign out…</Link>}
     {requested && <p>Saved answers stay with your account. Any timed mock continues until its deadline.</p>}
     {error && <p role="alert">{error}</p>}
   </div>
 </details>;
}
