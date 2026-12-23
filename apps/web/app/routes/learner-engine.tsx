import StudyDevices from "../components/study-devices";
import { useRef, useState, useEffect } from "react";
import type { EngineCommand, EngineResponse } from "@certpath/contracts";
import { WorkspaceShell } from "../components/workspace-shell";
import {
  engineRequest,
  listPracticeScopes,
  LearnerPracticeApiError,
  type PracticeScope,
} from "../lib/learner-practice-api";
export function headers() {
  return {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
}
export function meta() {
  return [
    { title: "Full exams | CertPath" },
    { name: "robots", content: "noindex,nofollow" },
  ];
}
export default function Exams() {
 return <StudyDevices><LiveExams/></StudyDevices>
}
function LiveExams() {
  const [items, set] = useState<PracticeScope[]>();
  const [idx, pick] = useState(0);
  const [mode, choose] = useState<"fixed" | "adaptive">("fixed");
  const [error, fail] = useState(false);
  const [active, focus] = useState(false);
  useEffect(() => {
    listPracticeScopes()
      .then((r) => set(r.items))
      .catch(() => fail(true));
  }, []);
  const scope = items?.[idx];
  return (
    <WorkspaceShell mobileNavigation="learner" title="Full exams" links={[]}>
      <div className="em bp">
        {error ? (
          <p role="alert">
            Unable to load exams. Please refresh or sign in again.
          </p>
        ) : !items ? (
          <p>Loading exams…</p>
        ) : !scope ? (
          <p>No exam versions available. Check your Standard access.</p>
        ) : (
          <>
            {!active && (
              <section className="od-box em-form">
                <h1>Full exams</h1>
                <label>
                  Exam version
                  <select
                    value={idx}
                    onChange={(e) => pick(Number(e.target.value))}
                  >
                    {items.map((x, i) => (
                      <option value={i} key={x.examVersionId}>
                        {x.certificationName} · {x.examVersionTitle}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Mode
                  <select
                    value={mode}
                    onChange={(e) => choose(e.target.value as typeof mode)}
                  >
                    <option value="fixed">Fixed length · Standard</option>
                    <option value="adaptive">Adaptive · Pro</option>
                  </select>
                </label>
              </section>
            )}
            <Session
              key={scope.examVersionId + mode}
              scope={scope}
              mode={mode}
              focus={focus}
            />
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
type Action<T> = T extends EngineCommand
  ? Omit<T, "certificationId" | "examVersionId" | "mode">
  : never;
function Session({
  scope,
  mode,
  focus,
}: {
  scope: PracticeScope;
  mode: "fixed" | "adaptive";
  focus: (v: boolean) => void;
}) {
  const [r, set] = useState<EngineResponse>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [seconds, tick] = useState(0);
  const adaptive = mode === "adaptive";
  const pending = useRef(false);
  async function send(cmd: Action<EngineCommand>, signal?: AbortSignal) {
    if (cmd.action === "start" || cmd.action === "view") focus(true);
    pending.current = true;
    wait(true);
    fail("");
    try {
      const result = await engineRequest({
        ...cmd,
        mode,
        certificationId: scope.certificationId,
        examVersionId: scope.examVersionId,
      });
      if (signal?.aborted) return;
      set(result);
      focus(result.state === "active");
      if (result.state === "active") tick(Math.ceil(result.remaining / 1000));
    } catch (e) {
      if (!signal?.aborted) focus(false);
      if (!signal?.aborted)
        fail(
          e instanceof LearnerPracticeApiError && e.status === 403
            ? adaptive
              ? "Adaptive exams require active Standard and Pro access."
              : "Active Standard access is required."
            : e instanceof LearnerPracticeApiError && e.status === 409
              ? "The attempt or question availability changed. Refresh the list and resume."
              : "Unable to update the exam. Check your connection and resume from the list.",
        );
    } finally {
      if (!signal?.aborted) {
        pending.current = false;
        wait(false);
      }
    }
  }
  useEffect(() => {
    const ctl = new AbortController();
    void send({ action: "list" }, ctl.signal);
    return () => ctl.abort();
  }, []);
  useEffect(() => {
    if (r?.state !== "active") return;
    const end = Date.now() + r.remaining;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      tick(left);
      if (!left && !pending.current) {
        clearInterval(timer);
        void send({ action: "view", runId: r.id });
      }
    }, 500);
    return () => clearInterval(timer);
  }, [r]);
  const list = () => send({ action: "list" });
  if (error)
    return (
      <div className="od-box">
        <p role="alert">{error}</p>
        <button className="button-secondary" onClick={list}>
          Refresh list
        </button>
      </div>
    );
  if (!r) return <p role="status">Loading settings…</p>;
  if (r.state === "list") {
    const s = r.settings;
    return (
      <section className="od-box">
        <h2>{adaptive ? "Adaptive simulation" : "Standard simulation"}</h2>
        {s ? (
          <>
            <p>
              {s.count} questions · {s.minutes} minutes ·{" "}
              {adaptive || !s.backtrack
                ? "Answers lock immediately"
                : "Answers can be changed"}{" "}
              · {s.review ? "Review after submission" : "Score only"}
            </p>
            <p>
              {adaptive
                ? "Difficulty adjusts after each answer. This is a practice simulation. "
                : ""}
              The timer keeps running if you leave. Unanswered questions score
              zero.
            </p>
            {!r.runs.some((x) => x.score === null) && (
              <button
                className="button-primary"
                disabled={busy}
                onClick={() =>
                  send({ action: "start", runId: crypto.randomUUID() })
                }
              >
                Start exam
              </button>
            )}
          </>
        ) : (
          <p>New exams are disabled for this version and mode.</p>
        )}
        {!!r.runs.length && <h3>Recent attempts</h3>}
        {r.runs.map((x) => (
          <div className="od-line" key={x.id}>
            <span>{new Date(x.started).toLocaleString()}</span>
            <button
              className="button-secondary"
              disabled={busy}
              onClick={() => send({ action: "view", runId: x.id })}
            >
              {x.score === null
                ? x.expired
                  ? "View expired result"
                  : "Resume exam"
                : x.score + "% · View result"}
            </button>
          </div>
        ))}
      </section>
    );
  }
  const { id, position, settings: s, item, stamp } = r;
  const view = (position: number) =>
    send({ action: "view", runId: id, position });
  const active = r.state === "active",
    locked = adaptive || !s.backtrack;
  return (
    <section className="od-box em-form">
      <div className="qb-nav">
        <button disabled={busy} className="button-secondary" onClick={list}>
          {active ? "Leave · timer continues" : "← All attempts"}
        </button>
        {active && (
          <strong role="timer">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}{" "}
            remaining
          </strong>
        )}
      </div>
      {r.state === "complete" && (
        <>
          <p className="eyebrow">
            {r.expired ? "Time expired" : "Exam submitted"} · Revision{" "}
            {s.revision}
          </p>
          <h2>
            {r.score}% ·{" "}
            {r.score >= s.benchmark ? "Benchmark met" : "Below benchmark"} (
            {s.benchmark}%)
          </h2>
          <p>
            {s.count - r.answered} unanswered. Practice scores cannot predict an
            official exam result.
          </p>
          {!adaptive && (
            <p>
              Readiness for this revision · {r.streak} of {s.attempts}{" "}
              consecutive exams at {s.readiness}% or higher.{" "}
              {r.streak === s.attempts
                ? "Consider Pro adaptive practice."
                : "Keep practising with Standard."}
            </p>
          )}
        </>
      )}
      {item && (
        <>
          <p className="eyebrow">
            Question {position + 1} of {s.count} · {r.answered} saved
          </p>
          <h2>{item.stem}</h2>
          {active && (
            <p>
              {locked
                ? "Select an answer to lock it and advance."
                : "Select an answer to save and advance. You can change answers before submitting."}
            </p>
          )}
          {item.options.map((o) =>
            active ? (
              <button
                key={o.key}
                style={{
                  width: "100%",
                  justifyContent: "flex-start",
                  textAlign: "left",
                  whiteSpace: "normal",
                  height: "auto",
                  marginBottom: 10,
                }}
                className={
                  item.chosen === o.key ? "button-primary" : "button-secondary"
                }
                disabled={busy || !seconds}
                aria-pressed={item.chosen === o.key}
                onClick={() =>
                  send({
                    action: "answer",
                    runId: id,
                    stamp,
                    position,
                    key: o.key,
                  })
                }
              >
                {o.key}. {o.text}
              </button>
            ) : (
              <div key={o.key}>
                <strong>
                  {o.key}. {o.text}
                  {o.correct ? " · Correct" : ""}
                  {o.key === item.chosen ? " · Your choice" : ""}
                </strong>
                <p>{o.explanation}</p>
              </div>
            ),
          )}
          {(!active || !locked) && (
            <div className="qb-nav">
              <button
                disabled={busy || !position}
                onClick={() => view(position - 1)}
              >
                Previous
              </button>
              <select
                aria-label="Jump to question"
                disabled={busy}
                value={position}
                onChange={(e) => view(Number(e.target.value))}
              >
                {Array.from(
                  {
                    length: active
                      ? s.count
                      : adaptive
                        ? Math.min(s.count, r.answered + 1)
                        : s.count,
                  },
                  (_, i) => (
                    <option key={i} value={i}>
                      {i + 1}
                      {r.state === "active" && r.marked.includes(i) ? " ✓" : ""}
                    </option>
                  ),
                )}
              </select>
              <button
                disabled={
                  busy ||
                  position + 1 >= s.count ||
                  (!active && adaptive && position >= r.answered)
                }
                onClick={() => view(position + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
      {active && (
        <button
          className="button-secondary"
          disabled={busy}
          onClick={() => {
            if (
              confirm(
                "Submit now? " +
                  (s.count - r.answered) +
                  " unanswered. You cannot change answers after submission.",
              )
            )
              void send({ action: "finish", runId: id, stamp });
          }}
        >
          Submit exam
        </button>
      )}
    </section>
  );
}
