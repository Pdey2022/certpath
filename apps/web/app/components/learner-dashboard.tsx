import { loadPlan, type StudyPreferences } from "../lib/learner-practice-api";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import {
  getLearnerDashboard,
  LearnerPracticeApiError,
  signOutLearner,
  type LearnerDashboard,
} from "../lib/learner-practice-api";

function errorMessage(error: unknown): string {
  if (!(error instanceof LearnerPracticeApiError)) {
    return "Your progress is temporarily unavailable. Try loading it again.";
  }
  if (error.status === 401) {
    return "Your session is missing or expired. Sign in through the configured account provider to continue.";
  }
  if (error.status === 403 && error.code === "access_required") {
    return "Active Standard access is required to view protected progress.";
  }
  if (error.status === 0)
    return "The network is unavailable. Try loading your progress again.";
  return "Your progress is temporarily unavailable. Try loading it again.";
}

function attemptUrl(
  kind: "practice" | "timed_mock",
  attemptId: string,
): string {
  const path = kind === "practice" ? "/app/practice/live" : "/app/mock/live";
  return `${path}?attemptId=${encodeURIComponent(attemptId)}`;
}

function deadlineLabel(deadlineAt: number, now: number): string {
  if (deadlineAt <= now) {
    return "Deadline passed. Open this mock to check its finalized result.";
  }
  const date = new Date(deadlineAt);
  return `Deadline ${new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date)}`;
}

function AttemptCard({
  group,
  attempt,
}: {
  group: LearnerDashboard["groups"][number];
  attempt:
    | LearnerDashboard["groups"][number]["resumable"][number]
    | LearnerDashboard["groups"][number]["completed"][number];
}) {
  const timedMock = attempt.kind === "timed_mock";
  const label = timedMock ? "Timed mock" : "Untimed practice";
  const completed = attempt.state === "completed";
  const href = attemptUrl(attempt.kind, attempt.id);

  return (
    <article className="card learner-dashboard-attempt">
      <div>
        <p className="eyebrow">{label}</p>
        <h4>
          {completed
            ? "Completed attempt"
            : `${attempt.answeredCount} of ${attempt.questionCount} answered`}
        </h4>
        <p>
          {completed
            ? attempt.correctCount === undefined
              ? "Score unavailable"
              : `${attempt.correctCount} / ${attempt.questionCount} correct`
            : `Question ${Math.min(attempt.currentPosition + 1, attempt.questionCount)} of ${attempt.questionCount}`}
        </p>
        {timedMock && attempt.deadlineAt !== undefined && !completed && (
          <p>{deadlineLabel(attempt.deadlineAt, Date.now())}</p>
        )}
        {completed && attempt.completedAt !== null && (
          <p>
            Completed{" "}
            {new Intl.DateTimeFormat(undefined, {
              dateStyle: "medium",
              timeStyle: "short",
            }).format(attempt.completedAt)}
          </p>
        )}
        {!completed && (
          <progress
            value={attempt.answeredCount}
            max={attempt.questionCount}
            aria-label={`${label}: ${attempt.answeredCount} of ${attempt.questionCount} questions answered`}
          />
        )}
      </div>
      <Link
        className="button-primary learner-dashboard-open"
        to={href}
        aria-label={`${completed ? "View" : "Resume"} ${label.toLowerCase()} for ${group.certificationName} ${group.versionKey}`}
      >
        {completed ? "View result" : "Resume"}
      </Link>
    </article>
  );
}

type ExamGroup = LearnerDashboard["groups"][number];

function StudyPlan({ group, limitedRelease = false, mockAvailable = !limitedRelease }: { group: ExamGroup; limitedRelease?: boolean; mockAvailable?: boolean }) {
  const current = group.readiness?.isCurrent ? group.readiness : null;
  const focus = current?.nextAction;
  const query = new URLSearchParams({
    exam: group.certificationId,
    version: group.examVersionId,
  });
  const mock = "/app/mock/live?" + query;
  if (focus) query.set("domain", focus.domainId);
  const pending =
    !mockAvailable ? group.resumable.find(a => a.kind === "practice") : group.resumable.find((a) => a.kind === "timed_mock") ?? group.resumable[0];
  return (
    <section className="study-plan">
      <p className="eyebrow">Your next step</p>
      <h3>
        {pending
          ? pending.kind === "timed_mock"
            ? "Check your saved mock"
            : "Finish your practice session"
          : !mockAvailable
            ? "Start your next practice set"
          : !group.readiness
            ? "Build your baseline"
            : !current
              ? "Refresh your readiness"
              : focus
                ? "Practise your priority domain"
                : "Check your consistency"}
      </h3>
      <p>
        {pending
          ? "Open your saved attempt before starting another session."
          : !mockAvailable
            ? "Choose a domain or practise a mix of questions. Review the explanations to build your understanding."
          : !group.readiness
            ? "Try a practice set, then take a timed mock to get your first readiness score."
            : !current
              ? "Take a new timed mock to update your study plan."
              : focus
                ? `Review missed questions in ${focus.title}, then take a timed mock to measure progress.`
                : "Compare your next timed mock with your recent results."}
      </p>
      <div className="study-actions">
        {pending && (
          <Link
            className="button-primary"
            to={attemptUrl(pending.kind, pending.id)}
          >
            Open saved attempt
          </Link>
        )}
        <Link className={!pending && (!mockAvailable || !group.readiness || focus) ? "button-primary" : "button-secondary"} to={"/app/practice/live?" + query}>
          {focus ? "Practise recommended domain" : "Set up practice"}
        </Link>
        {mockAvailable && <Link className={!pending && group.readiness && !focus ? "button-primary" : "button-secondary"} to={mock}>
          Set up timed mock
        </Link>}
      </div>
    </section>
  );
}

function WeeklyPlan({ group, limitedRelease = false }: { group: ExamGroup; limitedRelease?: boolean }) {
  const { certificationId, examVersionId } = group;
  const [plan, setPlan] = useState<StudyPreferences>();
  const [retry, reload] = useState(0);
  const [message, report] = useState("");
  const [saving, busy] = useState(false);
  useEffect(() => {
    let current = true;
    report("");
    setPlan(undefined);
    loadPlan(certificationId, examVersionId).then(
      data => { if (current) setPlan(data); },
      () => { if (current) report("Plan unavailable. You can still use the study links above."); },
    );
    return () => { current = false; };
  }, [certificationId, examVersionId, retry]);
  if (!plan) return message ? <p>{message} <button type="button" onClick={() => reload(retry + 1)}>Retry</button></p>
    : <p role="status">Loading study plan…</p>;

  const { hours, ratings, revision, domains } = plan;
  const level = (id: string) => ratings.find(r => r.domain === id)?.level;
  // Adapt the confidence and smoothed miss weighting from beta-plan.schedule.
  const priority = (d: StudyPreferences["domains"][number]) =>
    3 - (level(d.id) ?? 2) + 3 * (d.answered - d.correct) / (d.answered + 1);
  const focus = domains.filter(d => d.available > 0).sort((a, b) =>
    priority(b) - priority(a) || a.answered - b.answered)[0];
  const sessions = Math.min(hours * 2, 7);
  const minutes = Math.round(hours * 60 / sessions);
  async function save() {
    busy(true);
    report("");
    try {
      setPlan(await loadPlan(certificationId, examVersionId, {
        certificationId, examVersionId, hours, ratings, revision,
      }));
      report("Plan saved.");
    } catch (error) {
      report(error instanceof LearnerPracticeApiError && error.status === 409
        ? "A newer plan exists. Reload before editing again."
        : "Could not save. Check your access and try again.");
    } finally { busy(false); }
  }
  const count = Math.min(5, focus?.available ?? 0);
  return <section className="learner-dashboard-section">
    <p className="eyebrow">Weekly plan</p>
    <h3>{focus ? focus.title : "Choose your study time"}</h3>
    <p>{sessions} sessions of about {minutes} minutes each. Spend the first half practising and the rest reviewing your answers.</p>
    {focus && <>
      <p>{focus.answered === 0
        ? "No completed practice here yet. Start with a short diagnostic."
        : focus.correct < focus.answered
          ? `Review missed concepts. You got ${focus.correct} of ${focus.answered} correct in completed practice.`
          : "Check whether you can explain each answer without guessing."}</p>
      {!group.resumable.length && <Link className="button-secondary" to={"/app/practice/live?" +
        new URLSearchParams({ exam: certificationId, version: examVersionId, domain: focus.id, check: "1", count: String(count) })}>
        Set up a {count}-question check
      </Link>}
      <p>Short checks count as practice. Return after completing one to see your updated results. Readiness comes from timed mocks.</p>
    </>}
    {limitedRelease && <section className="domain-progress" aria-label="Domain practice performance">
      <h3>Practice by domain</h3>
      <p>Accuracy in completed practice; unattempted domains have no score.</p>
      <ul>{domains.map(d => <li key={d.id}><span>{d.title}</span><strong>{d.answered ? `${Math.round(d.correct / d.answered * 100)}% · ${d.correct}/${d.answered} correct` : "Not assessed"}</strong>{d.answered > 0 && <progress value={d.correct} max={d.answered} aria-label={`${d.title} practice accuracy`}/>}</li>)}</ul>
    </section>}
    <details>
      <summary>{revision ? "Edit weekly goal and confidence" : "Personalise my plan"}</summary>
      <fieldset disabled={saving}>
        <legend>Lower confidence and missed answers raise a domain’s priority.</legend>
        <label>Hours per week{" "}
          <select value={hours} onChange={e => { report(""); setPlan({ ...plan, hours: Number(e.target.value) }); }}>
            {Array.from({length: 40}, (_, i) => <option key={i}>{i + 1}</option>)}
          </select>
        </label>
        {domains.map(d => <p key={d.id}>
          <label>{d.title}{" "}
            <select value={level(d.id) ?? 0} onChange={e => {
              const value = Number(e.target.value);
              const next = ratings.filter(r => r.domain !== d.id);
              if (value) next.push({domain: d.id, level: value});
              setPlan({...plan, ratings: next});
              report("");
            }}>
              <option value="0">Unrated</option><option value="1">Low</option>
              <option value="2">Moderate</option><option value="3">High</option>
            </select>
          </label><br />
          {d.answered ? `${d.correct} of ${d.answered} correct` : "No completed practice"}
          {!d.available && " · No questions available"}
        </p>)}
        <button type="button" className="button-primary" onClick={save}>{saving ? "Saving…" : "Save plan"}</button>
      </fieldset>
      <p role="status">{message}</p>
      {message && message !== "Plan saved." && <button type="button" onClick={() => reload(retry + 1)}>Reload saved plan</button>}
    </details>
  </section>;
}

function RecentProgress({ group }: { group: ExamGroup }) {
  const [filter, choose] = useState("all");
  const shown = group.completed.filter(
    (a) => filter === "all" || a.kind === filter,
  );
  return (
    <section className="learner-dashboard-section">
      <h3>Recent progress</h3>
      <div className="study-progress">
        {(["practice", "timed_mock"] as const).map((kind) => {
          const attempts = group.completed.filter(
            (a) => a.kind === kind && a.correctCount !== undefined,
          );
          const total = attempts.reduce((sum, a) => sum + a.questionCount, 0);
          const correct = attempts.reduce(
            (sum, a) => sum + (a.correctCount ?? 0),
            0,
          );
          const trend = attempts.slice(0, 5).reverse();
          return (
            <article className="study-stat" key={kind}>
              <h4>
                {kind === "practice"
                  ? "Practice accuracy"
                  : "Timed mock accuracy"}
              </h4>
              {total ? (
                <>
                  <strong>{Math.round((100 * correct) / total)}%</strong>
                  <p>
                    {correct} of {total} correct across {attempts.length}{" "}
                    {attempts.length === 1 ? "attempt" : "attempts"}
                  </p>
                  <div className="study-bars">
                    {trend.map((a) => {
                      const value = Math.round(
                        (100 * a.correctCount!) / a.questionCount,
                      );
                      const date = new Date(
                        a.completedAt ?? a.updatedAt,
                      ).toLocaleDateString("en-GB", {
                        day: "numeric",
                        month: "short",
                      });
                      return (
                        <Link
                          key={a.id}
                          to={attemptUrl(kind, a.id)}
                          aria-label={`Review ${kind === "practice" ? "practice" : "mock"} from ${date} at ${value}%`}
                        >
                          <span>{value}%</span>
                          <span className="study-track">
                            <span style={{ height: value + "%" }} />
                          </span>
                          <small>{date}</small>
                        </Link>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p>No scored attempts yet.</p>
              )}
            </article>
          );
        })}
      </div>
      <small>
        Based on recent completed attempts for this exam version. Select a bar
        to review one of your last five results in each mode, oldest first.
      </small>
      <div className="study-actions">
        <h3>Recent completed attempts</h3>
        <label>
          Show results{" "}
          <select value={filter} onChange={(e) => choose(e.target.value)}>
            <option value="all">All attempts</option>
            <option value="practice">Practice only</option>
            <option value="timed_mock">Timed mocks only</option>
          </select>
        </label>
      </div>
      <div className="learner-dashboard-attempts">
        {shown.length === 0 && (
          <p role="status">No recent results for this mode.</p>
        )}
        {shown.map((attempt) => (
          <AttemptCard
            key={attempt.kind + ":" + attempt.id}
            group={group}
            attempt={attempt}
          />
        ))}
      </div>
    </section>
  );
}

function readinessBandLabel(band: "low" | "medium" | "ready"): string {
  if (band === "ready") return "In form";
  return band === "medium" ? "Building up" : "Early days";
}

function basisLine(basis: {
  mocks: number;
  questions: number;
  blueprintWeighted: boolean;
}): string {
  const mocks = basis.mocks === 1 ? "1 mock" : `${basis.mocks} mocks`;
  const questions =
    basis.questions === 1 ? "1 question" : `${basis.questions} questions`;
  return `${mocks}, ${questions}${
    basis.blueprintWeighted ? ", blueprint-weighted" : ""
  }`;
}

function ReadinessPanel({
  group, limitedRelease = false, mockAvailable = !limitedRelease,
}: {
  group: LearnerDashboard["groups"][number]; limitedRelease?: boolean; mockAvailable?: boolean;
}) {
  const readiness = group.readiness;

  if (!readiness) {
    return (
      <section className="card learner-dashboard-section">
        <h3>Readiness</h3>
        <p>
          {!mockAvailable ? "Timed mock exams are not available in this release yet. Your practice accuracy is shown separately." : "No timed mock yet. Readiness appears once you have completed one — practice alone cannot raise it."}
        </p>
      </section>
    );
  }

  if (!readiness.isCurrent) {
    return (
      <section className="card learner-dashboard-section">
        <h3>Readiness</h3>
        <p>
          Your last readiness check is more than 14 days old, so it no longer
          counts. Sit another timed mock to refresh it.
        </p>
      </section>
    );
  }

  return (
    <section className="card learner-dashboard-section">
      <h3>Readiness</h3>
      <p>
        <strong>{readinessBandLabel(readiness.band)}</strong> ·{" "}
        {readiness.score}% · {basisLine(readiness.basis)}
      </p>
      <p>
        {readiness.isReady
          ? "You have met the readiness rule for this exam."
          : "Keep going: the readiness rule needs more consistent mock results."}
      </p>
      <progress
        max={100}
        value={readiness.score}
        aria-label="Study readiness"
      />
      <details>
        <summary>How is readiness calculated?</summary>
        <p>
          Score at least 70% overall and 55% in every domain in two of your last
          three timed mocks. You can also qualify with 75% question coverage and
          at least 65% on your latest mock.
        </p>
        <p>
          This study indicator is valid for 14 days and does not predict an
          official exam result.
        </p>
      </details>
      {readiness.nextAction && (
        <p>
          Focus on <strong>{readiness.nextAction.title}</strong> ·{" "}
          {readiness.nextAction.questions
            ? `${readiness.nextAction.accuracy}% across ${readiness.nextAction.questions} questions`
            : "No questions assessed yet"}{" "}
          · {readiness.nextAction.blueprintWeight}% of the study blueprint
        </p>
      )}
      {!limitedRelease && group.access.state === "active" &&
        readiness.isReady &&
        readiness.proPrompt && (
          <p>
            Pro is available for this exam while your Standard access covers a
            full Pro term.
          </p>
        )}
    </section>
  );
}

function StudySnapshot({ group, limitedRelease = false }: { group: ExamGroup; limitedRelease?: boolean }) {
  const practice = group.completed.filter(a => a.kind === "practice").length;
  const mocks = group.completed.filter(a => a.kind === "timed_mock").length;
  const check = group.readiness;
  const scored = group.completed.filter(a => a.kind === "practice" && a.correctCount !== undefined);
  const answered = group.completed.filter(a => a.kind === "practice").reduce((sum, a) => sum + a.answeredCount, 0);
  const total = scored.reduce((sum, a) => sum + a.questionCount, 0);
  const correct = scored.reduce((sum, a) => sum + (a.correctCount ?? 0), 0);
  return (
    <section className="study-snapshot" aria-label="Your study snapshot">
      <dl>
        <div><dt>Recent practice sets</dt><dd>{practice}</dd></div>
        {limitedRelease ? <><div><dt>Questions answered</dt><dd>{answered}</dd></div><div><dt>Practice accuracy</dt><dd>{total ? `${Math.round(100 * correct / total)}%` : "Not assessed"}</dd></div></> : <><div><dt>Recent timed mocks</dt><dd>{mocks}</dd></div><div><dt>Readiness check</dt><dd>{!check ? "No result" : check.isCurrent ? "Current" : "Out of date"}</dd></div></>}
      </dl>
      <details>
        <summary>How to use these results</summary>
        <p>Counts cover completed attempts in your recent history for this exam version. Practice helps you review mistakes. Timed mocks measure readiness.</p>
        <p>A readiness score guides your study and cannot predict an exam pass.</p>
      </details>
    </section>
  );
}

export function LearnerDashboard({ coupons = false, shop = false, couponForm, limitedRelease = false, mockAvailable = !limitedRelease }: { coupons?: boolean; couponForm?: React.ReactNode; shop?: boolean; limitedRelease?: boolean; mockAvailable?: boolean }) {
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState<LearnerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setError("");
    try {
      setDashboard(await getLearnerDashboard());
    } catch (cause) {
      setError(errorMessage(cause));
      setDashboard(null);
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOutLearner();
      navigate("/sign-in", { replace: true });
    } catch {
      setSignOutError("Unable to sign out right now. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  useEffect(() => {
    void loadDashboard();
  }, []);

  return (
    <section className="learner-dashboard" aria-busy={loading}>
      <header className={limitedRelease ? "learner-welcome" : undefined}>
      {!limitedRelease && <p className="eyebrow">Protected learner workspace</p>}
      <div><h1>Your learning dashboard</h1>
      <p className="intro">{limitedRelease ? "Pick up where you left off and build confidence one study session at a time." : "Resume saved attempts or review your recent results by certification and exam version."}</p></div>
      {!limitedRelease && <button
        className="button-secondary"
        type="button"
        onClick={() => void signOut()}
        disabled={signingOut}
      >
        {signingOut ? "Signing out…" : "Sign out"}
      </button>}</header>
      {signOutError && (
        <p className="form-errors" role="alert">
          {signOutError}
        </p>
      )}

      {loading && (
        <p className="card" role="status">
          Loading your study progress…
        </p>
      )}

      {error && (
        <div className="form-errors" role="alert">
          <p>{error}</p>
          <button
            className="button-secondary"
            type="button"
            onClick={() => void loadDashboard()}
          >
            Retry loading progress
          </button>
        </div>
      )}

      {!loading && !error && dashboard && (!limitedRelease || (coupons && dashboard.couponAvailable && dashboard.groups.length > 0) || shop) && (
        <nav className="study-actions" aria-label="Membership and help">
          {coupons && dashboard.couponAvailable && <a href="#pilot-coupon">Redeem a Standard code</a>}
          {shop && <a href="#pilot-shop">Compare test plans</a>}
          {!limitedRelease && <a href="mailto:support@certpath.uk">Get study support</a>}
        </nav>
      )}

      {!loading && !error && dashboard?.groups.length === 0 && (
        <section className="card learner-dashboard-empty">
          <h2>{limitedRelease ? "Unlock your certification practice" : "No active exam access"}</h2>
          <p>
            {limitedRelease ? "You do not have an active Standard membership. Your saved study history stays with your account." : "No certification currently has active Standard access. Protected progress is retained, but is unavailable until access is restored."}
          </p>
          {limitedRelease && coupons && dashboard.couponAvailable && <a className="button-primary" href="#pilot-coupon">Redeem your Standard code</a>}
        </section>
      )}

      {!loading && !error && dashboard && dashboard.groups.length > 0 && (
        <div className="learner-dashboard-groups">
          {dashboard.groups.map((group) => (
            <section
              className="learner-dashboard-group"
              key={`${group.certificationId}:${group.examVersionId}`}
              aria-labelledby={`dashboard-${group.certificationId}-${group.examVersionId}`}
            >
              <header className="learner-dashboard-group-heading">
                {!limitedRelease && <p className="eyebrow">Authorized exam</p>}
                <h2
                  id={`dashboard-${group.certificationId}-${group.examVersionId}`}
                >
                  {group.certificationName}
                </h2>
                {limitedRelease ? <div className="learner-membership"><strong>Standard · {group.access.state === "active" ? "Active" : "Ended"}</strong>{group.access.state === "active" && group.access.endsAt != null && <span>Access until {new Intl.DateTimeFormat("en-GB", {dateStyle:"medium"}).format(group.access.endsAt)}</span>}</div> : <p>{group.versionKey} · {group.examVersionTitle}</p>}
              </header>
              {!limitedRelease && <StudySnapshot group={group} />}

              {group.access.state !== "active" && (
                <p className="card" role="status">
                  Your access ended. Read-only for{" "}
                  {group.access.graceDaysRemaining}{" "}
                  {group.access.graceDaysRemaining === 1 ? "day" : "days"} —
                  renew to start new practice or mocks.
                </p>
              )}

              {group.access.state === "active" && <StudyPlan group={group} limitedRelease={limitedRelease} mockAvailable={mockAvailable} />}
              {limitedRelease && <StudySnapshot group={group} limitedRelease />}
              {group.access.state === "active" && <WeeklyPlan key={JSON.stringify([group.certificationId, group.examVersionId])} group={group} limitedRelease={limitedRelease} />}
              <ReadinessPanel group={group} limitedRelease={limitedRelease} mockAvailable={mockAvailable} />

              {group.resumable.some(a => mockAvailable || a.kind === "practice") && (
                <div className="learner-dashboard-section">
                  <h3>Continue where you left off</h3>
                  <div className="learner-dashboard-attempts">
                    {group.resumable.filter(a => mockAvailable || a.kind === "practice").map((attempt) => (
                      <AttemptCard
                        key={`${attempt.kind}:${attempt.id}`}
                        group={group}
                        attempt={attempt}
                      />
                    ))}
                  </div>
                </div>
              )}

              {!mockAvailable && [...group.resumable, ...group.completed].some(a => a.kind === "timed_mock") && <p>Your previous mock history is retained. Mock review will be available when timed mocks are enabled.</p>}
              {group.completed.some(a => mockAvailable || a.kind === "practice") && <RecentProgress group={!mockAvailable ? {...group, completed: group.completed.filter(a => a.kind === "practice")} : group} />}

              {group.resumable.length === 0 && group.completed.length === 0 && (
                <p className="card">
                  No practice or mock attempts for this exam yet.
                </p>
              )}
            </section>
          ))}
        </div>
      )}
      {!loading && !error && coupons && dashboard?.couponAvailable && couponForm}
    </section>
  );
}
