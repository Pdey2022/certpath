import { useMobileMenu } from "../components/use-mobile-menu";
import BetaPrivacy from "../components/beta-privacy";
import BetaSafety from "../components/beta-safety";
import BetaInsights from "../components/beta-insights";
import BetaQuality from "../components/beta-quality";
import Promotions from "../components/promotions";
import StudentAlerts from "../components/student-alerts";
import StudentCase from "../components/student-case";
import StudentProfile from "../components/student-profile";
import StudentDirectory from "../components/student-directory";
import {staffRedirect} from "../lib/staff-return"
import StaffDirectory from "../components/staff-directory";
import ExamManagement from "./exam-management";
import { Learning } from "./operations-learning";
import { Tools } from "./operations-tools";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import {
  adminCapabilitiesResponseSchema,
  commerceCheckoutStatusSchema,
  csrfResponseSchema,
  learnerDeactivateResponseSchema,
  learnerLookupResponseSchema,
  maskedLearnerRecordSchema,
  learnerSupportHistoryResponseSchema,
  operationsSchema,
  type MaskedLearnerRecord,
  type OperationsReport,
} from "@certpath/contracts";
import Overview, { Icon } from "./operations-overview";
import { signOutStaff } from "../lib/staff-auth-api";

const sections = [
  { label: "Overview", to: "/admin", icon: 0 },
  { label: "Students", to: "/admin/customers", icon: 1 },
  { label: "Subscriptions", to: "/admin/subscriptions", icon: 2 },
  { label: "Payments", to: "/admin/payments", icon: 3 },
  { label: "Privacy requests", to: "/admin/privacy-requests", icon: 4 },
  { label: "Beta safety", to: "/admin/beta-safety", icon: 4 },
  { label: "Beta insights", to: "/admin/insights", icon: 4 },
  { label: "Reports", to: "/admin/reports", icon: 4 },
  { label: "Exam management", to: "/admin/exams", icon: 12 },
  { label: "Question bank", to: "/admin/question-editor", icon: 5 },
  { label: "Refunds", to: "/admin/refunds", icon: 14 },
  { label: "Question quality", to: "/admin/quality", icon: 4 },
  { label: "Coupons", to: "/admin/coupons", icon: 15 },
  { label: "Prices", to: "/admin/prices", icon: 15 },
  { label: "Staff", to: "/admin/staff", icon: 16 },
  { label: "Audit", to: "/admin/audit", icon: 17 },
  { label: "Learning", to: "/admin/learning", icon: 4 },
];
const date = (n: number | null) =>
  n == null
    ? "—"
    : new Date(n).toLocaleString("en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      });
const money = (n: number, currency: string) =>
  currency + " " + (n / 100).toFixed(2);
const label = (s: string) => s.replaceAll("_", " ");
type Staff = ReturnType<typeof adminCapabilitiesResponseSchema.parse>;
type History = ReturnType<typeof learnerSupportHistoryResponseSchema.parse>;

async function request(path: string, body?: object, onHeaders?: (headers: Headers) => void) {
  const headers = new Headers({ Accept: "application/json" });
  if (body) {
    const csrf = csrfResponseSchema.parse(await request("/csrf"));
    headers.set("X-CSRF-Token", csrf.csrfToken);
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch("/api/admin" + path, {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok || response.redirected)
    throw new Error(String(response.status));
  onHeaders?.(response.headers);
  return (await response.json()) as unknown;
}
function failure(error: unknown) {
  if (error instanceof Error) {
    if (["401", "403"].includes(error.message))
      return "Staff access unavailable. Check your permissions and sign in again with MFA.";
    if (error.message === "400")
      return "Check the details and refresh your session before retrying.";
    if (error.message === "409")
      return "The record changed. Look up the student again.";
  }
  return "The service could not confirm this request. Refresh before retrying.";
}

function Students({ order, staff, initial, close }: { order: string; staff: Staff; initial?:MaskedLearnerRecord; close?:()=>void }) {
  const [term, setTerm] = useState(order);
  const [kind, setKind] = useState(order ? "checkoutId" : "email");
  const [caseOpen,setCaseOpen]=useState(false);
  const [revision,setRevision]=useState(0);
  const [student, setStudent] = useState<MaskedLearnerRecord|undefined>(initial);
  const [history, setHistory] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState("");
  function clear() {
    setCaseOpen(false);
    setStudent(undefined);
    setHistory(undefined);
    setConfirm(false);
    setReason("");
    setNotice("");
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (error) {
      clear();
      setNotice(failure(error));
    } finally {
      setBusy(false);
    }
  }
  function lookup(e: FormEvent) {
    e.preventDefault();
    find(kind, term.trim());
  }
  function find(field: string, value: string) {
    clear();
    void run(async () => {
      const { items } = learnerLookupResponseSchema.parse(
        await request("/learners/lookup", { [field]: value }),
      );
      if (!items.length) setNotice("No matching student found.");
      else {
        setStudent(items[0]);
        setTerm("");
      }
    });
  }
  const path = "/learners/" + encodeURIComponent(student?.userId ?? "");
  function readHistory(cursor?: string) {
    void run(async () => {
      const query = new URLSearchParams({ limit: "20" });
      if (cursor) query.set("cursor", cursor);
      const page = learnerSupportHistoryResponseSchema.parse(
        await request(path + "/support-history?" + query),
      );
      setHistory(page);
      setNotice(page.items.length ? "Loaded " + page.items.length + " support events." : "No support events.");
    });
  }
  return (
    <>
      {initial ? null : !order && staff.role === "global_admin" ? (
        <StudentDirectory request={request} open={find} busy={busy} hidden={!!student} />
      ) : <form onSubmit={lookup} className="card">
        <h2>Find a student</h2>
        <p>Exact matches only. Opening a student record is audited.</p>
        <div className="ops-tools">
          <label>
            Search by
            <select
              value={kind}
              disabled={busy}
              onChange={(e) => {
                clear();
                setTerm("");
                setKind(e.target.value);
              }}
            >
              <option value="email">Email</option>
              <option value="userId">Student ID</option>
              {staff.capabilities.includes("commerce.read") && (
                <option value="checkoutId">Order ID</option>
              )}
            </select>
          </label>
          <label style={{ flex: "1 1 13rem" }}>
            Exact value
            <input
              autoComplete="off"
              type={kind === "email" ? "email" : "text"}
              required
              maxLength={kind === "email" ? 254 : 128}
              value={term}
              disabled={busy}
              onChange={(e) => {
                clear();
                setTerm(e.target.value);
              }}
            />
          </label>
          <button className="button-primary" disabled={busy || !term.trim()}>
            Find student
          </button>
        </div>
      </form>}
      <p role="status">{busy ? "Checking…" : notice}</p>
      {student && (
        <section className="card">
          {!order && !initial && (
            <button className="button-secondary" onClick={close??clear}>
              Return to search
            </button>
          )}
          <StudentProfile canViewPayments={staff.role === "global_admin" && staff.capabilities.includes("commerce.read")} canViewProgress={staff.role === "global_admin"} key={student.userId+":"+revision} student={student} request={request} />
          {staff.role==="global_admin" && staff.capabilities.includes("audit.read") && <>
            <button className="button-secondary" aria-expanded={caseOpen} disabled={busy} onClick={()=>setCaseOpen(!caseOpen)}>
              {caseOpen?"Close account tools":"Account management and support"}
            </button>
            {caseOpen && <StudentCase key={student.userId} student={student} request={request}
              refresh={()=>void run(async()=>{
                const result=maskedLearnerRecordSchema.parse(await request(path));
                if(result.userId!==student.userId)throw Error();
                setStudent(result);setRevision(n=>n+1);setHistory(undefined);
              })}/>}
          </>}
          <div className="button-row">
            <button
              className="button-secondary"
              disabled={busy}
              onClick={() => readHistory()}
            >
              {history ? "Latest support events" : "Support history"}
            </button>
            <button
              className="button-secondary"
              disabled={busy}
              onClick={close??clear}
            >
              Close record
            </button>
          </div>
          {history && (
            <section>
              <h3>Support history</h3>
              <p>Newest first · Times in UTC · Each page view is audited.</p>
              {!history.items.length && <p>No events recorded.</p>}
              {history.items.map((h) => (
                <p key={h.operationId}>
                  {date(h.occurredAt)} UTC · {h.action === "learner_record_viewed"
                    ? h.operationId.startsWith("api:payments:") ? "Payment history viewed"
                      : h.operationId.startsWith("api:progress:") ? "Learning progress viewed"
                      : h.operationId.startsWith("api:subscriptions:") ? "Subscription history viewed"
                      : "Student record viewed"
                    : label(h.action)} ·{" "}
                  {label(h.actor)}
                </p>
              ))}
              {history.nextCursor && (
                <button className="button-secondary" disabled={busy}
                  onClick={() => readHistory(history.nextCursor ?? undefined)}>
                  Older support events
                </button>
              )}
            </section>
          )}
          {student.accountStatus === "active" &&
            staff.role === "global_admin" &&
            staff.capabilities.includes("learner.deactivate") &&
            (confirm ? (
              <form
                className="section-block"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    const result = learnerDeactivateResponseSchema.parse(
                      await request(path + "/deactivate", {
                        reason: reason.trim(),
                      }),
                    );
                    if (result.userId !== student.userId) throw Error();
                    clear();
                    setNotice("Account deactivated. The action was recorded.");
                  });
                }}
              >
                <h3>Deactivate this account permanently?</h3>
                <p>
                  This ends sign-in access and cannot be undone here. No refund
                  will be issued.
                </p>
                <label>
                  Reason for the audit log (no personal information)
                  <input
                    required
                    maxLength={200}
                    value={reason}
                    disabled={busy}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <div className="button-row">
                  <button
                    disabled={busy || !reason.trim() || reason.includes("@")}
                    className="button-primary"
                  >
                    Confirm deactivation
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="button-secondary"
                    onClick={() => {
                      setConfirm(false);
                      setReason("");
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <p>
                <button
                  className="button-secondary"
                  disabled={busy}
                  onClick={() => setConfirm(true)}
                >
                  Deactivate account…
                </button>
              </p>
            ))}
        </section>
      )}
    </>
  );
}

function Commerce({
  section,
  open,
}: {
  section: string;
  open: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<OperationsReport>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setData(undefined);
    setError("");
    request(
      "/commerce/operations?page=" + page + (filter ? "&status=" + filter : ""),
    )
      .then((x) => {
        if (current) setData(operationsSchema.parse(x));
      })
      .catch((e) => {
        if (current) setError(failure(e));
      });
    return () => {
      current = false;
    };
  }, [page, filter]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Loading account and order data…</p>;
  if (section === "Overview") return <><Link to="/admin/reports">Review operational alerts and reports</Link><Overview data={data} open={open} /></>;
  return (
    <>
      <p>
        Updated {date(data.asOf)} UTC · All-time totals · Sandbox amounts are
        simulated.
      </p>
      {section === "Subscriptions" && <Tools view="Access" request={request} />}
      {section === "Subscriptions" && (
        <section className="card section-block">
          <h2>Active subscriptions</h2>
          <p>
            Distinct students per exam and plan. Expiry includes continuous
            extensions.
          </p>
          {!data.coverage.length ? (
            <p>No active access.</p>
          ) : (
            <div className="ops-table" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Plan</th>
                    <th>Active</th>
                    <th>Ends within 30 days</th>
                  </tr>
                </thead>
                <tbody>
                  {data.coverage.map((c) => (
                    <tr key={c.certificationId + c.feature}>
                      <th scope="row">{c.exam}</th>
                      <td>{c.feature === "pro" ? "Pro" : "Standard"}</td>
                      <td>{c.students}</td>
                      <td>{c.expiring}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Link to="/admin/customers">Check an individual membership</Link>
        </section>
      )}
      {section === "Reports" && (
        <section className="card section-block">
          <h2>Order totals</h2>
          <p>
            Grouped by provider, currency and current status. Pending and
            expired amounts are unpaid.
          </p>
          {!data.totals.length ? (
            <p>No orders recorded.</p>
          ) : (
            <div className="ops-table" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Status</th>
                    <th>Orders</th>
                    <th>Order value</th>
                  </tr>
                </thead>
                <tbody>
                  {data.totals.map((r) => (
                    <tr key={r.provider + r.currency + r.status}>
                      <th scope="row">{r.provider}</th>
                      <td>{label(r.status)}</td>
                      <td>{r.orders}</td>
                      <td>{money(r.amount, r.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Link to="/admin/payments">Review payments</Link>
        </section>
      )}
      {section === "Payments" && (
        <>
          <label>
            Order status
            <select
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {commerceCheckoutStatusSchema.options.map((x) => (
                <option key={x} value={x}>
                  {label(x)}
                </option>
              ))}
            </select>
          </label>
          {!data.orders.length && <p>No matching orders.</p>}
          {data.orders.map((o) => (
            <article key={o.id} className="ops-order">
              <div>
                <strong>
                  {o.exam} · {o.sku}
                </strong>
                <p>{o.id}</p>
                <small>
                  {o.provider} · Created {date(o.created)} UTC
                </small>
                {o.paid != null && <p>Paid {date(o.paid)} UTC</p>}
              </div>
              <div>
                <strong>{money(o.amount, o.currency)}</strong>
                <p>
                  {label(o.status)}
                  {o.status === "pending" && !o.linked
                    ? " · no payment link"
                    : ""}
                </p>
                <button className="button-secondary" onClick={() => open(o.id)}>
                  Find student
                </button>
              </div>
            </article>
          ))}
          <div className="ops-tools">
            <button
              className="button-secondary"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </button>
            <span>Page {page}</span>
            <button
              className="button-secondary"
              disabled={!data.more}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </>
  );
}

export default function Operations({ children }: { children?: React.ReactNode } = {}) {
  const { pathname } = useLocation();
  const [compact, setCompact] = useState(false);
  const { mobile, setMobile, menu: menuRef, toggle, escape } = useMobileMenu();
  useEffect(() => {
    try {
      setCompact(localStorage.getItem("certpath.staff.compact") === "true");
    } catch {}
  }, []);
  const [editorEnabled,setEditorEnabled]=useState(false);
  const [staff, setStaff] = useState<Staff>();
  const [problem, setProblem] = useState("");
  const [order, setOrder] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    request("/capabilities", undefined, headers=>{
      if(current)setEditorEnabled(headers.get("X-CertPath-Staff-Editor")==="enabled");
    })
      .then((x) => {
        if (current) setStaff(adminCapabilitiesResponseSchema.parse(x));
      })
      .catch((e) => {
        if (current) setProblem(failure(e));
      });
    return () => {
      current = false;
    };
  }, [version]);
  const commercial =
    staff?.role === "global_admin" &&
    staff.capabilities.includes("commerce.read");
  const links = staff
    ? import.meta.env?.VITE_CERTPATH_STAFF_BETA === "true"
      ? sections.filter(x=>x.label==="Question quality" || (editorEnabled && x.label==="Question bank"))
      : sections.filter(
        (x) => ["Privacy requests","Beta safety"].includes(x.label) ? staff.role==="global_admin" && staff.capabilities.includes("security.manage") : x.label === "Beta insights" ? staff.role==="global_admin" && staff.capabilities.includes("audit.read") : x.label === "Staff" ? commercial && staff.capabilities.includes("staff.manage") : x.label === "Exam management" ? staff.role === "global_admin" : commercial || ["Question quality", "Students", "Question bank", "Learning"].includes(x.label),
      )
    : [];
  const section = order
    ? "Students"
    : (links.find((x) => x.to === pathname.replace(/\/$/, ""))?.label ??
      (!commercial && pathname.replace(/\/$/, "") === "/admin"
        ? "Students"
        : "Unavailable"));
  return (
    <div
      className={
        "od-shell" +
        (compact ? " od-compact" : "") +
        (mobile ? " od-expanded" : "")
      }
      onKeyDown={escape}
    >
      <a className="skip-link" href="#od-main">
        Skip to content
      </a>
      <aside className="od-side">
        <div className="od-brand">
          <Icon i={11} />
          <span>CertPath</span>
        </div>
        <nav ref={menuRef} id="od-nav" aria-label="Administration">
          {links.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              title={item.label}
              aria-label={item.label}
              aria-current={item.label === section ? "page" : undefined}
              onClick={() => setMobile(false)}
            >
              <Icon i={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
        <div className="od-sidefoot">
          <Icon i={11} />
          <span>Staff workspace</span>
        </div>
      </aside>
      <div className="od-body">
        <header className="od-top">
          <button
            className="od-desktop"
            aria-label={compact ? "Expand navigation" : "Collapse navigation"}
            aria-controls="od-nav"
            aria-expanded={!compact}
            onClick={() => {
              setCompact(!compact);
              try {
                localStorage.setItem(
                  "certpath.staff.compact",
                  String(!compact),
                );
              } catch {}
            }}
          >
            <Icon i={6} />
          </button>
          <button
            ref={toggle}
            className="od-mobile"
            aria-label="Toggle navigation"
            aria-controls="od-nav"
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            <Icon i={6} />
          </button>
          <strong>Administration</strong>
          <span className="od-role">
            {staff ? label(staff.role) : "Staff access"}
          </span>
          <button
            className="od-exit"
            aria-label="Sign out"
            onClick={async () => {
              try {
                await signOutStaff();
                window.location.replace("/admin/sign-in");
              } catch {
                setStaff(undefined);
                setProblem(
                  "Sign-out could not be confirmed. Please try again.",
                );
              }
            }}
          >
            <Icon i={8} />
            <span>Sign out</span>
          </button>
        </header>
        <main tabIndex={-1} className="ops" id="od-main">
          <div className="od-line">
            <h1>{staff ? section : "Administration"}</h1>
            <button
              className="od-refresh"
              onClick={() => {
                setStaff(undefined);
                setProblem("");
                setOrder("");
                setVersion(version + 1);
              }}
            >
              <Icon i={7} /> Refresh
            </button>
          </div>
          {problem ? (
            <p role="alert">
              {problem} <a href={staffRedirect("/admin/sign-in",pathname)}>Staff sign-in</a>
            </p>
          ) : !staff ? (
            <p role="status">Checking staff access…</p>
          ) : (
            <>
              {order && (
                <button
                  className="button-secondary"
                  onClick={() => setOrder("")}
                >
                  Back to{" "}
                  {pathname.includes("payments") ? "payments" : "overview"}
                </button>
              )}
              {section==="Reports" && commercial && staff.capabilities.includes("audit.read") &&
                <StudentAlerts request={request} renderStudent={(record,close)=>
                  <Students key={record.userId} staff={staff} order="" initial={record} close={close}/>}/>}
              {section === "Privacy requests" ? <BetaPrivacy request={request}/> : section === "Beta safety" ? <BetaSafety request={request}/> : section === "Beta insights" ? <BetaInsights request={request}/> : section === "Question quality" ? <BetaQuality request={request} /> : section === "Coupons" ? <Promotions request={request} /> : section === "Exam management" ? <ExamManagement /> : section === "Question bank" ? children : section === "Learning" ? <Learning request={request} /> : section === "Students" ? (
                <Students key={order} order={order} staff={staff} />
              ) : section === "Staff" ? <StaffDirectory request={request} /> :
                section === "Refunds" ||
                section === "Prices" ||
                section === "Audit" ? (
                <Tools view={section} request={request} />
              ) : section === "Unavailable" ? (
                <p>
                  This section is unavailable. Choose a section from the menu.
                </p>
              ) : (
                <Commerce section={section} open={setOrder} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
