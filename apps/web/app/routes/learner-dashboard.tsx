import { useRef, useState } from "react";
import { commerceCheckoutAlreadyOpenErrorSchema, commerceOffersResponseSchema, commerceCheckoutResponseSchema, csrfResponseSchema } from "@certpath/contracts";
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

export default function LearnerDashboardRoute({ loaderData }: Route.ComponentProps) {
  return (
    <WorkspaceShell
      title="Learner dashboard"
      mobileNavigation="learner"
      links={links}
    >
      <LearnerDashboard />
      {loaderData.sandboxExam && <SandboxCheckout exam={loaderData.sandboxExam} staging={"staging" in loaderData && loaderData.staging === true} />}
    </WorkspaceShell>
  );
}

export function loader({ request, context }: Route.LoaderArgs) {
  const env: { STRIPE_TEST_KEY?: string; COMMERCE_WEBHOOK_SECRET?: string; PUBLIC_SITE_ORIGIN?: string; PAYMENT_PROVIDER?: string; COMMERCE_ENABLED?: string; LOCAL_SANDBOX_EXAM?: string; STAGING_SANDBOX_EXAM?: string; STAGING_LEARNER_AUTH_ENABLED?: string } = context.get(cloudflareContext).env;
  const origin = new URL(request.url).origin;
  const enabled = env.PUBLIC_SITE_ORIGIN === origin &&
    env.PAYMENT_PROVIDER === "stripe-test" && env.COMMERCE_ENABLED === "true";
  if (enabled && origin === "https://127.0.0.1:8787") {
    return { sandboxExam: env.LOCAL_SANDBOX_EXAM ?? null };
  }
  const staging = enabled && origin === "https://learner-auth-staging.certpath.workers.dev" &&
    env.STAGING_LEARNER_AUTH_ENABLED === "true" &&
    /^(?:sk|rk)_test_[a-zA-Z0-9]{16,}$/.test(env.STRIPE_TEST_KEY ?? "") &&
    /^whsec_[a-zA-Z0-9]{32,}$/.test(env.COMMERCE_WEBHOOK_SECRET ?? "");
  return { staging, sandboxExam: staging ? env.STAGING_SANDBOX_EXAM ?? null : null };
}

function SandboxCheckout({ exam, staging }: { exam: string; staging: boolean }) {
  const [catalogue, setCatalogue] = useState<ReturnType<typeof commerceOffersResponseSchema.parse>>();
  const [busy, setBusy] = useState(false);
  const attempts = useRef(new Map<string, string>());
  const [message, setMessage] = useState("");
  async function explain(res: Response, step: string) {
    const body = await res.json().catch(() => null) as { error?: { code?: string } } | null;
    const code = body?.error?.code;
    const reason = res.headers.get("X-Sandbox-Checkout");
    const details: Record<string, string> = {
      credentials: "Stripe rejected the sandbox key.",
      permission: "Stripe denied the checkout permission.",
      parameters: "Stripe rejected the checkout details.",
      network: "CertPath could not connect to Stripe.",
      response: "Stripe returned an unexpected session.",
      expiry: "This order is too close to expiry. Wait for it to expire before trying again.",
      service: "Stripe is temporarily unavailable.",
    };
    if (reason && Object.hasOwn(details, reason)) return setMessage(details[reason]);
    if (res.redirected || res.status === 401 || res.status === 403 || code === "invalid_csrf" || code === "invalid_origin") {
      return setMessage("Please refresh and sign in again to verify your session. (" + step + " " + res.status + ")");
    }
    if (code === "purchase_not_allowed") return setMessage("This plan is no longer available for your account. Refresh your dashboard.");
    setMessage("Could not complete " + step + " (HTTP " + res.status + "). Please try again or contact pilot support.");
  }
  async function load(sku?: string) {
    setBusy(true);
    setMessage("");
    let step = "plan lookup";
    try {
      if (!sku) {
        const res = await fetch("/api/commerce/offers?certificationId=" + encodeURIComponent(exam));
        if (!res.ok || res.redirected) return await explain(res, step);
        setCatalogue(commerceOffersResponseSchema.parse(await res.json()));
        return;
      }
      step = "session verification";
      const csrf = await fetch("/api/practice/csrf");
      if (!csrf.ok || csrf.redirected) return await explain(csrf, step);
      const { csrfToken } = csrfResponseSchema.parse(await csrf.json());
      step = "order creation";
      const clientCheckoutKey = attempts.current.get(sku) ?? crypto.randomUUID();
      attempts.current.set(sku, clientCheckoutKey);
      let res = await fetch("/api/commerce/checkouts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ certificationId: exam, sku, clientCheckoutKey }),
      });
      let existing: string | undefined;
      if (res.status === 409) {
        const open = commerceCheckoutAlreadyOpenErrorSchema.safeParse(await res.clone().json().catch(() => null));
        if (open.success) {
          step = "existing order lookup";
          existing = open.data.error.checkoutId;
          res = await fetch("/api/commerce/checkouts/" + encodeURIComponent(existing));
        }
      }
      if (!res.ok || res.redirected) return await explain(res, step);
      step = "order verification";
      const order = commerceCheckoutResponseSchema.parse(await res.json());
      const offer = catalogue?.offers.find(item => item.sku === sku);
      if (!offer || order.sku !== sku || order.currency !== catalogue?.currency ||
          order.totalMinor !== offer.amountMinor || (existing && order.checkoutId !== existing)) throw Error();
      if (order.status !== "pending" || order.expiresAt <= Date.now()) {
        attempts.current.delete(sku);
        return setMessage("This checkout has closed. Refresh your dashboard to check access before trying again.");
      }
      if (!order.redirectUrl) {
        return setMessage("An order is pending without a payment link. Try again after " +
          new Date(order.expiresAt + 300000).toLocaleTimeString() + ".");
      }
      if (!order.redirectUrl.startsWith("https://checkout.stripe.com/")) throw Error();
      window.location.assign(order.redirectUrl);
    } catch {
      setMessage("Could not complete " + step + ". Please refresh or contact pilot support.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="card setup-card">
    <h2>{staging ? "CISSP Standard" : "Standard access"} · Stripe sandbox</h2>
    <p>Choose a fixed term for practice questions and timed mock exams. Use a Stripe test card only. No real charge or automatic renewal.
      Access updates after the signed payment confirmation arrives.</p>
    <button className="button-secondary" disabled={busy} onClick={() => load()}>Show test plans</button>
    <div className="button-row">
      {catalogue?.offers.filter(o => /^standard-(3|6|12)m$/.test(o.sku)).map(o =>
        <button key={o.sku} className="button-primary" disabled={busy || !o.purchasable}
          onClick={() => load(o.sku)}>
          {o.label} · {catalogue.currency} {(o.amountMinor / 100).toFixed(2)}
        </button>)}
    </div>
    <p role="status">{busy ? "Loading…" : message}</p>
  </section>;
}
