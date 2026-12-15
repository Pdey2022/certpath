import { useState } from "react";
import { Link } from "react-router";
import type { OperationsReport } from "@certpath/contracts";

const paths = [
  "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M8.5 3a4 4 0 1 0 .01 8A4 4 0 0 0 8.5 3 M16 4a4 4 0 0 1 0 7 M17 14q5 0 5 6",
  "M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5",
  "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2 M2 10h20 M6 15h4",
  "M3 3v18h18 M8 16v-4 M13 16V5 M18 16V9",
  "M4 4h8 M4 4v16h16v-8 M9 15l1-4 9-9 3 3-9 9z",
  "M3 5h18 M3 12h18 M3 19h18",
  "M20 10A8 8 0 1 0 19 16 M20 4v6h-6",
  "M10 3H3v18h7 M9 12h12 M16 7l5 5-5 5",
  "M4 14v-3a8 8 0 0 1 16 0v6q0 4-7 4 M4 11h4v7H4z M16 11h4v6h-4z",
  "M4 12h16 M14 6l6 6-6 6",
  "M12 2l9 4v6q-1 7-9 10-8-3-9-10V6z M8 12l3 3 5-6",
  "M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1z M12 6v14",
  "M12 5a8 8 0 1 0 .01 16A8 8 0 0 0 12 5 M10 2h4 M12 9v4l3 2",
  "M3 11a9 9 0 1 1 3 8 M3 4v7h7 M12 7v5l3 2",
  "M3 3h9l10 10-9 9L3 12z M8 7a1 1 0 1 0 .01 2A1 1 0 0 0 8 7",
  "M9 3a4 4 0 1 0 .01 8A4 4 0 0 0 9 3 M2 21v-2q0-5 7-5l3 .3 M14 14l4-2 4 2v3q0 3-4 5-4-2-4-5z",
  "M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4",
];
export function Icon({ i }: { i: number }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[i]} />
    </svg>
  );
}
const dayMs = 86400000;
const stamp = (at: number, time = false) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(at);
const format = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    amount / 100,
  );
const shades = ["#0a8a80", "#5367c4", "#d28335", "#905ba6", "#4883ac"];
function Revenue({ data }: { data: OperationsReport }) {
  const [days, setDays] = useState(7);
  const [choice, setChoice] = useState(0);
  const series = [
    ...new Set(
      [...data.revenue]
        .reverse()
        .map((r) => r.provider + " · " + r.currency)
        .concat(data.totals.map((r) => r.provider + " · " + r.currency)),
    ),
  ];
  const selected = series[choice] ?? series[0];
  const currency = selected?.slice(-3) ?? "USD";
  const last = Math.floor(data.asOf / dayMs);
  const points = Array.from({ length: days }, (_, i) => {
    const day = last - days + 1 + i;
    return {
      day,
      amount:
        data.revenue.find(
          (r) => r.day === day && r.provider + " · " + r.currency === selected,
        )?.amount ?? 0,
    };
  });
  const top = Math.max(
    100,
    Math.ceil(Math.max(...points.map((p) => p.amount)) / 400) * 400,
  );
  const [focus, setFocus] = useState<number>();
  const point = points.find((p) => p.day === focus);
  const total = points.reduce((a, b) => a + b.amount, 0);
  return (
    <section className="od-box od-chart">
      <div className="od-line">
        <h2>Revenue</h2>
        <select
          aria-label="Revenue period"
          value={days}
          onChange={(e) => {
            setDays(Number(e.target.value));
            setFocus(undefined);
          }}
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>
      <div className="od-money">{selected ? format(total, currency) : "—"}</div>
      <div className="od-line od-note">
        {series.length > 1 ? (
          <select
            aria-label="Payment provider and currency"
            value={choice}
            onChange={(e) => setChoice(Number(e.target.value))}
          >
            {series.map((s, i) => (
              <option key={s} value={i}>
                {s}
              </option>
            ))}
          </select>
        ) : (
          <span>{selected ?? "No payments recorded"}</span>
        )}
        <span aria-live="polite">
          {point
            ? stamp(point.day * dayMs) + " · " + format(point.amount, currency)
            : "Paid orders only"}
        </span>
      </div>
      <div className="od-plot">
        <div className="od-scale">
          {[4, 3, 2, 1, 0].map((n) => (
            <span key={n}>
              {((n * top) / 400).toLocaleString("en-US", {
                notation: "compact",
              })}
            </span>
          ))}
        </div>
        <div className="od-bars" onMouseLeave={() => setFocus(undefined)}>
          {points.map(({ day, amount }, i) => (
            <button
              key={day}
              type="button"
              aria-label={stamp(day * dayMs) + " " + format(amount, currency)}
              onFocus={() => setFocus(day)}
              onBlur={() => setFocus(undefined)}
              onMouseEnter={() => setFocus(day)}
              onClick={() => setFocus(day)}
            >
              <i
                style={{
                  height: amount
                    ? Math.max(0.8, (100 * amount) / top) + "%"
                    : 0,
                }}
              />
              {(days === 7 || [1, 7, 14, 21, 28].includes(i)) && (
                <span>{stamp(day * dayMs)}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
export default function Overview({
  data,
  open,
}: {
  data: OperationsReport;
  open: (id: string) => void;
}) {
  const count = (status: string) =>
    data.totals
      .filter((t) => t.status === status)
      .reduce((a, t) => a + t.orders, 0);
  const metrics = [
    {
      title: "Student accounts",
      value: data.learners,
      link: "customers",
      i: 1,
    },
    {
      title: "Active Standard students",
      value: data.activeStudents,
      link: "subscriptions",
      i: 2,
    },
    { title: "Paid orders", value: count("paid"), link: "payments", i: 3 },
    {
      title: "Needs support",
      value: count("needs_support"),
      link: "reports",
      i: 9,
    },
  ];
  const total = data.coverage.reduce((a, c) => a + c.students, 0);
  let n = 0;
  const stops = data.coverage.map((c, i) => {
    const start = n;
    n += (100 * c.students) / total;
    return shades[i % shades.length] + " " + start + "% " + n + "%";
  });
  return (
    <>
      <div className="od-line od-info">
        <span>Updated {stamp(data.asOf, true)} UTC</span>
        <span>Sandbox payments are simulated</span>
      </div>
      <div className="od-metrics">
        {metrics.map(({ title, value, link, i }) => (
          <Link key={title} to={"/admin/" + link} className="od-box">
            <span className="od-icon">
              <Icon i={i} />
            </span>
            <span>
              {title}
              <strong>{value.toLocaleString("en-GB")}</strong>
            </span>
            <Icon i={10} />
          </Link>
        ))}
      </div>
      <div className="od-panels">
        <Revenue data={data} />
        <section className="od-box">
          <div className="od-line">
            <h2>Active subscriptions</h2>
            <Link aria-label="View subscriptions" to="/admin/subscriptions">
              <Icon i={10} />
            </Link>
          </div>
          <div
            className="od-ring"
            style={{
              background: total
                ? "conic-gradient(" + stops.join(",") + ")"
                : "#e7edf2",
            }}
          >
            <div>
              <strong>{total}</strong>Active
            </div>
          </div>
          {data.coverage.length ? (
            data.coverage.map((c, i) => (
              <div className="od-key" key={c.certificationId + c.feature}>
                <i style={{ background: shades[i % shades.length] }} />
                {c.exam} · {c.feature === "standard" ? "Standard" : "Pro"}
                <b>{c.students}</b>
              </div>
            ))
          ) : (
            <p>No active subscriptions</p>
          )}
          <div className="od-foot">
            {data.coverage.reduce((a, c) => a + c.expiring, 0)} ending within 30
            days
          </div>
        </section>
        <section className="od-box">
          <div className="od-line">
            <h2>Recent transactions</h2>
            <Link to="/admin/payments">
              All payments <Icon i={10} />
            </Link>
          </div>
          {!data.orders.length && <p>No orders yet.</p>}
          {data.orders.slice(0, 5).map((o) => (
            <article key={o.id} className="od-row">
              <div>
                <b>
                  {o.exam} · {o.sku}
                </b>
                <small>{stamp(o.created, true)} UTC</small>
              </div>
              <span className={"od-tag od-" + o.status}>
                {o.status.replaceAll("_", " ")}
              </span>
              <b>{format(o.amount, o.currency)}</b>
              <button
                aria-label={"Find student for " + o.id}
                onClick={() => open(o.id)}
              >
                <Icon i={10} />
              </button>
            </article>
          ))}
        </section>
        <section className="od-box">
          <div className="od-line">
            <h2>Student activity</h2>
            <Link to="/admin/customers" aria-label="Open students">
              <Icon i={10} />
            </Link>
          </div>
          {!data.activity.length && <p>No recent activity.</p>}
          {data.activity.map((a, i) => (
            <div className="od-event" key={i}>
              <span className="od-icon">
                <Icon
                  i={a.kind === "mock" ? 13 : a.kind === "practice" ? 12 : 1}
                />
              </span>
              <div>
                <b>
                  {a.kind === "joined"
                    ? "Student registered"
                    : a.exam +
                      (a.kind === "mock"
                        ? " mock started"
                        : " practice started")}
                </b>
                <small>{stamp(a.at, true)} UTC</small>
              </div>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
