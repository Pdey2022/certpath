import { certificationGroups } from "../components/certification-groups";
import { useLocation } from "react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  getBank,
  type BankPage,
  type BankRow,
} from "../lib/admin-question-editor-api";
import { Icon } from "../routes/operations-overview";

type Group = BankPage["groups"][number];
const filters = [
  ["certificationId", "certification", "Certification"],
  ["examVersionId", "version", "Exam version"],
  ["domainId", "domain", "Domain"],
  ["topicId", "topic", "Topic"],
  ["difficulty", "difficulty", "Difficulty"],
  ["workflowState", "workflowState", "Status"],
] as const;
const labels: Record<string, string> = {
  submitted: "In review",
  draft: "Draft",
  approved: "Approved",
  published: "Published",
  rejected: "Rejected",
  retired: "Retired",
  superseded: "Superseded",
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};
const views = [
  "Question bank",
  "Review queue",
  "Import / export",
  "Content analytics",
  "Create question",
] as const;
type View = (typeof views)[number];

function Coverage({ groups, coverage }: Pick<BankPage, "groups" | "coverage">) {
  const versions = new Map<string, typeof coverage>();
  for (const row of coverage) {
    const existing = versions.get(row.examVersionId);
    if (existing) existing.push(row);
    else versions.set(row.examVersionId, [row]);
  }
  const domains = new Map<
    string,
    { group: Group; easy: number; medium: number; hard: number }
  >();
  for (const group of groups) {
    const item = domains.get(group.domainId) ?? {
      group,
      easy: 0,
      medium: 0,
      hard: 0,
    };
    item[group.difficulty] += group.count;
    domains.set(group.domainId, item);
  }
  return (
    <section className="od-box">
      <h2>Published coverage</h2>
      <p>All authorised exam versions, independent of search filters. Counts follow the published revision, even when a newer edit exists. A seal confirms revision integrity. Subject accuracy still needs review.</p>
      {!versions.size && <p>No domains are configured for your available exams.</p>}
      {Array.from(versions, ([id, rows]) => {
        const first = rows[0]!;
        const total = rows.reduce((n, r) => n + r.published, 0);
        const missing = rows.filter(r => !r.published).length;
        const unsealed = rows.reduce((n, r) => n + r.unsealed, 0);
        return <details key={id}>
          <summary>{first.certification} · {first.version} · {total} published · {missing} {missing === 1 ? "gap" : "gaps"}</summary>
          {unsealed > 0 && <p role="alert">Hold release. {unsealed} published revisions have no matching seal.</p>}
          <p>Gaps include empty topics and domains without topics. Newer edits can belong to a different version.</p>
          <div className="qb-scroll">
            <table>
              <caption>Published questions by domain and topic</caption>
              <thead><tr>{["Domain", "Topic", "Published", "Easy", "Medium", "Hard", "Newer edits", "Missing seals"].map(name =>
                <th key={name} scope="col">{name}</th>)}</tr></thead>
              <tbody>{rows.map(r => <tr key={r.domainId + "/" + r.topicId}>
                <th scope="row">{r.domain}</th><td>{r.topic ?? "No topic configured"}</td>
                <td>{r.published || <mark>0</mark>}</td>
                <td>{r.easy}</td><td>{r.medium}</td><td>{r.hard}</td>
                <td>{r.newer}</td><td>{r.unsealed}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>;
      })}
      <h2>Difficulty by domain</h2>
      <p>
        Latest revisions across all statuses. A zero highlights a gap. Domains
        without any questions are excluded.
      </p>
      <div className="qb-scroll">
        <table>
          <thead>
            <tr>
              <th>Exam and domain</th>
              <th>Easy</th>
              <th>Medium</th>
              <th>Hard</th>
            </tr>
          </thead>
          <tbody>
            {Array.from(domains.values(), ({ group, easy, medium, hard }) => (
              <tr key={group.domainId}>
                <th scope="row">
                  {group.certification} · {group.version} · {group.domain}
                </th>
                {[easy, medium, hard].map((n, i) => (
                  <td key={i}>{n || <mark>0</mark>}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function QuestionBank({
  editor,
}: {
  editor: (
    row: BankRow | undefined,
    csv: boolean,
    scope: Record<string, string>,
    onDirty: (value: boolean) => void,
  ) => ReactNode;
}) {
  const [view, setView] = useState<View>("Question bank");
  const [csvDirty, setCsvDirty] = useState(false);
  const [row, open] = useState<BankRow>();
  const location = useLocation();
  const [filtersSet, setFilters] = useState<Record<string, string>>(() => {
    const params = new URLSearchParams(location.search);
    const scope: Record<string, string> = {};
    for (const [key] of filters.slice(0, 4)) {
      const value = params.get(key);
      if (!value || !/^[a-zA-Z0-9:_-]{1,128}$/.test(value)) break;
      scope[key] = value;
    }
    return scope;
  });
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [cursor, page] = useState("");
  const [data, show] = useState<BankPage>();
  const [busy, setBusy] = useState(true);
  const [error, fail] = useState(false);
  const [retry, reload] = useState(0);
  const queue = view === "Review queue";
  const editing =
    !!row || view === "Create question" || view === "Import / export";
  useEffect(() => {
    if (editing) return;
    const controller = new AbortController();
    const params = new URLSearchParams(filtersSet);
    if (queue) params.set("workflowState", "submitted");
    if (search) params.set("search", search);
    if (cursor) params.set("cursor", cursor);
    setBusy(true);
    fail(false);
    getBank(params, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted)
          show((previous) =>
            cursor && previous
              ? {
                  ...result,
                  groups: previous.groups,
                  coverage: previous.coverage,
                  items: [...previous.items, ...result.items],
                }
              : result,
          );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          fail(true);
          show(undefined);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [editing, filtersSet, queue, search, cursor, retry]);
  function back() {
    if (!window.confirm("Return to the list? Unsaved changes will be lost."))
      return;
    open(undefined);
    page("");
  }
  function navigate(target: View) {
    if (view === "Import / export" && target === view) return;
    if (
      editing &&
      (view !== "Import / export" || csvDirty) &&
      !window.confirm(
        "Leave this workspace? Unsaved changes and import previews will be lost.",
      )
    )
      return;
    setCsvDirty(false);
    open(undefined);
    setView(target);
    page("");
    if (target === view && !editing) setFilters({});
    else if (target === "Review queue")
      setFilters(({ workflowState, ...rest }) => rest);
    setDraft("");
    setSearch("");
  }
  const groups = data?.groups ?? [];
  const next = row && data?.items[data.items.indexOf(row) + 1];
  return (
    <div className="qb">
      <div className="qb-nav" role="group" aria-label="Question tools">
        {views.filter(v=>import.meta.env?.VITE_CERTPATH_STAFF_BETA!=="true" || v!=="Import / export").map((v) => (
          <button
            key={v}
            className={v === view ? "button-primary" : "button-secondary"}
            aria-pressed={v === view && !row}
            onClick={() => navigate(v)}
          >
            {v}
          </button>
        ))}
      </div>
      {editing ? (
        <>
          {row && (
            <div className="od-line">
              <button className="button-secondary" onClick={back}>
                ← Back to {view.toLowerCase()}
              </button>
              {queue && !next && data?.nextCursor && (
                <button className="button-secondary" onClick={back}>
                  Refresh pending list
                </button>
              )}
              {queue && next && (
                <button
                  className="button-primary"
                  onClick={() => {
                    if (
                      window.confirm(
                        "Open the next question? Unsaved review notes will be lost.",
                      )
                    )
                      open(next);
                  }}
                >
                  Next pending →
                </button>
              )}
            </div>
          )}
          <div key={row?.id ?? view}>
            {editor(row, view === "Import / export", filtersSet, setCsvDirty)}
          </div>
        </>
      ) : (
        <>
          {error ? (
            <p role="alert">
              Could not load the bank.{" "}
              <button
                onClick={() => {
                  page("");
                  reload(retry + 1);
                }}
              >
                Try again
              </button>
            </p>
          ) : (
            data && (
              <div className="od-metrics" aria-label="All authorised exams">
                {["", "draft", "submitted", "published"].map((state, i) => (
                  <div className="od-box qb-metric" key={state}>
                    <span className="od-icon">
                      <Icon i={[5, 2, 7, 4][i]!} />
                    </span>
                    <span>
                      {
                        ["Total questions", "Drafts", "In review", "Published"][
                          i
                        ]
                      }
                      <strong>
                        {groups
                          .reduce(
                            (n, g) =>
                              n +
                              (!state || state === g.workflowState
                                ? g.count
                                : 0),
                            0,
                          )
                          .toLocaleString("en-GB")}
                      </strong>
                    </span>
                  </div>
                ))}
              </div>
            )
          )}
          {Object.keys(filtersSet).length > 0 && (
            <p className="od-note">
              Summary totals cover all authorised exams. Filters apply to
              question results.
            </p>
          )}
          {view === "Content analytics" ? (
            data && <Coverage groups={groups} coverage={data.coverage} />
          ) : (
            <section className="od-box">
              <h2>{queue ? "Awaiting review" : "Find a question"}</h2>
              <form
                className="qb-nav"
                onSubmit={(e) => {
                  e.preventDefault();
                  page("");
                  setSearch(draft.trim());
                }}
              >
                <input
                  type="search"
                  aria-label="Search by ID, key or question text"
                  placeholder="Search by ID, key or question text"
                  maxLength={100}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <button className="button-primary">Search</button>
                <button
                  type="button"
                  className="button-secondary"
                  onClick={() => navigate(view)}
                >
                  Clear
                </button>
              </form>
              <div className="qb-filters">
                {filters.map(([key, title, label], index) => {
                  if (queue && key === "workflowState") return null;
                  const options = new Map(
                    groups
                      .filter((g) =>
                        filters
                          .slice(0, Math.min(index, 4))
                          .every(
                            ([k]) => !filtersSet[k] || filtersSet[k] === g[k],
                          ),
                      )
                      .map((g) => [g[key], g[title]]),
                  );
                  const selected = filtersSet[key];
                  if (selected && !options.has(selected))
                    options.set(
                      selected,
                      "Selected " + label.toLowerCase() + " (empty)",
                    );
                  return (
                    <label key={key}>
                      {label}
                      <select
                        value={filtersSet[key] ?? ""}
                        onChange={(e) => {
                          const updated = { ...filtersSet };
                          if (index < 4)
                            for (const [k] of filters.slice(index + 1, 4))
                              delete updated[k];
                          if (e.target.value) updated[key] = e.target.value;
                          else delete updated[key];
                          page("");
                          setFilters(updated);
                        }}
                      >
                        <option value="">All</option>
                        {certificationGroups(
                          Array.from(options),
                          (x) => x[1],
                          ([id, name]) => (
                            <option key={id} value={id}>
                              {index >= 4 ? (labels[name] ?? name) : name}
                            </option>
                          ),
                          false,
                          index === 0,
                        )}
                      </select>
                    </label>
                  );
                })}
              </div>
              {data && !busy && (
                <>
                  <p role="status">
                    {data.items.length
                      ? `${data.items.length} shown${data.nextCursor ? " · More available" : ""}`
                      : queue
                        ? "No matching questions awaiting review."
                        : "No matching questions. Try clearing the filters."}
                  </p>
                  {!!data.items.length && (
                    <div className="qb-scroll qb-results">
                      <table>
                        <thead>
                          <tr>
                            {[
                              "Question",
                              "Exam",
                              "Domain",
                              "Difficulty",
                              "Status",
                              "Action",
                            ].map((h) => (
                              <th key={h}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {data.items.map((item) => (
                            <tr key={item.id}>
                              <td>
                                <strong>{item.questionKey}</strong>
                                <br />
                                {item.stem}
                              </td>
                              <td data-label="Exam">
                                {item.certification}
                                <br />
                                {item.version}
                              </td>
                              <td data-label="Domain">{item.domain}</td>
                              <td data-label="Difficulty">
                                {labels[item.difficulty]}
                              </td>
                              <td data-label="Status">
                                <span className="qb-state">
                                  {labels[item.workflowState] ??
                                    item.workflowState}
                                </span>
                              </td>
                              <td>
                                <button
                                  className="button-secondary"
                                  aria-label={"Open " + item.questionKey}
                                  onClick={() => open(item)}
                                >
                                  {queue ? "Review" : "Open"}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {data.nextCursor && (
                    <button
                      className="button-secondary"
                      onClick={() => page(data.nextCursor!)}
                    >
                      Load more questions
                    </button>
                  )}
                </>
              )}
            </section>
          )}
          {busy && <p role="status">Loading question bank…</p>}
        </>
      )}
    </div>
  );
}
