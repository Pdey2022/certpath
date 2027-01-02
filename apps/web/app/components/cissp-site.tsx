import { CertPathBrand } from "./certpath-brand";
import { useState, useRef, useEffect } from "react";
import { demoQuestions } from "../lib/prototype-data";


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

const topics = [
  "Risk assessment", "Media disposal", "Policy exceptions", "Fail-safe design",
  "Network isolation", "Role changes", "Audit evidence", "Recovery testing",
  "Permission testing", "Business impact analysis",
];

function Results({answers, restart,betaOpen}:{betaOpen:boolean;answers:number[]; restart:()=>void}) {
  const rows = questions.map((q,i)=>({
    ...q, i, topic:topics[i], choice:answers[i], right:answers[i]===q.correctIndex,
  }));
  const missed = rows.filter(r=>!r.right);
  const correct = rows.filter(r=>r.right);
  const score = rows.length - missed.length;
  const percent = Math.round(100*score/rows.length);
  const [index,setIndex] = useState(missed[0]?.i ?? rows.length-1);
  const selected = rows[index];
  const next = missed.find(r=>r.i>index) ?? missed[0];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(()=>{heading.current?.focus({preventScroll:true});heading.current?.closest("section")?.scrollIntoView({block:"start"});},[]);
  return <section id="practice" className="cp-card cp-results" aria-label="Practice results">
    <div className="cp-score">
      <div className="cp-ring" style={{background:"conic-gradient(#08775f "+percent+"%, #e4eeeb 0)"}}><b>{percent}%</b></div>
      <div><p className="cp-tag">Practice complete</p>
        <h2 ref={heading} tabIndex={-1}>{score} of {rows.length} correct</h2>
        <span>{missed.length ? missed.length+" to review" : "All ten answered correctly"}</span>
      </div>
    </div>
    <p className="cp-advice">{score===rows.length
      ? "Try a timed set next. Practise explaining why each alternative falls short."
      : <>{score>0 && <><b>What went well</b> · {correct.slice(0,2).map(r=>r.topic).join(", ")}<br/></>}<b>Review first</b> · {missed.slice(0,2).map(r=>r.topic).join(", ")}</>}</p>
    <div className="cp-row"><strong>Review your answers</strong><span className="cp-key">✓ Correct · × Missed</span></div>
    <div className="cp-marks">{rows.map(r=><button key={r.i} type="button" data-right={r.right}
      aria-label={"Question "+(r.i+1)+", "+r.topic+", "+(r.right?"correct":"missed")}
      aria-pressed={index===r.i} onClick={()=>setIndex(r.i)}>{r.i+1}<span aria-hidden="true">{r.right?"✓":"×"}</span></button>)}</div>
    <div className="cp-review" aria-live="polite" aria-atomic="true">
      <p className="cp-tag">Q{index+1} · {selected.topic}</p>
      <strong>{selected.stem}</strong>
      {!selected.right && <><p><b>Your answer</b> · {selected.options[selected.choice]}</p><p>{selected.explanations[selected.choice]}</p></>}
      <p><b>{selected.right?"Your correct answer":"Best answer"}</b> · {selected.options[selected.correctIndex]}</p>
      <p>{selected.explanations[selected.correctIndex].replace(/^Correct\. /,"")}</p>
    </div>
    {next && next.i!==index && <button type="button" onClick={()=>setIndex(next.i)}>{missed.length===1?"Review missed question":"Next missed question"} →</button>}
    <button type="button" className="cp-retry" onClick={restart}>Try again</button>
    <div className="cp-results-next"><strong>Ready for more CISSP practice?</strong><p>Build on these results with the full question bank, timed mocks and saved progress.</p><a className="cp-cta cp-results-offer" href="#founding">Explore 30 days of free Standard ↓</a><small>{betaOpen?"Free beta · 25 accounts in total":"Registration currently closed"}</small></div>
    <small>This score reflects these ten questions only. It cannot predict your CISSP exam result.</small>
  </section>;
}

function Walkthrough({betaOpen}:{betaOpen:boolean}) {
  const [step,setStep]=useState(0);
  const [answers,setAnswers]=useState<number[]>([]);
  const [picked,setPicked]=useState<number|null>(null);
  const q=questions[step];
  const checked=answers.length>step;
  const card=useRef<HTMLElement>(null);
  const feedback=useRef<HTMLDivElement>(null);
  const started=useRef(false);
  useEffect(()=>{
    if(started.current){
      card.current?.focus({preventScroll:true});
      card.current?.scrollIntoView({block:"start"});
    }
  },[step]);
  useEffect(()=>{
    if(checked && answers.length<questions.length) feedback.current?.focus({preventScroll:true});
  },[checked,answers.length]);
  if(answers.length===questions.length) return <Results betaOpen={betaOpen} answers={answers} restart={()=>{
    setAnswers([]); setPicked(null); setStep(0);
  }}/>;
  function advance(){
    setStep(step+1);
    setPicked(null);
  }
  return <section ref={card} tabIndex={-1} id="practice" className="cp-card" aria-label="Sample practice">
    <div className="cp-row"><b>Free practice</b><span>{step+1} / {questions.length}</span></div>
    <div className="cp-bars" aria-hidden="true">{questions.map((item,i)=><i key={item.stem} data-on={i<=step}/>)}</div>
    <p className="cp-tag">{q.domain}</p>
    <form onSubmit={e=>{e.preventDefault();if(!checked && picked!==null){started.current=true;setAnswers([...answers,picked]);}}}>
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
        {checked && picked!==null && <div className="cp-feedback" ref={feedback} tabIndex={-1}>
          {picked!==q.correctIndex && <p>{q.explanations[picked]}</p>}
          <b>{picked===q.correctIndex?"Correct":"Best answer · "+q.options[q.correctIndex]}</b>
          <p>{q.explanations[q.correctIndex].replace(/^Correct\. /,"")}</p>

        </div>}
      </div>
      {checked ? <button key="next" type="button" onClick={advance}>Next question →</button> :
        <button key="check" type="submit" disabled={picked===null}>{step===questions.length-1?"Check answer & see results":"Check answer"}</button>}
    </form>
    <noscript><details><summary>Review the answer</summary>{q.options[q.correctIndex]}. {q.explanations[q.correctIndex]}</details></noscript>
  </section>;
}

const plans=[
  ["Free","Get started at your own pace","25 practice questions","One 10-question introductory mock","Saved answers and explanations"],
  ["Standard","Build exam confidence","Full CISSP practice bank with explanations","Untimed practice and timed mocks","Saved results and progress history"],
  ["Pro","Adaptive exam practice","Questions adapt to your performance","Reports on stronger and weaker areas","Requires Standard for the full three months"]
];

export function CisspSite({plansOnly=false,betaOpen=false}:{plansOnly?:boolean;betaOpen?:boolean}) {
  return <div className="cp-site">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header><div className="cp-wrap cp-row">
      <CertPathBrand />
      <nav aria-label="Main"><a href="/#practice">Practice</a><a href="/exams" aria-current={plansOnly?"page":undefined}>Study plans</a><a href="#faq">FAQ</a><a className="cp-offer-nav" href="#founding">30 days free</a></nav>
    </div></header>
    <main id="main-content" tabIndex={-1}>
      {!plansOnly && <div className="cp-hero"><div className="cp-wrap cp-grid">
        <div className="cp-lead">
          <p className="cp-tag">Free CISSP practice</p>
          <h1>Prepare for CISSP. <em>Know what to study next.</em></h1>
          <p>Practise exam-style security decisions, understand the reasoning behind each answer and spot topics to revisit before exam day.</p>
          <div className="cp-hero-actions"><a className="cp-cta" href="#practice">Start 10 free questions ↓</a>
          <small>No account needed · Immediate results</small></div>
          <a className="cp-hero-offer" href="#founding"><span><b>30 days of Standard, free</b><small>Full practice bank, timed mocks and progress tracking. {betaOpen?"Free beta · 25 accounts in total":"Registration currently closed"}.</small></span><span aria-hidden="true">→</span></a>
        </div>
        <Walkthrough betaOpen={betaOpen}/>
      </div></div>}
      <div className="cp-wrap cp-section cp-main-section">
        {plansOnly && <><a href="/">Home</a> / CISSP<h1>CISSP study plans</h1><p>Preparing for the Certified Information Systems Security Professional exam? Start with <a href="/#practice">{questions.length} free sample questions</a>.</p></>}
        <aside id="founding" className="cp-offer" aria-label="Founding offer">
          <div><p className="cp-tag">Founding offer · {betaOpen?"Free beta":"Registration closed"}</p>
          <h2>Get 30 days of CISSP Standard free</h2>
          <p>Move from a quick sample to structured exam practice. Use the full CISSP practice bank, timed mocks and saved study progress for 30 days.</p>
          <ul className="cp-offer-perks"><li>No payment card</li><li>No automatic renewal</li><li>Limited places</li></ul></div>
          <div className="cp-code-panel"><small>Founding offer code</small><code>FOUNDING100</code><small>{betaOpen?"Redeem before 30 January 2027 at 09:44 UTC, while places last.":"The redemption window runs for up to 30 days from campaign activation, while places last."}</small></div>
        </aside>
        <section className="cp-steps" aria-label="How to use the offer">
          <h2>How to claim your free Standard access</h2>
          <ol>
            <li><strong>Create a free account</strong>Register and verify your email while places are available.</li>
            <li><strong>Redeem your code</strong>Sign in, choose “Redeem a Standard code” on your dashboard and enter FOUNDING100.</li>
            <li><strong>Start practising</strong>Your 30 days start when you redeem the code. Practise at your own pace or take a timed mock.</li>
          </ol>

          {betaOpen ? <div className="cp-hero-actions">
            <a className="cp-cta" href="https://beta.certpath.uk/sign-in?mode=register">Create a free account</a>
            <a href="https://beta.certpath.uk/sign-in">Sign in</a>
          </div> : <div className="cp-closed-note"><span>Registration is currently closed.</span> <a href="/#practice">Try the free questions while you wait →</a></div>}
        </section>
        {!plansOnly && <section className="cp-benefits" aria-labelledby="cp-benefit-title">
          <h2 id="cp-benefit-title">Study with a clear purpose</h2>
          <p>Build your understanding before you put it to the test.</p>
          <div className="cp-benefit-grid">
            <article><strong>Understand the reasoning</strong><p>Explore why the best answer works and why alternatives are less suitable.</p></article>
            <article><strong>Identify topics to revisit</strong><p>Use your practice feedback to focus revision on the decisions you found difficult.</p></article>
            <article><strong>Practise under time pressure</strong><p>With Standard, move from untimed questions to timed mocks and track your progress.</p></article>
          </div>
        </section>}
        <p className="cp-tag">Membership options</p>
        <h2>{plansOnly?"Compare planned access":"Choose how you want to study"}</h2>
        <p>The founding offer gives eligible learners 30 days of Standard after redemption. Pro is a separate upgrade.</p>
        <div className="cp-plans">{plans.map(([title,subtitle,...items])=><section key={title}>
          <h3>{title}</h3>{title==="Standard" && <span className="cp-included">30 days free with a code</span>}<strong>{subtitle}</strong><ul>{items.map(item=><li key={item}>{item}</li>)}</ul>
        </section>)}</div>
      </div>
      <section className="cp-wrap cp-faq" id="faq">
        <div><p className="cp-tag">Before you start</p><h2>Common questions</h2></div>
        <div>{[
          ["How do I read my results?","After question 10, select a numbered answer to see the reasoning. Start with the questions marked ×. Refreshing the page clears your answers."],
          ["Can I register today?",betaOpen?"The beta is limited to 25 accounts, including existing learners. Account registration and Standard code availability are separate.":`Registration is closed. You can try all ${questions.length} sample questions and review your results without signing up.`],
          ["How does the founding offer work?","Eligible learners can redeem FOUNDING100 once per account while places last, within 30 days of campaign activation. Your 30 days of CISSP Standard start when you redeem the code."],
          ["Will I be charged after 30 days?","No. The founding offer requires no payment card and does not renew automatically. Standard access ends unless you have other active Standard access. Your free account and saved results remain available."],
          ["Are these actual CISSP exam questions?","CertPath uses independent practice scenarios. They are designed to help you understand security concepts and reasoning. They do not reproduce actual exam questions or predict whether you will pass."],
          ["Which certification is included?","The first CertPath release focuses on CISSP. Pro adaptive practice is separate from the founding offer."],
          ["Do I need to register to try the free questions?","No. Complete all ten questions and review your answers on this page. You need an account to save progress and redeem Standard access."]
        ].map(([title,answer])=><details key={title}><summary>{title}</summary><p>{answer}</p></details>)}</div>
      </section>
    </main>
    <footer><div className="cp-wrap"><b>CertPath</b><nav aria-label="Policies"><a style={{color:"white"}} href="mailto:support@certpath.uk">Support</a>{[["privacy","Privacy"],["cookies","Cookies"],["terms","Terms"]].map(([path,label])=><a key={path} style={{color:"white",textDecoration:"underline"}} href={"/"+path}>{label}</a>)}</nav><p>CertPath is an independent study resource. CISSP is a trademark of ISC2. CertPath is not affiliated with or endorsed by ISC2.</p></div></footer>
  </div>;
}

