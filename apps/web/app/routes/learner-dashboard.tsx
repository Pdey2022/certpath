import { useRef, useState } from "react";
import { commerceOffersResponseSchema, commerceCheckoutResponseSchema, csrfResponseSchema } from "@certpath/contracts";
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
  async function load(sku?: string) {
    setBusy(true);
    setMessage("");
    try {
      if (!sku) {
        const res = await fetch("/api/commerce/offers?certificationId=" + encodeURIComponent(exam));
        if (!res.ok) throw Error();
        setCatalogue(commerceOffersResponseSchema.parse(await res.json()));
        return;
      }
      const csrf = await fetch("/api/practice/csrf");
      if (!csrf.ok) throw Error();
      const { csrfToken } = csrfResponseSchema.parse(await csrf.json());
      const clientCheckoutKey = attempts.current.get(sku) ?? crypto.randomUUID();
      attempts.current.set(sku, clientCheckoutKey);
      const res = await fetch("/api/commerce/checkouts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ certificationId: exam, sku, clientCheckoutKey }),
      });
      if (!res.ok) throw Error();
      const { redirectUrl } = commerceCheckoutResponseSchema.parse(await res.json());
      attempts.current.delete(sku);
      if (!redirectUrl?.startsWith("https://checkout.stripe.com/")) throw Error();
      window.location.assign(redirectUrl);
    } catch {
      setMessage("Could not start checkout. Check your session, sandbox settings and pending orders.");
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
