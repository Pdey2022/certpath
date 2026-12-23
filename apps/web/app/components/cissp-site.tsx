import { useState } from "react";
import { demoQuestions } from "../lib/prototype-data";
import { demoLink } from "../lib/site-content";

const questions = demoQuestions.slice(0,3);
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
  ["Pro","Adjust the challenge","Adaptive practice","Reports on stronger and weaker areas","Requires Standard for the full three months"]
];

export function CisspSite({plansOnly=false}:{plansOnly?:boolean}) {
  return <div className="cp-site">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <header><div className="cp-wrap cp-row">
      <a className="cp-brand" href="/"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="10" fill="#103240"/><path d="M7 23 15 12l5 6 7-10M20 8h7v7" fill="none" stroke="#baf684" strokeWidth="3" strokeLinejoin="round"/></svg>CertPath</a>
      <nav aria-label="Main"><a href="/#practice">Practice</a><a href="/exams" aria-current={plansOnly?"page":undefined}>Study plans</a><a href="#faq">FAQ</a></nav>
    </div></header>
    <main id="main-content">
      {!plansOnly && <div className="cp-hero"><div className="cp-wrap cp-grid">
        <div className="cp-lead">
          <p className="cp-tag">CISSP exam preparation</p>
          <h1>Practise the <em>reasoning</em> behind the answer.</h1>
          <p>Work through three security decisions. Choose an answer, then see why one option fits the situation best.</p>
          <a className="cp-cta" href="#practice">Try a question ↓</a><a className="cp-link" href={demoLink.href}>Explore the demo ↗</a>
          <small>No account needed. Your sample answers stay on this page.</small>
          <Trail/>
        </div>
        <Walkthrough/>
      </div></div>}
      <div className="cp-wrap cp-section">
        {plansOnly && <><a href="/">Home</a> / CISSP<h1>CISSP study plans</h1><p>Preparing for the Certified Information Systems Security Professional exam? Start with <a href="/#practice">three free sample questions</a>.</p></>}
        <aside className="cp-offer" aria-label="Planned founding offer">
          <div><p className="cp-tag">Founding offer · Registration closed</p>
          <h2>30 days of CISSP Standard</h2>
          <p>We plan to open 25 places initially. No card required and no automatic renewal.</p></div>
          <div><code>FOUNDING100</code><small>Planned code · inactive</small></div>
        </aside>
        <p className="cp-tag">Membership options</p>
        <h2>{plansOnly?"Compare planned access":"Choose how you want to study"}</h2>
        <p>Registration and purchases are closed. Here’s what each plan will include.</p>
        <div className="cp-plans">{plans.map(([title,subtitle,...items])=><section key={title}>
          <h3>{title}</h3><strong>{subtitle}</strong><ul>{items.map(item=><li key={item}>{item}</li>)}</ul>
        </section>)}</div>
      </div>
      <section className="cp-wrap cp-faq" id="faq">
        <div><p className="cp-tag">Before you start</p><h2>Common questions</h2></div>
        <div>{[
          ["Can I register today?","Registration is closed. You can try the three sample questions and explore the demo without signing up."],
          ["How will the founding offer work?","Once registration opens, eligible learners will have up to 45 days from the campaign start to redeem the code, subject to available places. Your 30 days start when you redeem it."],
          ["What happens after 30 days?","Your free account and saved results remain available. Standard access ends unless you have another active Standard subscription."],
          ["Are these real exam questions?","These are illustrative examples. They do not reproduce exam questions or predict whether you will pass."],
          ["Which certification is included?","The first beta is for CISSP only. Pro adaptive practice is separate from the founding offer."]
        ].map(([title,answer])=><details key={title}><summary>{title}</summary><p>{answer}</p></details>)}</div>
      </section>
    </main>
    <footer><div className="cp-wrap"><b>CertPath</b><nav aria-label="Policies">{[["privacy","Privacy"],["cookies","Cookies"],["terms","Terms"]].map(([path,label])=><a key={path} style={{color:"white",textDecoration:"underline"}} href={"/"+path}>{label}</a>)}</nav><p>CertPath is an independent study resource. CISSP is a trademark of ISC2. CertPath is not affiliated with or endorsed by ISC2.</p></div></footer>
  </div>;
}
