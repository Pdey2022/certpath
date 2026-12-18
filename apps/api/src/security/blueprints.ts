import type { blueprintChangeSchema } from "@certpath/contracts";
import type { SecurityDatabase } from "./database.ts";
import { globalAdminGuard } from "./capabilities.ts";
import type { StaffMfaPolicy } from "./mfa.ts";

interface Scope {
  cert: string;
  version: string;
  token: string;
  actor: string;
  now: number;
  policy: StaffMfaPolicy;
}

// Count the published revision independently of the newest editorial revision.
export async function readBlueprint(db: SecurityDatabase, s: Scope) {
  const guard = globalAdminGuard(s.token, s.now, s.policy);
  const session = db.withSession("first-primary");
  const plan = await session
    .prepare(
      `SELECT COALESCE(p.revision,0) AS revision,p.payload
 FROM exam_versions v LEFT JOIN exam_blueprint_revisions p ON p.version_id=v.id AND p.kind='plan' AND p.item_id=v.id
 WHERE v.certification_id=? AND v.id=? AND ${guard.sql} ORDER BY p.revision DESC LIMIT 1`,
    )
    .bind(s.cert, s.version, ...guard.values)
    .first<{ revision: number; payload: string | null }>();
  if (!plan) return null;
  const items = await session
    .prepare(
      `WITH outline AS (
 SELECT id AS itemId,NULL AS parentId,'domain' AS kind,domain_key AS code,title,meaning,display_order AS position
 FROM domains WHERE certification_id=? AND exam_version_id=?
 UNION ALL SELECT id,domain_id,'topic',topic_key,title,meaning,display_order FROM topics WHERE certification_id=? AND exam_version_id=?),
 stock AS (
 SELECT r.domain_id AS domainId,r.topic_id AS topicId,r.difficulty,0 AS live
 FROM questions q JOIN question_revisions r ON r.question_id=q.id AND r.revision_number=q.lock_version
 WHERE r.certification_id=? AND r.exam_version_id=?
 UNION ALL SELECT r.domain_id,r.topic_id,r.difficulty,1 FROM exam_version_questions p
 JOIN question_revisions r ON r.id=p.question_revision_id
 WHERE p.certification_id=? AND p.exam_version_id=? AND p.publication_state='published'
 ), totals AS (
 SELECT kind,itemId,sum(1-live) AS questions,sum(live) AS published,
 sum(live*(difficulty='easy')) AS easy,sum(live*(difficulty='medium')) AS medium,sum(live*(difficulty='hard')) AS hard
 FROM (SELECT 'domain' AS kind,domainId AS itemId,difficulty,live FROM stock
 UNION ALL SELECT 'topic',topicId,difficulty,live FROM stock) GROUP BY kind,itemId)
 SELECT o.itemId,o.parentId,o.code,COALESCE(b.revision,0) AS revision,
 COALESCE(json_extract(b.payload,'$.title'),o.title) AS title,
 COALESCE(json_extract(b.payload,'$.meaning'),o.meaning) AS meaning,
 COALESCE(json_extract(b.payload,'$.order'),o.position) AS "order",
 COALESCE(t.questions,0) AS questions,COALESCE(t.published,0) AS published,
 COALESCE(t.easy,0) AS easy,COALESCE(t.medium,0) AS medium,COALESCE(t.hard,0) AS hard
 FROM outline o LEFT JOIN totals t ON t.kind=o.kind AND t.itemId=o.itemId
 LEFT JOIN exam_blueprint_revisions b ON b.version_id=? AND b.kind=o.kind AND b.item_id=o.itemId
 AND b.revision=(SELECT max(revision) FROM exam_blueprint_revisions WHERE version_id=b.version_id AND kind=b.kind AND item_id=b.item_id)
 WHERE ${guard.sql} ORDER BY "order",o.code`,
    )
    .bind(
      s.cert,
      s.version,
      s.cert,
      s.version,
      s.cert,
      s.version,
      s.cert,
      s.version,
      s.version,
      ...guard.values,
    )
    .all();
  const settings = plan.payload
    ? JSON.parse(plan.payload)
    : { target: null, weights: [] };
  return {
    revision: plan.revision,
    target: settings.target,
    weights: settings.weights,
    items: items.results,
  };
}

export async function saveBlueprint(
  db: SecurityDatabase,
  s: Scope,
  input: ReturnType<typeof blueprintChangeSchema.parse>,
) {
  const guard = globalAdminGuard(s.token, s.now, s.policy);
  const op = crypto.randomUUID(),
    { kind, revision } = input;
  const itemId = input.kind === "plan" ? s.version : input.itemId;
  const payload = JSON.stringify(input);
  // Compare the full membership in the INSERT so concurrent domain creation invalidates the submitted plan.
  const membership =
    input.kind === "plan"
      ? {
          sql: `(SELECT count(*) FROM domains WHERE exam_version_id=?)=?
     AND (SELECT count(*) FROM json_each(?, '$.weights') w JOIN domains d
       ON d.id=json_extract(w.value,'$.domainId') AND d.exam_version_id=?)=?`,
          values: [
            s.version,
            input.weights.length,
            payload,
            s.version,
            input.weights.length,
          ],
        }
      : {
          sql: `EXISTS(SELECT 1 FROM ${kind === "domain" ? "domains" : "topics"} WHERE exam_version_id=? AND id=?)`,
          values: [s.version, itemId],
        };
  const [saved] = await db.batch([
    db
      .prepare(
        `INSERT INTO exam_blueprint_revisions
 (certification_id,version_id,kind,item_id,revision,payload,operation_id,actor_id,recorded_at)
 SELECT ?,?,?,?,?,?,?,?,? WHERE ${guard.sql} AND EXISTS(SELECT 1 FROM exam_versions WHERE certification_id=? AND id=?)
 AND ${membership.sql}
 AND COALESCE((SELECT max(revision) FROM exam_blueprint_revisions WHERE version_id=? AND kind=? AND item_id=?),0)=?
 ON CONFLICT DO NOTHING`,
      )
      .bind(
        s.cert,
        s.version,
        kind,
        itemId,
        revision + 1,
        payload,
        op,
        s.actor,
        s.now,
        ...guard.values,
        s.cert,
        s.version,
        ...membership.values,
        s.version,
        kind,
        itemId,
        revision,
      ),
    db
      .prepare(
        `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,certification_id,reason,occurred_at)
 SELECT operation_id,actor_id,'blueprint_updated',kind,item_id,certification_id,'Blueprint revision '||revision,recorded_at
 FROM exam_blueprint_revisions WHERE operation_id=?`,
      )
      .bind(op),
  ]);
  return saved?.meta.changes === 1;
}

import { blueprintResponseSchema } from "@certpath/contracts";
export async function readEngine(db: SecurityDatabase, s: Scope) {
  const guard = globalAdminGuard(s.token, s.now, s.policy);
  const row = await db
    .withSession("first-primary")
    .prepare(
      `SELECT p.payload FROM exam_versions v LEFT JOIN exam_engine_profiles p ON p.version_id=v.id WHERE v.certification_id=? AND v.id=? AND ${guard.sql} ORDER BY p.revision DESC LIMIT 1`,
    )
    .bind(s.cert, s.version, ...guard.values)
    .first<{ payload: string | null }>();
  if (!row) return null;
  return row.payload
    ? JSON.parse(row.payload)
    : {
        revision: 0,
        enabled: false,
        adaptive: false,
        weighted: false,
        review: true,
        backtrack: true,
        count: 100,
        minutes: 180,
        benchmark: 70,
        readiness: 80,
        attempts: 2,
      };
}
import {
  launchChecks,
  type LaunchRequest,
  type engineUpdate,
} from "@certpath/contracts";
import { simulateExam } from "../engine.ts";
export async function previewEngine(
  db: SecurityDatabase,
  s: Scope,
  input: LaunchRequest,
) {
  const raw = await readBlueprint(db, s);
  if (!raw) return null;
  const plan = blueprintResponseSchema.parse(raw);
  const current = await readEngine(db, s);
  if (
    !current ||
    current.revision !== input.settings.revision ||
    plan.revision !== input.blueprintRevision
  )
    return null;
  const domains = plan.items.filter((d) => d.parentId === null);
  if (launchChecks(input.settings, domains, plan.weights).blockers.length)
    return null;
  return simulateExam(
    db.withSession("first-primary"),
    { certificationId: s.cert, examVersionId: s.version },
    input.settings,
    plan.weights,
    input.accuracy,
  );
}
export async function saveEngine(
  db: SecurityDatabase,
  s: Scope,
  change: ReturnType<typeof engineUpdate.parse>,
) {
  const { activation, ...input } = change;
  const guard = globalAdminGuard(s.token, s.now, s.policy);
  if (
    input.enabled &&
    (!activation?.confirmed ||
      !(await previewEngine(db, s, {
        settings: input,
        blueprintRevision: activation.blueprintRevision,
        accuracy: input.benchmark,
      })))
  )
    return false;
  const op = crypto.randomUUID(),
    revision = input.revision + 1;
  const [saved] = await db.batch([
    db
      .prepare(
        `INSERT INTO exam_engine_profiles SELECT ?,?,?,?,?,?,? WHERE ${guard.sql}
AND EXISTS(SELECT 1 FROM exam_versions WHERE certification_id=? AND id=?)
AND (?=0 OR COALESCE((SELECT max(revision) FROM exam_blueprint_revisions WHERE version_id=? AND kind='plan'),0)=?)
AND COALESCE((SELECT max(revision) FROM exam_engine_profiles WHERE version_id=?),0)=? ON CONFLICT DO NOTHING`,
      )
      .bind(
        s.cert,
        s.version,
        revision,
        JSON.stringify({ ...input, revision }),
        op,
        s.actor,
        s.now,
        ...guard.values,
        s.cert,
        s.version,
        +input.enabled,
        s.version,
        activation?.blueprintRevision ?? 0,
        s.version,
        input.revision,
      ),
    db
      .prepare(
        `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,certification_id,reason,occurred_at)
SELECT operation_id,actor_id,'exam_engine_updated','exam_version',version_id,certification_id,'Exam settings revision '||revision,recorded_at FROM exam_engine_profiles WHERE operation_id=?`,
      )
      .bind(op),
  ]);
  return saved?.meta.changes === 1;
}
