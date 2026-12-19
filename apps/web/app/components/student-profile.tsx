import { useEffect, useState } from "react";
import {
  studentProfileSchema,
  type MaskedLearnerRecord,
  type StudentProfileData,
} from "@certpath/contracts";

const date = (value: number | null) =>
  value === null
    ? "Not recorded"
    : new Date(value).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC";
const plans = { standard: "Standard", pro: "Pro", trial: "Trial" };
const sources = {
  grant: "Access grant",
  purchase: "Purchase",
  bundle: "Bundle",
  migration: "Migration",
  extension: "Extension",
  trial: "Trial",
  unknown: "Source not recorded",
};
const states = {
  active: "Active",
  grace: "Read-only",
  expired: "Expired",
  scheduled: "Scheduled",
  cancelled: "Cancelled",
};
type Exam = StudentProfileData["exams"][number];

function ExamAccess({
  exam,
  now,
  disabled,
}: {
  exam: Exam;
  now: number;
  disabled: boolean;
}) {
  const trial = exam.plans.some(
    (p) => p.plan === "trial" && p.state === "active",
  );
  return (
    <article className="ot-record">
      <h4>{exam.name}</h4>
      <p>
        {disabled
          ? "Sign-in is disabled. The periods below show the underlying plan dates."
          : exam.study
            ? "Practice and timed mocks are included." +
              (exam.adaptive ? " Adaptive mocks are included." : "")
            : exam.review
              ? "Results and explanations remain available. New attempts require active Standard access."
              : "No current Standard access. New practice and mocks are unavailable."}
      </p>
      {trial && !disabled && (
        <p>Trial access covers selected sample questions only.</p>
      )}
      {exam.plans.map((p) => {
        const days = Math.ceil((p.end - now) / 86400000);
        return (
          <div className="sp-period" key={p.plan}>
            <div>
              <strong>{plans[p.plan]}</strong>{" "}
              <span
                className={
                  "od-tag " +
                  (p.state === "active" ? "sd-active" : "sd-inactive")
                }
              >
                {states[p.state]}
              </span>
            </div>
            <div>
              {p.cancelled !== null
                ? "Original start"
                : p.state === "scheduled"
                  ? "Starts"
                  : "Started"}{" "}
              {date(p.start)}
              <small>
                {p.cancelled !== null
                  ? "Cancelled " + date(p.cancelled)
                  : (p.end > now ? "Ends " : "Ended ") + date(p.end)}
              </small>
            </div>
            <div>
              {p.state === "active" &&
                (days === 1 ? "Up to 1 day left" : days + " days left")}
              {p.graceEnd !== null && <>Read-only until {date(p.graceEnd)}</>}
              {p.nextStart !== null && (
                <small>Next period starts {date(p.nextStart)}</small>
              )}
            </div>
          </div>
        );
      })}
    </article>
  );
}
export default function StudentProfile({
  student,
  request,
  canViewProgress = false,
  canViewPayments = false,
}: {
  canViewProgress?: boolean;
  canViewPayments?: boolean;
  student: MaskedLearnerRecord;
  request: (path: string) => Promise<unknown>;
}) {
  const [tab, setTab] = useState("overview");
  const progress = tab === "progress" && canViewProgress;
  const payments = tab === "payments" && canViewPayments;
  const [orderPage, setOrderPage] = useState(1);
  const [status, setStatus] = useState("");
  const history = tab === "history";
  const [version, setVersion] = useState("");
  const [exam, selectExam] = useState("");
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [data, setData] = useState<StudentProfileData>();
  const [failed, setFailed] = useState(false);
  const disabled = student.accountStatus === "deactivated";
  useEffect(() => {
    let current = true;
    setData(undefined);
    setFailed(false);
    const params = new URLSearchParams({ page: String(page) });
    if (payments) {
      params.set("payments","1");
      params.set("page",String(orderPage));
      if (status) params.set("status",status);
    } else if (progress) {
      params.set("progress","1");
      if (version) params.set("version",version);
    } else if (exam) params.set("exam", exam);
    request(
      "/learners/" +
        encodeURIComponent(student.userId) +
        "/subscriptions?" +
        params,
    )
      .then((raw) => {
        if (!current) return;
        const result = studentProfileSchema.parse(raw);
        if (result.userId !== student.userId) throw Error();
        if (progress && (!result.progress || (version && result.progress.summary?.version !== version))) throw Error();
        if (payments && !result.payments) throw Error();
        setData(result);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [request, student.userId, page, exam, revision, progress, version, payments, orderPage, status]);
  const last = Math.max(
    student.lastActivityAt ?? 0,
    data?.lastExamActivity ?? 0,
  );
  return (
    <div className="sd sp">
      <div className="sp-title">
        <h2>{student.maskedContact ?? "Student record"}</h2>
        <span className={"od-tag " + (disabled || student.suspendedUntil ? "sd-disabled" : "sd-active")}>
          {disabled ? "Deactivated" : student.suspendedUntil ? "Suspended until "+date(student.suspendedUntil) : "Active account"}
        </span>
      </div>
      <small>Student ID · {student.userId}</small>
      <div className="qb-nav" role="group" aria-label="Student profile">
        <button
          className={history || progress || payments ? "button-secondary" : "button-primary"}
          aria-pressed={!history && !progress && !payments}
          onClick={() => setTab("overview")}
        >
          Overview
        </button>
        <button
          className={history ? "button-primary" : "button-secondary"}
          aria-pressed={history}
          onClick={() => setTab("history")}
        >
          Subscription history
        </button>
        {canViewProgress && <button className={progress ? "button-primary" : "button-secondary"}
          aria-pressed={progress} onClick={()=>setTab("progress")}>Learning progress</button>}
        {canViewPayments && <button className={payments ? "button-primary" : "button-secondary"}
          aria-pressed={payments} onClick={()=>setTab("payments")}>Payments</button>}
      </div>
      {!history && !progress && !payments && (
        <dl className="sd-details">
          <div>
            <dt>Joined</dt>
            <dd>{date(student.createdAt)}</dd>
          </div>
          <div>
            <dt>Sign-in method</dt>
            <dd>
              {student.contactKind === "password-credential"
                ? "Email and password"
                : student.contactKind === "sign-in-invite"
                  ? "Email invitation"
                  : "Not recorded"}
            </dd>
          </div>
          <div>
            <dt>Email verification</dt>
            <dd>
              {student.emailVerified === null
                ? "Not recorded"
                : student.emailVerified
                  ? "Verified"
                  : "Unverified"}
            </dd>
          </div>
          <div>
            <dt>Latest session</dt>
            <dd>{data ? date(data.lastSession) : "—"}</dd>
          </div>
          <div>
            <dt>Last activity</dt>
            <dd>{date(last || null)}</dd>
          </div>
          <div>
            <dt>Attempts</dt>
            <dd>
              {student.attemptCounts.practice} practice ·{" "}
              {student.attemptCounts.mock} timed{" "}
              {student.attemptCounts.mock === 1 ? "mock" : "mocks"}
              {data &&
                " · " +
                  data.fullExams +
                  (data.fullExams === 1 ? " full exam" : " full exams")}
            </dd>
          </div>
        </dl>
      )}
      {failed ? (
        <p role="alert">
          {payments ? "Could not load payments." : progress ? "Could not load learning progress." : "Could not load subscription details."}{" "}
          <button
            className="button-secondary"
            onClick={() => refresh((n) => n + 1)}
          >
            Retry
          </button>
        </p>
      ) : !data ? (
        <p role="status">{payments ? "Loading payments…" : progress ? "Loading learning progress…" : "Loading access details…"}</p>
      ) : payments ? (
        data.payments && <Payments data={data} info={data.payments} disabled={disabled}
          page={orderPage} move={setOrderPage} status={status}
          filter={value=>{setStatus(value);setOrderPage(1)}}/>
      ) : progress ? (
        data.progress && <LearningProgress info={data.progress} session={data.lastSession}
          now={data.asOf} disabled={disabled} select={setVersion}/>
      ) : history ? (
        <section>
          <div className="sp-title">
            <h3>Subscription history</h3>
            <label>
              Filter by exam{" "}
              <select
                value={exam}
                onChange={(e) => {
                  selectExam(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All exams</option>
                {data.exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="od-note">
            Each row shows one original access period. Overview combines
            continuous extensions.
          </p>
          {!data.history.length && <p>No access periods found.</p>}
          {data.history.map((p, i) => {
            const state =
              p.cancelled !== null
                ? "cancelled"
                : p.start > data.asOf
                  ? "scheduled"
                  : p.end <= data.asOf
                    ? "expired"
                    : "active";
            return (
              <article className="ot-record sp-period" key={i}>
                <div>
                  <strong>
                    {p.exam} · {plans[p.plan]}
                  </strong>
                  <small>{sources[p.source]}</small>
                </div>
                <div>
                  From {date(p.start)}
                  <small>To {date(p.end)}</small>
                </div>
                <div>
                  <span
                    className={
                      "od-tag " +
                      (state === "active" ? "sd-active" : "sd-inactive")
                    }
                  >
                    {states[state]}
                  </span>
                  {p.cancelled !== null && (
                    <small>Cancelled {date(p.cancelled)}</small>
                  )}
                </div>
              </article>
            );
          })}
          <div className="qb-nav">
            <span role="status">
              {data.total} {data.total === 1 ? "period" : "periods"} · Page{" "}
              {page} of {Math.max(1, Math.ceil(data.total / 10))}
            </span>
            {data.total > 10 && (
              <>
                <button
                  className="button-secondary"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <button
                  className="button-secondary"
                  disabled={page * 10 >= data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </>
            )}
          </div>
        </section>
      ) : (
        <section>
          <div className="sp-title">
            <h3>Exam access</h3>
            <small>Checked {date(data.asOf)}</small>
          </div>
          {!data.exams.length && (
            <p>No subscriptions or trials recorded for this account.</p>
          )}
          {data.exams.map((e) => (
            <ExamAccess
              key={e.id}
              exam={e}
              now={data.asOf}
              disabled={disabled}
            />
          ))}
        </section>
      )}
    </div>
  );
}

const eligibility = {
  eligible:"Eligible for the Pro add-on",
  "standard-too-short":"Standard coverage too short for the Pro term",
  "pro-window-active":"Existing Pro access overlaps the proposed term",
  "pro-not-offered":"Pro unavailable for this exam",
};
function ratio(correct:number, total:number) {
  return total ? Math.round(100*correct/total)+"%" : "—";
}
function LearningProgress({info,session,now,disabled,select}:{
  info:NonNullable<StudentProfileData["progress"]>;
  session:number|null; now:number; disabled:boolean; select:(value:string)=>void;
}) {
  const s=info.summary;
  const readiness=s?.readiness;
  return <section>
    <div className="sp-title">
      <h3>Learning progress</h3>
      {s && <label>Exam version{" "}
        <select value={s.version} onChange={e=>select(e.target.value)}>
          {info.versions.map(v=><option key={v.version} value={v.version}>{v.label}</option>)}
        </select>
      </label>}
    </div>
    <p>Latest sign-in session · {date(session)}</p>
    {!s ? <p>No study records available.</p> : <>
      <dl className="sd-details">
        <div><dt>Completed attempts</dt><dd>{s.completed} of {s.total}</dd></div>
        <div><dt>Questions answered</dt><dd>{s.answered} of {s.assigned}</dd></div>
        <div><dt>Answer accuracy</dt><dd>{ratio(s.correct,s.answered)} ({s.correct} correct)</dd></div>
        <div><dt>Latest recorded study</dt><dd>{date(s.latest)}</dd></div>
      </dl>
      <small>Question totals include repeats in completed attempts. Skipped questions do not count towards answer accuracy.</small>
      <h4>Readiness and Pro access</h4>
      <p>{!readiness || !readiness.mocks ? "Insufficient timed mock evidence" :
        !readiness.current ? "Outdated assessment · complete another timed mock" :
        readiness.ready ? "Ready for advanced practice" : "Further practice recommended"}
        {readiness && <> · {readiness.mocks} timed mocks · {date(readiness.computed)}</>}
      </p>
      <small>Readiness estimates study progress and cannot predict an official result.</small>
      <p>Standard to Pro · {disabled ? "Account deactivated" : eligibility[s.pro]}</p>
      <h4>Domain accuracy</h4>
      {!s.domains.length ? <p>No completed answers yet.</p> :
        <><small>Lowest accuracy first. First answers use the earliest completed attempt for each question.</small>
        {s.domains.map((d,i)=><article className="card" key={i}>
          <div className="sp-title"><strong>{d.name}</strong>
          <span>{ratio(d.correct,d.answered)} · {d.correct}/{d.answered} correct</span></div>
          <progress style={{width:"100%"}} aria-label={d.name} max={d.answered} value={d.correct}/>
          <small>First answers · {ratio(d.firstCorrect,d.uniqueQuestions)} ({d.uniqueQuestions} unique)</small>
        </article>)}</>}
      <h4>Recent attempts · latest 10</h4>
      {!s.total && <p>No attempts recorded for this version.</p>}
      {s.attempts.map((a,i)=><div key={i} className="sp-title">
        <div><strong>{a.kind}</strong><br/><small>{date(a.updated)}</small></div>
        <span>{a.answered}/{a.assigned} answered</span>
        <strong>{a.finished!==null ? a.score===null ? "Completed" : a.score+"%" :
          a.deadline!==null && a.deadline<=now ? "Time elapsed" : "In progress"}</strong>
      </div>)}
    </>}
  </section>;
}

const orderStates = {
  paid:"Paid",pending:"Pending",failed:"Failed",expired:"Expired",
  needs_support:"Needs support",refunded:"Refunded",
};
const issueText = {
  payment:"Check provider event against order",
  receipt:"Check receipt and line totals",
  access:"Purchased access differs from grant records",
  refund:"Check refund and reversal records",
  support:"Payment requires support",
  timeout:"Checkout deadline passed while pending",
};
const events = {
  matched:"Matched",missing:"No matching event",conflict:"Conflicting event",waiting:"No confirmed payment",
};
type PaymentData = NonNullable<StudentProfileData["payments"]>;
function Payments({data,info,disabled,page,move,status,filter}:{
  data:StudentProfileData; info:PaymentData; disabled:boolean; page:number;
  move:(page:number)=>void;status:string;filter:(value:string)=>void;
}) {
  const pages=Math.max(1,Math.ceil(info.total/10));
  return <section>
    <div className="sp-title">
      <h3>Payment history ({info.total})</h3>
      <label>Order status{" "}
        <select value={status} onChange={e=>filter(e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(orderStates).map(([value,label])=>
            <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    <p>Checked against recorded provider events and receipts at {date(data.asOf)}.</p>
    {info.possibleDuplicate && <p role="alert"><strong>Possible duplicate account.</strong>{" "}
      A sign-in address or plus alias matches another learner. Verify the order ID before changing access.</p>}
    {!info.orders.length && <p>{status ? "No orders match this status." :
      "No orders for this student. Search by order ID to check which account made the purchase."}</p>}
    {info.orders.map(o=>{
      const money=(amount:number)=>o.currency.toUpperCase()+" "+(amount/100).toFixed(2);
      const exam=data.exams.find(e=>e.id===o.examId);
      return <article className="card" key={o.orderId} style={{overflowWrap:"anywhere",marginBlock:"1rem"}}>
        <div className="sp-title"><h4>{o.exam} · {o.sku}</h4>
          <strong>{money(o.amount)} · {orderStates[o.status]}</strong></div>
        {o.paid===null && <small>Order value only · no payment recorded<br/></small>}
        <small>Order {o.orderId} · Created {date(o.created)}</small>
        {o.issues.length>0 && <p role="alert"><strong>Review required</strong> · {o.issues.map(x=>issueText[x]).join(" · ")}</p>}
        <dl className="sd-details">
          <div><dt>Provider event</dt><dd>{o.provider} · {events[o.event]}</dd></div>
          <div><dt>Purchase receipt</dt><dd>{o.receipt ? "Matched" : "No matching receipt"}</dd></div>
          <div><dt>{o.paid===null?"Checkout deadline":"Paid"}</dt><dd>{date(o.paid??o.expires)}</dd></div>
          <div><dt>Latest refund</dt><dd>{o.refund ?
            <>{o.refund.state} · {money(o.refund.amount)}<br/>{date(o.refund.at)}</> : "None recorded"}</dd></div>
        </dl>
        {o.lines.map((line,index)=>{
          const current=exam?.plans.find(p=>p.plan===line.feature);
          return <div key={index}>
            <strong>{plans[line.feature]}</strong> · Order grant {line.state==="missing"?"not issued":line.state}
            {line.start!==null && <small> · {date(line.start)} to {date(line.end)}</small>}
            <p>Current account access · {disabled ? "Account deactivated" :
              line.feature==="pro" && current?.state==="active" && !exam?.adaptive ? "Pro requires active Standard access" :
              current?.state==="grace" ? "Read-only" : current?.state??"None"}</p>
          </div>;
        })}
      </article>;
    })}
    {pages>1 && <div className="button-row">
      <button className="button-secondary" disabled={page<=1} onClick={()=>move(page-1)}>Previous orders</button>
      <span>Page {page} of {pages}</span>
      <button className="button-secondary" disabled={page>=pages} onClick={()=>move(page+1)}>Next orders</button>
    </div>}
  </section>;
}
