import type { examProfileSchema } from "@certpath/contracts";
import type { SecurityDatabase } from "./database.ts";
import { globalAdminGuard } from "./capabilities.ts";
import type { StaffMfaPolicy } from "./mfa.ts";

export async function examCatalogue(
  db: SecurityDatabase,
  token: string,
  now: number,
  policy: StaffMfaPolicy,
) {
  const guard = globalAdminGuard(token, now, policy);
  const result = await db
    .withSession("first-primary")
    .prepare(
      `
    WITH records AS (
      SELECT id AS cid, NULL AS vid, slug AS code, display_name AS name, '' AS reference,
        NULL AS start, NULL AS finish, created_at AS created FROM certifications
      UNION ALL
      SELECT certification_id, id, version_key, title, syllabus_reference,
        effective_from, effective_until, created_at FROM exam_versions
    )
    SELECT r.cid AS certificationId, r.vid AS versionId, r.code, r.reference,
      r.start AS effectiveFrom, r.finish AS effectiveUntil,
      COALESCE(p.title,r.name) AS title, COALESCE(p.provider,'') AS provider,
      COALESCE(p.description,'') AS description, COALESCE(p.revision,0) AS revision,
      COALESCE(p.stage,'draft') AS stage, COALESCE(p.recorded_at,r.created) AS updated,
      (SELECT count(*) FROM domains d WHERE d.certification_id=r.cid
        AND (r.vid IS NULL OR d.exam_version_id=r.vid)) AS domains,
      (SELECT count(*) FROM questions q JOIN question_revisions qr ON qr.question_id=q.id
        AND qr.revision_number=q.lock_version WHERE q.certification_id=r.cid
        AND (r.vid IS NULL OR qr.exam_version_id=r.vid)) AS questions,
      (SELECT count(DISTINCT ptr.question_id) FROM exam_version_questions ptr
        WHERE ptr.certification_id=r.cid AND ptr.publication_state='published'
        AND (r.vid IS NULL OR ptr.exam_version_id=r.vid)) AS published
    FROM records r LEFT JOIN exam_profile_revisions p ON p.certification_id=r.cid
      AND p.scope_key=COALESCE(r.vid,'') AND p.revision=(
        SELECT MAX(x.revision) FROM exam_profile_revisions x
        WHERE x.certification_id=r.cid AND x.scope_key=COALESCE(r.vid,''))
    WHERE ${guard.sql} ORDER BY updated DESC, r.code
  `,
    )
    .bind(...guard.values)
    .all();
  return { entries: result.results };
}

export async function saveExamProfile(
  db: SecurityDatabase,
  token: string,
  actor: string,
  now: number,
  policy: StaffMfaPolicy,
  input: ReturnType<typeof examProfileSchema.parse>,
) {
  const guard = globalAdminGuard(token, now, policy);
  const {
    certificationId: cid,
    versionId: vid,
    revision,
    title,
    provider,
    description,
    stage,
  } = input;
  const operation = crypto.randomUUID();
  // Compare-and-insert and the associated audit record commit together.
  const [result] = await db.batch([
    db
      .prepare(
        `INSERT INTO exam_profile_revisions
      (certification_id,version_id,scope_key,revision,title,provider,description,stage,actor_id,operation_id,recorded_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,?
      WHERE ${guard.sql}
        AND EXISTS(SELECT 1 FROM certifications WHERE id=?)
        AND (? IS NULL OR EXISTS(SELECT 1 FROM exam_versions WHERE certification_id=? AND id=?))
        AND COALESCE((SELECT MAX(revision) FROM exam_profile_revisions
          WHERE certification_id=? AND scope_key=?),0)=?
      ON CONFLICT DO NOTHING`,
      )
      .bind(
        cid,
        vid,
        vid ?? "",
        revision + 1,
        title,
        provider,
        description,
        stage,
        actor,
        operation,
        now,
        ...guard.values,
        cid,
        vid,
        cid,
        vid,
        cid,
        vid ?? "",
        revision,
      ),
    db
      .prepare(
        `INSERT INTO audit_events
      (operation_id,actor_user_id,action,subject_type,subject_id,certification_id,reason,occurred_at)
      SELECT operation_id,actor_id,'exam_profile_updated',?,COALESCE(version_id,certification_id),
        certification_id,'Editorial stage '||stage||', revision '||revision,recorded_at
      FROM exam_profile_revisions WHERE operation_id=?`,
      )
      .bind(vid ? "exam_version" : "certification", operation),
  ]);
  return result?.meta.changes === 1;
}
