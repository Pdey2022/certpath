import { certificationGroups } from "../components/certification-groups";
import { useState } from "react";
import type { ToolPage } from "@certpath/contracts";
type Props = {
  security?: () => void;
  row?: ToolPage["rows"][number];
  exams: ToolPage["exams"];
  request: (path: string, body?: object) => Promise<unknown>;
  refresh: () => void;
};
type Pending = {
  id: string;
  email: string;
  purpose: string;
  expires: number;
  role: string;
  exams: string[];
};
type Activity = { at: number; action: string; direction: string };
const labels = {
  invite: "Invite staff",
  pending: "Manage links",
  activity: "Recent activity",
  reset: "Reset password",
  mfa: "Reset MFA",
  reactivate: "Reactivate staff",
  suspend: "Suspend staff",
  replace: "Replace link",
  revoke: "Revoke link",
};
type Action = keyof typeof labels;
const date = (n: number) =>
  new Date(n).toLocaleString("en-GB", { timeZone: "UTC" }) + " UTC";
export function StaffLifecycle({
  security,
  row,
  exams,
  request,
  refresh,
}: Props) {
  const [action, set] = useState<Action>(),
    [selected, choose] = useState<Pending>();
  const [rows, list] = useState<Pending[]>([]),
    [events, load] = useState<Activity[]>([]);
  const [role, assign] = useState("manager"),
    [ids, select] = useState<string[]>([]),
    [email, address] = useState("");
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [copied, copy] = useState(false);
  const [secret, reveal] = useState(""),
    [expiry, expires] = useState(0);
  const info = row?.staff;
  const editable = info && !info.self && row?.editable && info.revision;
  const path = "/commerce/staff-lifecycle";
  const names = (keys: string[]) =>
    exams
      .filter((e) => keys.includes(e.id))
      .map((e) => e.name)
      .join(", ") || "No exams";
  function close() {
    if (secret) refresh();
    set(undefined);
    fail("");
    reveal("");
    copy(false);
    assign("manager");
    select([]);
    address("");
    choose(undefined);
  }
  async function open(a: Action, item?: Pending) {
    set(a);
    choose(item);
    fail("");
    if (a !== "pending" && a !== "activity") return;
    wait(true);
    list([]);
    load([]);
    try {
      const r = (await request(
        path,
        a === "pending" ? { action: a } : { action: a, target: row?.id },
      )) as { rows: Pending[] | Activity[] };
      if (!Array.isArray(r.rows)) throw Error();
      if (a === "pending") list(r.rows as Pending[]);
      else load(r.rows as Activity[]);
    } catch {
      fail("Unable to load records. Close and try again.");
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (busy || !action) return;
    wait(true);
    fail("");
    try {
      const r = (await (action === "mfa"
        ? request("/auth/mfa/reset", {
            userId: row?.id,
            reason: "Verified staff enrolment request",
          })
        : request(path, {
            action,
            confirmed: true,
            ...(action === "invite"
              ? { email, role, exams: role === "manager" ? ids : [] }
              : selected
                ? { id: selected.id }
                : { target: row?.id, revision: info?.revision }),
          }))) as {
        ticket?: string;
        token?: string;
        expiresAt?: number;
        expires?: number;
        ok?: boolean;
      };
      if (r.ticket || r.token) {
        reveal(
          r.ticket ||
            window.location.origin + "/admin/sign-in#setup=" + r.token,
        );
        expires(r.expiresAt || r.expires || 0);
      } else if (r.ok) {
        close();
        refresh();
      } else throw Error();
    } catch (e) {
      fail(
        e instanceof Error && e.message === "409"
          ? action === "mfa"
            ? "An enrolment ticket may already be active. Check before retrying."
            : "Check for an existing account or pending link, then refresh the directory."
          : "Could not confirm this action. Check your session and refresh before trying again.",
      );
    } finally {
      wait(false);
    }
  }
  function button(a: Action, item?: Pending) {
    return (
      <button
        type="button"
        className={a === "invite" ? "button-primary" : "button-secondary"}
        onClick={() => open(a, item)}
      >
        {labels[a]}
      </button>
    );
  }
  const end = (
    <button
      type="button"
      className="button-secondary"
      onClick={close}
      disabled={busy}
    >
      {secret || action === "pending" || action === "activity"
        ? "Close"
        : "Cancel"}
    </button>
  );
  if (!action)
    return (
      <div className="qb-nav">
        {!row ? (
          <>
            {button("invite")}
            {button("pending")}
            {security && (
              <button
                type="button"
                className="button-secondary"
                onClick={security}
              >
                Staff security
              </button>
            )}
          </>
        ) : (
          <>
            {button("activity")}
            {editable && info.state === "active" && (
              <>
                {button("reset")}
                {button("mfa")}
                {button("suspend")}
              </>
            )}
            {editable && info.state === "inactive" && button("reactivate")}
          </>
        )}
      </div>
    );
  return (
    <section className="od-box ot-panel sa-editor" aria-label={labels[action]}>
      <h3>{labels[action]}</h3>
      {error && <p role="alert">{error}</p>}
      {secret ? (
        <>
          <p role="status">
            Shown once. Expires {date(expiry)}. Deliver privately to the
            verified recipient. No email was sent.
          </p>
          <label>
            {action === "mfa" ? "Enrolment ticket" : "Single-use link"}
            <input readOnly value={secret} onFocus={(e) => e.target.select()} />
          </label>
          <div className="qb-nav">
            <button
              type="button"
              className="button-primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(secret);
                  copy(true);
                } catch {
                  fail("Select and copy the value manually.");
                }
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
            {end}
          </div>
        </>
      ) : action === "pending" || action === "activity" ? (
        <>
          {busy ? (
            <p role="status">Loading…</p>
          ) : (
            !error &&
            (action === "pending" ? (
              <>
                {!rows.length && (
                  <p>No outstanding invitations or password resets.</p>
                )}
                {rows.map((r) => (
                  <section className="od-box ot-panel" key={r.id}>
                    <strong>
                      {r.email} ·{" "}
                      {r.purpose === "invite" ? "Invitation" : "Password reset"}
                    </strong>
                    <p>
                      {r.role === "manager" ? "Manager" : "Global Admin"}{" "}
                      {r.purpose === "invite" &&
                        r.role === "manager" &&
                        " · " + names(r.exams)}
                    </p>
                    <p>
                      {r.expires <= Date.now() ? "Expired" : "Expires"}{" "}
                      {date(r.expires)}
                    </p>
                    <div className="qb-nav">
                      {button("replace", r)}
                      {button("revoke", r)}
                    </div>
                  </section>
                ))}
              </>
            ) : (
              <>
                <p>Up to 50 recent audit events, newest first.</p>
                {!events.length && <p>No activity recorded.</p>}
                {events.map((e, i) => (
                  <div key={i}>
                    <strong>{e.action.replaceAll("_", " ")}</strong>
                    <br />
                    <small>
                      {e.direction} · {date(e.at)}
                    </small>
                  </div>
                ))}
              </>
            ))
          )}
          {end}
        </>
      ) : (
        <form
          className="sa-editor"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy} className="sa-editor">
            {action === "invite" ? (
              <>
                <label>
                  Staff email
                  <input
                    type="email"
                    required
                    maxLength={254}
                    value={email}
                    onChange={(e) => address(e.target.value)}
                  />
                </label>
                <label>
                  Role
                  <select value={role} onChange={(e) => assign(e.target.value)}>
                    <option value="manager">Manager</option>
                    <option value="global_admin">Global Admin</option>
                  </select>
                </label>
                {role === "manager" ? (
                  <>
                    <p>
                      Managers can support all students. Choose the
                      certifications they can edit.
                    </p>
                    <div className="sa-checks">
                      {certificationGroups(
                        exams,
                        (e) => e.name,
                        (e) => (
                          <label key={e.id}>
                            <input
                              type="checkbox"
                              checked={ids.includes(e.id)}
                              onChange={(v) =>
                                select(
                                  v.target.checked
                                    ? [...ids, e.id]
                                    : ids.filter((i) => i !== e.id),
                                )
                              }
                            />
                            {e.name}
                          </label>
                        ),
                        true,
                      )}
                    </div>
                    <p>{names(ids)}</p>
                  </>
                ) : (
                  <strong>
                    Full control of all certifications, staff, security and
                    commercial settings.
                  </strong>
                )}
                <p>
                  Share the 24-hour link manually. The recipient also needs
                  Cloudflare Access to staging.
                </p>
              </>
            ) : selected ? (
              <p>
                {selected.email} · {date(selected.expires)} · {selected.purpose}{" "}
                · {selected.role.replace("_", " ")}
                {selected.purpose === "invite" && selected.role === "manager"
                  ? " · " + names(selected.exams)
                  : ""}
                . The previous link will stop working immediately.
              </p>
            ) : (
              <>
                <strong>
                  {row?.title} · {row?.id}
                </strong>
                {action === "reset" && (
                  <p>
                    Create a 30-minute link. Setting a new password ends
                    existing sessions and keeps MFA in place.
                  </p>
                )}
                {action === "mfa" && (
                  <p>
                    Verify the recipient first. This ends sessions, revokes the
                    existing authenticator and recovery codes, and creates a
                    separate enrolment ticket. Staging MFA enforcement stays
                    unchanged.
                  </p>
                )}
                {action === "suspend" && (
                  <p>
                    Block staff sign-in, end sessions and revoke outstanding
                    requests for or issued by this person. Assignments will be
                    retained.
                  </p>
                )}
                {action === "reactivate" && (
                  <p>
                    Restore{" "}
                    {info?.role === "global_admin"
                      ? "full Global Admin access"
                      : "Manager access with support for all students and exam editing for " +
                        names(row?.assigned ?? [])}
                    .
                  </p>
                )}
              </>
            )}
            <label key={[role, email, ...ids].join("|")} className="sa-consent">
              <input required type="checkbox" />I confirm this action and the
              selected account.
            </label>
          </fieldset>
          <div className="qb-nav">
            <button disabled={busy} className="button-primary">
              {busy
                ? "Saving…"
                : action === "invite"
                  ? "Create invitation"
                  : action === "reset"
                    ? "Create reset link"
                    : labels[action]}
            </button>
            {end}
          </div>
        </form>
      )}
    </section>
  );
}
