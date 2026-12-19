import { useEffect, useState } from "react";
import {
  toolPageSchema,
  type ToolPage,
  type StudentFilters,
} from "@certpath/contracts";
import { Icon } from "../routes/operations-overview";

type Query = { search: string; students: StudentFilters; page: number };
const initial: Query = { search: "", students: {}, page: 1 };
const day = 86400000;
const metrics: [
  keyof NonNullable<ToolPage["studentTotals"]>,
  string,
  number,
  StudentFilters,
][] = [
  ["total", "All students", 1, {}],
  ["active", "Active plans", 2, { access: "active", paidOnly: true }],
  [
    "expiring",
    "Ends within 30 days",
    4,
    { access: "expiring", paidOnly: true },
  ],
  ["expired", "Expired plans", 7, { access: "expired", paidOnly: true }],
  ["attention", "Needs attention", 14, { review: "attention" }],
];
const dates = [
  ["joinedFrom", "Joined from"],
  ["joinedUntil", "Joined through"],
  ["expiresFrom", "Expiry from"],
  ["expiresUntil", "Expiry through"],
] as const;
const options = {
  account: ["Account", "active", "disabled"],
  access: [
    "Access",
    "active",
    "expiring",
    "expired",
    "scheduled",
    "cancelled",
    "none",
  ],
  plan: ["Plan", "standard", "pro", "trial"],
  payment: [
    "Latest order",
    "paid",
    "pending",
    "failed",
    "expired",
    "refunded",
    "needs_support",
  ],
  activity: ["Last activity", "recent", "inactive", "never"],
  review: ["Review", "attention", "duplicate"],
  sort: ["Sort by", "newest", "oldest", "activity", "expiry"],
} as const;
const labels: Record<string, string> = {
  disabled: "Deactivated",
  none: "No plan",
  recent: "Last 30 days",
  inactive: "Over 30 days ago",
  never: "No activity",
  attention: "Needs attention",
  duplicate: "Possible email alias",
  expiring: "Ends within 30 days",
  newest: "Newest first",
  oldest: "Oldest first",
  activity: "Recently active",
  expiry: "Next expiry",
  needs_support: "Needs support",
};
const label = (s: string) =>
  labels[s] ?? s.charAt(0).toUpperCase() + s.slice(1);
const date = (at: number | null) =>
  at === null
    ? "—"
    : new Date(at).toLocaleDateString("en-GB", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        year: "numeric",
      });
export default function StudentDirectory({
  request,
  open,
  busy,
  hidden,
}: {
  request: (path: string, body?: object) => Promise<unknown>;
  open: (field: string, value: string) => void;
  busy: boolean;
  hidden: boolean;
}) {
  const [query, setQuery] = useState<Query>(initial);
  const [draft, setDraft] = useState<StudentFilters>({});
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState("userId");
  const [data, setData] = useState<ToolPage>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [validation, setValidation] = useState("");
  useEffect(() => {
    if (hidden) return;
    let current = true;
    setLoading(true);
    setError("");
    request("/commerce/tools", { view: "Directory", ...query })
      .then((raw) => {
        if (!current) return;
        const result = toolPageSchema.parse(raw);
        if (!result.studentTotals || result.rows.some((row) => !row.student))
          throw Error();
        setData(result);
      })
      .catch(() => {
        if (current) {
          setData(undefined);
          setError(
            "Unable to load students. Retry or refresh your staff session.",
          );
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [query, request, hidden]);
  const totals = data?.studentTotals;
  const exact = kind !== "userId";
  function reset(students: StudentFilters = {}) {
    setKind("userId");
    setTerm("");
    setDraft(students);
    setValidation("");
    setQuery({ ...initial, students });
  }
  function change(
    key: keyof StudentFilters,
    value: string | number | undefined,
  ) {
    setDraft((old) => ({
      ...old,
      [key]: value === "" ? undefined : value,
      ...(key === "access" || key === "plan" ? { paidOnly: undefined } : {}),
    }));
    setValidation("");
  }
  const disabled = busy || loading;
  return (
    <div className="sd students" hidden={hidden}>
      <div className="od-metrics">
        {metrics.map(([key, title, icon, filter]) => (
          <button
            type="button"
            key={key}
            className="od-box sd-metric"
            disabled={disabled}
            aria-pressed={
              !query.search &&
              JSON.stringify(query.students) === JSON.stringify(filter)
            }
            onClick={() => reset(filter)}
          >
            <span className="od-icon">
              <Icon i={icon} />
            </span>
            <span>
              {title}
              <strong>{totals?.[key] ?? "—"}</strong>
            </span>
          </button>
        ))}
      </div>
      <section className="od-box ot-panel">
        <div className="od-line">
          <h2>Student directory</h2>
          <small>Views are audited · Dates in UTC</small>
        </div>
        <p className="od-note">
          Cards count distinct students across all exams. Plan counts exclude
          trials and can overlap. Needs attention covers possible email aliases (matching addresses after removing +tags) and
          orders marked for support.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (exact) {
              if (term.trim()) {
                open(kind, term.trim());
                setTerm("");
              }
              return;
            }
            if (
              (draft.joinedFrom ?? 0) >= (draft.joinedUntil ?? Infinity) ||
              (draft.expiresFrom ?? 0) >= (draft.expiresUntil ?? Infinity)
            ) {
              setValidation("The end date must be on or after the start date.");
              return;
            }
            setQuery({ page: 1, students: draft, search: term.trim() });
          }}
        >
          <div className="stu-search">
            <label>
              Search by
              <select
                value={kind}
                onChange={(e) => {
                  setTerm(e.target.value === "userId" ? query.search : "");
                  setKind(e.target.value);
                  setValidation("");
                }}
              >
                <option value="userId">Student ID</option>
                <option value="email">Email</option>
                <option value="checkoutId">Order ID</option>
              </select>
            </label>
            <label>
              {exact ? "Exact value" : "Student ID or part of ID"}
              <input
                type={kind === "email" ? "email" : "search"}
                value={term}
                required={exact}
                maxLength={kind === "email" ? 254 : 128}
                autoComplete="off"
                onChange={(e) => setTerm(e.target.value)}
                placeholder={
                  exact
                    ? "Enter the complete value"
                    : "Leave blank to show all students"
                }
              />
            </label>
            <button
              className="button-primary"
              disabled={disabled || (exact && !term.trim())}
            >
              {exact ? "Find student" : "Search"}
            </button>
            <button
              type="button"
              className="button-secondary"
              disabled={disabled}
              onClick={() => reset()}
            >
              Clear
            </button>
          </div>
          {exact ? (
            <p className="od-note">
              Exact lookup opens the matching record across all students,
              regardless of directory filters.
            </p>
          ) : (
            <>
              <div className="stu-filters">
                <label>
                  Exam
                  <select
                    value={draft.exam ?? ""}
                    onChange={(e) => change("exam", e.target.value)}
                  >
                    <option value="">All exams</option>
                    {data?.exams.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
                {Object.entries(options).map(([key, [title, ...values]]) => {
                  const k = key as keyof StudentFilters;
                  return (
                    <label key={key}>
                      {title}
                      <select
                        value={String(
                          draft[k] ?? (key === "sort" ? "newest" : ""),
                        )}
                        onChange={(e) => change(k, e.target.value)}
                      >
                        {key !== "sort" && <option value="">All</option>}
                        {values.map((v) => (
                          <option key={v} value={v}>
                            {label(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
              <details>
                <summary>
                  Registration and expiry dates
                  {dates.some(([k]) => draft[k] !== undefined)
                    ? " · Selected"
                    : ""}
                </summary>
                <div className="stu-filters">
                  {dates.map(([k, title]) => {
                    const n = draft[k],
                      extra = k.endsWith("Until") ? day : 0;
                    return (
                      <label key={k}>
                        {title}
                        <input
                          type="date"
                          min="1970-01-01"
                          max="9999-12-31"
                          value={
                            n === undefined
                              ? ""
                              : new Date(n - extra).toISOString().slice(0, 10)
                          }
                          onChange={(e) =>
                            change(
                              k,
                              e.target.value
                                ? e.target.valueAsNumber + extra
                                : undefined,
                            )
                          }
                        />
                      </label>
                    );
                  })}
                </div>
              </details>
              {draft.paidOnly && (
                <small>
                  Standard and Pro only. Select a plan to change this filter.
                </small>
              )}
              <div className="button-row">
                <button className="button-secondary" disabled={disabled}>
                  Apply filters
                </button>
              </div>
            </>
          )}
        </form>
        {validation && <p role="alert">{validation}</p>}
        {error && (
          <p role="alert">
            {error}{" "}
            <button
              className="button-secondary"
              onClick={() => setQuery({ ...query })}
            >
              Retry
            </button>
          </p>
        )}
        {!exact &&
          (term.trim() !== query.search ||
            JSON.stringify(draft) !== JSON.stringify(query.students)) && (
            <p className="od-note">Apply your changes to update the results.</p>
          )}
        {loading ? (
          <p role="status">Loading students…</p>
        ) : (
          !exact &&
          totals &&
          data && (
            <>
              <p role="status">
                {totals.matched} of {totals.total} students · Page {query.page}{" "}
                of {Math.max(1, Math.ceil(totals.matched / 20))}
              </p>
              {!data.rows.length && (
                <p>
                  No matching students. Clear filters or try a different ID.
                </p>
              )}
              {data.rows.map((row) => {
                const s = row.student!;
                return (
                  <article className="ot-record stu-row" key={row.id}>
                    <div>
                      <strong>{row.title}</strong>
                      <small>{row.id}</small>
                      <small>Joined {date(row.at)}</small>
                    </div>
                    <div>
                      <small>Account</small>
                      <span className={"od-tag sd-" + row.status}>
                        {label(row.status)}
                      </span>
                      <small>
                        Last activity ·{" "}
                        {s.activity === null ? "Never" : date(s.activity)}
                      </small>
                    </div>
                    <div>
                      <small>Exam access</small>
                      {!s.memberships.length
                        ? "No plan"
                        : s.memberships.map((m, i) => (
                            <div key={i}>
                              <strong>
                                {m.exam} · {label(m.plan)}
                              </strong>
                              <small>
                                {label(m.state)}
                                {m.end !== null
                                  ? " · " +
                                    (m.state === "expired"
                                      ? "Ended "
                                      : "Ends ") +
                                    date(m.end)
                                  : ""}
                              </small>
                            </div>
                          ))}
                    </div>
                    <div>
                      <small>Latest order</small>
                      {s.lastPayment ? label(s.lastPayment) : "No orders"}
                      {s.duplicate && <small>Possible email alias · Review</small>}
                      {s.attention && (
                        <span className="od-tag sd-inactive">
                          Needs attention
                        </span>
                      )}
                    </div>
                    <button
                      className="button-secondary"
                      disabled={busy}
                      onClick={() => open("userId", row.id)}
                      aria-label={"Open student " + row.id}
                    >
                      Open student
                    </button>
                  </article>
                );
              })}
              {(query.page > 1 || data.more) && (
                <div className="button-row">
                  <button
                    disabled={busy || query.page === 1}
                    className="button-secondary"
                    onClick={() => setQuery({ ...query, page: query.page - 1 })}
                  >
                    Previous
                  </button>
                  <button
                    disabled={busy || !data.more}
                    className="button-secondary"
                    onClick={() => setQuery({ ...query, page: query.page + 1 })}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )
        )}
      </section>
    </div>
  );
}
