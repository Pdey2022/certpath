import { useEffect, useRef, useState } from "react";
import {
  toolPageSchema,
  type ToolPage,
  type StaffFilters,
} from "@certpath/contracts";
import { Icon } from "../routes/operations-overview";
type Requester = (path: string, body?: object) => Promise<unknown>;
type Row = ToolPage["rows"][number];
type Query = { search: string; staff: StaffFilters; page: number };
const initial: Query = { search: "", staff: {}, page: 1 };
const roles = { manager: "Manager", global_admin: "Global Admin" };
const states = {
  active: "Active",
  inactive: "Inactive role",
  disabled: "Disabled",
};
const factors = {
  enrolled: "Enrolled",
  pending: "Pending",
  none: "Not enrolled",
};
const date = (t: number | null) =>
  t === null
    ? "No session recorded"
    : new Date(t).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC";
const short = (id: string) =>
  id.length > 12 ? id.slice(0, 8) + "…" + id.slice(-4) : id;
function access(row: Row, exams: ToolPage["exams"]) {
  if (row.staff?.state !== "active") return "No active access";
  if (row.staff.role === "global_admin") return "All certifications";
  return (
    exams
      .filter((e) => row.assigned?.includes(e.id))
      .map((e) => e.name)
      .join(", ") || "No exams assigned"
  );
}
const metrics = [
  ["total", "Total staff", 1, {}],
  [
    "admins",
    "Active Global Admins",
    11,
    { role: "global_admin", state: "active" },
  ],
  ["managers", "Active Managers", 16, { role: "manager", state: "active" }],
  ["inactive", "Inactive or disabled", 8, { state: "unavailable" }],
] as const;
export default function StaffDirectory({ request }: { request: Requester }) {
  const [query, apply] = useState<Query>(initial);
  const [draft, edit] = useState<Query>(initial);
  const [member, select] = useState("");
  const [page, set] = useState<ToolPage>();
  const [error, fail] = useState("");
  const [revision, reload] = useState(0);
  const [notice, notify] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const navigated = useRef(false);
  useEffect(() => {
    let live = true;
    set(undefined);
    fail("");
    request("/commerce/tools", {
      view: "Staff",
      ...(member ? { staff: { member }, page: 1, search: "" } : query),
    })
      .then((raw) => {
        if (!live) return;
        const data = toolPageSchema.parse(raw);
        if (
          !data.staffTotals ||
          data.rows.some((r) => !r.staff) ||
          (member && data.rows[0]?.id !== member)
        )
          throw Error();
        set(data);
      })
      .catch(() => {
        if (live)
          fail(
            "Staff details are unavailable. Refresh or check your Global Admin session.",
          );
      });
    return () => {
      live = false;
    };
  }, [request, member, query, revision]);
  useEffect(() => {
    if (page && navigated.current) {
      title.current?.focus();
      navigated.current = false;
    }
  }, [page]);
  function navigate(id: string) {
    navigated.current = true;
    notify("");
    set(undefined);
    select(id);
  }
  function filter(next: Query) {
    edit(next);
    apply({ ...next });
    notify("");
  }
  function change(patch: StaffFilters) {
    edit({ ...draft, page: 1, staff: { ...draft.staff, ...patch } });
  }
  if (error)
    return (
      <section className="od-box">
        <p role="alert">{error}</p>
        <div className="qb-nav">
          <button
            className="button-secondary"
            onClick={() => reload((n) => n + 1)}
          >
            Retry
          </button>
          {member && (
            <button className="button-secondary" onClick={() => navigate("")}>
              Back to directory
            </button>
          )}
        </div>
      </section>
    );
  if (!page) return <p role="status">Loading staff…</p>;
  if (member)
    return (
      <Profile
        row={page.rows[0]!}
        exams={page.exams}
        request={request}
        back={() => navigate("")}
        notice={notice}
        saved={(text) => {
          notify(text);
          reload((n) => n + 1);
        }}
        heading={title}
      />
    );
  const totals = page.staffTotals!;
  const f = draft.staff;
  return (
    <div className="sd">
      <div className="od-metrics">
        {metrics.map(([key, label, icon, staff]) => (
          <button
            key={key}
            className="od-box sd-metric"
            onClick={() => filter({ ...initial, staff })}
          >
            <span className="od-icon">
              <Icon i={icon} />
            </span>
            <span>
              {label}
              <strong>{totals[key]}</strong>
            </span>
          </button>
        ))}
      </div>
      <section className="od-box ot-panel">
        <div className="od-line">
          <h2 ref={title} tabIndex={-1}>
            Staff directory
          </h2>
          <span className="od-tag">
            {totals.matched} of {totals.total}
          </span>
        </div>
        <p>
          Find staff by ID, exact email, role or certification. Contact details
          are masked and views are logged.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            filter({ ...draft, page: 1 });
          }}
        >
          <div className="sd-search">
            <label>
              Search staff
              <input
                type="search"
                autoComplete="off"
                maxLength={254}
                placeholder="Staff ID, exact email, role or exam"
                value={draft.search}
                onChange={(e) => edit({ ...draft, search: e.target.value })}
              />
            </label>
            <label>
              Role
              <select
                value={f.role ?? ""}
                onChange={(e) =>
                  change({
                    role: (e.target.value as StaffFilters["role"]) || undefined,
                  })
                }
              >
                <option value="">All roles</option>
                {Object.entries(roles).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select
                value={f.state ?? ""}
                onChange={(e) =>
                  change({
                    state:
                      (e.target.value as StaffFilters["state"]) || undefined,
                  })
                }
              >
                <option value="">All statuses</option>
                <option value="unavailable">Inactive or disabled</option>
                {Object.entries(states).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Exam access
              <select
                value={f.unassigned ? "!none" : (f.examId ?? "")}
                onChange={(e) =>
                  change({
                    examId:
                      e.target.value && e.target.value !== "!none"
                        ? e.target.value
                        : undefined,
                    unassigned: e.target.value === "!none",
                  })
                }
              >
                <option value="">All certifications</option>
                <option value="!none">Unassigned Managers</option>
                {page.exams.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Authenticator
              <select
                value={f.mfa ?? ""}
                onChange={(e) =>
                  change({
                    mfa: (e.target.value as StaffFilters["mfa"]) || undefined,
                  })
                }
              >
                <option value="">Any enrolment</option>
                {Object.entries(factors).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="qb-nav">
            <button className="button-primary">Search</button>
            <button
              type="button"
              className="button-secondary"
              onClick={() => filter(initial)}
            >
              Clear filters
            </button>
          </div>
        </form>
        {!page.rows.length && (
          <p role="status">
            No matching staff. Try a different search or clear the filters.
          </p>
        )}
        {page.rows.map((row) => {
          const info = row.staff!;
          return (
            <article className="ot-record sd-member" key={row.id}>
              <div>
                <strong>{row.title}</strong>
                {info.self && <span className="od-tag">You</span>}
                <small title={row.id}>ID {short(row.id)}</small>
              </div>
              <div>
                <strong>{roles[info.role]}</strong>
                <small>{access(row, page.exams)}</small>
              </div>
              <div>
                <span className={"od-tag sd-" + info.state}>
                  {states[info.state]}
                </span>
                <small>Authenticator · {factors[info.mfa]}</small>
              </div>
              <button
                className="button-secondary"
                aria-label={
                  "View profile for " + row.title + " " + short(row.id)
                }
                onClick={() => navigate(row.id)}
              >
                View profile
              </button>
            </article>
          );
        })}
        {(query.page > 1 || page.more) && (
          <div className="qb-nav">
            <button
              className="button-secondary"
              disabled={query.page === 1}
              onClick={() => filter({ ...query, page: query.page - 1 })}
            >
              Previous
            </button>
            Page {query.page}
            <button
              className="button-secondary"
              disabled={!page.more}
              onClick={() => filter({ ...query, page: query.page + 1 })}
            >
              Next
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
const verbs = {
  assign: "Assign exam",
  unassign: "Remove exam",
  logout: "End sessions",
};
function Profile({
  row,
  exams,
  back,
  request,
  saved,
  notice,
  heading,
}: {
  row: Row;
  exams: ToolPage["exams"];
  back: () => void;
  request: Requester;
  saved: (text: string) => void;
  notice: string;
  heading: React.Ref<HTMLHeadingElement>;
}) {
  const info = row.staff!;
  const [action, choose] = useState<keyof typeof verbs>();
  const [exam, setExam] = useState(""),
    [reason, setReason] = useState("");
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const available = exams.filter((e) => !row.assigned?.includes(e.id));
  const assigned = exams.filter((e) => row.assigned?.includes(e.id));
  const manage =
    row.editable &&
    !info.self &&
    info.role === "manager" &&
    info.state === "active";
  function begin(value?: keyof typeof verbs) {
    choose(value);
    setReason("");
    setExam("");
    fail("");
  }
  async function save() {
    if (!action || busy || !reason || (action !== "logout" && !exam)) return;
    wait(true);
    fail("");
    try {
      const result = await request("/commerce/tools/change", {
        target: row.id,
        action,
        reason,
        ...(action === "logout" ? {} : { examId: exam }),
      });
      if (!(
        result &&
        typeof result === "object" &&
        "applied" in result &&
        result.applied === true
      ))
        throw Error();
      begin();
      saved(
        action === "logout"
          ? "Sessions ended and recorded in the audit log."
          : "Exam access updated and recorded in the audit log.",
      );
    } catch (e) {
      fail(
        e instanceof Error && e.message === "403"
          ? "This action requires authorised staging admin access."
          : "Could not confirm this change. Refresh the profile to check current assignments and sessions.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="sd em">
      <button className="button-secondary" disabled={busy} onClick={back}>
        ← Staff directory
      </button>
      <section className="od-box ot-panel">
        <div className="od-line">
          <h2 tabIndex={-1} ref={heading}>
            {row.title}
            {info.self ? " (you)" : ""}
          </h2>
          <span className={"od-tag sd-" + info.state}>
            {states[info.state]}
          </span>
        </div>
        <p>Staff ID · {row.id}</p>
        <dl className="sd-details">
          {[
            ["Role", roles[info.role]],
            ["Account created", date(info.joined)],
            ["Role updated", date(row.at)],
            ["Authenticator enrolment", factors[info.mfa]],
            ["Last session started", date(info.lastSession)],
            ["Open sessions", info.sessions],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <small>
          Session counts include unexpired sessions awaiting verification.
          Enrolment shows whether an authenticator is set up.
        </small>
      </section>
      <section className="od-box ot-panel">
        <h2>Exam access</h2>
        <p>{access(row, exams)}</p>
        {manage && !available.length && (
          <small>
            {exams.length
              ? "All available certifications are assigned."
              : "No certifications are available to assign."}
          </small>
        )}
        {info.self && <p>Use Sign out to end your own session.</p>}
        {notice && !action && <p role="status">{notice}</p>}
        {!action ? (
          <div className="qb-nav">
            {manage && available.length > 0 && (
              <button
                className="button-primary"
                onClick={() => begin("assign")}
              >
                Assign exam
              </button>
            )}
            {manage && assigned.length > 0 && (
              <button
                className="button-secondary"
                onClick={() => begin("unassign")}
              >
                Remove exam
              </button>
            )}
            {row.editable && !info.self && info.sessions > 0 && (
              <button
                className="button-secondary"
                onClick={() => begin("logout")}
              >
                End sessions
              </button>
            )}
          </div>
        ) : (
          <form
            className="ot-confirm"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <strong>
              {verbs[action]} · {row.title} · {short(row.id)}
            </strong>
            {action === "logout" ? (
              <p>
                End all open sessions for this account. The staff member will
                need to sign in again.
              </p>
            ) : (
              <label>
                Certification
                <select
                  required
                  disabled={busy}
                  value={exam}
                  onChange={(e) => setExam(e.target.value)}
                >
                  <option value="">Select certification</option>
                  {(action === "assign" ? available : assigned).map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {action === "unassign" && assigned.length === 1 && (
              <p>This will leave the Manager without any assigned exams.</p>
            )}
            <label>
              Reason
              <select
                required
                disabled={busy}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              >
                <option value="">Select reason</option>
                {["staffing", "support", "correction", "security"].map((r) => (
                  <option key={r} value={r}>
                    {r[0]!.toUpperCase() + r.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <div className="qb-nav">
              <button
                className="button-primary"
                disabled={busy || !reason || (action !== "logout" && !exam)}
              >
                {busy
                  ? "Saving…"
                  : action === "logout"
                    ? "Confirm sign-out"
                    : action === "assign"
                      ? "Confirm assignment"
                      : "Confirm removal"}
              </button>
              <button
                type="button"
                disabled={busy}
                className="button-secondary"
                onClick={() => begin()}
              >
                Cancel
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
          </form>
        )}
      </section>
    </div>
  );
}
