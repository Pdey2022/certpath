import type { ReactNode } from "react";
import { Link } from "react-router";
import { CertPathBrand } from "./certpath-brand";

export type LearnerView = "sign-in" | "register" | "reset";
export function resolveLearnerView(requested:string|null, registration:boolean,recovery:boolean):LearnerView {
  return requested==="register" && registration ? "register" : requested==="reset" && recovery ? "reset" : "sign-in";
}
const site="https://certpath.uk";
export function LearnerAuthShell({view,registration,children}:{view:LearnerView;registration:boolean;children:ReactNode}) {
  return <div className="cp-site cp-auth">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header><div className="cp-wrap cp-row"><CertPathBrand href={site+"/"}/>
      <nav aria-label="Main"><a href={site+"/#practice"}>Free practice</a><a href={site+"/exams"}>Study plans</a><a href={site+"/#faq"}>FAQ</a>
        {view!=="sign-in" && <Link to="/sign-in">Sign in</Link>}
        {view==="sign-in" && registration && <Link className="cp-offer-nav" to="/sign-in?mode=register">Create account</Link>}
      </nav></div></header>
    <main id="main-content" tabIndex={-1} className="cp-hero">
      <div className="cp-wrap cp-auth-grid">
        <div className="cp-lead cp-auth-lead">
          <p className="cp-tag">CISSP exam preparation</p>
          <h1>Build knowledge. <em>Grow your confidence.</em></h1>
          <p>Practise security decisions, understand why answers are right or wrong and focus your study on the topics that need attention.</p>
          <ul className="cp-auth-benefits">
            <li>Practice across all eight CISSP domains</li>
            <li>Detailed explanations and timed mocks with Standard</li>
            <li>Saved study progress and personalised insights</li>
          </ul>
          <aside className="cp-auth-offer"><strong>Explore CISSP Standard</strong><p>Eligible founding learners can redeem 30 days of Standard at no cost while the campaign is open and places remain. No payment card or automatic renewal.</p><a href={site+"/#founding"}>View offer details →</a></aside>
        </div>
        <section className="cp-auth-panel" aria-label={view==="register"?"Create your account":view==="reset"?"Reset your password":"Sign in"}>
          <div className="cp-auth-switch" aria-label="Account options">
            <Link to="/sign-in" aria-current={view==="sign-in"?"page":undefined}>Sign in</Link>
            {registration && <Link to="/sign-in?mode=register" aria-current={view==="register"?"page":undefined}>Create account</Link>}
          </div>
          {children}
        </section>
      </div>
    </main>
    <footer><div className="cp-wrap"><b>CertPath</b><nav aria-label="Policies"><a href="mailto:support@certpath.uk">Support</a><a href={site+"/privacy"}>Privacy</a><a href={site+"/cookies"}>Cookies</a><a href={site+"/terms"}>Terms</a></nav><p>CertPath is an independent study resource. CISSP is a trademark of ISC2. CertPath is not affiliated with or endorsed by ISC2.</p></div></footer>
  </div>;
}
