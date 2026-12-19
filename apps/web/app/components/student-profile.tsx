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
}: {
  student: MaskedLearnerRecord;
  request: (path: string) => Promise<unknown>;
}) {
  const [history, showHistory] = useState(false);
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
    if (exam) params.set("exam", exam);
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
        setData(result);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [request, student.userId, page, exam, revision]);
  const last = Math.max(
    student.lastActivityAt ?? 0,
    data?.lastExamActivity ?? 0,
  );
  return (
    <div className="sd sp">
      <div className="sp-title">
        <h2>{student.maskedContact ?? "Student record"}</h2>
        <span className={"od-tag " + (disabled ? "sd-disabled" : "sd-active")}>
          {disabled ? "Deactivated" : "Active account"}
        </span>
      </div>
      <small>Student ID · {student.userId}</small>
      <div className="qb-nav" role="group" aria-label="Student profile">
        <button
          className={history ? "button-secondary" : "button-primary"}
          aria-pressed={!history}
          onClick={() => showHistory(false)}
        >
          Overview
        </button>
        <button
          className={history ? "button-primary" : "button-secondary"}
          aria-pressed={history}
          onClick={() => showHistory(true)}
        >
          Subscription history
        </button>
      </div>
      {!history && (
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
          Could not load subscription details.{" "}
          <button
            className="button-secondary"
            onClick={() => refresh((n) => n + 1)}
          >
            Retry
          </button>
        </p>
      ) : !data ? (
        <p role="status">Loading access details…</p>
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
