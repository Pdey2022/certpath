import { learnerOrigin } from "../lib/learner-origin";
import { registrationEnabled } from "../../workers/learner-email";
import { LearnerAuthShell, resolveLearnerView } from "../components/learner-auth-shell";
import { EmailPilot } from "../components/email-pilot";
import { cloudflareContext } from "../lib/cloudflare-context";
import { useLoaderData } from "react-router";
import { PilotRecovery } from "../components/pilot-recovery";
import { useEffect, useState, type FormEvent } from "react";
import type { Route } from "./+types/learner-sign-in";
import { Link, useNavigate, useSearchParams } from "react-router";
import {
  getGoogleSignInPreflight,
  isGoogleSignInOrigin,
  isStagingLearnerAuth,
  LearnerAuthApiError,
  registerLearner,
  requestLearnerSignInLink,
  signInLearner,
} from "../lib/learner-auth-api";
import {
  PublicLayout,
  useLearnerSignInAvailability,
} from "../components/public-layout";

export function loader({ request,context }: Route.LoaderArgs) {
  const env = context.get(cloudflareContext).env as {PILOT_EMAIL_MODE?:string;LEARNER_REGISTRATION?:string;LEARNER_RECOVERY?:string};
  if (learnerOrigin(new URL(request.url).origin) && env.PILOT_EMAIL_MODE==="public")
    return {emailMode:true,live:true,registration:registrationEnabled(env),recovery:env.LEARNER_RECOVERY==="true"};
  return {emailMode: new URL(request.url).origin === "https://learner-auth-staging.certpath.workers.dev" &&
    env.PILOT_EMAIL_MODE === "private"};
}

export function headers() {
  return {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  };
}

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Learner sign in | CertPath" },
    { name: "robots", content: "noindex,nofollow" },
  ];
}

type AuthMode = "email_link" | "sign_in" | "register";

function messageForError(error: unknown): string {
  if (!(error instanceof LearnerAuthApiError)) {
    return "Sign-in could not be completed. Please try again.";
  }
  if (error.code === "invalid_credentials") {
    return "Email or password is incorrect, or the email has not been verified.";
  }
  if (error.code === "rate_limited") {
    return "Too many attempts. Wait a while before trying again.";
  }
  if (error.code === "synthetic_email_required") {
    return isStagingLearnerAuth()
      ? "Use the pre-provisioned synthetic staging learner account."
      : "Use a synthetic address ending in @example.test for this local proof.";
  }
  return "Sign-in could not be completed. Please try again.";
}

function googleErrorMessage(code: string): string {
  if (code === "not_invited") {
    return "This Google account is not invited to the CertPath pilot.";
  }
  if (code === "invalid_identity_token") {
    return "Google sign-in could not be verified. Please try again.";
  }
  if (code === "provider_error") {
    return "Google sign-in did not complete. Please try again.";
  }
  return "Google sign-in could not be completed. Please try again.";
}

type GoogleAvailability = "checking" | "enabled" | "disabled";

function useGoogleSignInAvailability(enabled: boolean): GoogleAvailability {
  const [availability, setAvailability] = useState<GoogleAvailability>(
    enabled ? "checking" : "disabled",
  );
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void getGoogleSignInPreflight()
      .then((result) => {
        if (active) {
          setAvailability(result.signInEnabled ? "enabled" : "disabled");
        }
      })
      .catch(() => {
        if (active) setAvailability("disabled");
      });
    return () => {
      active = false;
    };
  }, [enabled]);
  return availability;
}

function LearnerSignInContent() {
  const info=useLoaderData<typeof loader>();
  const emailMode=info?.emailMode===true;
  const live=!!info && "live" in info && info.live===true;
  const registration=!live || ("registration" in info && info.registration===true);
  const recovery=!live || ("recovery" in info && info.recovery===true);
  const availability = useLearnerSignInAvailability();
  const passwordAvailability = availability.password;
  const emailLinkAvailability = availability.emailLink;
  const isStaging = live || isStagingLearnerAuth();
  const googleEnabled = isGoogleSignInOrigin();
  const googleAvailability = useGoogleSignInAvailability(googleEnabled);
  const [searchParams] = useSearchParams();
  const googleError = searchParams.get("error");
  const navigate = useNavigate();
  const [selectedMode, setSelectedMode] = useState<AuthMode | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [issued, setIssued] = useState(false);
  const [visible, setVisible] = useState(false);
  const pilot = live || isStaging && window.location.origin === "https://learner-auth-staging.certpath.workers.dev";
  const [message, setMessage] = useState("");

  const passwordEnabled = passwordAvailability === "enabled";
  const emailLinkEnabled = emailLinkAvailability === "enabled";
  const closedState: "checking" | "unconfirmed" | "disabled" =
    passwordAvailability === "checking" ||
    emailLinkAvailability === "checking" ||
    googleAvailability === "checking"
      ? "checking"
      : !googleEnabled &&
          (passwordAvailability === "unavailable" ||
            emailLinkAvailability === "unavailable")
        ? "unconfirmed"
        : "disabled";
  const mode: AuthMode =
    selectedMode ?? (emailLinkEnabled ? "email_link" : "sign_in");

  function chooseMode(next: AuthMode) {
    setSelectedMode(next);
    setPassword("");
    setError("");
    setMessage("");
  }

  async function createPilotAccount() {
    setBusy(true);
    setError("");
    try {
      const csrf = await fetch("/api/auth/staging/csrf", { cache: "no-store" });
      if (!csrf.ok) throw Error();
      const { csrfToken } = await csrf.json() as { csrfToken: string };
      const result = await fetch("/api/auth/staging/register-pilot", {
        method: "POST", headers: { "X-CSRF-Token": csrfToken }, cache: "no-store",
      });
      if (result.status === 409) {
        setError("This pilot has reached its registration limit. Existing learners can still sign in.");
        return;
      }
      if (result.status === 429) {
        setError("Too many accounts created. Please try again later.");
        return;
      }
      if (result.status !== 201) throw Error();
      const account = await result.json() as { email: string; password: string };
      setEmail(account.email);
      setPassword(account.password);
      setIssued(true);
      setVisible(false);
      setMessage("Account created. Save the email and password in your password manager before signing in. Keep these credentials safe. Your generated address cannot receive email.");
    } catch {
      setError("Could not create a pilot account. Please try again later.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setVisible(false);
    try {
      if (mode === "email_link") {
        const result = await requestLearnerSignInLink(email);
        setMessage(result.message);
      } else if (mode === "register") {
        const result = await registerLearner(email);
        setMessage(result.message);
      } else {
        const result = await signInLearner(email, password);
        navigate(result.redirectTo, { replace: true });
      }
    } catch (cause) {
      setError(messageForError(cause));
    } finally {
      if (!issued) setPassword("");
      setBusy(false);
    }
  }

  // Only the live learner origin with the existing public-email mode gets
  // this presentation. Availability and all server feature gates are unchanged.
  if (live) {
    const view=issued?"sign-in":resolveLearnerView(searchParams.get("mode"), registration, recovery);
    return <LearnerAuthShell view={view} registration={registration&&!issued}>
      {!passwordEnabled ? <><h2>Account access</h2><p role="status">{closedState==="checking"?"Checking account access…":"Account access is currently unavailable. Please try again later."}</p></> :
        view!=="sign-in" ? <>
          <EmailPilot key={view} view={view} live registration={registration} recovery={recovery} onReady={(address,secret)=>{
            setEmail(address);
            setPassword(secret);
            setVisible(false);
            setIssued(true);
            setError("");
            setMessage("Email verified. CertPath has generated a secure password for you. Select Show password to save it securely, then sign in.");
          }}/>
          <p className="cp-auth-muted"><Link to="/sign-in">Back to sign in</Link></p>
        </> : <>
          <h2>{issued?"You're verified":"Welcome back"}</h2>
          <p className="cp-auth-muted">{issued?"Save your generated password before continuing.":"Sign in to continue your CISSP preparation."}</p>
          {message && <p className="cp-auth-success" role="status">{message}</p>}
          {error && <p className="cp-auth-error" role="alert">{error}</p>}
          <form className="cp-auth-form" autoComplete="on" onSubmit={submit}>
            <label>Email address<input type="email" name="email" autoComplete="username" required maxLength={254} value={email} onChange={event=>setEmail(event.currentTarget.value)}/></label>
            <div>
              <div className="cp-auth-password-row"><label htmlFor="cp-learner-password">Password</label><button className="cp-auth-text-button" type="button" aria-controls="cp-learner-password" onClick={()=>setVisible(!visible)}>{visible?"Hide password":"Show password"}</button></div>
              <input id="cp-learner-password" type={visible?"text":"password"} name="password" autoComplete={issued?"new-password":"current-password"} required maxLength={1024} value={password} onChange={event=>setPassword(event.currentTarget.value)}/>
            </div>
            {recovery && !issued && <Link to="/sign-in?mode=reset">Forgot password?</Link>}
            <button className="button-primary" disabled={busy} type="submit">{busy?"Please wait…":"Sign in"}</button>
          </form>
          {registration && !issued && <p className="cp-auth-muted">New to CertPath? <Link to="/sign-in?mode=register">Create your free account</Link></p>}
        </>}
    </LearnerAuthShell>;
  }

  return (
    <main id="main-content" className="public-main">
      <section className="hero" aria-labelledby="learner-sign-in-title">
        <p className="eyebrow">Learner access</p>
        <h1 id="learner-sign-in-title">Learner sign in</h1>
        {googleEnabled && googleAvailability === "enabled" && (
          <section className="card setup-card" aria-label="Google sign-in">
            <p className="intro">
              Sign in with the invited Google account for this pilot. CertPath
              links one pre-provisioned learner and creates no new account.
            </p>
            {googleError && (
              <p className="form-errors" role="alert">
                {googleErrorMessage(googleError)}
              </p>
            )}
            <div
              className="button-row"
              role="group"
              aria-label="Google sign-in"
            >
              <a className="button-primary" href="/api/auth/google/start">
                Continue with Google
              </a>
            </div>
          </section>
        )}
        {(passwordEnabled || emailLinkEnabled) && (
          <section className="card setup-card" aria-label="Learner sign-in options">
            <p className="intro">
              {mode === "email_link"
                ? "This pilot is invite-only. Enter the address provisioned for your account and we will send a short-lived, single-use sign-in link. Only synthetic addresses ending in @example.test are accepted locally, and email is delivered only to the local test inbox."
                : live ? "Sign in with your verified email and the password saved in your password manager." : pilot && emailMode ? "Use your invited email address. Existing learners can still sign in below." : pilot
                  ? "New to the private pilot? Create a test account to get a generated email and password. Returning learners can sign in below."
                  : isStaging
                  ? "Sign in with the pre-provisioned synthetic staging learner. Passwords are verified by the isolated staging service."
                  : "This local proof accepts synthetic addresses ending in @example.test. Passwords are verified by CertPath in the local Worker; email is delivered only to the local test inbox. Choose a password when you verify your email."}
            </p>
            {pilot && emailMode && (registration || recovery) && !issued && <EmailPilot live={live} registration={registration} recovery={recovery} onReady={(address,secret)=>{
              setEmail(address);
              setPassword(secret);
              setVisible(false);
              setIssued(true);
              setMessage("Email verified. Save the new password in your password manager, then sign in below.");
            }} />}
            {pilot && !emailMode && !issued && (
              <button type="button" className="button-secondary" disabled={busy} onClick={createPilotAccount}>
                Create pilot account
              </button>
            )}
            {!isStaging && (
              <div className="button-row" role="group" aria-label="Account action">
                {emailLinkEnabled && (
                  <button
                    type="button"
                    className={mode === "email_link" ? "button-primary" : "button-secondary"}
                    aria-pressed={mode === "email_link"}
                    onClick={() => chooseMode("email_link")}
                  >
                    Email link
                  </button>
                )}
                {passwordEnabled && (
                  <>
                    <button
                      type="button"
                      className={mode === "sign_in" ? "button-primary" : "button-secondary"}
                      aria-pressed={mode === "sign_in"}
                      onClick={() => chooseMode("sign_in")}
                    >
                      Password
                    </button>
                    <button
                      type="button"
                      className={mode === "register" ? "button-primary" : "button-secondary"}
                      aria-pressed={mode === "register"}
                      onClick={() => chooseMode("register")}
                    >
                      Create account
                    </button>
                  </>
                )}
              </div>
            )}
            {googleError && !passwordEnabled && (
              <p className="form-errors" role="alert">
                {googleErrorMessage(googleError)}
              </p>
            )}
            {error && <p className="form-errors" role="alert">{error}</p>}
            {message && (
              <p className="card" role="status">
                {message}
              </p>
            )}
            <form className="editor-form" autoComplete={pilot ? "on" : "off"} onSubmit={submit}>
              <div className="form-grid">
                <label>
                  Email address
                  <input
                    type="email"
                    name="email"
                    autoComplete={pilot ? "username" : "off"}
                    required
                    maxLength={254}
                    value={email}
                    onChange={(event) => setEmail(event.currentTarget.value)}
                  />
                </label>
                {(mode === "sign_in" || isStaging) && (
                  <label>
                    Password
                    <input
                      type={visible ? "text" : "password"}
                      name="password"
                      autoComplete={pilot ? "current-password" : "off"}
                      required
                      minLength={1}
                      maxLength={1024}
                      value={password}
                      onChange={(event) => setPassword(event.currentTarget.value)}
                    />
                  </label>
                )}
              </div>
              <div className="button-row">
                {pilot && (
                  <button type="button" className="button-secondary" onClick={() => setVisible(!visible)}>
                    {visible ? "Hide password" : "Show password"}
                  </button>
                )}
                <button className="button-primary" type="submit" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : mode === "email_link"
                      ? "Send sign-in link"
                      : mode === "register" && !isStaging
                        ? "Send verification email"
                        : "Sign in"}
                </button>
                {!isStaging && mode === "sign_in" && (
                  <Link className="button-link" to="/recover-password">
                    Forgot password?
                  </Link>
                )}
              </div>
            </form>
            {pilot && !emailMode && <PilotRecovery bind={false} />}
            {pilot && !emailMode && (
              <details>
                <summary>Having trouble signing back in?</summary>
                <p>
                  Check your password manager for your learner address and password.
                  That address cannot receive reset emails. Creating another account will
                  start a separate study history.
                </p>
                <p>
                  If you used Google, sign in with the same invited Google account.
                  For help, email <a href="mailto:support@certpath.uk">support@certpath.uk</a>.
                  Keep passwords and sign-in codes private.
                </p>
              </details>
            )}
            {!isStaging && (
              <p>
                <Link to="/local-inbox">Open the synthetic local test inbox</Link>
              </p>
            )}
          </section>
        )}
        {!passwordEnabled &&
          !emailLinkEnabled &&
          googleAvailability !== "enabled" &&
          closedState === "checking" && (
            <p className="card" role="status">
              Checking whether learner sign-in is enabled…
            </p>
          )}
        {!passwordEnabled &&
          !emailLinkEnabled &&
          googleAvailability !== "enabled" &&
          closedState === "unconfirmed" && (
            <p className="form-errors" role="alert">
              Sign-in availability could not be confirmed. No sign-in option is
              available right now.
            </p>
          )}
        {!passwordEnabled &&
          !emailLinkEnabled &&
          googleAvailability !== "enabled" &&
          closedState === "disabled" && (
            <p className="card" role="status">
              Learner sign-in is currently disabled.
            </p>
          )}
      </section>
    </main>
  );
}

export default function LearnerSignInRoute() {
  const info=useLoaderData<typeof loader>();
  return (
    <PublicLayout authOnly={!!info && "live" in info && info.live===true}>
      <LearnerSignInContent />
    </PublicLayout>
  );
}