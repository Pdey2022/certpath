import { learnerNoticeVersion } from "@certpath/contracts";

export const titles = {
  "/terms": "Free beta terms and acceptable use",
  "/privacy": "Learner privacy notice",
  "/cookies": "Cookies and browser storage",
};
type Page = keyof typeof titles;
export type Publication = {
  LEARNER_NOTICE_RELEASE?: string;
  LEARNER_OPERATOR_NAME?: string;
  LEARNER_OPERATOR_ADDRESS?: string;
};

const privacy = '<a href="mailto:privacy@certpath.uk">privacy@certpath.uk</a>';
const support = '<a href="mailto:support@certpath.uk">support@certpath.uk</a>';

function text(value:string) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}

function operator(env:Publication) {
  const name=env.LEARNER_OPERATOR_NAME?.trim();
  const address=env.LEARNER_OPERATOR_ADDRESS?.trim();
  if(env.LEARNER_NOTICE_RELEASE!==learnerNoticeVersion || !name || !address ||
    [name,address].some(v=>v.length>300 || /[\r\n\[\]]/.test(v))) return null;
  return {name,address};
}

export function publishedVersion(env:Publication) {
  return operator(env) ? learnerNoticeVersion : null;
}

export function learnerNoticeBody(path:Page, env:Publication) {
  const details=operator(env);
  if(!details) return null;
  const {name,address}=details;
  const identity=`<p class="identity"><strong>${text(name)}</strong> is a sole trader trading as CertPath.
    Write to ${text(address)}. For account help email ${support}. For privacy matters email ${privacy}.</p>`;
  const pages:Record<Page,string>={
    "/terms":`<h2>What you agree to</h2>
    <p>Your agreement is with the sole trader named above. You can try the ten public sample questions without registering. To join the free CISSP beta, use your own email address, accept these terms and complete verification while places are available. Your agreement starts when we create your account. Save or print these terms for your records.</p>
    <h2>Free access and Standard</h2>
    <p>There is no charge, card requirement, subscription or automatic renewal. We will not move you onto a paid service without a separate choice. An account does not guarantee a Standard place. You can see your access and expiry on the dashboard.</p>
    <p>While places last, eligible learners may redeem FOUNDING100 once per account within 30 days of campaign activation. CISSP Standard lasts 30 days from redemption. Offers cannot be combined or used to replace overlapping access. The code name does not indicate how many places remain.</p>
    <p>Standard enables practice and timed mocks. The timer continues if you leave. When time runs out, only answers saved on the server count. After Standard ends, you have 15 days of read-only access to completed results, with explanations for answered questions. You cannot start or resume a mock in that period. After that, those results are unavailable unless access is restored and we still hold the records.</p>
    <h2>Using the service fairly</h2>
    <p>Keep your credentials private. You may register up to two study browsers and study in one at a time. Use the materials for your own learning. Do not share accounts, claim offers through duplicate accounts, collect questions automatically, bypass restrictions, interfere with the service or submit confidential exam content.</p>
    <p>CertPath and its licensors retain rights in their materials. Do not redistribute or sell them except where the law permits. CertPath is independent of ISC2. CISSP is a trademark of ISC2. These are practice exercises. Results and readiness estimates do not guarantee a pass.</p>
    <h2>Changes, restrictions and leaving</h2>
    <p>We may interrupt the beta for maintenance or end it. We may restrict an account where reasonably necessary to protect the service or investigate misuse. We will explain significant changes or restrictions and give advance notice where practicable. You may ask for a review, complain or close your account at any time by emailing ${support}. For data deletion contact ${privacy}. Nothing here limits your statutory rights or any liability we cannot lawfully exclude.</p>`,
    "/privacy":`<h2>Who is responsible</h2>
    <p>The sole trader named above is the data controller. You can use the public sample quiz without an account. Its answers and score stay in the open page and clear on reload.</p>
    <h2>What we use and why</h2>
    <p><strong>Providing your account.</strong> To take steps you request before joining and perform our agreement, we use your email address, verification records, account identifier, password hash, terms version and acceptance time, access grants and coupon use. We need a working email address for verification and recovery.</p>
    <p><strong>Providing study features.</strong> Under the same agreement we save your answers, timings, attempt history, scores and readiness estimates. If you set up a plan, we also use your study hours and confidence ratings. You can skip the plan. Readiness is a study estimate based on mock performance and exam domain weights. It does not determine certification, employment or admission.</p>
    <p><strong>Security and support.</strong> We rely on our legitimate interests in preventing abuse, protecting accounts, enforcing fair access and resolving support requests. We use network and browser information, security checks, registered browser identifiers, session records, access logs and messages you send us. You can object to this processing. We use information where necessary to meet legal obligations, including responding to data rights requests.</p>
    <h2>Sharing and overseas processing</h2>
    <p>Authorised staff use information relevant to support and administration. Cloudflare provides hosting, database storage, security checks and transactional email delivery. Email providers process correspondence and verification messages. We may disclose information to authorities if required by law. We do not sell learner data or collect payment card details in this beta.</p>
    <p>Providers may process information outside the UK. For restricted transfers we rely on applicable UK adequacy regulations or contractual safeguards such as the UK Addendum to the EU standard contractual clauses. Contact ${privacy} for details or a copy of the safeguards. See <a href="https://www.cloudflare.com/cloudflare-customer-dpa/">Cloudflare's processing terms</a>.</p>
    <h2>How long we keep records</h2>
    <p>We retain account and study data for 12 calendar months from your last account activity. Registration, signing in, changing your password and using signed-in learner pages count as activity. Losing Standard access does not start a separate deletion clock. Scheduled cleanup removes eligible records after the anniversary. An unexpired session can delay cleanup.</p>
    <p>A disabled account identifier can remain with separate access and redemption records while needed to enforce offer limits and resolve disputes. Security and audit records are kept separately for at least 365 days and reviewed for deletion when no longer needed. We retain support correspondence while needed to resolve requests or related claims. Database recovery copies can persist for up to 30 further days. We may retain specific records longer where required by law or necessary for legal claims.</p>
    <h2>Your rights and complaints</h2>
    <p>Email ${privacy} or write to the address above to request access, correction, deletion, restriction or a portable copy, or to object. Rights depend on the circumstances. We may need to verify your identity. Please do not send passwords or verification codes.</p>
    <p>You can complain directly to us using the same contact details. We will acknowledge complaints within 30 days, investigate and explain the outcome without undue delay. You may also complain to the <a href="https://ico.org.uk/make-a-complaint/">Information Commissioner's Office</a>.</p>`,
    "/cookies":`<h2>Public sample quiz</h2>
    <p>The quiz stores answers and scores in page memory. Reloading clears them. You do not need a learner sign-in cookie to try it.</p>
    <h2>Cookies used for learner access</h2>
    <p>These first-party cookies support requested sign-in, account security and study access. They are sent over secure connections and are unavailable to ordinary page scripts.</p>
    <ul><li><code>__Host-certpath_signin_csrf</code> binds a sign-in or verification request to your browser for up to 10 minutes.</li>
    <li><code>__Host-certpath_session</code> keeps you signed in for up to 8 hours. Signing out ends the session.</li>
    <li><code>__Host-certpath_browser</code> recognises a registered study browser for up to 365 days. It cannot sign you in on its own.</li></ul>
    <h2>Security checks and your choices</h2>
    <p>Cloudflare protects the site and uses Turnstile to distinguish human requests from automated abuse. It processes browser and connection signals and may use security storage. See <a href="https://developers.cloudflare.com/turnstile/reference/turnstile-privacy-addendum/">Cloudflare's Turnstile privacy information</a>. The free beta does not use advertising cookies.</p>
    <p>You can remove a registered browser under Manage study devices. You can also block or clear cookies in your browser settings. Doing so may stop sign-in or require you to register your browser again. See our <a href="/privacy">privacy notice</a> for data rights and retention.</p>`,
  };
  return identity+pages[path];
}

export function notice(path:string, env:Publication={}):string|null {
  if(!Object.hasOwn(titles,path))return null;
  const key=path as Page;
  const body=learnerNoticeBody(key,env);
  const summary={
    "/privacy":"You can try all ten CISSP sample questions without an account. Your selections and score stay in the open page and clear when you reload it. Cloudflare processes connection information to deliver and protect the site. For privacy questions, contact privacy@certpath.uk.",
    "/terms":"The public examples are for personal study. CertPath is independent of ISC2. These examples do not reproduce exam questions or guarantee an exam result. Public registration is closed. Eligible learners can redeem FOUNDING100 once per account within 30 days of campaign activation, while places last. CISSP Standard lasts 30 days from redemption.",
    "/cookies":"The public sample quiz works without a learner sign-in cookie. It keeps your answers in page memory and clears them when you reload. Cloudflare may use security cookies to protect the site."
  };
  const content=body ? `<p>Free beta &middot; Version ${learnerNoticeVersion}</p>${body}` :
    `<p>${summary[key]}</p><h2>Beta registration is closed</h2><p>You cannot create a beta account or make a purchase here.</p>`;
  return `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${titles[key]} | CertPath</title><style>body{max-width:42rem;margin:6vh auto;padding:1rem;font:18px/1.6 system-ui;color:#103240}a{color:#086752;font-weight:600}nav{display:flex;gap:1rem;flex-wrap:wrap}h1{line-height:1.15}code{overflow-wrap:anywhere}h2{line-height:1.25;margin-top:1.6em}.identity{background:#edf7f4;padding:1em}</style>
  <main><a href="/">CertPath home</a><h1>${titles[key]}</h1>${content}
  <nav><a href="/privacy">Privacy</a><a href="/cookies">Cookies</a><a href="/terms">Terms</a></nav></main></html>`;
}
