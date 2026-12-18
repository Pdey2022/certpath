import { useState, useEffect } from "react";
import { quotas, type Settings } from "@certpath/contracts";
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
  ["enabled", "Enable new full exams for this version"],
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
  const total = domains.reduce((n, x) => n + x.published, 0);
  const missing =
    s?.weighted && plan
      ? quotas(plan.weights, s.count).flatMap((q) => {
          const d = domains.find((x) => x.itemId === q.domain);
          return d && d.published < q.needed
            ? [d.title + " needs " + (q.needed - d.published) + " more"]
            : [];
        })
      : [];
  const issue =
    s?.weighted &&
    (!plan?.weights.length || plan.weights.length !== domains.length)
      ? "Save weights for every domain in Blueprint first."
      : missing.length
        ? missing.join(" · ")
        : s && total < s.count
          ? "Publish " +
            (s.count - total) +
            " more questions or reduce the exam length."
          : "";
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
      {error && <p role="alert">{error}</p>}
      {s ? (
        <form
          className="od-box em-form"
          onChange={() => {
            edit(true);
            notice("");
            fail("");
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            wait(true);
            fail("");
            try {
              await api.configure(s);
              set({ ...s, revision: s.revision + 1 });
              edit(false);
              notice(
                "Revision " +
                  (s.revision + 1) +
                  " saved. " +
                  (s.enabled ? "New exams enabled." : "New exams disabled."),
              );
            } catch {
              fail(
                "Could not save. Reopen settings to check the latest revision and coverage.",
              );
            } finally {
              wait(false);
            }
          }}
        >
          <p className="eyebrow">
            Revision {s.revision} · {total} published questions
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
                  onChange={(e) => set({ ...s, [key]: Number(e.target.value) })}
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
          {issue && <p role="status">{issue}</p>}
          <div className="qb-nav">
            <button
              className="button-primary"
              disabled={busy || !dirty || !!(s.enabled && issue)}
            >
              {busy ? "Saving…" : "Save settings"}
            </button>
            {message && <strong role="status">{message}</strong>}
          </div>
        </form>
      ) : (
        !error && <p>Loading settings…</p>
      )}
    </div>
  );
}
