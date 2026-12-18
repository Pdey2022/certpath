import { useState, useEffect } from "react";
import { salesSchema, type Sales } from "@certpath/contracts";
import { examSales, type ExamRecord } from "../lib/admin-question-editor-api";
const usd = (c: number) => "$" + (c / 100).toFixed(2);
function Price({
  cents,
  change,
}: {
  cents: number;
  change: (v: number) => void;
}) {
  return (
    <label>
      Price (USD)
      <input
        required
        type="number"
        min="5"
        max="1000"
        step="0.01"
        defaultValue={(cents / 100).toFixed(2)}
        onChange={(e) => change(Math.round(Number(e.target.value) * 100))}
      />
    </label>
  );
}
export default function SalesPanel({
  cert,
  versions,
  back,
}: {
  cert: ExamRecord;
  versions: ExamRecord[];
  back: () => void;
}) {
  const [s, set] = useState<Sales>();
  const [error, fail] = useState(""),
    [message, notice] = useState("");
  const [busy, wait] = useState(false),
    [dirty, edit] = useState(false);
  useEffect(() => {
    examSales(cert.certificationId)
      .then(set)
      .catch(() =>
        fail(
          "Commercial settings require the Stripe staging sandbox and Global Admin access.",
        ),
      );
  }, [cert.certificationId]);
  const selected = versions.find((v) => v.versionId === s?.trialVersion);
  const issue = !s
    ? ""
    : s.enabled && !s.standard.some((p) => p.enabled)
      ? "Choose at least one Standard term."
      : s.opens !== null && s.closes !== null && s.opens >= s.closes
        ? "Closing time must follow opening time."
        : s.samples > (selected?.published ?? 0)
          ? "Select a version with enough published questions."
          : !salesSchema.safeParse(s).success
            ? "Check prices, discounts and trial limits."
            : "";
  const status = !s?.enabled
    ? "Disabled"
    : s.opens !== null && s.opens > Date.now()
      ? "Scheduled"
      : s.closes !== null && s.closes <= Date.now()
        ? "Closed"
        : "Open";
  return (
    <div className="em bp">
      <div className="qb-nav">
        <button
          className="button-secondary"
          disabled={busy}
          onClick={() => {
            if (!dirty || confirm("Discard unsaved commercial changes?"))
              back();
          }}
        >
          ← Exam management
        </button>
        <strong>{cert.title}</strong>
      </div>
      {!s ? (
        <p role="status">{error || "Loading plans…"}</p>
      ) : (
        <form
          className="em-form"
          key={s.revision}
          onChange={() => {
            edit(true);
            notice("");
            fail("");
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              issue ||
              busy ||
              !dirty ||
              !confirm(
                "Save " +
                  cert.title +
                  " sandbox plans? " +
                  (s.enabled
                    ? "Sales will follow the selected dates."
                    : "New sales and trial access will be disabled.") +
                  " Existing paid access is unchanged.",
              )
            )
              return;
            wait(true);
            try {
              set(await examSales(cert.certificationId, s));
              edit(false);
              notice("Sandbox settings saved.");
            } catch {
              fail(
                "Could not save. Reopen plans to check for changed prices or question availability.",
              );
            } finally {
              wait(false);
            }
          }}
        >
          <section className="od-box">
            <p className="eyebrow">
              Stripe sandbox · Revision {s.revision} ·{" "}
              {dirty ? "Preview · " : ""}
              {status}
            </p>
            <h2>Plans and availability</h2>
            <p>
              Fixed terms across all versions of this certification. These
              settings affect new test purchases only. Prices are shared with
              the Standard pricing console.
            </p>
            <fieldset disabled={busy}>
              {(["opens", "closes"] as const).map((k) => (
                <label key={k}>
                  {k === "opens" ? "Opens" : "Closes"} (UTC)
                  <input
                    type="datetime-local"
                    value={
                      s[k] === null
                        ? ""
                        : new Date(s[k]).toISOString().slice(0, 16)
                    }
                    onChange={(e) =>
                      set({
                        ...s,
                        [k]: e.target.value
                          ? Date.parse(e.target.value + "Z")
                          : null,
                      })
                    }
                  />
                </label>
              ))}
            </fieldset>
            <p>Leave either date blank for no time limit on that side.</p>
            <label>
              <input
                type="checkbox"
                style={{ width: 18, height: 18 }}
                disabled={busy}
                checked={s.enabled}
                onChange={(e) => set({ ...s, enabled: e.target.checked })}
              />{" "}
              Enable sales and configured trials
            </label>
          </section>
          <section className="od-box">
            <h2>Standard</h2>
            {s.standard.map((p, i) => {
              const change = (patch: Partial<typeof p>) =>
                set({
                  ...s,
                  standard: s.standard.map((x) =>
                    x.id === p.id ? { ...x, ...patch } : x,
                  ),
                });
              return (
                <div key={p.id} className="bp-domain">
                  <div className="od-line">
                    <label>
                      <input
                        disabled={busy}
                        style={{ width: 18, height: 18 }}
                        type="checkbox"
                        checked={p.enabled}
                        onChange={(e) => change({ enabled: e.target.checked })}
                      />{" "}
                      {[3, 6, 12][i]} months
                    </label>
                    <strong>
                      {p.enabled
                        ? usd(Math.round((p.cents * (100 - p.discount)) / 100))
                        : "Hidden"}
                    </strong>
                  </div>
                  <fieldset disabled={busy}>
                    <Price
                      cents={p.cents}
                      change={(cents) => change({ cents })}
                    />
                    <label>
                      Discount (%)
                      <input
                        required
                        type="number"
                        min={0}
                        max={90}
                        defaultValue={p.discount}
                        onChange={(e) =>
                          change({ discount: Number(e.target.value) })
                        }
                      />
                    </label>
                  </fieldset>
                </div>
              );
            })}
          </section>
          <section className="od-box">
            <h2>Premium · Pro</h2>
            <p>
              Requires Standard for the same certification throughout the
              three-month upgrade. Learners with active Pro access cannot
              purchase it again.
            </p>
            <fieldset disabled={busy}>
              <label>
                <input
                  type="checkbox"
                  style={{ width: 18, height: 18 }}
                  checked={s.premium}
                  onChange={(e) => set({ ...s, premium: e.target.checked })}
                />{" "}
                Offer Premium for 3 months
              </label>
              <Price
                cents={s.premiumCents}
                change={(premiumCents) => set({ ...s, premiumCents })}
              />
            </fieldset>
          </section>
          <section className="od-box">
            <h2>Free sample trial</h2>
            <p>
              One fixed set per learner and certification. Starting a trial
              reveals published questions and explanations without unlocking
              paid practice. Set the allowance to zero to disable trials.
            </p>
            <label>
              Question source
              <select
                disabled={busy}
                value={s.trialVersion ?? ""}
                onChange={(e) =>
                  set({ ...s, trialVersion: e.target.value || null })
                }
              >
                <option value="">Choose exam version</option>
                {versions.map((v) => (
                  <option key={v.versionId} value={v.versionId!}>
                    {v.title} · {v.published} published
                  </option>
                ))}
              </select>
            </label>
            <fieldset disabled={busy}>
              <label>
                Sample questions (0–10)
                <input
                  type="number"
                  min={0}
                  max={10}
                  required
                  defaultValue={s.samples}
                  onChange={(e) =>
                    set({ ...s, samples: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Trial days (1–30)
                <input
                  type="number"
                  min={1}
                  max={30}
                  required
                  defaultValue={s.trialDays}
                  onChange={(e) =>
                    set({ ...s, trialDays: Number(e.target.value) })
                  }
                />
              </label>
            </fieldset>
            {issue && <p role="alert">{issue}</p>}
            {error && <p role="alert">{error}</p>}
            <div className="qb-nav">
              <button
                className="button-primary"
                disabled={busy || !dirty || !!issue}
              >
                {busy ? "Saving…" : "Save sandbox plans"}
              </button>
              <strong role="status">{message}</strong>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
