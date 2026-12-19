import { readStudentPayments } from "./student-payments.ts";
import { readStudentProgress } from "./student-progress.ts";
import {
  studentProfileSchema,
  type StudentProfileData,
} from "@certpath/contracts";
import {
  can,
  evaluateAccess,
  type AccessGrantRecord,
} from "../entitlements.ts";
import type { SecurityDatabase } from "./database.ts";

type Period = StudentProfileData["history"][number];
type Exam = StudentProfileData["exams"][number];

// History preserves each original grant. Only the overview joins adjacent
// periods of the same feature, so a gap never gives access ahead of time.
function summarise(rows: Period[], now: number): Exam {
  const first = rows[0]!;
  const spans: Period[] = [];
  for (const r of rows
    .filter((r) => r.cancelled === null)
    .sort((a, b) => a.plan.localeCompare(b.plan) || a.start - b.start)) {
    const previous = spans.at(-1);
    if (previous && previous.plan === r.plan && previous.end >= r.start)
      previous.end = Math.max(previous.end, r.end);
    else spans.push({ ...r });
  }
  const grants: AccessGrantRecord[] = spans.flatMap((r) =>
    r.plan === "trial"
      ? []
      : [
          {
            feature: r.plan,
            startsAt: r.start,
            expiresAt: r.end,
            revokedAt: null,
          },
        ],
  );
  const access = evaluateAccess(grants, now);
  const plans: Exam["plans"] = [];
  for (const plan of ["standard", "pro", "trial"] as const) {
    const periods = spans.filter((s) => s.plan === plan);
    const current = periods.find((s) => s.start <= now && s.end > now);
    const future = periods.find((s) => s.start > now);
    const past = periods.filter((s) => s.end <= now).at(-1);
    const graceEnd = plan === "trial" ? null : access[plan].graceEndsAt;
    const cancelled = rows
      .filter((r) => r.plan === plan && r.cancelled !== null)
      .sort((a, b) => b.cancelled! - a.cancelled!)[0];
    const p =
      current ??
      (graceEnd !== null ? past : undefined) ??
      future ??
      (cancelled && (!past || cancelled.cancelled! > past.end)
        ? cancelled
        : past);
    if (!p) continue;
    const state = current
      ? "active"
      : graceEnd !== null
        ? "grace"
        : future
          ? "scheduled"
          : p.cancelled !== null
            ? "cancelled"
            : "expired";
    plans.push({
      plan,
      state,
      start: p.start,
      end: p.end,
      graceEnd,
      cancelled: p.cancelled,
      nextStart: future && future !== p ? future.start : null,
    });
  }
  return {
    id: first.examId,
    name: first.exam,
    plans,
    study: can(access, "practice"),
    adaptive: can(access, "adaptive-mock"),
    review: can(access, "results"),
  };
}

export async function readStudentProfile(
  db: SecurityDatabase,
  userId: string,
  now: number,
  page: number,
  exam?: string,
  progress?: {version: string | undefined},
  payments?: {status:string | undefined},
) {
  const session = db.withSession("first-primary");
  const { results } = await session
    .prepare(
      `SELECT g.certification_id AS examId,c.display_name AS exam,
 g.feature AS plan,g.starts_at AS start,g.expires_at AS end,g.revoked_at AS cancelled,coalesce(g.source,'unknown') AS source,g.id AS tie
 FROM learner_access_grants g JOIN certifications c ON c.id=g.certification_id WHERE g.user_id=?
 UNION ALL SELECT t.certification_id,c.display_name,'trial',t.started,t.expires,NULL,'trial',t.certification_id
 FROM exam_trials t JOIN certifications c ON c.id=t.certification_id WHERE t.user_id=?
 ORDER BY start DESC,tie`,
    )
    .bind(userId, userId)
    .all<Period & { tie: string }>();
  const activity = await session
    .prepare(
      `SELECT
 (SELECT max(created_at) FROM app_sessions WHERE user_id=?) AS lastSession,
 count(*) AS fullExams,max(coalesce(finished,started)) AS lastExamActivity
 FROM exam_engine_runs WHERE user_id=?`,
    )
    .bind(userId, userId)
    .first<{
      lastSession: number | null;
      fullExams: number;
      lastExamActivity: number | null;
    }>();
  const groups = new Map<string, Period[]>();
  for (const { tie, ...r } of results) {
    const group = groups.get(r.examId) ?? [];
    group.push(r);
    groups.set(r.examId, group);
  }
  const history = results.filter((r) => !exam || r.examId === exam);
  return studentProfileSchema.parse({
    userId,
    asOf: now,
    ...activity,
    ...(payments ? { payments: await readStudentPayments(db,userId,now,page,payments.status) } : {}),
    ...(progress ? { progress: await readStudentProgress(db, userId, now, progress.version, results) } : {}),
    exams: Array.from(groups.values(), (rows) => summarise(rows, now)).sort(
      (a, b) => a.name.localeCompare(b.name),
    ),
    total: history.length,
    history: history
      .slice((page - 1) * 10, page * 10)
      .map(({ tie, ...r }) => r),
  });
}
