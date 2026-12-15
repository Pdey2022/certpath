import { useEffect, useState } from "react";
import {
  toolPageSchema,
  type ToolAction,
  type ToolPage,
  type ToolQuery,
} from "@certpath/contracts";
type View = ToolQuery["view"];
type Row = ToolPage["rows"][number];
type Requester = (path: string, body?: object) => Promise<unknown>;
const descriptions = {
  Directory:
    "Search by student ID or status. Open a masked account for support or use exact email lookup above. Views are logged.",
  Access:
    "Search by student ID, exam or status. Extend the last Standard grant by 30 days or cancel one grant. Cancellation is immediate and does not refund payments.",
  Refunds:
    "Review paid Stripe sandbox orders. Opening or closing a review never moves money or changes access. The current Stripe key cannot issue refunds.",
  Prices:
    "Publish Standard prices for new Stripe sandbox checkouts. Discounts apply to everyone until changed. Existing orders keep their original amounts.",
  Staff:
    "Manage exam assignments for Managers and end other staff sessions. New staff credentials are provisioned separately.",
  Audit:
    "Search by action, actor ID or subject. Times are UTC. Personal contact details and free-text notes are omitted.",
};
const usd = (n: number) => "USD " + (n / 100).toFixed(2);
const date = (n: number) =>
  new Date(n).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }) + " UTC";
const verbs = {
  extend: "Extend 30 days",
  cancel: "Cancel access",
  price: "Edit price",
  assign: "Assign exam",
  unassign: "Remove exam",
  logout: "End sessions",
  review: "Open review",
  close: "Close review",
};
type Choice = { row: Row; act: ToolAction["action"] };
export function Tools({
  view,
  request,
  open,
  initial = "",
}: {
  view: View;
  request: Requester;
  open?: (id: string) => void;
  initial?: string;
}) {
  const [term, setTerm] = useState(initial),
    [search, setSearch] = useState(initial),
    [page, setPage] = useState(1);
  const [result, setResult] = useState<ToolPage>(),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [pending, setPending] = useState<Choice>(),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false);
  const [exam, setExam] = useState(""),
    [amount, setAmount] = useState(""),
    [discount, setDiscount] = useState("0"),
    [reason, setReason] = useState("");
  useEffect(() => {
    let live = true;
    setResult(undefined);
    setError("");
    setPending(undefined);
    request("/commerce/tools", { view, search, page })
      .then((data) => {
        if (live) setResult(toolPageSchema.parse(data));
      })
      .catch(() => {
        if (live)
          setError(
            "Could not load this list. Refresh and check your staff session.",
          );
      });
    return () => {
      live = false;
    };
  }, [view, search, page, request, revision]);
  function choose(row: Row, act: Choice["act"]) {
    setPending({ row, act });
    setExam("");
    setAmount(((row.cents ?? 0) / 100).toFixed(2));
    setDiscount(String(row.discount ?? 0));
    setReason("");
    setNotice("");
    setError("");
  }
  async function save({ row, act }: Choice) {
    if (busy || !reason) return;
    setBusy(true);
    setError("");
    try {
      const extra =
        act === "price"
          ? {
              examId: row.examId,
              cents: Math.round(Number(amount) * 100),
              discount: Number(discount),
              version: row.version,
            }
          : act === "assign" || act === "unassign"
            ? { examId: exam }
            : act === "extend"
              ? { until: row.at }
              : act === "close" || act === "review"
                ? { version: row.version }
                : {};
      const response = await request("/commerce/tools/change", {
        action: act,
        reason,
        target: row.id,
        ...extra,
      });
      if (
        !response ||
        typeof response !== "object" ||
        !("applied" in response) ||
        response.applied !== true
      )
        throw Error();
      setNotice(verbs[act] + " · Saved to the audit log.");
      setPending(undefined);
      setRevision((x) => x + 1);
    } catch (e) {
      setError(
        e instanceof Error && e.message === "409"
          ? "No change applied. Check for a newer record, a dependent Pro plan or an inactive session. Refresh before retrying."
          : "Could not confirm the change. Refresh to check its status before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }
  const heading = {
    Directory: "Student directory",
    Access: "Access grants",
    Refunds: "Refund reviews",
    Prices: "Pricing & discounts",
    Staff: "Staff accounts",
    Audit: "Audit log",
  }[view];
  return (
    <section className="od-box ot-panel">
      <h2>{heading}</h2>
      <p>{descriptions[view]}</p>
      {view !== "Prices" && (
        <form
          className="ops-tools"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(term.trim());
            setPage(1);
            setRevision((x) => x + 1);
            setNotice("");
          }}
        >
          <label>
            Search {heading.toLowerCase()}
            <input
              type="search"
              maxLength={128}
              disabled={busy}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder={
                view === "Staff"
                  ? "Staff ID or role"
                  : view === "Audit"
                    ? "Action or ID"
                    : "ID or status"
              }
            />
          </label>
          <button disabled={busy} className="button-secondary">
            Search
          </button>
          {search && (
            <button
              disabled={busy}
              type="button"
              className="button-secondary"
              onClick={() => {
                setTerm("");
                setSearch("");
                setPage(1);
              }}
            >
              Clear
            </button>
          )}
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
      {!pending && error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Loading records…</p>}
      {result && !result.rows.length && <p>No matching records.</p>}
      {result?.rows.map((row) => {
        const action = (act: Choice["act"]) => (
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            onClick={() => choose(row, act)}
          >
            {verbs[act]}
          </button>
        );
        const editing = pending?.row.id === row.id;
        return (
          <article className="ot-record" key={row.id}>
            <div className="ot-summary">
              <div>
                <strong>{row.title.replaceAll("_", " ")}</strong>{" "}
                <span className="od-tag">
                  {row.status.replaceAll("_", " ")}
                </span>
                <small>{row.detail}</small>
                {view === "Access" && <small>Grant {row.id}</small>}
                {view === "Prices" && (
                  <small>
                    {usd(row.cents!)} list · {row.discount}% off
                  </small>
                )}
                {view === "Refunds" && <small>{usd(row.cents!)}</small>}
                {view === "Staff" && row.status === "manager" && (
                  <small>
                    Assigned exams ·{" "}
                    {result.exams
                      .filter((e) => row.assigned?.includes(e.id))
                      .map((e) => e.name)
                      .join(", ") || "None"}
                  </small>
                )}
                {row.at !== null && (
                  <small>
                    {
                      {
                        Directory: "Joined",
                        Access: "Ends",
                        Refunds: "Paid",
                        Prices: "Published",
                        Staff: "Role updated",
                        Audit: "Recorded",
                      }[view]
                    }{" "}
                    {date(row.at)}
                  </small>
                )}
              </div>
              <div className="ops-tools">
                {view === "Directory" && open && (
                  <button
                    className="button-secondary"
                    onClick={() => open(row.id)}
                  >
                    Open student
                  </button>
                )}
                {view === "Access" &&
                  ["active", "scheduled"].includes(row.status) && (
                    <>
                      {row.title.endsWith(" · standard") && action("extend")}
                      {action("cancel")}
                    </>
                  )}
                {view === "Prices" && action("price")}
                {view === "Refunds" &&
                  row.status !== "refunded" &&
                  action(row.status === "in review" ? "close" : "review")}
                {view === "Staff" && row.editable && (
                  <>
                    {row.status === "manager" && (
                      <>
                        {action("assign")}
                        {!!row.assigned?.length && action("unassign")}
                      </>
                    )}
                    {action("logout")}
                  </>
                )}
              </div>
            </div>
            {editing && (
              <form
                className="ot-confirm"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(pending);
                }}
              >
                <strong>
                  {verbs[pending.act]} · {row.title}
                </strong>
                {pending.act === "cancel" && (
                  <p>
                    This grant will be revoked permanently. Other grants remain
                    in place. No payment will be refunded.
                  </p>
                )}
                {pending.act === "extend" && (
                  <p>
                    New end date · {date(row.at! + 2592000000)}. This grants 30
                    days at no charge.
                  </p>
                )}
                {pending.act === "logout" && (
                  <p>All active sessions for this staff account will end.</p>
                )}
                {pending.act === "price" && (
                  <div className="ops-tools">
                    <label>
                      List price (USD)
                      <input
                        type="number"
                        min="5"
                        max="1000"
                        step="0.01"
                        value={amount}
                        required
                        onChange={(e) => setAmount(e.target.value)}
                      />
                    </label>
                    <label>
                      Discount (%)
                      <input
                        type="number"
                        min="0"
                        max="90"
                        step="1"
                        value={discount}
                        required
                        onChange={(e) => setDiscount(e.target.value)}
                      />
                    </label>
                    <b>
                      New checkout ·{" "}
                      {usd(
                        Math.round(
                          (Math.round(Number(amount) * 100) *
                            (100 - Number(discount))) /
                            100,
                        ),
                      )}
                    </b>
                  </div>
                )}
                {(pending.act === "assign" || pending.act === "unassign") && (
                  <label>
                    Exam
                    <select
                      required
                      value={exam}
                      onChange={(e) => setExam(e.target.value)}
                    >
                      <option value="">Select exam</option>
                      {result.exams
                        .filter(
                          (e) =>
                            row.assigned?.includes(e.id) ===
                            (pending.act === "unassign"),
                        )
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <div className="ops-tools">
                  <label>
                    Reason
                    <select
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    >
                      <option value="">Choose a reason</option>
                      {[
                        "support",
                        "correction",
                        "promotion",
                        "catalogue",
                        "staffing",
                        "security",
                      ].map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <button disabled={busy || !reason} className="button-primary">
                    Confirm {verbs[pending.act].toLowerCase()}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="button-secondary"
                    onClick={() => {
                      setPending(undefined);
                      setError("");
                    }}
                  >
                    Keep unchanged
                  </button>
                </div>
                {error && <p role="alert">{error}</p>}
              </form>
            )}
          </article>
        );
      })}
      {result && (page > 1 || result.more) && (
        <div className="ops-tools">
          <button
            className="button-secondary"
            disabled={busy || page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          Page {page}
          <button
            className="button-secondary"
            disabled={busy || !result.more}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
