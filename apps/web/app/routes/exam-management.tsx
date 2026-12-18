import { isFixture } from "../components/certification-groups";
import SalesPanel from "../components/exam-sales";
import ExamSettings from "../components/exam-settings";
import ExamBlueprint from "../components/exam-blueprint";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Icon } from "./operations-overview";
import {
  addCertification,
  addExamVersion,
  getExamCatalogue,
  updateExamProfile,
  ProtectedApiError,
  type ExamRecord,
} from "../lib/admin-question-editor-api";

type FormMode = "create" | "version" | ExamRecord;
const countLabel = (n: number, unit: string) =>
  n + " " + unit + (n === 1 ? "" : "s");
const stages = { draft: "Draft", ready: "Ready", archived: "Archived" };
const day = (n: number | null) =>
  n == null
    ? ""
    : new Date(n).toLocaleDateString("en-GB", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        year: "numeric",
      });

function ExamForm({
  mode,
  close,
  saved,
  cert,
}: {
  mode: FormMode;
  close: () => void;
  saved: (id: string, message: string) => void;
  cert?: ExamRecord;
}) {
  const item = typeof mode === "string" ? null : mode;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = mode === "version" || !!item?.versionId;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new window.FormData(event.currentTarget);
    const read = (key: string) => String(fields.get(key) ?? "").trim();
    const title = read("title");
    if (!title) return setError("Enter a name.");
    setBusy(true);
    setError("");
    try {
      if (mode === "create") {
        const result = await addCertification(
          read("code").toLowerCase(),
          title,
        );
        saved(
          result.id,
          "Draft created. Edit its details or add the first exam version.",
        );
      } else if (mode === "version" && cert) {
        const effectiveFrom = read("start") ? Date.parse(read("start")) : null;
        const effectiveUntil = read("end") ? Date.parse(read("end")) : null;
        if (
          effectiveFrom !== null &&
          effectiveUntil !== null &&
          effectiveUntil <= effectiveFrom
        ) {
          setError("End date must be after the start date.");
          return;
        }
        await addExamVersion(cert.certificationId, {
          versionKey: read("code"),
          title,
          syllabusReference: read("reference"),
          effectiveFrom,
          effectiveUntil,
        });
        saved(
          cert.certificationId,
          "Version created as a draft. It has its own syllabus and question scope.",
        );
      } else if (item) {
        const stage = read("stage") as ExamRecord["stage"];
        if (
          stage === "archived" &&
          item.stage !== stage &&
          !window.confirm(
            "Archive this profile in the editorial catalogue? Existing questions and student access will remain unchanged.",
          )
        )
          return;
        await updateExamProfile({
          certificationId: item.certificationId,
          versionId: item.versionId,
          revision: item.revision,
          title,
          provider: version ? item.provider : read("provider"),
          description: read("description"),
          stage,
        });
        saved(
          item.certificationId,
          "Profile saved. Student access and pricing are unchanged.",
        );
      }
    } catch (cause) {
      const code = cause instanceof ProtectedApiError ? cause.status : 0;
      setError(
        code === 409
          ? item
            ? "Someone changed this profile. Refresh before trying again."
            : "This code already exists. Choose another code."
          : code === 400
            ? "Check the name, reference and code."
            : code === 403 || code === 401
              ? "Sign in as a Global Admin to manage exams."
              : "Save could not be confirmed. Refresh and check the catalogue before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="od-box em-form">
      <h2>
        {item
          ? "Edit " + (version ? "version" : "certification")
          : version
            ? "Add exam version"
            : "Add certification"}
      </h2>
      <p>
        {version ? cert?.title + " · " : ""}
        {item
          ? "The code and original record are preserved. Saving adds a revision."
          : "New records start as drafts. Choose a permanent code."}
      </p>
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <label>
            {version ? "Version title" : "Certification name"}
            <input
              required
              name="title"
              maxLength={160}
              defaultValue={item?.title}
              placeholder={
                version ? "CISM 2026" : "Certified Information Security Manager"
              }
            />
          </label>
          <label>
            {version ? "Version code" : "Certification code"}
            <input
              name="code"
              required
              readOnly={!!item}
              defaultValue={item?.code}
              maxLength={80}
              pattern={
                version
                  ? "[a-zA-Z0-9][a-zA-Z0-9._:\\-]*"
                  : "[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*"
              }
              placeholder={version ? "v1" : "CISM"}
            />
          </label>
          {mode === "version" && (
            <>
              <label className="em-wide">
                Syllabus reference
                <input
                  required
                  name="reference"
                  maxLength={500}
                  placeholder="Exam outline title or URL"
                />
              </label>
              <label>
                Effective from (UTC)
                <input type="date" name="start" />
              </label>
              <label>
                Effective until (UTC)
                <input type="date" name="end" />
              </label>
              <small className="em-wide">
                Dates and syllabus references are fixed after creation. Add a
                new version when the syllabus changes.
              </small>
            </>
          )}
          {item && (
            <>
              {!version && (
                <label>
                  Certification provider
                  <input
                    name="provider"
                    maxLength={120}
                    placeholder="ISACA"
                    defaultValue={item.provider}
                  />
                </label>
              )}
              <label>
                Editorial stage
                <select name="stage" defaultValue={item.stage}>
                  {Object.entries(stages).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="em-wide">
                Description and learning objectives
                <textarea
                  rows={4}
                  name="description"
                  maxLength={2000}
                  defaultValue={item.description}
                />
              </label>
              <small className="em-wide">
                Ready and Archived only organise the editorial catalogue.
                Neither changes publication, sales or enrolment.
              </small>
            </>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="qb-nav">
          <button className="button-primary" disabled={busy}>
            {busy ? "Saving…" : item ? "Save revision" : "Create draft"}
          </button>
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}

export default function ExamManagement() {
  const [entries, setEntries] = useState<ExamRecord[]>([]);
  const [selected, select] = useState("");
  const [blueprint, showBlueprint] = useState<ExamRecord>();
  const [engine, showEngine] = useState<ExamRecord>();
  const [sales, showSales] = useState(false);
  const [mode, edit] = useState<FormMode>();
  const [query, search] = useState("");
  const [stage, filter] = useState("");
  const [loading, load] = useState(true);
  const [error, fail] = useState(false);
  const [message, notify] = useState("");
  const [tick, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    load(true);
    fail(false);
    getExamCatalogue(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setEntries(result.entries);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) load(false);
      });
    return () => controller.abort();
  }, [tick]);
  const exams = entries.filter((x) => !x.versionId);
  const versions = entries.filter((x) => x.versionId);
  const cert = exams.find((x) => x.certificationId === selected);
  const [kind, setKind] = useState("");
  const testExam = (x: (typeof exams)[number]) =>
    isFixture(x.code) || isFixture(x.title);
  const visible = exams
    .filter(
      (x) =>
        (!kind || (kind === "test") === testExam(x)) &&
        (!stage || stage === x.stage) &&
        [x.code, x.title, x.provider].some((t) =>
          t.toLowerCase().includes(query.trim().toLowerCase()),
        ),
    )
    .sort((a, b) => Number(testExam(a)) - Number(testExam(b)));
  const visibleIds = new Set(visible.map((x) => x.certificationId));
  const editions = versions.filter((x) => x.certificationId === selected);
  function open(form: FormMode) {
    notify("");
    edit(form);
  }
  if (loading) return <p role="status">Loading certifications…</p>;
  if (error)
    return (
      <p role="alert">
        Could not load exam profiles.{" "}
        <button onClick={() => refresh(tick + 1)}>Try again</button>
      </p>
    );
  if (sales && cert)
    return (
      <SalesPanel
        cert={cert}
        versions={editions}
        back={() => showSales(false)}
      />
    );
  if (engine && cert)
    return (
      <ExamSettings
        cert={cert}
        version={engine}
        back={() => showEngine(undefined)}
      />
    );
  if (blueprint && cert)
    return (
      <ExamBlueprint
        cert={cert}
        version={blueprint}
        back={() => {
          showBlueprint(undefined);
          notify("");
          refresh((n) => n + 1);
        }}
      />
    );
  if (mode)
    return (
      <ExamForm
        mode={mode}
        cert={cert}
        close={() => edit(undefined)}
        saved={(id, text) => {
          select(id);
          notify(text);
          edit(undefined);
          refresh(tick + 1);
        }}
      />
    );
  return (
    <div className="em">
      {message && <p role="status">{message}</p>}
      {cert ? (
        <>
          <div className="qb-nav">
            <button
              className="button-secondary"
              onClick={() => {
                select("");
                notify("");
              }}
            >
              ← All certifications
            </button>
            <Link className="button-secondary" to="/admin/question-editor">
              Question bank
            </Link>
          </div>
          <section className="od-box">
            <div className="od-line">
              <h2>{cert.title}</h2>
              <button
                className="button-secondary"
                onClick={() => showSales(true)}
              >
                Plans and availability
              </button>
              <button className="button-secondary" onClick={() => open(cert)}>
                Edit certification
              </button>
            </div>
            <p>
              {cert.code.toUpperCase()} · {cert.provider || "Provider not set"}{" "}
              · <span className="qb-state">Profile · {stages[cert.stage]}</span>
            </p>
            {cert.description && <p>{cert.description}</p>}
            <p className="od-note">
              Profile revision {cert.revision} · Updated {day(cert.updated)} ·{" "}
              {countLabel(cert.questions, "question")} · {cert.published}{" "}
              published
            </p>
          </section>
          <section className="od-box">
            <div className="od-line">
              <h2>Exam versions</h2>
              <button
                className="button-primary"
                onClick={() => open("version")}
              >
                Add version
              </button>
            </div>
            {!editions.length && (
              <p>
                Add the first exam version to define the syllabus for this
                certification.
              </p>
            )}
            {editions.map((v) => (
              <article key={v.versionId} className="em-entry">
                <div>
                  <strong>{v.title}</strong>{" "}
                  <span className="qb-state">Version · {stages[v.stage]}</span>
                  <p>
                    {v.code} · {v.reference}
                  </p>
                  <p>
                    {v.effectiveFrom === null && v.effectiveUntil === null
                      ? "Dates not set"
                      : (day(v.effectiveFrom) || "Open start") +
                        " – " +
                        (day(v.effectiveUntil) || "Open end")}
                  </p>
                  {v.description && <p>{v.description}</p>}
                  <small>
                    {countLabel(v.domains, "domain")} ·{" "}
                    {countLabel(v.questions, "question")} · {v.published}{" "}
                    published · Profile revision {v.revision}
                  </small>
                </div>
                <button
                  type="button"
                  className="button-primary"
                  aria-label={"Blueprint for " + v.title}
                  onClick={() => showBlueprint(v)}
                >
                  Blueprint
                </button>
                <button
                  type="button"
                  className="button-secondary"
                  aria-label={"Exam settings for " + v.title}
                  onClick={() => showEngine(v)}
                >
                  Exam settings
                </button>
                <button
                  className="button-secondary"
                  aria-label={"Edit version " + v.code}
                  onClick={() => open(v)}
                >
                  Edit version
                </button>
              </article>
            ))}
          </section>
        </>
      ) : (
        <>
          <div className="od-metrics">
            {[
              ["Certifications", visible.length, 12],
              [
                "Exam versions",
                versions.filter((v) => visibleIds.has(v.certificationId))
                  .length,
                2,
              ],
              [
                "Draft profiles",
                visible.filter((e) => e.stage === "draft").length,
                5,
              ],
              [
                "Published questions",
                visible.reduce((n, x) => n + x.published, 0),
                4,
              ],
            ].map(([label, value, i]) => (
              <div className="od-box qb-metric" key={label}>
                <span className="od-icon">
                  <Icon i={Number(i)} />
                </span>
                <span>
                  {label}
                  <strong>{value}</strong>
                </span>
              </div>
            ))}
          </div>
          <section className="od-box">
            <div className="od-line">
              <h2>Certifications</h2>
              <button className="button-primary" onClick={() => open("create")}>
                Add certification
              </button>
            </div>
            <p>
              Profile stage tracks editorial readiness. Published counts show
              questions in the question bank. Student access is managed
              separately.
            </p>
            <div className="qb-nav">
              <input
                type="search"
                aria-label="Search certifications"
                placeholder="Search by name, code or provider"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <select
                aria-label="Certification type"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="">All certification types</option>
                <option value="regular">Exclude test certifications</option>
                <option value="test">Test certifications only</option>
              </select>
              <select
                aria-label="Filter editorial stage"
                value={stage}
                onChange={(e) => filter(e.target.value)}
              >
                <option value="">All stages</option>
                {Object.entries(stages).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            {visible.map((x) => (
              <article key={x.certificationId} className="em-entry">
                <div>
                  <strong>{x.title}</strong>{" "}
                  <span className="qb-state">Profile · {stages[x.stage]}</span>{" "}
                  {testExam(x) && (
                    <span className="od-tag">Test certification</span>
                  )}
                  <p>
                    {x.code.toUpperCase()} · {x.provider || "Provider not set"}
                  </p>
                  <small>
                    {countLabel(
                      versions.filter(
                        (v) => v.certificationId === x.certificationId,
                      ).length,
                      "version",
                    )}{" "}
                    · {countLabel(x.domains, "domain")} ·{" "}
                    {countLabel(x.questions, "question")} · {x.published}{" "}
                    published
                  </small>
                </div>
                <button
                  className="button-secondary"
                  aria-label={"Manage " + x.code}
                  onClick={() => {
                    select(x.certificationId);
                    notify("");
                  }}
                >
                  Manage
                </button>
              </article>
            ))}
            {!visible.length && (
              <p>
                {exams.length
                  ? "No matches. Clear the search or change the filters."
                  : "Add your first certification to get started."}
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
