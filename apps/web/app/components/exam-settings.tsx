import { useState, useEffect } from "react";
import {
  launchChecks,
  type LaunchReport,
  type Settings,
} from "@certpath/contracts";
import {
  blueprintApi,
  type BlueprintData,
  type ExamRecord,
} from "../lib/admin-question-editor-api";
const fields = [
  ["count", "Questions", 250],
  ["minutes", "Minutes", 360],
  ["benchmark", "Practice benchmark (%)", 100],
  ["readiness", "Readiness threshold (%)", 100],
  ["attempts", "Consecutive qualifying exams", 10],
] as const;
const switches = [
  ["weighted", "Use the latest blueprint weights at each start"],
  ["backtrack", "Allow Standard learners to revisit and change answers"],
  ["review", "Show correct answers and explanations after submission"],
  ["adaptive", "Also offer forward-only adaptive exams to Pro learners"],
] as const;
export default function ExamSettings({
  cert,
  version,
  back,
}: {
  cert: ExamRecord;
  version: ExamRecord;
  back: () => void;
}) {
  const api = blueprintApi(cert.certificationId, version.versionId!);
  const [s, set] = useState<Settings>();
  const [plan, outline] = useState<BlueprintData>();
  const [busy, wait] = useState(false),
    [dirty, edit] = useState(false);
  const [error, fail] = useState(""),
    [message, notice] = useState("");
  useEffect(() => {
    const ctl = new AbortController();
    Promise.all([api.engine(ctl.signal), api.read(ctl.signal)])
      .then(([x, y]) => {
        set(x);
        outline(y);
      })
      .catch(() => {
        if (!ctl.signal.aborted)
          fail("Settings unavailable. Return to exam versions and try again.");
      });
    return () => ctl.abort();
  }, [version.versionId]);
  const domains = plan?.items.filter((x) => x.parentId === null) ?? [];
  const [report, result] = useState<LaunchReport>();
  const [accuracy, changeAccuracy] = useState(80);
  const checks = s && plan ? launchChecks(s, domains, plan.weights) : undefined;
  async function simulate() {
    if (!s || !plan || busy || checks?.blockers.length) return;
    wait(true);
    fail("");
    notice("");
    result(undefined);
    try {
      result(
        await api.preview({
          settings: s,
          accuracy,
          blueprintRevision: plan.revision,
        }),
      );
    } catch {
      fail(
        "Simulation unavailable. Reopen settings to refresh the blueprint and published questions.",
      );
    } finally {
      wait(false);
    }
  }
  async function save(enabled: boolean) {
    if (
      !s ||
      !plan ||
      busy ||
      (enabled && (!report || checks?.blockers.length))
    )
      return;
    const action = enabled
      ? s.enabled
        ? "Apply live changes"
        : "Enable full exams"
      : "Pause new exams";
    if (
      (enabled || s.enabled) &&
      !confirm(
        action +
          " for " +
          cert.title +
          " · " +
          version.title +
          "? Existing attempts keep their settings. A new revision starts a new readiness streak.",
      )
    )
      return;
    wait(true);
    fail("");
    notice("");
    try {
      await api.configure({
        ...s,
        enabled,
        ...(enabled
          ? {
              activation: {
                confirmed: true as const,
                blueprintRevision: plan.revision,
              },
            }
          : {}),
      });
      set({ ...s, enabled, revision: s.revision + 1 });
      edit(false);
      result(undefined);
      notice(
        "Revision " +
          (s.revision + 1) +
          " saved. " +
          (enabled ? "New exams enabled." : "New exams disabled."),
      );
    } catch {
      result(undefined);
      fail(
        "Could not save. Reopen settings to check the latest revision and coverage.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="em bp">
      <div className="qb-nav">
        <button
          className="button-secondary"
          disabled={busy}
          onClick={() => {
            if (!dirty || confirm("Discard unsaved settings?")) back();
          }}
        >
          ← Exam versions
        </button>
        <strong>
          {cert.title} · {version.title}
        </strong>
      </div>
      {!s && error && <p role="alert">{error}</p>}
      {s && plan && checks ? (
        <>
          <form
            className="od-box em-form"
            onChange={() => {
              edit(true);
              result(undefined);
              notice("");
              fail("");
            }}
            onSubmit={(e) => e.preventDefault()}
          >
            <p className="eyebrow">
              Revision {s.revision} · {checks.total} published questions ·{" "}
              {s.enabled ? "Live" : "Disabled"}
              {dirty ? " · Unsaved changes" : ""}
            </p>
            <h2>Full exam settings</h2>
            <p>
              Changes apply to new attempts. Quick mocks and subscription rules
              stay separate. These practice targets do not predict an official
              exam result.
            </p>
            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  "repeat(auto-fit,minmax(min(100%,13rem),1fr))",
                gap: "1rem",
              }}
            >
              {fields.map(([key, label, max]) => (
                <label key={key}>
                  {label}
                  <input
                    disabled={busy}
                    type="number"
                    required
                    min={1}
                    max={max}
                    value={s[key] || ""}
                    onChange={(e) =>
                      set({ ...s, [key]: Number(e.target.value) })
                    }
                  />
                </label>
              ))}
            </div>
            <p>
              Readiness counts consecutive Standard full exams at or above the
              threshold for this revision. Saving a new revision starts a new
              streak.
            </p>
            {switches.map(([key, label]) => (
              <label
                key={key}
                style={{ display: "flex", alignItems: "center", gap: 10 }}
              >
                <input
                  style={{ width: 18, height: 18, flexShrink: 0 }}
                  type="checkbox"
                  disabled={busy}
                  checked={s[key]}
                  onChange={(e) => set({ ...s, [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
            <div className="qb-nav">
              {!s.enabled && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={busy || !dirty}
                  onClick={() => save(false)}
                >
                  Save disabled settings
                </button>
              )}
              {s.enabled && (
                <button
                  type="button"
                  className="button-secondary"
                  disabled={busy || dirty}
                  onClick={() => save(false)}
                >
                  Pause new exams
                </button>
              )}
              {dirty && s.enabled && (
                <small>Reopen settings to discard edits before pausing.</small>
              )}
              <a href="#launch-checks">Review launch checks ↓</a>
            </div>
          </form>
          <section className="od-box" id="launch-checks">
            <p className="eyebrow">
              Launch checklist · Blueprint revision {plan.revision}
            </p>
            <h2>
              {checks.blockers.length
                ? "Resolve before launch"
                : report
                  ? "Simulation complete"
                  : "Ready to simulate"}
            </h2>
            <p>
              {s.count} questions · {s.minutes} min · Standard{" "}
              {s.backtrack ? "with backtracking" : "forward only"}
              {s.adaptive ? " · Pro adaptive, forward only" : ""} ·{" "}
              {s.review ? "Answer review" : "Score only"}
            </p>
            <p>
              {s.weighted
                ? checks.valid
                  ? "Blueprint weights total 100%."
                  : "Weights incomplete."
                : "Random selection without domain quotas."}{" "}
              {checks.total} published for {s.count} places.
            </p>
            {checks.blockers.map((msg, i) => (
              <p role="alert" key={i}>
                <strong>Blocked · </strong>
                {msg}
              </p>
            ))}
            {checks.warnings.map((msg, i) => (
              <p key={i}>
                <strong>Advisory · </strong>
                {msg}
              </p>
            ))}
            <details open={!!checks.blockers.length}>
              <summary>
                Domain coverage and difficulty ({domains.length})
              </summary>
              {checks.rows.map((d) => (
                <div className="em-entry" key={d.itemId}>
                  <div>
                    <strong>{d.title}</strong>
                    <small>
                      {d.easy} easy · {d.medium} medium · {d.hard} hard
                    </small>
                  </div>
                  <strong>
                    {d.published} published
                    {d.needed !== undefined
                      ? " / " + d.needed + " required"
                      : ""}
                  </strong>
                </div>
              ))}
            </details>
          </section>
          <section className="od-box em-form">
            <h2>Test simulation</h2>
            <p>
              Run the current settings against published questions with
              simulated answers. This creates no learner attempts or readiness
              history.
            </p>
            <div className="qb-nav">
              <label>
                Simulated accuracy{" "}
                <select
                  disabled={busy}
                  value={accuracy}
                  onChange={(e) => {
                    changeAccuracy(Number(e.target.value));
                    result(undefined);
                  }}
                >
                  {[0, 25, 50, 60, 70, 75, 80, 85, 90, 95, 100].map((v) => (
                    <option value={v} key={v}>
                      {v}%
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="button-secondary"
                disabled={busy || !!checks.blockers.length}
                onClick={simulate}
              >
                {busy ? "Checking…" : report ? "Run again" : "Run simulation"}
              </button>
            </div>
            {report?.runs.map((run) => (
              <RunPreview key={run.mode} run={run} settings={s} plan={plan} />
            ))}
            {(!s.enabled || dirty) && (
              <div className="od-line">
                <p>
                  Run a fresh simulation after every change before enabling this
                  revision.
                </p>
                <button
                  type="button"
                  className="button-primary"
                  disabled={!report || busy || !!checks.blockers.length}
                  onClick={() => save(true)}
                >
                  {s.enabled ? "Apply live changes" : "Enable full exams"}
                </button>
              </div>
            )}
            {message && <p role="status">{message}</p>}
            {error && <p role="alert">{error}</p>}
          </section>
        </>
      ) : (
        !error && <p>Loading settings…</p>
      )}
    </div>
  );
}

function RunPreview({
  run,
  settings,
  plan,
}: {
  run: LaunchReport["runs"][number];
  settings: Settings;
  plan: BlueprintData;
}) {
  const [choice, pick] = useState("");
  const { sequence, sample } = run;
  const names = new Map(plan.items.map((d) => [d.itemId, d.title]));
  return (
    <div className="bp-domain">
      <h3>
        {run.mode === "fixed" ? "Standard" : "Pro adaptive"} · {run.correct}/
        {sequence.length} correct · {run.score}%
      </h3>
      <p>
        {run.score >= settings.benchmark ? "Meets" : "Below"} the{" "}
        {settings.benchmark}% benchmark.{" "}
        {run.mode === "fixed" &&
          (run.score >= settings.readiness
            ? "Counts towards the " + settings.attempts + " qualifying exams."
            : "Would reset the readiness streak.")}
      </p>
      <p>
        {["easy", "medium", "hard"]
          .map(
            (level) =>
              sequence.filter((q) => q.difficulty === level).length +
              " " +
              level,
          )
          .join(" · ")}
      </p>
      <details>
        <summary>Inspect question order</summary>
        <ol style={{ maxHeight: 280, overflow: "auto" }}>
          {sequence.map((q, i) => (
            <li key={i}>
              {names.get(q.domain)} · {q.difficulty}
            </li>
          ))}
        </ol>
      </details>
      <details>
        <summary>Try the first question</summary>
        <p>{sample.stem}</p>
        {sample.options.map((o) => (
          <div key={o.key}>
            <button
              type="button"
              className="button-secondary"
              style={{
                whiteSpace: "normal",
                height: "auto",
                textAlign: "left",
                marginBottom: 8,
              }}
              aria-pressed={choice === o.key}
              onClick={() => pick(o.key)}
            >
              {o.key}. {o.text}
            </button>
            {choice && (
              <p>
                {choice === o.key ? "Your choice · " : ""}
                {o.correct ? "Correct" : "Incorrect"} · {o.explanation}
              </p>
            )}
          </div>
        ))}
        <small>
          Admin preview only. Your choice does not change the simulated score.
        </small>
      </details>
    </div>
  );
}
