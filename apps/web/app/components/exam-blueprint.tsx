import { useState, useEffect, type FormEvent } from "react";
import { Link } from "react-router";
import {
  blueprintApi,
  ProtectedApiError,
  type BlueprintData,
  type BlueprintItem,
  type ExamRecord,
} from "../lib/admin-question-editor-api";

type Editing = { parent: BlueprintItem | null; item?: BlueprintItem };

// Largest remainder keeps the sum equal to the target even with fractional quotas.
export function allocateQuestions(points: number[], target: number) {
  const counts = points.map((p) => Math.floor((p * target) / 10000));
  const remaining = target - counts.reduce((a, b) => a + b, 0);
  const order = points
    .map((p, i) => ({ i, remainder: (p * target) % 10000 }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { i } of order.slice(0, remaining)) counts[i] = counts[i]! + 1;
  return counts;
}

export default function ExamBlueprint({
  cert,
  version,
  back,
}: {
  cert: ExamRecord;
  version: ExamRecord;
  back: () => void;
}) {
  const api = blueprintApi(cert.certificationId, version.versionId!);
  const [data, setData] = useState<BlueprintData>();
  const [error, fail] = useState("");
  const [message, notice] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Editing>();
  const [target, setTarget] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [reload, refresh] = useState(0);
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    fail("");
    api
      .read(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setValues(
          Object.fromEntries(
            result.weights.map((w) => [w.domainId, String(w.points / 100)]),
          ),
        );
        setTarget(result.target === null ? "" : String(result.target));
        setDirty(false);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          fail("Could not load the blueprint. Refresh to try again.");
      });
    return () => controller.abort();
  }, [reload, version.versionId, cert.certificationId]);
  const domains = data?.items.filter((x) => !x.parentId) ?? [];
  const points = domains.map((d) => {
    const raw = values[d.itemId] ?? "";
    return /^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : 0;
  });
  const total = points.reduce((a, b) => a + b, 0);
  const valid =
    total === 10000 &&
    points.every((x) => x > 0) &&
    Number.isInteger(Number(target)) &&
    Number(target) >= 1 &&
    Number(target) <= 100000;
  const counts = valid ? allocateQuestions(points, Number(target)) : [];
  const shortfall = domains.reduce(
    (n, d, i) => n + Math.max(0, (counts[i] ?? 0) - d.published),
    0,
  );
  function bank(domain?: BlueprintItem, topic?: BlueprintItem) {
    const params = new URLSearchParams({
      certificationId: cert.certificationId,
      examVersionId: version.versionId!,
    });
    if (domain) params.set("domainId", domain.itemId);
    if (topic) params.set("topicId", topic.itemId);
    return (
      <Link
        onClick={(e) => {
          if (dirty && !window.confirm("Leave without saving the weights?"))
            e.preventDefault();
        }}
        to={"/admin/question-editor?" + params}
        aria-label={"Questions for " + (topic ?? domain ?? version).title}
      >
        Question bank
      </Link>
    );
  }
  function begin(mode: Editing) {
    if (
      dirty &&
      !window.confirm(
        "Changing the syllabus will discard unsaved weights. Continue?",
      )
    )
      return;
    setEdit(mode);
    fail("");
    notice("");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !data) return;
    const fields = new window.FormData(e.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "").trim();
    setBusy(true);
    fail("");
    notice("");
    try {
      if (edit) {
        const details = {
          title: read("title"),
          meaning: read("meaning"),
          order: Number(read("position")),
        };
        if (edit.item)
          await api.save({
            ...details,
            kind: edit.parent ? "topic" : "domain",
            itemId: edit.item.itemId,
            revision: edit.item.revision,
          });
        else if (edit.parent)
          await api.topic(edit.parent.itemId, {
            ...details,
            topicKey: read("code"),
          });
        else await api.domain({ ...details, domainKey: read("code") });
        notice(
          edit.item
            ? "Changes saved."
            : edit.parent
              ? "Topic added."
              : "Domain added. Check all weights before saving the blueprint.",
        );
        setEdit(undefined);
      } else {
        if (!valid) return;
        await api.save({
          kind: "plan",
          revision: data.revision,
          target: Number(target),
          weights: domains.map((d, i) => ({
            domainId: d.itemId,
            points: points[i]!,
          })),
        });
        notice("Blueprint saved. Test delivery is unchanged.");
      }
      refresh((n) => n + 1);
    } catch (cause) {
      const status = cause instanceof ProtectedApiError ? cause.status : 0;
      fail(
        status === 409
          ? "The code is already in use or this version has changed. Refresh and check before retrying."
          : status === 400
            ? "Check the code, text and numeric values."
            : "Save could not be confirmed. Refresh before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  const label = edit?.parent ? "topic" : "domain";
  if (!data)
    return error ? (
      <p role="alert">
        {error} <button onClick={() => refresh((x) => x + 1)}>Retry</button>
      </p>
    ) : (
      <p role="status">Loading blueprint…</p>
    );
  return (
    <div className="em bp">
      <div className="qb-nav">
        <button
          type="button"
          className="button-secondary"
          disabled={busy}
          onClick={() => {
            if (
              !(dirty || edit) ||
              window.confirm("Leave without saving your changes?")
            )
              back();
          }}
        >
          ← Exam versions
        </button>
        <strong>
          {cert.title} · {version.title}
        </strong>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {edit ? (
        <section className="od-box em-form">
          <h2>
            {edit.item ? "Edit" : "Add"} {label}
          </h2>
          {edit.parent && <p>{edit.parent.title}</p>}
          <form onSubmit={submit}>
            <fieldset disabled={busy}>
              <label>
                Title
                <input
                  name="title"
                  required
                  maxLength={160}
                  defaultValue={edit.item?.title}
                />
              </label>
              <label>
                Permanent code
                <input
                  required
                  name="code"
                  maxLength={80}
                  readOnly={!!edit.item}
                  pattern="[A-Za-z0-9][A-Za-z0-9._:\-]*"
                  defaultValue={edit.item?.code}
                />
              </label>
              <label className="em-wide">
                Description
                <textarea
                  required
                  name="meaning"
                  maxLength={2000}
                  rows={4}
                  defaultValue={edit.item?.meaning}
                />
              </label>
              <label>
                Display order
                <input
                  type="number"
                  name="position"
                  required
                  min={0}
                  defaultValue={
                    edit.item?.order ??
                    data.items
                      .filter(
                        (x) => x.parentId === (edit.parent?.itemId ?? null),
                      )
                      .reduce((n, x) => Math.max(n, x.order), 0) + 1
                  }
                />
              </label>
            </fieldset>
            <div className="qb-nav">
              <button className="button-primary" disabled={busy}>
                Save {label}
              </button>
              <button
                type="button"
                className="button-secondary"
                disabled={busy}
                onClick={() => {
                  setEdit(undefined);
                  fail("");
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      ) : (
        <>
          <section className="od-box">
            <div className="od-line">
              <h2>Exam blueprint</h2>
              <button
                className="button-primary"
                disabled={busy}
                onClick={() => begin({ parent: null })}
              >
                Add domain
              </button>
            </div>
            <p>
              Set a published question target for this version. Weights guide
              content planning only. Each domain needs a positive weight, with
              up to two decimal places.
            </p>
            {bank()}
            {!domains.length ? (
              <p>Add your first domain, then add its topics.</p>
            ) : (
              <form onSubmit={submit}>
                <div className="bp-plan">
                  <label>
                    Question target
                    <input
                      type="number"
                      required
                      min={1}
                      max={100000}
                      value={target}
                      placeholder="Enter target"
                      onChange={(e) => {
                        setTarget(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </label>
                  <div role="status">
                    <strong>{Number((total / 100).toFixed(2))}% of 100%</strong>
                    <div>
                      {valid
                        ? shortfall +
                          " additional questions needed across domains"
                        : total === 10000 && points.every((n) => n > 0)
                          ? "Enter a whole target from 1 to 100,000."
                          : "Complete all weights to total 100%."}
                    </div>
                  </div>
                  <button
                    className="button-primary"
                    disabled={busy || !valid || !dirty}
                  >
                    Save blueprint
                  </button>
                </div>
                <small>
                  {dirty
                    ? "Unsaved preview"
                    : data.revision
                      ? "Revision " + data.revision
                      : "No saved blueprint"}{" "}
                  · Gaps use published questions only. Surplus in one domain
                  cannot fill a gap in another.
                </small>
                {domains.map((domain, i) => {
                  const topics = data.items.filter(
                    (x) => x.parentId === domain.itemId,
                  );
                  const goal = counts[i];
                  const gap =
                    goal === undefined
                      ? null
                      : Math.max(0, goal - domain.published);
                  return (
                    <article className="bp-domain" key={domain.itemId}>
                      <div className="bp-row">
                        <div>
                          <h3>{domain.title}</h3>
                          <small>
                            {domain.code} · {topics.length} topics ·{" "}
                            {domain.questions} questions
                          </small>
                        </div>
                        <label>
                          Weight (%)
                          <input
                            type="number"
                            aria-label={domain.title + " weight (%)"}
                            min="0.01"
                            step="0.01"
                            max="100"
                            required
                            value={values[domain.itemId] ?? ""}
                            onChange={(e) => {
                              setValues({
                                ...values,
                                [domain.itemId]: e.target.value,
                              });
                              setDirty(true);
                            }}
                          />
                        </label>
                        <div>
                          <strong>
                            {domain.published}
                            {goal === undefined ? "" : " / " + goal} published
                          </strong>
                          <div>
                            {gap === null
                              ? "Target pending"
                              : gap
                                ? gap + " needed"
                                : goal === 0
                                  ? "Zero allocated"
                                  : "Target met"}
                          </div>
                        </div>
                        <div>
                          <small>Easy · Medium · Hard</small>
                          <div>
                            {domain.easy} · {domain.medium} · {domain.hard}
                          </div>
                        </div>
                      </div>
                      {goal !== undefined && goal > 0 && (
                        <progress
                          aria-label={domain.title + " coverage"}
                          max={goal}
                          value={Math.min(goal, domain.published)}
                        />
                      )}
                      <div className="qb-nav">
                        {bank(domain)}
                        <button
                          type="button"
                          className="button-secondary"
                          disabled={busy}
                          onClick={() => begin({ parent: null, item: domain })}
                        >
                          Edit domain
                        </button>
                        <button
                          type="button"
                          className="button-secondary"
                          disabled={busy}
                          onClick={() => begin({ parent: domain })}
                        >
                          Add topic
                        </button>
                      </div>
                      <details>
                        <summary>
                          Topics and description ({topics.length})
                        </summary>
                        <p>{domain.meaning}</p>
                        {topics.length === 0 && (
                          <p>
                            No topics yet. Add one before assigning questions.
                          </p>
                        )}
                        {topics.map((topic) => (
                          <div className="em-entry" key={topic.itemId}>
                            <div>
                              <strong>{topic.title}</strong>
                              <p>{topic.meaning}</p>
                              <small>
                                {topic.code} · {topic.questions} questions ·{" "}
                                {topic.published} published
                              </small>
                            </div>
                            {bank(domain, topic)}
                            <button
                              type="button"
                              className="button-secondary"
                              disabled={busy}
                              onClick={() =>
                                begin({ parent: domain, item: topic })
                              }
                            >
                              Edit topic
                            </button>
                          </div>
                        ))}
                      </details>
                    </article>
                  );
                })}
              </form>
            )}
          </section>
        </>
      )}
    </div>
  );
}
