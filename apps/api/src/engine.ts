import {studyGuard} from "./security/study-lease.ts";
import {
  quotas,
  type EngineCommand,
  type EngineResponse,
  type Settings,
  type Weight,
} from "@certpath/contracts";
import type { SecurityDatabase } from "./security/database.ts";
type Candidate = { id: string; domain: string; difficulty: string };
type Choice = { key: string; right: boolean };
type Snapshot = {
  settings: Settings;
  pool: Candidate[];
  sequence: string[];
  slots: string[];
  answers: (Choice | null)[];
};
type Row = {
  id: string;
  stamp: number;
  deadline: number;
  finished: number | null;
  score: number | null;
  data: string;
};
type Option = {
  key: string;
  text: string;
  right: number;
  explanation: string | null;
  stem: string;
};
const levels = ["easy", "medium", "hard"];
function next(s: Snapshot) {
  const i = s.sequence.length;
  const last = s.pool.find((x) => x.id === s.sequence[i - 1]);
  const target = last
    ? Math.max(
        0,
        Math.min(
          2,
          levels.indexOf(last.difficulty) + (s.answers[i - 1]?.right ? 1 : -1),
        ),
      )
    : 1;
  const distance = (x: Candidate) =>
    Math.abs(levels.indexOf(x.difficulty) - target);
  const used = new Set(s.sequence);
  // Preserve the first candidate on ties without sorting the entire pool for every step.
  let item: Candidate | undefined;
  let best = Infinity;
  for (const x of s.pool) {
    if ((s.settings.weighted && x.domain !== s.slots[i]) || used.has(x.id)) continue;
    const gap = distance(x);
    if (gap < best) {
      best = gap;
      item = x;
      if (gap === 0) break;
    }
  }
  if (!item) throw new Error("Exam pool exhausted");
  s.sequence.push(item.id);
}
function prepare(
  pool: Candidate[],
  weights: Weight[],
  settings: Settings,
  adaptive: boolean,
) {
  const { count, weighted } = settings;
  if (pool.length < count) return null;
  let selected = pool;
  if (weighted) {
    const parts = quotas(weights, count);
    selected = parts.flatMap((q) =>
      pool.filter((x) => x.domain === q.domain).slice(0, q.needed),
    );
    if (selected.length !== count) return null;
    const ids = new Set(selected.map((x) => x.id));
    selected = pool.filter((x) => ids.has(x.id));
  }
  const s: Snapshot = {
    settings,
    answers: Array(count).fill(null),
    slots: selected.slice(0, count).map((x) => x.domain),
    pool: adaptive ? pool : [],
    sequence: adaptive ? [] : selected.slice(0, count).map((x) => x.id),
  };
  if (adaptive) next(s);
  return s;
}
const pro = `EXISTS(SELECT 1 FROM learner_access_grants p WHERE p.feature='pro' AND p.user_id=s.user_id AND p.certification_id=s.certification_id AND p.revoked_at IS NULL AND s.starts_at<=p.starts_at AND s.expires_at>=p.expires_at AND p.starts_at<=?4 AND p.expires_at>?4)`;
const baseGate = `EXISTS(SELECT 1 FROM learner_access_grants s WHERE s.feature='standard' AND s.user_id=?1 AND s.certification_id=?2 AND s.revoked_at IS NULL AND s.starts_at<=?4 AND s.expires_at>?4 AND (?6='fixed' OR ${pro}))
 AND EXISTS(SELECT 1 FROM app_sessions a JOIN users u ON u.id=a.user_id WHERE a.user_id=?1 AND a.token_digest=?5 AND a.revoked_at IS NULL AND a.expires_at>?4 AND u.status='active')`;
const scope =
  "user_id=?1 AND certification_id=?2 AND version_id=?3 AND mode=?6";
export async function engine(
  db: SecurityDatabase,
  user: string,
  token: string,
  c: EngineCommand,
): Promise<
  | EngineResponse
  | "access-required"
  | "not-found"
  | "invalid-answer"
  | "conflict"
  | "insufficient-questions"
> {
  const gate=baseGate+" AND "+studyGuard(db,"?1");
  const session = db.withSession("first-primary");
  const args = [user, c.certificationId, c.examVersionId] as const;
  const query = (sql: string, ...params: (string | number | null)[]) =>
    session.prepare(sql).bind(...args, Date.now(), token, c.mode, ...params);
  const profile = await query(
    `SELECT p.payload FROM exam_versions v LEFT JOIN exam_engine_profiles p ON p.version_id=v.id WHERE v.certification_id=?2 AND v.id=?3 AND ${gate} ORDER BY p.revision DESC LIMIT 1`,
  ).first<{ payload: string | null }>();
  if (!profile) return "access-required";
  const current: Settings | null = profile.payload
    ? JSON.parse(profile.payload)
    : null;
  const adaptive = c.mode === "adaptive";
  const available =
    current?.enabled && (!adaptive || current.adaptive) ? current : null;
  if (c.action === "list") {
    const rows = await query(
      `SELECT id,started,score,deadline<=?4 AS expired FROM exam_engine_runs WHERE ${scope} AND ${gate} ORDER BY finished IS NULL DESC,started DESC LIMIT 10`,
    ).all<{
      id: string;
      started: number;
      score: number | null;
      expired: number;
    }>();
    return {
      state: "list",
      settings: available,
      runs: rows.results.map((r) => ({ ...r, expired: !!r.expired })),
    };
  }
  const id = c.runId;
  const load = () =>
    query(
      `SELECT id,stamp,deadline,finished,score,data FROM exam_engine_runs WHERE ${scope} AND id=?7 AND ${gate}`,
      id,
    ).first<Row>();
  let row = await load();
  if (!row && c.action === "start") {
    if (!available) return "conflict";
    const plan = await session
      .prepare(
        "SELECT payload FROM exam_blueprint_revisions WHERE version_id=? AND kind='plan' ORDER BY revision DESC LIMIT 1",
      )
      .bind(c.examVersionId)
      .first<{ payload: string }>();
    const weights: Weight[] = plan ? JSON.parse(plan.payload).weights : [];
    const stock = await examPool(session, c, available, weights);
    const data = prepare(stock.results, weights, available, adaptive);
    if (!data) return "insufficient-questions";
    const result = await query(
      `INSERT INTO exam_engine_runs(id,user_id,certification_id,version_id,mode,started,deadline,revision,data)
 SELECT ?7,?1,?2,?3,?6,?4,?4+?8,?9,?10 WHERE ${gate} AND (SELECT max(revision) FROM exam_engine_profiles WHERE version_id=?3)=?9
 ON CONFLICT DO NOTHING`,
      id,
      available.minutes * 60000,
      available.revision,
      JSON.stringify(data),
    ).run();
    if (!result.meta.changes) return "conflict";
    row = await load();
  }
  if (!row) return "not-found";
  const s: Snapshot = JSON.parse(row.data);
  const { settings, answers, sequence } = s;
  const locked = adaptive || !settings.backtrack;
  const options = async (pos: number) =>
    (
      await session
        .prepare(
          `SELECT r.stem,o.option_key AS key,o.option_text AS text,o.is_correct AS right,o.explanation FROM question_revisions r JOIN answer_options o ON o.question_revision_id=r.id WHERE r.id=? ORDER BY o.option_order`,
        )
        .bind(sequence[pos]!)
        .all<Option>()
    ).results;
  let answered = answers.filter(Boolean).length;
  let position =
    c.action === "view" && c.position !== undefined
      ? c.position
      : Math.min(answered, settings.count - 1);
  let done = row.finished !== null;
  const expired = (row.finished ?? Date.now()) >= row.deadline;
  if (!done && (expired || c.action === "finish" || c.action === "answer")) {
    if (!expired && "stamp" in c && row.stamp !== c.stamp) return "conflict";
    if (!expired && c.action === "answer") {
      if (c.position >= settings.count || (locked && c.position !== answered))
        return "conflict";
      const opt = (await options(c.position)).find((o) => o.key === c.key);
      if (!opt) return "invalid-answer";
      answers[c.position] = { key: c.key, right: !!opt.right };
      answered = answers.filter(Boolean).length;
      if (adaptive && answered < settings.count) next(s);
      position = (c.position + 1) % settings.count;
    }
    done =
      expired ||
      c.action === "finish" ||
      (locked && answered === settings.count);
    const score = done
      ? Math.floor(
          (100 * answers.filter((a) => a?.right).length) / settings.count,
        )
      : null;
    const write = await query(
      `UPDATE exam_engine_runs SET data=?8,finished=CASE WHEN ?9 IS NULL THEN NULL ELSE ?4 END,score=?9,stamp=stamp+1 WHERE ${scope} AND id=?7 AND stamp=?10 AND finished IS NULL AND ${gate} AND (deadline>?4 OR ?11=1)`,
      id,
      JSON.stringify(s),
      score,
      row.stamp,
      +expired,
    ).run();
    if (!write.meta.changes) return "conflict";
    row.stamp++;
    row.score = score;
  }
  if (done) position = c.action === "view" ? (c.position ?? 0) : 0;
  else if (locked) position = answered;
  if (position >= settings.count) return "not-found";
  const base = { settings, id, stamp: row.stamp, answered, position };
  const details = async (review: boolean) => {
    const opts = await options(position);
    return {
      stem: opts[0]!.stem,
      chosen: answers[position]?.key ?? null,
      options: opts.map((o) => ({
        key: o.key,
        text: o.text,
        ...(review ? { correct: !!o.right, explanation: o.explanation } : {}),
      })),
    };
  };
  if (!done)
    return {
      ...base,
      state: "active",
      remaining: Math.max(0, row.deadline - Date.now()),
      marked: answers.flatMap((a, i) => (a ? [i] : [])),
      item: await details(false),
    };
  const scores = await query(
    `SELECT score FROM exam_engine_runs WHERE ${scope} AND ${gate} AND revision=?7 AND finished IS NOT NULL ORDER BY finished DESC,started DESC LIMIT ?8`,
    settings.revision,
    settings.attempts,
  ).all<{ score: number }>();
  const firstMiss = scores.results.findIndex(
    (x) => x.score < settings.readiness,
  );
  return {
    ...base,
    state: "complete",
    score: row.score!,
    expired,
    streak: firstMiss < 0 ? scores.results.length : firstMiss,
    item: settings.review && sequence[position] ? await details(true) : null,
  };
}

import type { D1ReadSession } from "./security/database.ts";
import type { LaunchReport } from "@certpath/contracts";
async function examPool(
  session: D1ReadSession,
  c: { certificationId: string; examVersionId: string },
  available: Settings,
  weights: Weight[],
) {
  // Keep up to one quota per difficulty so a large domain cannot crowd out a smaller one.
  const limits = available.weighted ? quotas(weights, available.count) : [];
  return await session
    .prepare(
      `WITH ranked AS (SELECT r.id,r.domain_id AS domain,r.difficulty,row_number() OVER(PARTITION BY r.domain_id,r.difficulty ORDER BY random()) AS rn FROM exam_version_questions p JOIN question_revisions r ON r.id=p.question_revision_id JOIN question_revision_seals seal ON seal.question_revision_id=r.id WHERE p.certification_id=? AND p.exam_version_id=? AND p.publication_state='published')
 SELECT id,domain,difficulty FROM ranked
 WHERE rn<=CASE WHEN ? THEN COALESCE((SELECT json_extract(value,'$.needed') FROM json_each(?) WHERE json_extract(value,'$.domain')=ranked.domain),0) ELSE ? END
 ORDER BY random() LIMIT 750`,
    )
    .bind(
      c.certificationId,
      c.examVersionId,
      +available.weighted,
      JSON.stringify(limits),
      available.count,
    )
    .all<Candidate>();
}

// Rehearse the learner path without creating sessions, grants or attempt records.
export async function simulateExam(
  session: D1ReadSession,
  c: { certificationId: string; examVersionId: string },
  settings: Settings,
  weights: Weight[],
  accuracy: number,
): Promise<LaunchReport | null> {
  const stock = await examPool(session, c, settings, weights);
  const byId = new Map(stock.results.map((x) => [x.id, x]));
  const runs: LaunchReport["runs"] = [];
  for (const adaptive of settings.adaptive ? [false, true] : [false]) {
    const s = prepare(stock.results, weights, settings, adaptive);
    if (!s) return null;
    const correct = Math.round((settings.count * accuracy) / 100);
    for (let i = 0; i < settings.count; i++) {
      // Spread correct answers across the run to exercise both difficulty transitions.
      const right =
        Math.round(((i + 1) * correct) / settings.count) >
        Math.round((i * correct) / settings.count);
      s.answers[i] = { key: "", right };
      if (adaptive && i + 1 < settings.count) next(s);
    }
    if (new Set(s.sequence).size !== settings.count) return null;
    const opts = await session
      .prepare(
        `SELECT r.stem,o.option_key AS key,o.option_text AS text,o.is_correct AS right,o.explanation FROM question_revisions r JOIN answer_options o ON o.question_revision_id=r.id WHERE r.id=? ORDER BY o.option_order`,
      )
      .bind(s.sequence[0]!)
      .all<Option>();
    if (!opts.results.length) return null;
    runs.push({
      mode: adaptive ? "adaptive" : "fixed",
      score: Math.floor((100 * correct) / settings.count),
      correct,
      sequence: s.sequence.map((id) => {
        const { domain, difficulty } = byId.get(id)!;
        return { domain, difficulty };
      }),
      sample: {
        stem: opts.results[0]!.stem,
        options: opts.results.map((o) => ({
          key: o.key,
          text: o.text,
          correct: !!o.right,
          explanation: o.explanation,
        })),
      },
    });
  }
  return { runs };
}
