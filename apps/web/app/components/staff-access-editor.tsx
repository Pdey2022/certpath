import {
  certificationGroups,
  isFixture,
} from "../components/certification-groups";
import { useState } from "react";
import { staffAccessSchema, type ToolPage } from "@certpath/contracts";

type Role = "manager" | "global_admin";
const labels = { manager: "Manager", global_admin: "Global Admin" };
type Row = ToolPage["rows"][number];
type Exams = ToolPage["exams"];
function Permissions({
  role,
  ids,
  exams,
}: {
  role: Role;
  ids: string[];
  exams: Exams;
}) {
  const global = role === "global_admin";
  return (
    <dl className="sa-rights">
      <dt>Role</dt>
      <dd>{labels[role]}</dd>
      <dt>Question bank and content</dt>
      <dd>
        {global
          ? "All certifications, including future ones"
          : exams
              .filter((e) => ids.includes(e.id))
              .map((e) => e.name)
              .join(", ") || "No exam access"}
      </dd>
      <dt>Student support</dt>
      <dd>
        All students, including contact corrections and account deactivation
      </dd>
      <dt>Staff, security, audit and commercial controls</dt>
      <dd>{global ? "Full access" : "No access"}</dd>
    </dl>
  );
}
export function StaffAccessEditor({
  row,
  exams,
  request,
  cancel,
  saved,
  busy,
  wait,
}: {
  row: Row;
  exams: Exams;
  request: (path: string, body?: object) => Promise<unknown>;
  cancel: () => void;
  saved: (text: string) => void;
  busy: boolean;
  wait: (busy: boolean) => void;
}) {
  const current = row.staff!;
  const before = current.role === "manager" ? (row.assigned ?? []) : [];
  const [role, setRole] = useState<Role>(current.role);
  const [selected, setSelected] = useState(before);
  const [search, find] = useState(""),
    [reason, setReason] = useState("");
  const [review, show] = useState(false),
    [error, fail] = useState("");
  const [confirmed, confirm] = useState(false);
  const global = role === "global_admin";
  const ids = global ? [] : selected;
  const added = exams.filter(
    (e) => ids.includes(e.id) && !before.includes(e.id),
  );
  const removed = exams.filter(
    (e) => before.includes(e.id) && !ids.includes(e.id),
  );
  const changed = current.role !== role;
  const filtered = exams.filter((e) =>
    e.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const bulk = filtered.filter((e) => !isFixture(e.name));
  const valid =
    !!reason &&
    (changed || added.length + removed.length > 0) &&
    ids.length <= 250;
  function changeStep(next: boolean) {
    confirm(false);
    show(next);
  }
  async function submit() {
    if (busy || !valid || error) return;
    if (!review) {
      changeStep(true);
      return;
    }
    if (!confirmed) return;
    const parsed = staffAccessSchema.safeParse({
      target: row.id,
      revision: current.revision,
      role,
      previousRole: current.role,
      exams: ids,
      reason,
      confirmed,
    });
    if (!parsed.success) {
      fail("Reopen the profile and review the proposed access again.");
      return;
    }
    wait(true);
    try {
      const result = await request("/commerce/staff-access", parsed.data);
      if (
        !result ||
        typeof result !== "object" ||
        !("applied" in result) ||
        result.applied !== true
      )
        throw Error();
      saved(
        changed
          ? "Role updated. Open sessions ended. Changes recorded in the audit log."
          : "Exam access updated and recorded in the audit log.",
      );
    } catch (e) {
      fail(
        e instanceof Error && e.message === "409"
          ? "Access changed or could not be applied. Reopen the profile to review current permissions."
          : e instanceof Error && e.message === "403"
            ? "Only authorised staging Global Admins can edit access."
            : "Could not confirm the update. Reopen this profile to check the current access.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <form
      className="sa-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h3>{review ? "Review access changes" : "Edit access"}</h3>
      <p>
        {row.title} · {row.id}
      </p>
      {!review ? (
        <>
          <label>
            Staff role
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              <option value="manager">Manager</option>
              <option value="global_admin">Global Admin</option>
            </select>
          </label>
          {global ? (
            <p>
              Global Admins can manage all certifications, staff, student
              access, pricing and security. Individual assignments will be
              cleared.
            </p>
          ) : (
            <>
              <p>
                Choose which certifications this Manager can edit. Student
                support remains available across CertPath.
              </p>
              {exams.length > 5 && (
                <label>
                  Find a certification
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => find(e.target.value)}
                  />
                </label>
              )}
              <div className="od-line">
                <strong>
                  {selected.length} of {exams.length} selected
                </strong>
                <div className="qb-nav">
                  <button
                    type="button"
                    disabled={
                      !bulk.length || bulk.every((e) => selected.includes(e.id))
                    }
                    onClick={() =>
                      setSelected([
                        ...new Set([...selected, ...bulk.map((e) => e.id)]),
                      ])
                    }
                  >
                    {bulk.length !== filtered.length
                      ? "Select non-test exams"
                      : search
                        ? "Select matching"
                        : "Select all"}
                  </button>
                  <button
                    type="button"
                    disabled={!selected.length}
                    onClick={() => setSelected([])}
                  >
                    Clear all
                  </button>
                </div>
              </div>
              <div
                className="sa-checks"
                role="group"
                aria-label="Exam assignments"
              >
                {certificationGroups(
                  filtered,
                  (e) => e.name,
                  (e) => (
                    <label key={e.id}>
                      <input
                        type="checkbox"
                        checked={selected.includes(e.id)}
                        onChange={(event) =>
                          setSelected(
                            event.target.checked
                              ? [...selected, e.id]
                              : selected.filter((id) => id !== e.id),
                          )
                        }
                      />
                      {e.name}
                    </label>
                  ),
                  true,
                )}
                {!filtered.length && (
                  <p>
                    {search
                      ? "No matching certifications."
                      : "No certifications available."}
                  </p>
                )}
              </div>
              {!selected.length && (
                <p>This will leave the Manager without any assigned exams.</p>
              )}
              {selected.length > 250 && (
                <p role="alert">Choose up to 250 certifications.</p>
              )}
            </>
          )}
          <label>
            Reason
            <select
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            >
              <option value="">Select reason</option>
              <option value="staffing">Staffing</option>
              <option value="correction">Correction</option>
              <option value="security">Security</option>
            </select>
          </label>
        </>
      ) : (
        <>
          <div className="sa-compare">
            {(["Current access", "Proposed access"] as const).map(
              (label, i) => (
                <section key={label}>
                  <h4>{label}</h4>
                  <Permissions
                    exams={exams}
                    role={i ? role : current.role}
                    ids={i ? ids : before}
                  />
                </section>
              ),
            )}
          </div>
          {changed ? (
            <p role="status">
              <strong>
                {global
                  ? "This grants full administrative control."
                  : "This removes Global Admin privileges."}
              </strong>{" "}
              All open sessions for this person will end. They must sign in
              again.
            </p>
          ) : (
            <>
              {!!added.length && (
                <p>
                  <strong>Adding</strong> ·{" "}
                  {added.map((e) => e.name).join(", ")}
                </p>
              )}
              {!!removed.length && (
                <p>
                  <strong>Removing</strong> ·{" "}
                  {removed.map((e) => e.name).join(", ")}
                </p>
              )}
            </>
          )}
          <p>Reason · {reason}</p>
          <label className="sa-consent">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !!error}
              onChange={(e) => confirm(e.target.checked)}
            />
            {global
              ? "I confirm full Global Admin access for this account."
              : "I confirm the proposed Manager access for this account."}
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="qb-nav">
        <button
          className="button-primary"
          disabled={busy || !!error || !valid || (review && !confirmed)}
        >
          {busy ? "Saving…" : review ? "Save access" : "Review changes"}
        </button>
        {review && !error && (
          <button
            type="button"
            className="button-secondary"
            disabled={busy}
            onClick={() => changeStep(false)}
          >
            Back to edit
          </button>
        )}
        <button
          type="button"
          className="button-secondary"
          disabled={busy}
          onClick={cancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
