import { useState, useEffect } from "react";
import type {
  StaffReview,
  StaffAuditPage,
  ToolPage,
} from "@certpath/contracts";
import { Icon } from "../routes/operations-overview";
type Exams = ToolPage["exams"];
type Member = StaffReview["members"][number];
type Props = {
  request: (path: string, body?: object) => Promise<unknown>;
  exams: Exams;
  back: () => void;
  profile: (id: string) => void;
};
const path = "/commerce/staff-security";
const iso = (n: number) => new Date(n).toISOString();
const date = (n: number | null) =>
  n === null ? "Never" : iso(n).slice(0, 19).replace("T", " ") + " UTC";
const role = (m: Member) => (m.role === "manager" ? "Manager" : "Global Admin");
const scope = (m: Member, exams: Exams) =>
  m.state !== "Active"
    ? "No active access"
    : m.role === "global_admin"
      ? "All certifications"
      : m.exams
          .map((id) => exams.find((e) => e.id === id)?.name ?? id)
          .join(", ") || "No exams assigned";
const idle = (m: Member, at: number, days: number) =>
  m.state === "Active" && (m.last ?? m.joined) <= at - days * 86400000;
const cell = (v: string | number) => {
  const text = String(v).replace(/[\r\n\t]/g, " ");
  return (
    '"' +
    (/^\s*[=+@-]/.test(text) ? "'" : "") +
    text.replaceAll('"', '""') +
    '"'
  );
};
export function reviewCsv(data: StaffReview, exams: Exams, days: number) {
  const rows = [
    [
      "Snapshot UTC",
      "Staff ID",
      "Masked contact",
      "Role",
      "Status",
      "Exam editing",
      "Student support",
      "Authenticator",
      "Created UTC",
      "Last session start UTC",
      "Open sessions",
      "Failures in 24h",
      "Inactive for " + days + " days",
    ],
  ];
  for (const m of data.members)
    rows.push([
      iso(data.at),
      m.id,
      m.email,
      role(m),
      m.state,
      scope(m, exams),
      m.state === "Active" ? "All students" : "None",
      m.mfa,
      iso(m.joined),
      m.last === null ? "Never" : iso(m.last),
      String(data.sessions.filter((s) => s.user === m.id).length),
      String(m.failed),
      m.state === "Active" ? (idle(m, data.at, days) ? "Yes" : "No") : "N/A",
    ]);
  return rows.map((row) => row.map(cell).join(",")).join("\r\n");
}
type View =
  | "Access review"
  | "Open sessions"
  | "Failed sign-ins"
  | "MFA gaps"
  | "Inactive staff"
  | "Audit history";
export function StaffSecurity({ request, exams, back, profile }: Props) {
  const [view, show] = useState<View>("Access review"),
    [data, load] = useState<StaffReview>(),
    [days, setDays] = useState(90);
  const [revision, refresh] = useState(0),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [notice, tell] = useState("");
  const [confirm, select] = useState(""),
    [filter, find] = useState("");
  useEffect(() => {
    let live = true;
    load(undefined);
    fail("");
    request(path, { action: "review" })
      .then((r) => {
        if (live) load(r as StaffReview);
      })
      .catch(() => {
        if (live)
          fail(
            "Unable to load security data. Check your Global Admin session.",
          );
      });
    return () => {
      live = false;
    };
  }, [revision, request]);
  function change(v: View) {
    show(v);
    select("");
    find("");
    tell("");
    fail("");
  }
  async function perform(target?: string) {
    if (busy) return;
    wait(true);
    fail("");
    tell("");
    try {
      if (target) {
        const r = (await request(path, {
          action: "end",
          session: confirm,
          target,
          confirmed: true,
        })) as { ended: boolean };
        if (!r.ended) throw Error();
        tell("Session ended and recorded in the audit log.");
        refresh((n) => n + 1);
      } else {
        const r = (await request(path, { action: "export" })) as StaffReview;
        const url = URL.createObjectURL(
          new Blob(["\uFEFF", reviewCsv(r, exams, days)], {
            type: "text/csv;charset=utf-8",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "certpath-staff-review-" + iso(r.at).slice(0, 10) + ".csv";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        load(r);
        tell(
          "CSV prepared for " +
            r.members.length +
            " staff accounts. Export request logged.",
        );
      }
    } catch {
      fail(
        "Unable to confirm the action. Refresh and check your session before retrying.",
      );
    } finally {
      select("");
      wait(false);
    }
  }
  const active = data?.members.filter((m) => m.state === "Active") ?? [];
  const gaps = active.filter((m) => m.mfa !== "Enrolled");
  const inactive = active.filter((m) => idle(m, data!.at, days));
  const metrics: [View, number, number][] = [
    ["Failed sign-ins", data?.failed ?? 0, 11],
    ["Open sessions", data?.sessions.length ?? 0, 1],
    ["MFA gaps", gaps.length, 9],
    ["Inactive staff", inactive.length, 7],
  ];
  const members = (
    view === "Inactive staff"
      ? inactive
      : view === "MFA gaps"
        ? gaps
        : (data?.members ?? [])
  ).filter((m) =>
    [m.id, m.email, role(m), scope(m, exams), m.state]
      .join(" ")
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
  return (
    <div className="sd sg">
      <div className="od-line">
        <button className="button-secondary" disabled={busy} onClick={back}>
          ← Staff directory
        </button>
        <button
          className="button-secondary"
          disabled={busy}
          onClick={() => {
            select("");
            tell("");
            refresh((n) => n + 1);
          }}
        >
          Refresh security
        </button>
      </div>
      <h2>Staff security</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!data && !error && <p role="status">Loading staff security…</p>}
      {data && (
        <>
          <p>Snapshot · {date(data.at)} · Failures cover the last 24 hours.</p>
          <div className="od-metrics">
            {metrics.map(([label, n, i]) => (
              <button
                key={label}
                disabled={busy}
                className="od-box sd-metric"
                aria-pressed={view === label}
                onClick={() => change(label)}
              >
                <span className="od-icon">
                  <Icon i={i} />
                </span>
                <span>
                  {label}
                  <strong>{n}</strong>
                </span>
              </button>
            ))}
          </div>
          <div className="od-box ot-panel">
            <div className="od-line">
              <strong>
                Authenticator enrolment · {active.length - gaps.length} of{" "}
                {active.length} active staff
              </strong>
              <label>
                Inactivity threshold{" "}
                <select
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                >
                  {[30, 60, 90, 180].map((n) => (
                    <option key={n} value={n}>
                      {n} days
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {data.build && (
              <p>
                Staging accepts Cloudflare Access and a password. Authenticator
                enrolment is tracked separately.
              </p>
            )}
            <div className="qb-nav">
              {(["Access review", "Audit history"] as const).map((v) => (
                <button
                  key={v}
                  disabled={busy}
                  className={view === v ? "button-primary" : "button-secondary"}
                  onClick={() => change(v)}
                >
                  {v}
                </button>
              ))}
              <button
                className="button-secondary"
                disabled={busy}
                onClick={() => select("export")}
              >
                Export CSV
              </button>
            </div>
            {confirm === "export" && (
              <div className="ot-confirm">
                <p>
                  Export all staff, including accounts outside this filter? The
                  CSV contains masked contacts, IDs, access and security status.
                  Store it privately.
                </p>
                <div className="qb-nav">
                  <button
                    disabled={busy}
                    className="button-primary"
                    onClick={() => perform()}
                  >
                    Download all staff
                  </button>
                  <button disabled={busy} onClick={() => select("")}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
          <section className="od-box ot-panel">
            <h3>{view}</h3>
            {view === "Audit history" || view === "Failed sign-ins" ? (
              <History
                key={view + revision}
                request={request}
                failures={view === "Failed sign-ins"}
              />
            ) : view === "Open sessions" ? (
              <>
                <p>
                  Includes sessions awaiting verification. Use Sign out for your
                  own account.
                </p>
                {!data.sessions.length && <p>No open sessions.</p>}
                {data.sessions.map((s) => (
                  <article key={s.key} className="ot-record sd-member">
                    <div>
                      <strong>
                        {data.members.find((m) => m.id === s.user)?.email}
                      </strong>
                      <small>{s.user}</small>
                    </div>
                    <div>
                      Started {date(s.started)}
                      <small>Expires {date(s.expires)}</small>
                    </div>
                    <div>
                      {s.method}
                      <small>
                        {s.verified
                          ? "Verification current"
                          : "Verification required"}
                      </small>
                    </div>
                    {s.self ? (
                      <span className="od-tag">You</span>
                    ) : confirm === s.key ? (
                      <div>
                        <strong>End this session?</strong>
                        <div className="qb-nav">
                          <button
                            disabled={busy}
                            className="button-primary"
                            onClick={() => perform(s.user)}
                          >
                            Confirm sign-out
                          </button>
                          <button disabled={busy} onClick={() => select("")}>
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        disabled={busy}
                        className="button-secondary"
                        onClick={() => select(s.key)}
                      >
                        End session
                      </button>
                    )}
                  </article>
                ))}
              </>
            ) : (
              <>
                <p>
                  {view === "Inactive staff"
                    ? "Active accounts with no session started for at least " +
                      days +
                      " days. For staff who never signed in, the period starts at account creation."
                    : view === "MFA gaps"
                      ? "Active staff without a confirmed authenticator."
                      : "Active Managers can support all students. Exam assignments limit content editing."}
                </p>
                <label>
                  Filter staff
                  <input
                    type="search"
                    value={filter}
                    placeholder="ID, masked contact, role or exam"
                    onChange={(e) => find(e.target.value)}
                  />
                </label>
                {!members.length && <p>No matching staff.</p>}
                {members.map((m) => (
                  <article className="ot-record sd-member" key={m.id}>
                    <div>
                      <strong>{m.email}</strong>
                      <small>{m.id}</small>
                      <small>
                        {m.state} · {role(m)}
                      </small>
                    </div>
                    <div>
                      {scope(m, exams)}
                      <small>Authenticator · {m.mfa}</small>
                    </div>
                    <div>
                      Last session · {date(m.last)}
                      <small>{m.failed} failures in 24h</small>
                    </div>
                    <button
                      className="button-secondary"
                      disabled={busy}
                      onClick={() => profile(m.id)}
                    >
                      View profile
                    </button>
                  </article>
                ))}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
function History({
  request,
  failures,
}: Pick<Props, "request"> & { failures: boolean }) {
  const [page, set] = useState<StaffAuditPage>(),
    [draft, edit] = useState(""),
    [query, search] = useState({ text: "", before: [] as number[] }),
    [error, fail] = useState(false);
  useEffect(() => {
    let live = true;
    fail(false);
    set(undefined);
    request(path, {
      action: "audit",
      search: query.text,
      failures,
      before: query.before.at(-1),
    })
      .then((r) => {
        if (live) set(r as StaffAuditPage);
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
    };
  }, [query, request, failures]);
  return (
    <>
      <p>
        {failures
          ? "Rejected passwords, authenticator codes and recovery codes in the past 24 hours, including unknown accounts. Tracking started with Phase 9F.4."
          : "Staff actions and account changes, newest records first. Only staff IDs are shown."}
      </p>
      <form
        className="qb-nav"
        onSubmit={(e) => {
          e.preventDefault();
          search({ text: draft, before: [] });
        }}
      >
        <label>
          Search events
          <input
            value={draft}
            maxLength={100}
            placeholder="Action or staff ID"
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <button className="button-secondary">Search history</button>
      </form>
      {error ? (
        <p role="alert">Could not load events. Search again to retry.</p>
      ) : !page ? (
        <p role="status">Loading events…</p>
      ) : (
        <>
          {!page.events.length && <p>No matching events.</p>}
          {page.events.map((e) => (
            <div key={e.seq} className="ot-record sd-details">
              <div>
                <strong>{e.action.replaceAll("_", " ")}</strong>
                <small>{date(e.at)}</small>
              </div>
              <div>Actor · {e.actor}</div>
              <div>Subject · {e.target}</div>
            </div>
          ))}
          <div className="qb-nav">
            {!!query.before.length && (
              <button
                className="button-secondary"
                onClick={() =>
                  search({ ...query, before: query.before.slice(0, -1) })
                }
              >
                Newer
              </button>
            )}
            {page.more && (
              <button
                className="button-secondary"
                onClick={() =>
                  search({
                    ...query,
                    before: [...query.before, page.events.at(-1)!.seq],
                  })
                }
              >
                Older
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}
