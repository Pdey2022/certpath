import StudyDevices from "../components/study-devices";
import { useEffect, useState, useRef } from "react";
import { Link } from "react-router";
import type { AdaptiveCommand, AdaptiveResponse } from "@certpath/contracts";
import {
  adaptiveRequest,
  listPracticeScopes,
  LearnerPracticeApiError,
  type PracticeScope,
} from "../lib/learner-practice-api";
import { WorkspaceShell } from "../components/workspace-shell";
export function headers() {
  return {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
}
export function meta() {
  return [
    { title: "Adaptive simulation | CertPath" },
    { name: "robots", content: "noindex,nofollow" },
  ];
}
type Result = Extract<AdaptiveResponse, { state: "complete" }>;
function Report({ result }: { result: Result }) {
  const stats = new Map<string, { right: number; count: number }>();
  let score = 0;
  for (const item of result.items) {
    const stat = stats.get(item.domain) ?? { right: 0, count: 0 };
    stat.count++;
    if (item.correct === item.chosen) {
      stat.right++;
      score++;
    }
    stats.set(item.domain, stat);
  }
  const ranked = [...stats].sort(
    ([, a], [, b]) => a.right / a.count - b.right / b.count,
  );
  return (
    <section className="od-box">
      <p className="eyebrow">
        {result.timedOut ? "Time expired" : "Session complete"}
      </p>
      <h2>
        {score} / 10 correct · {10 - result.items.length} unanswered
      </h2>
      <p>
        Unanswered questions receive no credit. This short simulation cannot
        predict your exam result.
      </p>
      {ranked.length > 0 && (
        <>
          <h3>Performance by domain</h3>
          {ranked.map(([name, s]) => (
            <div className="cat-domain" key={name}>
              <strong>{name}</strong>
              <progress aria-label={name} max={s.count} value={s.right} />
              <span>
                {s.right} / {s.count} answered correctly
              </span>
            </div>
          ))}
          <p>
            {ranked[0]![1].right < ranked[0]![1].count
              ? "Review missed questions in " + ranked[0]![0] + " first."
              : "All attempted questions were correct."}
          </p>
          <h3>Review your answers</h3>
          {result.items.map((q, i) => (
            <details key={i}>
              <summary>
                {i + 1}. {q.domain} · {q.difficulty} ·{" "}
                {q.correct === q.chosen ? "Correct" : "Incorrect"}
              </summary>
              <p>
                <strong>{q.stem}</strong>
              </p>
              {q.options.map((o) => (
                <p key={o.key}>
                  <strong>
                    {o.key}. {o.text}
                    {o.key === q.chosen ? " · Your answer" : ""}
                    {o.key === q.correct ? " · Correct" : ""}
                  </strong>
                  <br />
                  {o.explanation}
                </p>
              ))}
            </details>
          ))}
        </>
      )}
    </section>
  );
}
export default function Adaptive() {
 return <StudyDevices><LiveAdaptive/></StudyDevices>
}
function LiveAdaptive() {
  const [scopes, setScopes] = useState<PracticeScope[]>([]);
  const [selected, select] = useState("");
  const [state, set] = useState<AdaptiveResponse>();
  const [busy, wait] = useState(true);
  const [error, fail] = useState("");
  const [choice, pick] = useState("");
  const [seconds, tick] = useState(0);
  const expiry = useRef(0);
  const pending = useRef(false);
  const scope = scopes.find((s) => s.examVersionId === selected);
  const base = {
    certificationId: scope?.certificationId ?? "",
    examVersionId: selected,
  };
  useEffect(() => {
    let active = true;
    listPracticeScopes()
      .then((r) => {
        if (active) setScopes(r.items);
      })
      .catch(() => {
        if (active)
          fail("Unable to load exams. Check your sign-in and refresh.");
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function send(command: AdaptiveCommand) {
    if (pending.current) return;
    pending.current = true;
    wait(true);
    fail("");
    try {
      const r = await adaptiveRequest(command);
      if (r.state === "active") {
        expiry.current = Date.now() + r.remaining;
        tick(Math.ceil(r.remaining / 1000));
      }
      set(r);
      pick("");
    } catch (e) {
      if (
        e instanceof LearnerPracticeApiError &&
        [401, 403].includes(e.status)
      ) {
        set(undefined);
        fail(
          e.status === 401
            ? "Your session expired. Sign in again."
            : "This exam needs active Pro and covering Standard access.",
        );
      } else if (e instanceof LearnerPracticeApiError && e.code === "study_elsewhere") {
        fail("This session is active on another device. Use the study device controls to transfer it, then reload your saved progress. The timer continues.");
      } else if (
        e instanceof LearnerPracticeApiError &&
        e.code === "insufficient_questions"
      )
        fail(
          "The published bank cannot support a balanced simulation yet. No attempt started.",
        );
      else if (e instanceof LearnerPracticeApiError && e.status === 409)
        fail(
          "Check your attempt history. A session may already be open, an answer may have been saved or your plan may have less than 15 minutes remaining.",
        );
      else
        fail(
          "We could not confirm the request. Check your connection and reload the saved session.",
        );
    } finally {
      pending.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    if (state?.state !== "active") return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((expiry.current - Date.now()) / 1000));
      tick(left);
      if (!left) {
        clearInterval(timer);
        if (!busy && !error) void send({ ...base, action: "view", runId: state.id });
      }
    }, 250);
    return () => clearInterval(timer);
  }, [state, busy, error]);
  const active = state?.state === "active";
  const content = (
    <div className="cat-panel" aria-busy={busy}>
      <div className="od-line">
        <h1>Adaptive simulation</h1>
        <span className="od-tag">Pro · Practice</span>
      </div>
      {error && (
        <p role="alert" className="form-errors">
          {error}
        </p>
      )}
      {busy && <p role="status">Checking saved progress…</p>}
      {active ? (
        <section className="od-box">
          <div className="od-line">
            <strong>Question {state.position + 1} of 10</strong>
            <strong role="timer">
              {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}{" "}
              remaining
            </strong>
          </div>
          <progress
            max={10}
            value={state.position}
            aria-label="Answers saved"
          />
          <fieldset disabled={busy || seconds === 0 || !!error}>
            <legend>{state.stem}</legend>
            {state.options.map((o) => (
              <label key={o.key}>
                <input
                  type="radio"
                  name="option"
                  checked={choice === o.key}
                  onChange={() => pick(o.key)}
                />
                {o.text}
              </label>
            ))}
          </fieldset>
          <p>Answers lock when saved. Leaving keeps the timer running.</p>
          <div className="study-actions">
            {error ? (
              <button
                className="button-primary"
                onClick={() =>
                  send({ ...base, action: "view", runId: state.id })
                }
              >
                Reload saved session
              </button>
            ) : (
              <button
                className="button-primary"
                disabled={!choice || busy || seconds === 0}
                onClick={() =>
                  send({
                    ...base,
                    action: "answer",
                    runId: state.id,
                    key: choice,
                    position: state.position,
                  })
                }
              >
                {state.position === 9 ? "Save and finish" : "Save and continue"}
              </button>
            )}
            <Link
              to="/app/home"
              onClick={(e) => {
                if (
                  !window.confirm(
                    "Leave the exam? The timer continues and only saved answers will be restored.",
                  )
                )
                  e.preventDefault();
              }}
            >
              Leave exam
            </Link>
          </div>
        </section>
      ) : (
        <>
          {state?.state === "complete" ? (
            <>
              <Report result={state} />
              <button
                className="button-secondary"
                disabled={busy}
                onClick={() => send({ ...base, action: "list" })}
              >
                Return to attempts
              </button>
            </>
          ) : (
            <>
              <section className="od-box">
                <h2>10 questions · 15 minutes</h2>
                <p>
                  CertPath varies difficulty with each answer and rotates
                  through domains. This is a practice simulation with a fixed
                  finish, independent of the official exams.
                </p>
                <p>
                  Stay connected. There is no pause or backtracking. Access
                  requires both Standard and Pro for this exam. The server saves
                  each submitted answer and ends the session at the deadline.
                </p>
                {scopes.length ? (
                  <label>
                    Exam version
                    <select
                      disabled={busy}
                      value={selected}
                      onChange={(e) => {
                        const id = e.target.value;
                        select(id);
                        set(undefined);
                        fail("");
                        const exam = scopes.find((s) => s.examVersionId === id);
                        if (exam)
                          void send({
                            action: "list",
                            certificationId: exam.certificationId,
                            examVersionId: id,
                          });
                      }}
                    >
                      <option value="">Choose your exam</option>
                      {scopes.map((s) => (
                        <option key={s.examVersionId} value={s.examVersionId}>
                          {s.certificationName} · {s.examVersionTitle}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  !busy && !error && <p>No active Standard exams available.</p>
                )}
                {scope && error && (
                  <button
                    className="button-secondary"
                    disabled={busy}
                    onClick={() => send({ ...base, action: "list" })}
                  >
                    Check access and history
                  </button>
                )}
              </section>
              {state?.state === "list" && (
                <section className="od-box">
                  {!state.runs.some((r) => !r.complete) && (
                    <button
                      className="button-primary"
                      disabled={busy}
                      onClick={() =>
                        send({
                          ...base,
                          action: "start",
                          runId: crypto.randomUUID(),
                        })
                      }
                    >
                      Start timed simulation
                    </button>
                  )}
                  <div className="od-line">
                    <h3>Recent attempts</h3>
                    <button className="button-secondary" disabled={busy}
                      onClick={() => send({ ...base, action: "list" })}>
                      Refresh history
                    </button>
                  </div>
                  {state.runs.some(r => !r.complete) && (
                    <p>The timer continues while you are away. Resume from your last saved answer. Refresh history after the deadline to see your report.</p>
                  )}
                  {!state.runs.length && (
                    <p>No attempts for this version yet.</p>
                  )}
                  {state.runs.map((r) => (
                    <div className="od-line" key={r.id}>
                      <span>
                        {new Date(r.started).toLocaleString("en-GB")} ·{" "}
                        {r.answered}/10 answered
                        {!r.complete && <><br />Deadline{" "}
                          <time dateTime={new Date(r.deadline).toISOString()}>
                            {new Date(r.deadline).toLocaleString("en-GB", {
                              day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
                              second: "2-digit", timeZoneName: "short",
                            })}
                          </time></>}
                      </span>
                      <button
                        className="button-secondary"
                        disabled={busy}
                        onClick={() =>
                          send({ ...base, action: "view", runId: r.id })
                        }
                      >
                        {r.complete ? "View report" : "Resume simulation"}
                      </button>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
  return active ? (
    <main className="cat-focus">{content}</main>
  ) : (
    <WorkspaceShell
      mobileNavigation="learner"
      title="Adaptive simulation"
      links={[]}
    >
      {content}
    </WorkspaceShell>
  );
}
