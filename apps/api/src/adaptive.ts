import {studyGuard} from "./security/study-lease.ts";
import type { AdaptiveCommand, AdaptiveResponse } from "@certpath/contracts";
import type { SecurityDatabase } from "./security/database.ts";

type Item = {
  revision: string;
  question: string;
  domain: string;
  title: string;
  difficulty: string;
  exposures: number;
};
type Answer = { revision: string; key: string; right: boolean };
type Run = {
  id: string;
  deadline: number;
  finished: number | null;
  pool: string;
  answers: string;
};
const levels = ["easy", "medium", "hard"];
const length = 10,
  duration = 900000;

// The stored pool order and locked choices make the v1 sequence replayable.
export function selectAdaptive(pool: Item[], answers: Answer[]) {
  const domains = [...new Set(pool.map((x) => x.domain))];
  const domain = domains[answers.length % domains.length];
  const prev = answers.at(-1);
  const prior = pool.find((x) => x.revision === prev?.revision);
  const level =
    prior && prev
      ? Math.min(
          2,
          Math.max(0, levels.indexOf(prior.difficulty) + (prev.right ? 1 : -1)),
        )
      : 1;
  const distance = (x: Item) => Math.abs(levels.indexOf(x.difficulty) - level);
  return pool
    .filter(
      (x) =>
        x.domain === domain && !answers.some((a) => a.revision === x.revision),
    )
    .sort((a, b) => distance(a) - distance(b) || a.exposures - b.exposures)[0];
}

const baseGate = `EXISTS(SELECT 1 FROM learner_access_grants p JOIN learner_access_grants s
 ON s.user_id=p.user_id AND s.certification_id=p.certification_id
 WHERE p.user_id=?1 AND p.certification_id=?2 AND p.feature='pro' AND s.feature='standard'
 AND s.revoked_at IS NULL AND p.revoked_at IS NULL AND s.starts_at<=p.starts_at
 AND s.expires_at>=p.expires_at AND p.starts_at<=?4 AND p.expires_at>?4)
 AND EXISTS(SELECT 1 FROM app_sessions a JOIN users u ON u.id=a.user_id
 WHERE a.user_id=?1 AND a.token_digest=?5 AND a.revoked_at IS NULL AND a.expires_at>?4 AND u.status='active')`;
const scope = "user_id=?1 AND certification_id=?2 AND exam_version_id=?3";
export async function adaptive(
  db: SecurityDatabase,
  user: string,
  token: string,
  c: AdaptiveCommand,
): Promise<
  | AdaptiveResponse
  | "access-required"
  | "not-found"
  | "conflict"
  | "invalid-answer"
  | "insufficient-questions"
> {
  const gate=baseGate+" AND "+studyGuard(db,"?1");
  const session = db.withSession("first-primary");
  const args = [user, c.certificationId, c.examVersionId] as const;
  const query = (
    sql: string,
    now: number,
    ...values: (string | number | null)[]
  ) => session.prepare(sql).bind(...args, now, token, ...values);
  const allowed = await query(
    `SELECT 1 FROM exam_versions WHERE certification_id=?2 AND id=?3 AND ${gate}`,
    Date.now(),
  ).first();
  if (!allowed) return "access-required";
  if (c.action === "list") {
    const now = Date.now();
    const rows = await query(
        `SELECT id,started,deadline,finished,json_array_length(answers) AS answered
         FROM adaptive_runs WHERE ${scope} AND ${gate}
         ORDER BY (finished IS NULL AND deadline > ?4) DESC, started DESC, id DESC LIMIT 10`,
        now,
      )
      .all<{
        id: string;
        started: number;
        deadline: number;
        finished: number | null;
        answered: number;
      }>();
    return {
      state: "list",
      runs: rows.results.map((r) => ({
        id: r.id,
        started: r.started,
        answered: r.answered,
        deadline: r.deadline,
        complete: r.finished !== null || r.deadline <= now,
      })),
    };
  }
  const load = () =>
    query(
      `SELECT id,deadline,finished,pool,answers FROM adaptive_runs WHERE ${scope} AND id=?6 AND ${gate}`,
      Date.now(),
      c.runId,
    ).first<Run>();
  let run = await load();
  if (!run && c.action === "start") {
    const rows = await session
      .prepare(
        `WITH recent AS (
 SELECT answers FROM adaptive_runs WHERE ${scope} ORDER BY started DESC LIMIT 5
 ), used AS (
 SELECT json_extract(j.value,'$.revision') AS rev,count(*) AS n FROM recent,json_each(recent.answers) j GROUP BY rev
 ), ranked AS (
 SELECT r.id revision,r.question_id question,d.id domain,d.title,r.difficulty,coalesce(used.n,0) exposures,
 d.display_order,row_number() OVER(PARTITION BY d.id,r.difficulty ORDER BY coalesce(used.n,0),random()) rn
 FROM exam_version_questions p JOIN question_revisions r ON r.id=p.question_revision_id
 JOIN question_revision_seals seal ON seal.question_revision_id=r.id
 JOIN domains d ON d.id=r.domain_id LEFT JOIN used ON used.rev=r.id
 WHERE p.certification_id=?2 AND p.exam_version_id=?3 AND p.publication_state='published')
 SELECT revision,question,domain,title,difficulty,exposures FROM ranked WHERE rn<=10 ORDER BY display_order,domain,rn LIMIT 300`,
      )
      .bind(...args)
      .all<Item>();
    const pool = rows.results;
    const { n } = (await session
      .prepare(
        "SELECT count(*) n FROM domains WHERE certification_id=? AND exam_version_id=?",
      )
      .bind(c.certificationId, c.examVersionId)
      .first<{ n: number }>()) ?? { n: 0 };
    const domains = [...new Set(pool.map((x) => x.domain))];
    if (
      !n ||
      n > length ||
      domains.length !== n ||
      new Set(pool.map((x) => x.difficulty)).size < 2 ||
      domains.some(
        (id, i) =>
          pool.filter((x) => x.domain === id).length <
          Math.ceil((length - i) / n),
      )
    )
      return "insufficient-questions";
    const now = Date.now();
    await query(
      `UPDATE adaptive_runs SET finished=deadline WHERE ${scope} AND finished IS NULL AND deadline<=?4 AND ${gate}`,
      now,
    ).run();
    await query(
      `INSERT OR IGNORE INTO adaptive_runs(id,user_id,certification_id,exam_version_id,started,deadline,pool)
 SELECT ?6,?1,?2,?3,?4,?7,?8 WHERE ${gate} AND EXISTS(SELECT 1 FROM learner_access_grants WHERE user_id=?1 AND certification_id=?2 AND feature='pro' AND starts_at<=?4 AND expires_at>=?7 AND revoked_at IS NULL)`,
      now,
      c.runId,
      now + duration,
      JSON.stringify(pool),
    ).run();
    run = await load();
    if (!run) return "conflict";
  }
  if (!run) return "not-found";
  const pool: Item[] = JSON.parse(run.pool);
  const answers: Answer[] = JSON.parse(run.answers);
  const details = async (ids: string[]) => {
    const result = await session
      .prepare(
        `SELECT r.id revision,r.stem,o.option_key AS key,o.option_text AS text,o.is_correct AS right,o.explanation FROM question_revisions r JOIN answer_options o ON o.question_revision_id=r.id WHERE r.id IN (SELECT value FROM json_each(?)) ORDER BY o.option_order`,
      )
      .bind(JSON.stringify(ids))
      .all<{
        revision: string;
        stem: string;
        key: string;
        text: string;
        right: number;
        explanation: string;
      }>();
    return result.results;
  };
  if (
    c.action === "answer" &&
    run.finished === null &&
    Date.now() < run.deadline
  ) {
    if (c.position === answers.length) {
      const item = selectAdaptive(pool, answers);
      if (!item) return "conflict";
      const option = (await details([item.revision])).find(
        (x) => x.key === c.key,
      );
      if (!option) return "invalid-answer";
      answers.push({
        revision: item.revision,
        key: c.key,
        right: !!option.right,
      });
      const write = await query(
        `UPDATE adaptive_runs SET answers=?7,finished=CASE WHEN ?8=9 THEN ?4 ELSE NULL END WHERE ${scope} AND id=?6 AND finished IS NULL AND deadline>?4 AND json_array_length(answers)=?8 AND ${gate}`,
        Date.now(),
        run.id,
        JSON.stringify(answers),
        c.position,
      ).run();
      if (!write.meta.changes) return "conflict";
    } else if (answers[c.position]?.key !== c.key) return "conflict";
  }
  if (
    run.finished !== null ||
    Date.now() >= run.deadline ||
    answers.length === length
  ) {
    const rows = await details(answers.map((a) => a.revision));
    return {
      state: "complete",
      id: run.id,
      timedOut: answers.length < length,
      items: answers.map((a) => {
        const item = pool.find((x) => x.revision === a.revision)!;
        const opts = rows.filter((x) => x.revision === a.revision);
        return {
          domain: item.title,
          difficulty: item.difficulty,
          stem: opts[0]!.stem,
          chosen: a.key,
          correct: opts.find((o) => o.right)!.key,
          options: opts.map(({ key, text, explanation }) => ({
            key,
            text,
            explanation,
          })),
        };
      }),
    };
  }
  const item = selectAdaptive(pool, answers);
  if (!item) return "conflict";
  const opts = await details([item.revision]);
  return {
    state: "active",
    id: run.id,
    position: answers.length,
    remaining: Math.max(0, run.deadline - Date.now()),
    stem: opts[0]!.stem,
    options: opts.map(({ key, text }) => ({ key, text })),
  };
}
