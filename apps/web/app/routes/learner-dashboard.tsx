import { learnerOrigin } from "../lib/learner-origin";
import { learnerCouponVisible, pilotMockAvailable } from "../../workers/learner-email";
import { PilotRecovery } from "../components/pilot-recovery";
import StudyDevices from "../components/study-devices";
import { shopSchema, trialResponse } from "@certpath/contracts";
import { useRef, useState, useEffect } from "react";
import {
  commerceCheckoutAlreadyOpenErrorSchema,
  commerceOffersResponseSchema,
  commerceCheckoutResponseSchema,
  csrfResponseSchema,
} from "@certpath/contracts";
import { cloudflareContext } from "../lib/cloudflare-context";
import type { Route } from "./+types/learner-dashboard";
import { LearnerDashboard } from "../components/learner-dashboard";
import { WorkspaceShell } from "../components/workspace-shell";

export function headers() {
  return {
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  };
}

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Learning dashboard | CertPath" },
    { name: "robots", content: "noindex,nofollow" },
  ];
}

const links = [
  { label: "Dashboard", to: "/app/home" },
  { label: "Protected practice", to: "/app/practice/live" },
  { label: "Timed mock", to: "/app/mock/live" },
  { label: "Synthetic practice demo", to: "/app/practice" },
];

export default function LearnerDashboardRoute({
  loaderData,
}: Route.ComponentProps) {
  const [activated, setActivated] = useState(false);
  return (
    <WorkspaceShell
      title="Learner dashboard"
      mobileNavigation="learner"
      links={links}
      limitedRelease={loaderData.limitedRelease}
      mockAvailable={loaderData.mockAvailable}
    >
      <LearnerDashboard limitedRelease={loaderData.limitedRelease} mockAvailable={loaderData.mockAvailable} key={String(activated)} coupons={loaderData.coupons && !activated}
        shop={"staging" in loaderData && loaderData.staging === true}
        couponForm={<div id="pilot-coupon" tabIndex={-1}><PilotCoupon onActivated={() => setActivated(true)} /></div>} />
      {activated && <p role="status">Standard access activated.</p>}
      {loaderData.limitedRelease ? <section id="my-account" className="card learner-account" tabIndex={-1}>
        <h2>My account & support</h2>
        <p>Manage your registered browsers or contact <a href="mailto:support@certpath.uk">study support</a>.</p>
        <details><summary>Manage study devices</summary><StudyDevices /></details>
        <PilotRecovery bind />
      </section> : <><PilotRecovery bind /><StudyDevices /></>}
      {"staging" in loaderData && loaderData.staging === true ? (
        <div id="pilot-shop" tabIndex={-1}><Shop /></div>
      ) : (
        loaderData.sandboxExam && (
          <SandboxCheckout exam={loaderData.sandboxExam} staging={false} />
        )
      )}
    </WorkspaceShell>
  );
}

export function loader({ request, context }: Route.LoaderArgs) {
  const env: {
    PILOT_COUPONS_ENABLED?: string;
    PILOT_PRACTICE_ENABLED?: string;
    PILOT_MOCKS_ENABLED?: string;
    PILOT_ENTRY_MODE?: string;
    PUBLIC_LEARNER_RELEASE?: string;
    PILOT_REGISTRATION_LIMIT?: string;
    LEARNER_REGISTRATION?: string;
    LEARNER_RECOVERY?: string;
    PILOT_EMAIL_RECIPIENT?: string;
    PILOT_TEST_RECIPIENT?: string;
    PILOT_ACCESS_AUD?: string;
    STAFF_OWNER?: string;
    STRIPE_TEST_KEY?: string;
    COMMERCE_WEBHOOK_SECRET?: string;
    PUBLIC_SITE_ORIGIN?: string;
    PAYMENT_PROVIDER?: string;
    COMMERCE_ENABLED?: string;
    LOCAL_SANDBOX_EXAM?: string;
    STAGING_SANDBOX_EXAM?: string;
    STAGING_LEARNER_AUTH_ENABLED?: string;
  } = context.get(cloudflareContext).env;
  const origin = new URL(request.url).origin;
  const enabled =
    env.PUBLIC_SITE_ORIGIN === origin &&
    env.PAYMENT_PROVIDER === "stripe-test" &&
    env.COMMERCE_ENABLED === "true";
  if (enabled && origin === "https://127.0.0.1:8787") {
    return { sandboxExam: env.LOCAL_SANDBOX_EXAM ?? null, coupons: false, limitedRelease: false, mockAvailable: true };
  }
  const staging =
    enabled &&
    origin === "https://learner-auth-staging.certpath.workers.dev" &&
    env.STAGING_LEARNER_AUTH_ENABLED === "true" &&
    /^(?:sk|rk)_test_[a-zA-Z0-9]{16,}$/.test(env.STRIPE_TEST_KEY ?? "") &&
    /^whsec_[a-zA-Z0-9]{32,}$/.test(env.COMMERCE_WEBHOOK_SECRET ?? "");
  return {
    staging,
    limitedRelease: learnerOrigin(origin),
    mockAvailable: !learnerOrigin(origin) || pilotMockAvailable(env,origin),
    coupons: learnerCouponVisible(env, origin),
    sandboxExam: staging ? (env.STAGING_SANDBOX_EXAM ?? null) : null,
  };
}

function PilotCoupon({ onActivated }: { onActivated: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, report] = useState("");

  return <section className="card">
    <h2>Activate your CISSP Standard code</h2>
    <p>Redeem one code per account for 30 days of Standard access. No card or automatic renewal. Your study history stays with this account.</p>
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      const code = String(new FormData(event.currentTarget).get("code")).trim();
      setBusy(true);
      report("");
      try {
        const csrf = await fetch("/api/practice/csrf", {cache:"no-store"});
        if (!csrf.ok) throw Error();
        const { csrfToken } = csrfResponseSchema.parse(await csrf.json());
        const result = await fetch("/api/practice/coupon", {
          method:"POST", cache:"no-store", headers:{"Content-Type":"application/json","X-CSRF-Token":csrfToken},
          body: JSON.stringify({code}),
        });
        if (result.status === 409) {
          report("Offer unavailable. Check the code, your current access and any pending payment.");
          return;
        }
        const confirmation: unknown = await result.json();
        if (!result.ok || !confirmation || typeof confirmation !== "object" ||
            !("redeemed" in confirmation) || confirmation.redeemed !== true) throw Error();
        onActivated();
      } catch { report("We could not confirm activation. Refresh and check your access before retrying."); }
      finally { setBusy(false); }
    }}>
      <label>Coupon code <input name="code" required minLength={4} maxLength={32} autoComplete="off" /></label>{" "}
      <button className="button-primary" disabled={busy}>{busy ? "Checking…" : "Redeem code"}</button>
    </form>
    <p role="status">{message}</p>

  </section>;
}

function SandboxCheckout({
  exam,
  staging,
}: {
  exam: string;
  staging: boolean;
}) {
  const [catalogue, setCatalogue] =
    useState<ReturnType<typeof commerceOffersResponseSchema.parse>>();
  const [busy, setBusy] = useState(false);
  const attempts = useRef(new Map<string, string>());
  const [message, setMessage] = useState("");
  async function explain(res: Response, step: string) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string };
    } | null;
    const code = body?.error?.code;
    const reason = res.headers.get("X-Sandbox-Checkout");
    const details: Record<string, string> = {
      credentials: "Stripe rejected the sandbox key.",
      permission: "Stripe denied the checkout permission.",
      parameters: "Stripe rejected the checkout details.",
      network: "CertPath could not connect to Stripe.",
      response: "Stripe returned an unexpected session.",
      expiry:
        "This order is too close to expiry. Wait for it to expire before trying again.",
      service: "Stripe is temporarily unavailable.",
    };
    if (reason && Object.hasOwn(details, reason))
      return setMessage(details[reason]);
    if (
      res.redirected ||
      res.status === 401 ||
      res.status === 403 ||
      code === "invalid_csrf" ||
      code === "invalid_origin"
    ) {
      return setMessage(
        "Please refresh and sign in again to verify your session. (" +
          step +
          " " +
          res.status +
          ")",
      );
    }
    if (code === "purchase_not_allowed")
      return setMessage(
        "This plan is no longer available for your account. Refresh your dashboard.",
      );
    setMessage(
      "Could not complete " +
        step +
        " (HTTP " +
        res.status +
        "). Please try again or contact pilot support.",
    );
  }
  async function load(sku?: string) {
    setBusy(true);
    setMessage("");
    let step = "plan lookup";
    try {
      if (!sku) {
        const res = await fetch(
          "/api/commerce/offers?certificationId=" + encodeURIComponent(exam),
        );
        if (!res.ok || res.redirected) return await explain(res, step);
        setCatalogue(commerceOffersResponseSchema.parse(await res.json()));
        return;
      }
      step = "session verification";
      const csrf = await fetch("/api/practice/csrf");
      if (!csrf.ok || csrf.redirected) return await explain(csrf, step);
      const { csrfToken } = csrfResponseSchema.parse(await csrf.json());
      step = "order creation";
      const clientCheckoutKey =
        attempts.current.get(sku) ?? crypto.randomUUID();
      attempts.current.set(sku, clientCheckoutKey);
      let res = await fetch("/api/commerce/checkouts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ certificationId: exam, sku, clientCheckoutKey }),
      });
      let existing: string | undefined;
      if (res.status === 409) {
        const open = commerceCheckoutAlreadyOpenErrorSchema.safeParse(
          await res
            .clone()
            .json()
            .catch(() => null),
        );
        if (open.success) {
          step = "existing order lookup";
          existing = open.data.error.checkoutId;
          res = await fetch(
            "/api/commerce/checkouts/" + encodeURIComponent(existing),
          );
        }
      }
      if (!res.ok || res.redirected) return await explain(res, step);
      step = "order verification";
      const order = commerceCheckoutResponseSchema.parse(await res.json());
      const offer = catalogue?.offers.find((item) => item.sku === sku);
      if (
        !offer ||
        order.sku !== sku ||
        order.currency !== catalogue?.currency ||
        order.totalMinor !== offer.amountMinor ||
        (existing && order.checkoutId !== existing)
      )
        throw Error();
      if (order.status !== "pending" || order.expiresAt <= Date.now()) {
        attempts.current.delete(sku);
        return setMessage(
          "This checkout has closed. Refresh your dashboard to check access before trying again.",
        );
      }
      if (!order.redirectUrl) {
        return setMessage(
          "An order is pending without a payment link. Try again after " +
            new Date(order.expiresAt + 300000).toLocaleTimeString() +
            ".",
        );
      }
      if (!order.redirectUrl.startsWith("https://checkout.stripe.com/"))
        throw Error();
      window.location.assign(order.redirectUrl);
    } catch {
      setMessage(
        "Could not complete " +
          step +
          ". Please refresh or contact pilot support.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card setup-card">
      <h2>
        {staging ? "Membership plans" : "Standard access"} · Stripe sandbox
      </h2>
      <p>
        Choose a fixed term for practice questions and timed mock exams. Use a
        Stripe test card only. No real charge or automatic renewal. Access
        updates after the signed payment confirmation arrives.
      </p>
      <button
        className="button-secondary"
        disabled={busy}
        onClick={() => load()}
      >
        Show test plans
      </button>
      <div className="button-row">
        {catalogue?.offers
          .filter(
            (o) =>
              (staging && o.sku === "pro-3m") ||
              /^standard-(3|6|12)m$/.test(o.sku),
          )
          .map((o) => (
            <button
              key={o.sku}
              className="button-primary"
              disabled={busy || !o.purchasable}
              onClick={() => load(o.sku)}
            >
              {o.sku === "pro-3m" ? "Premium · Pro · 3 months" : o.label} ·{" "}
              {catalogue.currency} {(o.amountMinor / 100).toFixed(2)}
            </button>
          ))}
      </div>
      {catalogue?.offers
        .filter((o) => o.sku === "pro-3m")
        .map((o) => (
          <p key={o.sku}>
            {o.purchasable
              ? "You can upgrade to Premium for 3 months."
              : o.reason === "pro_window_active"
                ? "Premium is already active."
                : o.reason === "standard_too_short"
                  ? "Buy or extend Standard to cover the entire three-month Premium term."
                  : "Premium is unavailable."}{" "}
            Standard remaining · {catalogue.standardRemainingDays} full days.
          </p>
        ))}
      <p role="status">{busy ? "Loading…" : message}</p>
    </section>
  );
}

function Shop() {
  const [items, set] = useState<ReturnType<typeof shopSchema.parse>["items"]>();
  const [id, select] = useState("");
  const [error, fail] = useState(false);
  useEffect(() => {
    fetch("/api/commerce/shop", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const { items } = shopSchema.parse(await res.json());
        set(items);
        select(items[0]?.id ?? "");
      })
      .catch(() => fail(true));
  }, []);
  const item = items?.find((x) => x.id === id);
  if (error) return <p role="alert">Could not load plans. Refresh to retry.</p>;
  if (!items) return <p>Loading plans…</p>;
  if (!item) return <p>No sandbox memberships are currently on sale.</p>;
  return (
    <div className="em bp">
      <section className="od-box em-form">
        <h2>Choose a certification</h2>
        <label>
          Certification
          <select value={id} onChange={(e) => select(e.target.value)}>
            {items.map((x) => (
              <option key={x.id} value={x.id}>
                {x.title}
              </option>
            ))}
          </select>
        </label>
        {item.samples > 0 && (
          <Trial key={id} id={id} days={item.trialDays} count={item.samples} />
        )}
      </section>
      <SandboxCheckout key={id} exam={id} staging />
    </div>
  );
}
function Trial({
  id,
  days,
  count,
}: {
  id: string;
  days: number;
  count: number;
}) {
  const [data, set] = useState<ReturnType<typeof trialResponse.parse>>();
  const [choice, pick] = useState(""),
    [pos, move] = useState(0),
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  async function load(position: number) {
    wait(true);
    fail(false);
    try {
      const csrf = await fetch("/api/practice/csrf");
      const { csrfToken } = csrfResponseSchema.parse(await csrf.json());
      const res = await fetch("/api/commerce/trial", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ certificationId: id, position }),
      });
      if (!res.ok) throw Error();
      set(trialResponse.parse(await res.json()));
      pick("");
      move(position);
    } catch {
      fail(true);
      set(undefined);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="bp-domain">
      <h3>Free sample trial</h3>
      {!data ? (
        <>
          <p>
            Try up to {count} questions for {days} days from your first visit to
            the trial. No card needed. One trial per certification.
          </p>
          <button
            className="button-secondary"
            disabled={busy}
            onClick={() => load(0)}
          >
            Start or resume trial
          </button>
        </>
      ) : (
        <>
          <p>
            Question {pos + 1} of {data.count} · Ends{" "}
            {new Date(data.expires).toLocaleString()}
          </p>
          <h3>{data.stem}</h3>
          {data.options.map((o) => (
            <div key={o.key}>
              <button
                className="button-secondary"
                disabled={busy}
                style={{
                  whiteSpace: "normal",
                  height: "auto",
                  textAlign: "left",
                  marginBottom: 8,
                }}
                aria-pressed={choice === o.key}
                onClick={() => pick(o.key)}
              >
                {o.key}. {o.text}
              </button>
              {choice && (
                <p>
                  {o.correct ? "Correct" : "Incorrect"} · {o.explanation}
                </p>
              )}
            </div>
          ))}
          <div className="qb-nav">
            <button
              className="button-secondary"
              disabled={busy || pos === 0}
              onClick={() => load(pos - 1)}
            >
              Previous
            </button>
            <button
              className="button-primary"
              disabled={busy || pos + 1 >= data.count}
              onClick={() => load(pos + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
      {error && (
        <p role="alert">
          Trial unavailable. Check Study devices for an active session elsewhere and refresh to check your plan.
        </p>
      )}
    </div>
  );
}
