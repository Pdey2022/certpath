import { useState } from "react";
import { demoQuestions } from "../lib/prototype-data";
import { demoLink } from "../lib/site-content";

// Keep the public sampler independent of the separate demo journey.
const questions = [
  ...demoQuestions.slice(0, 3),
  {
    "domain": "Security Architecture and Engineering",
    "stem": "A payment service loses contact with its authorisation server. Policy requires explicit approval for every transfer. What should the service do?",
    "correctIndex": 1,
    "options": [
      "Approve transfers below a small limit",
      "Hold transfers until approval can be verified",
      "Reuse the last approval for each customer",
      "Process transfers and flag them for review"
    ],
    "explanations": [
      "Even small transfers require approval under this policy.",
      "Correct. Holding requests preserves the approval requirement during the outage. This is a fail-closed design.",
      "An earlier approval applies to a different transaction.",
      "A later review cannot prevent an unauthorised transfer."
    ]
  },
  {
    "domain": "Communication and Network Security",
    "stem": "A hospital needs to let visitors use Wi-Fi without giving them access to clinical devices. Which design best meets both goals?",
    "correctIndex": 3,
    "options": [
      "Change the shared password daily",
      "Hide the clinical network name",
      "Limit the bandwidth available to visitors",
      "Isolate guest traffic and permit internet access only"
    ],
    "explanations": [
      "Changing passwords limits how long credentials work, but does not control traffic between devices.",
      "Hiding a network name does not block traffic to clinical devices.",
      "Bandwidth limits control volume, not destinations.",
      "Correct. An isolated guest network with enforced traffic rules lets visitors reach the internet while blocking clinical systems."
    ]
  },
  {
    "domain": "Identity and Access Management",
    "stem": "An analyst moves from payroll to procurement. Their manager confirms that the payroll duties have ended. What should the access team do?",
    "correctIndex": 2,
    "options": [
      "Keep both roles until the annual review",
      "Copy all permissions from a procurement colleague",
      "Remove payroll access and grant approved procurement permissions",
      "Disable the account and share the team login"
    ],
    "explanations": [
      "Waiting leaves unnecessary access in place.",
      "A colleague may have extra permissions that the analyst does not need.",
      "Correct. Reviewing access at the time of transfer prevents privileges from accumulating across roles.",
      "A shared login makes it difficult to attribute actions to one person."
    ]
  },
  {
    "domain": "Security Assessment and Testing",
    "stem": "An auditor must assess whether quarterly access reviews took place throughout last year. Which evidence is most useful?",
    "correctIndex": 0,
    "options": [
      "Dated review decisions and follow-up records from each quarter",
      "The current access review policy",
      "A demonstration of the review dashboard",
      "A list of staff who attended reviewer training"
    ],
    "explanations": [
      "Correct. Records from each quarter show how the control operated over time and whether reviewers followed up on issues.",
      "A policy shows intent but cannot establish that reviews occurred.",
      "A demonstration shows what the tool can do today.",
      "Training records do not show that anyone completed a review."
    ]
  },
  {
    "domain": "Security Operations",
    "stem": "A retailer needs to recover its order system within four hours. Backups finish successfully each night. What would give the strongest evidence that the recovery target is achievable?",
    "correctIndex": 0,
    "options": [
      "Time a realistic restore and verify that orders can be processed",
      "Check that the backup files have the expected size",
      "Review the storage supplier’s uptime report",
      "Increase backup frequency to every hour"
    ],
    "explanations": [
      "Correct. Measuring recovery through a successful order tests whether the business service can resume within four hours.",
      "File size gives little evidence about how long recovery will take.",
      "Storage availability covers only one dependency of the order system.",
      "More frequent backups can reduce data loss but do not establish recovery speed."
    ]
  },
  {
    "domain": "Software Development Security",
    "stem": "A team repeatedly finds the same authorisation defect just before release. Which change would catch it earlier in future versions?",
    "correctIndex": 2,
    "options": [
      "Schedule an annual external assessment",
      "Add more monitoring to production",
      "Run automated permission tests on every proposed change",
      "Require a manager to sign each release"
    ],
    "explanations": [
      "An annual review leaves long gaps between checks.",
      "Production monitoring happens after release.",
      "Correct. Testing both permitted and denied actions on each change gives developers feedback before the defect reaches release testing.",
      "Approval alone does not exercise the permission rules."
    ]
  },
  {
    "domain": "Security and Risk Management",
    "stem": "Two departments disagree about which service to restore first after an outage. Which document should guide the recovery priority?",
    "correctIndex": 0,
    "options": [
      "The approved business impact analysis",
      "The list of equipment purchase prices",
      "The most recent vulnerability scan",
      "The security awareness training plan"
    ],
    "explanations": [
      "Correct. A business impact analysis identifies how disruption affects operations over time and which services depend on others.",
      "Equipment cost may have little relationship to the impact of downtime.",
      "A scan identifies technical weaknesses, not the business consequences of an outage.",
      "Training plans address staff knowledge rather than service dependencies."
    ]
  }
];
const letters = "ABCD";

function Walkthrough() {
  const [step,setStep]=useState(0);
  const [answers,setAnswers]=useState<number[]>([]);
  const [picked,setPicked]=useState<number|null>(null);
  const q=questions[step];
  const checked=answers.length>step;
  const score=answers.filter((choice,i)=>choice===questions[i].correctIndex).length;
  function advance(){
    if(step===questions.length-1) setAnswers([]);
    setStep((step+1)%questions.length);
    setPicked(null);
  }
  return <section id="practice" className="cp-card" aria-label="Sample practice">
    <div className="cp-row"><b>Practice preview</b><span>{step+1} / {questions.length}</span></div>
    <div className="cp-bars" aria-hidden="true">{questions.map((item,i)=><i key={item.id} data-on={i<=step}/>)}</div>
    <p className="cp-tag">{q.domain}</p>
    <form onSubmit={e=>{e.preventDefault();if(!checked && picked!==null)setAnswers([...answers,picked]);}}>
      <fieldset key={step} disabled={checked}>
        <legend>{q.stem}</legend>
        {q.options.map((_,i)=>{
          const index=(i+step+2)%q.options.length;
          return <label key={index} data-state={checked && index===q.correctIndex?"right":picked===index?checked?"miss":"chosen":""}>
            <input required type="radio" name="answer" checked={picked===index} onChange={()=>setPicked(index)}/>
            <span>{letters[i]}</span>{q.options[index]}
          </label>;
        })}
      </fieldset>
      <div aria-live="polite" aria-atomic="true">
        {checked && picked!==null && <div className="cp-feedback">
          {picked!==q.correctIndex && <p>{q.explanations[picked]}</p>}
          <b>{picked===q.correctIndex?"Correct":"Best answer · "+q.options[q.correctIndex]}</b>
          <p>{q.explanations[q.correctIndex].replace(/^Correct\. /,"")}</p>
          {step===questions.length-1 && <strong>Practice complete · {score} of {questions.length} correct</strong>}
        </div>}
      </div>
      {checked ? <button key="next" type="button" onClick={advance}>{step===questions.length-1?"Try again":"Next question"} →</button> :
        <button key="check" type="submit" disabled={picked===null}>Check answer</button>}
    </form>
    <noscript><details><summary>Review the answer</summary>{q.options[q.correctIndex]}. {q.explanations[q.correctIndex]}</details></noscript>
  </section>;
}

function Trail() {
  return <svg className="cp-trail" viewBox="0 0 500 130" fill="none" aria-hidden="true">
    {Array.from({length:10},(_,i)=><path key={i} d="M-5 110 Q60 70 126 93 T254 72 T370 46 T510 12" stroke="#65c6ac" strokeOpacity=".25" transform={"translate(0 "+i*7+")"}/>)}
    <path d="M0 108 Q60 70 126 93 T254 72 T370 46 T480 20" stroke="#baf684" strokeWidth="3" strokeDasharray="5 5"/>
    {[[126,93],[254,72],[370,46],[480,20]].map(([cx,cy])=><circle key={cx} cx={cx} cy={cy} r="6" fill="#103240" stroke="#baf684" strokeWidth="3"/>)}
  </svg>;
}

const plans=[
  ["Free","Build a routine","25 practice questions","One 10-question introductory mock","Saved answers and explanations"],
  ["Standard","Practise under time pressure","Full CISSP practice bank","Timed mock exams and progress history","Planned terms of 3, 6 or 12 months"],
  ["Pro","Adaptive exam practice","Adaptive practice","Reports on stronger and weaker areas","Requires Standard for the full three months"]
];

export function CisspSite({plansOnly=false}:{plansOnly?:boolean}) {
  return <div className="cp-site">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header><div className="cp-wrap cp-row">
      <a className="cp-brand" href="/"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="10" fill="#103240"/><path d="M7 23 15 12l5 6 7-10M20 8h7v7" fill="none" stroke="#baf684" strokeWidth="3" strokeLinejoin="round"/></svg>CertPath</a>
      <nav aria-label="Main"><a href="/#practice">Practice</a><a href="/exams" aria-current={plansOnly?"page":undefined}>Study plans</a><a href="#faq">FAQ</a><a className="cp-offer-nav" href="#founding">Founding offer</a></nav>
    </div></header>
    <main id="main-content" tabIndex={-1}>
      {!plansOnly && <div className="cp-hero"><div className="cp-wrap cp-grid">
        <div className="cp-lead">
          <p className="cp-tag">CISSP exam preparation</p>
          <h1>CISSP practice that explains <em>why.</em></h1>
          <p>Try {questions.length} security scenarios. Choose how you’d respond, then see why the best answer fits and where the alternatives fall short.</p>
          <a className="cp-cta" href="#practice">Try a question ↓</a><a className="cp-link" href="#founding">See the free offer ↓</a>
          <small>No account needed. Your sample answers stay on this page.</small>
          <Trail/>
        </div>
        <Walkthrough/>
      </div></div>}
      <div className="cp-wrap cp-section">
        {plansOnly && <><a href="/">Home</a> / CISSP<h1>CISSP study plans</h1><p>Preparing for the Certified Information Systems Security Professional exam? Start with <a href="/#practice">{questions.length} free sample questions</a>.</p></>}
        <aside id="founding" className="cp-offer" aria-label="Planned founding offer">
          <div><p className="cp-tag">Founding offer · Registration closed</p>
          <h2>30 days of CISSP Standard for free</h2>
          <p>Limited places. No payment card or automatic renewal.</p></div>
          <div><code>FOUNDING100</code><small>Available when registration opens</small></div>
        </aside>
        <section className="cp-steps" aria-label="How to use the offer when registration opens">
          <h2>How to join when registration opens</h2>
          <ol>
            <li><strong>Create a free account</strong>Verify your email and sign in to CertPath.</li>
            <li><strong>Redeem your code</strong>On your dashboard, choose “Redeem a Standard code” and enter FOUNDING100.</li>
            <li><strong>Start practising</strong>Check that CISSP Standard is active. Your 30 days start when you redeem the code.</li>
          </ol>
          <a href={demoLink.href}>Explore the learner demo ↗</a>
        </section>
        <p className="cp-tag">Membership options</p>
        <h2>{plansOnly?"Compare planned access":"Choose how you want to study"}</h2>
        <p>Registration and purchases are closed. The founding offer covers Standard only.</p>
        <div className="cp-plans">{plans.map(([title,subtitle,...items])=><section key={title}>
          <h3>{title}</h3>{title==="Standard" && <span className="cp-included">Founding offer</span>}<strong>{subtitle}</strong><ul>{items.map(item=><li key={item}>{item}</li>)}</ul>
        </section>)}</div>
      </div>
      <section className="cp-wrap cp-faq" id="faq">
        <div><p className="cp-tag">Before you start</p><h2>Common questions</h2></div>
        <div>{[
          ["Can I register today?",`Registration is closed. You can try all ${questions.length} sample questions and explore the demo without signing up.`],
          ["How will the founding offer work?","Eligible learners can redeem FOUNDING100 once while places remain and the campaign is open. The 30 days start at redemption."],
          ["What happens after 30 days?","Your free account and saved results remain available. Standard access ends unless you have another active Standard subscription."],
          ["Are these real exam questions?","These are illustrative examples. They do not reproduce exam questions or predict whether you will pass."],
          ["Which certification is included?","The first beta is for CISSP only. Pro adaptive practice is separate from the founding offer."]
        ].map(([title,answer])=><details key={title}><summary>{title}</summary><p>{answer}</p></details>)}</div>
      </section>
    </main>
    <footer><div className="cp-wrap"><b>CertPath</b><nav aria-label="Policies">{[["privacy","Privacy"],["cookies","Cookies"],["terms","Terms"]].map(([path,label])=><a key={path} style={{color:"white",textDecoration:"underline"}} href={"/"+path}>{label}</a>)}</nav><p>CertPath is an independent study resource. CISSP is a trademark of ISC2. CertPath is not affiliated with or endorsed by ISC2.</p></div></footer>
  </div>;
}
