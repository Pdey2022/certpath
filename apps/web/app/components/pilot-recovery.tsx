import { useEffect, useState } from "react";

async function readResult(response: Response): Promise<Record<string, unknown>> {
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) throw Error();
  return data as Record<string, unknown>;
}

const root = "/api/auth/staging/recovery/";
export function PilotRecovery({ bind }: { bind: boolean }) {
  const [enabled, enable] = useState(false);
  const [busy, pending] = useState(false);
  const [id, challenge] = useState("");
  const [error, fail] = useState("");
  const [result, finish] = useState("");
  useEffect(() => {
    if (window.location.origin !== "https://learner-auth-staging.certpath.workers.dev") return;
    const controller = new AbortController();
    fetch(root + "status", { signal: controller.signal, cache: "no-store", redirect: "error" })
      .then(async r => { if (r.ok && (await readResult(r)).available === true) enable(true); })
      .catch(() => enable(false));
    const clear = () => { finish(""); challenge(""); fail(""); };
    window.addEventListener("pagehide", clear);
    return () => { controller.abort(); window.removeEventListener("pagehide", clear); };
  }, []);
  if (!enabled) return null;

  async function submit(data: FormData) {
    if (busy) return;
    pending(true);
    fail("");
    try {
      const csrf = await fetch("/api/auth/staging/csrf", { cache: "no-store", redirect: "error" });
      if (!csrf.ok) throw Error();
      const { csrfToken } = await readResult(csrf);
      if (typeof csrfToken !== "string" || !csrfToken) throw Error();
      const action = id ? (bind ? "confirm-binding" : "confirm") : (bind ? "start-binding" : "request");
      const response = await fetch(root + action, {
        method: "POST", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify(id ? { id, code: String(data.get("code")).trim().toLowerCase() }
          : bind ? { consent: data.has("consent") } : {}),
      });
      if (!response.ok) throw Error();
      const value = await readResult(response);
      if (!id && typeof value.id === "string") challenge(value.id);
      else if (id && bind && value.bound === true) finish("verified");
      else if (id && !bind && typeof value.password === "string") finish(value.password);
      else throw Error();
    } catch {
      fail(id ? "Could not confirm the code. Check it or request a new one." : "Recovery is unavailable. Try again later.");
    } finally { pending(false); }
  }

  return <details className="card setup-card">
    <summary>{bind ? "Set up recovery email" : "Recover my pilot password"}</summary>
    {result ? bind ? <p role="status">Recovery email verified.</p> : <>
      <p role="status">Your previous sessions have ended. Save this new password now and sign in with your existing pilot address.</p>
      <code style={{ overflowWrap: "anywhere" }}>{result}</code>
      <p><button type="button" onClick={() => { finish(""); challenge(""); window.location.replace("/sign-in"); }}>I've saved it. Return to sign in</button></p>
    </> : <form className="editor-form" key={id} onSubmit={e => {
      e.preventDefault(); void submit(new FormData(e.currentTarget));
    }}>
      {id ? <>
        <p>If eligible, check your approved mailbox. {bind ? "Verify in this session within five minutes of signing in." : "Codes expire after 10 minutes."} Wait at least one minute before requesting another.</p>
        <label>Verification code <input name="code" required autoComplete="one-time-code" pattern="[a-fA-F0-9]{8}" maxLength={8} /></label>
      </> : bind ? <>
        <p>Sign in again if five minutes or more have passed since you signed in.</p>
        <label><input type="checkbox" required name="consent" /> I agree to use my approved private mailbox for account recovery.</label>
      </> : <p>Use your verified recovery mailbox. Confirming the code replaces your password and signs you out on all devices.</p>}
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={busy}>{busy ? "Please wait…" : id ? (bind ? "Verify email" : "Replace password") : "Send verification code"}</button>
      {id && <button type="button" disabled={busy} onClick={() => { challenge(""); fail(""); }}>Start again</button>}
    </form>}
  </details>;
}
