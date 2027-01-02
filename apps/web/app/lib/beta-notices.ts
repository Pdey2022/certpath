// Replace the draft only after the controller, contact, retention, transfer
// arrangements and publication version have been reviewed together.
export const draftNotices={
  "/privacy":`<h2>Who handles your information</h2>
  <p>[Legal operator, postal address and monitored privacy email required before publication.] Contact us there about your data, a correction or a complaint.</p>
  <h2>Information we use</h2>
  <p>To provide your account and study service under our agreement, we use your verified sign-in identity, a keyed reference to your email, agreement version, optional exam date, experience, confidence ratings, study plan, saved answers, results, reports and access grants. Without verified sign-in we cannot create an account. You may skip the plan.</p>
  <p>We propose to rely on legitimate interests in service security and reliability for abuse checks, browser recognition, support, incident investigation and access logs. We use network addresses for rate limiting. We use optional feedback to improve the service. You can object. [Confirm balancing assessments and basis for each purpose.]</p>
  <p>With your separate permission we record registration attempts, plan creation, practice and mock activity, completed study days and coupon use. Stop sharing in Privacy and data. This does not affect access or prior lawful processing. We do not use your results to make decisions about certification or employment.</p>
  <h2>Service providers</h2>
  <p>Cloudflare provides hosting, storage and abuse checks. Amazon Cognito handles sign-in and recovery. If you choose Google sign-in, Google provides identity information through Cognito. Authorised staff handle support and question review. [Confirm the actual providers, regions, recipients, safeguards for overseas transfers and how to obtain copies.]</p>
  <h2>Retention</h2>
  <p>We keep study data while your account remains active. Deletion requests are reviewed. Optional event data and feedback normally expire after 12 months. Aggregated warning windows expire after seven days. Daily cleanup can add up to one day. [Confirm inactivity, legal and security record periods, backup expiry and provider schedules.]</p>
  <h2>Your choices</h2>
  <p>Download a beta data summary or request deletion in Privacy and data. Contact us for access to other personal information, correction, restriction, objection, portability or erasure. Rights depend on the situation. We may need to verify your identity. You can complain to the <a href="https://ico.org.uk/make-a-complaint/">Information Commissionerâ€™s Office</a>.</p>`,
  "/terms":`<h2>Joining the CISSP beta</h2>
  <p>Your agreement is with [legal operator and contact required]. [Confirm eligibility, territories and minimum age.] Use a verified account of your own. Keep sign-in details private. You can leave using Privacy and data. We will explain material changes before applying them.</p>
  <h2>Access and offers</h2>
  <p>The free study set includes 25 practice questions and one 10-question introductory mock. The proposed founding promotion gives eligible learners 30 days of Standard from redemption. Places are limited. The redemption window lasts up to 30 days from campaign activation, while places last. One redemption per account. Offers do not stack or replace overlapping access. No payment card, automatic charge or renewal. When Standard ends your free progress remains. Pro is separate.</p>
  <h2>Acceptable use</h2>
  <p>Study for yourself. Register at most two study browsers and use one active study session. Do not share accounts, create multiple accounts to claim offers, automate question collection, bypass access restrictions, interfere with the service or submit confidential exam material. We may restrict access to investigate abuse. Contact us to challenge a restriction.</p>
  <h2>Content and feedback</h2>
  <p>CertPath and its licensors retain their rights in the materials. Your access is for personal study. Do not redistribute or sell our questions. This does not restrict uses permitted by law. Feedback is optional. We may use your suggestions to improve the product.</p>
  <p>CertPath is independent of ISC2. CISSP is a trademark of ISC2. Our exercises are original practice material. Results are estimates and do not guarantee a pass. The beta can change or be interrupted. Your statutory rights are unaffected.</p>`,
  "/cookies":`<h2>Sign-in and study</h2>
  <p>The beta uses secure first-party cookies. The login binding lasts up to ten minutes. The session lasts up to one hour. A browser identifier lasts up to one year to recognise your registered study browser. Sign out to end your session. Remove registered browsers under Study devices. Clearing cookies may require a new sign-in or device replacement.</p>
  <h2>Other services</h2>
  <p>Cloudflare Turnstile checks sign-in requests for automated abuse. Amazon Cognito and optional Google sign-in can use their own storage during authentication. [Verify the deployed cookie names, purposes, durations and any consent needed for providers before launch.]</p>
  <h2>Optional analytics</h2>
  <p>Beta usage measurement is server-side and off by default. Choose whether to share when registering or in Feedback and privacy. Stop sharing in Privacy and data. No advertising pixels are part of the beta.</p>`
};
const titles={"/terms":"Terms and acceptable use","/privacy":"Privacy","/cookies":"Cookies and storage"};
export function notice(path:string):string|null {
  if(!Object.hasOwn(titles,path))return null;
  const key=path as keyof typeof titles;
  const summary={
    "/privacy":"You can try all ten CISSP sample questions without an account. Your selections and score stay in the open page and clear when you reload it. Cloudflare processes connection information to deliver and protect the site. For privacy questions, contact support@certpath.uk.",
    "/terms":"The public examples are for personal study. CertPath is independent of ISC2. These examples do not reproduce exam questions or guarantee an exam result. Public registration is closed. Eligible learners can redeem FOUNDING100 once per account within 30 days of campaign activation, while places last. CISSP Standard lasts 30 days from redemption.",
    "/cookies":"The public sample quiz works without a learner sign-in cookie. It keeps your answers in page memory and clears them when you reload. Cloudflare may use security cookies to protect the site."
  };
  return '<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+titles[key]+' | CertPath</title><style>body{max-width:42rem;margin:6vh auto;padding:1rem;font:18px/1.6 system-ui;color:#103240}a{color:#086752;font-weight:600}nav{display:flex;gap:1rem;flex-wrap:wrap}h1{line-height:1.15}</style><main><a href="/">CertPath home</a><h1>'+titles[key]+'</h1><p>'+summary[key]+'</p><h2>Beta registration is closed</h2><p>The full beta notices are under review. You cannot create a beta account or make a purchase here.</p><nav><a href="/privacy">Privacy</a><a href="/cookies">Cookies</a><a href="/terms">Terms</a></nav></main></html>';
}
