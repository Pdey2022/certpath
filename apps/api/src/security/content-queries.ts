import type { D1Value, SecurityDatabase } from "./database.ts";
import { createScopeGuard } from "./content.ts";
import type { StaffMfaPolicy } from "./mfa.ts";

export interface ContentPageInput {
  certificationId: string;
  tokenDigest: string;
  now: number;
  policy: StaffMfaPolicy;
  cursor?: string;
  pageSize: number;
}

export interface QuestionPageInput extends ContentPageInput {
  examVersionId: string;
  domainId: string;
  topicId: string;
  questionId?: string;
  search?: string;
}

export interface QuestionRevisionPageInput extends ContentPageInput {
  examVersionId: string;
  questionId: string;
}

interface PageRow {
  id: string;
}

function pageResult<T extends PageRow>(
  rows: T[],
  pageSize: number,
): { items: T[]; nextCursor: string | null } {
  const hasNext = rows.length > pageSize;
  const items = rows.slice(0, pageSize);
  return {
    items,
    nextCursor: hasNext ? items.at(-1)?.id ?? null : null,
  };
}

function pageClause(cursor: string | undefined, idColumn = "row.id"): string {
  return cursor ? `AND ${idColumn} > ?` : "";
}

function pageValues(
  input: ContentPageInput,
  guardValues: D1Value[],
): D1Value[] {
  return [
    input.certificationId,
    ...guardValues,
    ...(input.cursor ? [input.cursor] : []),
    input.pageSize + 1,
  ];
}

function authorizedCertification(methods: string) {
  return `EXISTS (
         SELECT 1
         FROM app_sessions AS scope_session
         JOIN users AS scope_user ON scope_user.id = scope_session.user_id
         JOIN staff_roles AS scope_role ON scope_role.user_id = scope_user.id
         WHERE scope_session.token_digest = ?
           AND scope_session.revoked_at IS NULL
           AND scope_session.expires_at > ?
           AND scope_user.status = 'active'
           AND scope_role.active = 1
           AND scope_session.mfa_verified_at BETWEEN ? AND ?
           AND scope_session.mfa_method IN (${methods})
           AND (
             scope_role.role = 'global_admin'
             OR (
               scope_role.role = 'manager'
               AND EXISTS (
                 SELECT 1 FROM manager_certification_assignments AS assignment
                 WHERE assignment.manager_user_id = scope_user.id
                   AND assignment.certification_id = certification.id
                   AND assignment.active = 1
               )
             )
           )
       )`;
}

export async function listAuthorizedCertifications(
  database: SecurityDatabase,
  tokenDigest: string,
  now: number,
  policy: StaffMfaPolicy,
  page: { cursor?: string; pageSize: number },
): Promise<{
  items: Array<{ id: string; slug: string; displayName: string }>;
  nextCursor: string | null;
}> {
  const methods = policy.allowedMethods.map(() => "?").join(", ");
  const session = database.withSession("first-primary");
  const result = await session
    .prepare(
      `SELECT certification.id,
             certification.slug,
             COALESCE((SELECT ep.title FROM exam_profile_revisions ep WHERE ep.certification_id=certification.id AND ep.scope_key='' ORDER BY ep.revision DESC LIMIT 1),certification.display_name) AS displayName
       FROM certifications AS certification
       WHERE ${authorizedCertification(methods)}
         ${pageClause(page.cursor, "certification.id")}
       ORDER BY certification.id LIMIT ?`,
    )
    .bind(
      tokenDigest,
      now,
      now - policy.maxAgeMs,
      now,
      ...policy.allowedMethods,
      ...(page.cursor ? [page.cursor] : []),
      page.pageSize + 1,
    )
    .all<{ id: string; slug: string; displayName: string }>();
  return pageResult(result.results, page.pageSize);
}

export async function listExamVersions(
  database: SecurityDatabase,
  input: ContentPageInput,
): Promise<{
  items: Array<{ id: string; versionKey: string; title: string }>;
  nextCursor: string | null;
}> {
  const guard = createScopeGuard(
    input.tokenDigest,
    input.certificationId,
    input.now,
    input.policy,
  );
  const result = await database
    .withSession("first-primary")
    .prepare(
      `SELECT row.id, row.version_key AS versionKey, COALESCE((SELECT ep.title FROM exam_profile_revisions ep WHERE ep.certification_id=row.certification_id AND ep.scope_key=row.id ORDER BY ep.revision DESC LIMIT 1),row.title) AS title
       FROM exam_versions AS row
       WHERE row.certification_id = ?
         AND ${guard.sql}
         ${pageClause(input.cursor)}
       ORDER BY row.id LIMIT ?`,
    )
    .bind(...pageValues(input, guard.values))
    .all<{ id: string; versionKey: string; title: string }>();
  return pageResult(result.results, input.pageSize);
}

export async function listDomains(
  database: SecurityDatabase,
  input: ContentPageInput & { examVersionId: string },
): Promise<{
  items: Array<{ id: string; domainKey: string; title: string; order: number }>;
  nextCursor: string | null;
}> {
  const guard = createScopeGuard(
    input.tokenDigest,
    input.certificationId,
    input.now,
    input.policy,
  );
  const result = await database
    .withSession("first-primary")
    .prepare(
      `SELECT row.id, row.domain_key AS domainKey, COALESCE((SELECT json_extract(b.payload,'$.title') FROM exam_blueprint_revisions b WHERE b.version_id=row.exam_version_id AND b.kind='domain' AND b.item_id=row.id ORDER BY b.revision DESC LIMIT 1),row.title) AS title,
              COALESCE((SELECT json_extract(b.payload,'$.order') FROM exam_blueprint_revisions b WHERE b.version_id=row.exam_version_id AND b.kind='domain' AND b.item_id=row.id ORDER BY b.revision DESC LIMIT 1),row.display_order) AS "order"
       FROM domains AS row
       WHERE row.certification_id = ? AND row.exam_version_id = ?
         AND ${guard.sql}
         ${pageClause(input.cursor)}
       ORDER BY row.id LIMIT ?`,
    )
    .bind(
      input.certificationId,
      input.examVersionId,
      ...guard.values,
      ...(input.cursor ? [input.cursor] : []),
      input.pageSize + 1,
    )
    .all<{ id: string; domainKey: string; title: string; order: number }>();
  return pageResult(result.results, input.pageSize);
}

export async function listTopics(
  database: SecurityDatabase,
  input: ContentPageInput & { examVersionId: string; domainId: string },
): Promise<{
  items: Array<{ id: string; topicKey: string; title: string; order: number }>;
  nextCursor: string | null;
}> {
  const guard = createScopeGuard(
    input.tokenDigest,
    input.certificationId,
    input.now,
    input.policy,
  );
  const result = await database
    .withSession("first-primary")
    .prepare(
      `SELECT row.id, row.topic_key AS topicKey, COALESCE((SELECT json_extract(b.payload,'$.title') FROM exam_blueprint_revisions b WHERE b.version_id=row.exam_version_id AND b.kind='topic' AND b.item_id=row.id ORDER BY b.revision DESC LIMIT 1),row.title) AS title,
              COALESCE((SELECT json_extract(b.payload,'$.order') FROM exam_blueprint_revisions b WHERE b.version_id=row.exam_version_id AND b.kind='topic' AND b.item_id=row.id ORDER BY b.revision DESC LIMIT 1),row.display_order) AS "order"
       FROM topics AS row
       WHERE row.certification_id = ?
         AND row.exam_version_id = ? AND row.domain_id = ?
         AND ${guard.sql}
         ${pageClause(input.cursor)}
       ORDER BY row.id LIMIT ?`,
    )
    .bind(
      input.certificationId,
      input.examVersionId,
      input.domainId,
      ...guard.values,
      ...(input.cursor ? [input.cursor] : []),
      input.pageSize + 1,
    )
    .all<{ id: string; topicKey: string; title: string; order: number }>();
  return pageResult(result.results, input.pageSize);
}

export async function listQuestions(
  database: SecurityDatabase,
  input: QuestionPageInput,
): Promise<{
  items: Array<{
    id: string;
    questionKey: string;
    currentRevisionId: string;
    revisionNumber: number;
    lockVersion: number;
    stem: string;
    workflowState: string;
  }>;
  nextCursor: string | null;
}> {
  const guard = createScopeGuard(
    input.tokenDigest,
    input.certificationId,
    input.now,
    input.policy,
  );
  // Literal substring matching also supports long keys beyond D1's LIKE pattern limit.
  const search = input.search ?? null;
  const result = await database
    .withSession("first-primary")
    .prepare(
      `SELECT question.id,
              question.question_key AS questionKey,
              revision.id AS currentRevisionId,
              revision.revision_number AS revisionNumber,
              question.lock_version AS lockVersion,
              substr(revision.stem, 1, 200) AS stem,
              COALESCE((
                SELECT event.event_type
                FROM question_revision_events AS event
                WHERE event.question_revision_id = revision.id
                ORDER BY event.sequence_number DESC LIMIT 1
              ), 'draft') AS workflowState
       FROM questions AS question
       JOIN question_revisions AS revision
         ON revision.question_id = question.id
        AND revision.revision_number = question.lock_version
       WHERE question.certification_id = ?
         AND revision.exam_version_id = ?
         AND revision.domain_id = ?
         AND revision.topic_id = ?
         AND (? IS NULL OR question.id = ?)
         AND ${guard.sql}
         AND (? IS NULL OR instr(lower(question.question_key), lower(?)) > 0
              OR instr(lower(revision.stem), lower(?)) > 0)
         ${pageClause(input.cursor, "question.id")}
       ORDER BY question.id LIMIT ?`,
    )
    .bind(
      input.certificationId,
      input.examVersionId,
      input.domainId,
      input.topicId,
      input.questionId ?? null,
      input.questionId ?? null,
      ...guard.values,
      search,
      search,
      search,
      ...(input.cursor ? [input.cursor] : []),
      input.pageSize + 1,
    )
    .all<{
      id: string;
      questionKey: string;
      currentRevisionId: string;
      revisionNumber: number;
      lockVersion: number;
      stem: string;
      workflowState: string;
    }>();
  return pageResult(result.results, input.pageSize);
}

export async function listQuestionRevisions(
  database: SecurityDatabase,
  input: QuestionRevisionPageInput,
): Promise<{
  items: Array<{
    id: string;
    revisionNumber: number;
    workflowState: string;
    createdAt: number;
  }>;
  nextCursor: string | null;
}> {
  const guard = createScopeGuard(
    input.tokenDigest,
    input.certificationId,
    input.now,
    input.policy,
  );
  const cursorClause = input.cursor
    ? `AND (
         revision.revision_number < (
           SELECT cursor_revision.revision_number
           FROM question_revisions AS cursor_revision
           WHERE cursor_revision.id = ?
             AND cursor_revision.question_id = revision.question_id
         )
         OR (
           revision.revision_number = (
             SELECT cursor_revision.revision_number
             FROM question_revisions AS cursor_revision
             WHERE cursor_revision.id = ?
               AND cursor_revision.question_id = revision.question_id
           )
           AND revision.id < ?
         )
       )`
    : "";
  const result = await database
    .withSession("first-primary")
    .prepare(
      `SELECT revision.id,
              revision.revision_number AS revisionNumber,
              revision.created_at AS createdAt,
              COALESCE((
                SELECT event.event_type
                FROM question_revision_events AS event
                WHERE event.question_revision_id = revision.id
                ORDER BY event.sequence_number DESC LIMIT 1
              ), 'draft') AS workflowState
       FROM question_revisions AS revision
       WHERE revision.certification_id = ?
         AND revision.exam_version_id = ?
         AND revision.question_id = ?
         AND ${guard.sql}
         ${cursorClause}
       ORDER BY revision.revision_number DESC, revision.id DESC LIMIT ?`,
    )
    .bind(
      input.certificationId,
      input.examVersionId,
      input.questionId,
      ...guard.values,
      ...(input.cursor ? [input.cursor, input.cursor, input.cursor] : []),
      input.pageSize + 1,
    )
    .all<{
      id: string;
      revisionNumber: number;
      workflowState: string;
      createdAt: number;
    }>();
  return pageResult(result.results, input.pageSize);
}

export async function getQuestionPublication(
    database: SecurityDatabase,
    input: Omit<ContentPageInput, "cursor" | "pageSize"> & {
      examVersionId: string;
      questionId: string;
    },
): Promise<{
    questionId: string;
    publication: {
      revisionId: string;
      state: "published" | "retired";
      pointerVersion: number;
      changedAt: number;
    } | null;
} | null> {
    const guard = createScopeGuard(
      input.tokenDigest,
      input.certificationId,
      input.now,
      input.policy,
    );
    const row = await database
      .withSession("first-primary")
      .prepare(
        `SELECT question.id AS questionId,
                pointer.question_revision_id AS revisionId,
                pointer.publication_state AS state,
                pointer.lock_version AS pointerVersion,
                pointer.changed_at AS changedAt
         FROM questions AS question
         LEFT JOIN exam_version_questions AS pointer
           ON pointer.certification_id = question.certification_id
          AND pointer.exam_version_id = ?
          AND pointer.question_id = question.id
         WHERE question.certification_id = ?
           AND question.id = ?
           AND EXISTS (
             SELECT 1 FROM question_revisions AS revision
             WHERE revision.certification_id = question.certification_id
               AND revision.exam_version_id = ?
               AND revision.question_id = question.id
           )
           AND ${guard.sql}`,
      )
      .bind(
        input.examVersionId,
        input.certificationId,
        input.questionId,
        input.examVersionId,
        ...guard.values,
      )
      .first<{
        questionId: string;
        revisionId: string | null;
        state: "published" | "retired" | null;
        pointerVersion: number | null;
        changedAt: number | null;
      }>();
    if (!row) return null;
    if (
      row.revisionId === null ||
      row.state === null ||
      row.pointerVersion === null ||
      row.changedAt === null
    ) {
      return { questionId: row.questionId, publication: null };
    }
    return {
      questionId: row.questionId,
      publication: {
        revisionId: row.revisionId,
        state: row.state,
        pointerVersion: row.pointerVersion,
        changedAt: row.changedAt,
      },
    };
}

// The list and coverage counts use the same staff scope, including assignment revocations.
export async function listBank(
  db: SecurityDatabase, token: string, now: number, policy: StaffMfaPolicy,
  query: { limit: number; cursor?: string; search?: string; certificationId?: string;
    examVersionId?: string; domainId?: string; topicId?: string; difficulty?: string; workflowState?: string },
) {
  const session = db.withSession("first-primary");
  const filters: string[] = [];
  const values: D1Value[] = [token, now, now - policy.maxAgeMs, now, ...policy.allowedMethods];
  for (const key of ["certificationId","examVersionId","domainId","topicId","difficulty","workflowState"] as const) {
    const value = query[key];
    if (value) {
      filters.push(key + " = ?");
      values.push(value);
    }
  }
  if (query.search) {
    filters.push("(id = ? OR instr(lower(questionKey),lower(?)) > 0 OR instr(lower(stem),lower(?)) > 0)");
    values.push(query.search, query.search, query.search);
  }
  const scopeNames = `certification.id AS certificationId, COALESCE((SELECT ep.title FROM exam_profile_revisions ep WHERE ep.certification_id=certification.id AND ep.scope_key='' ORDER BY ep.revision DESC LIMIT 1),certification.display_name) AS certification,
      v.id AS examVersionId, COALESCE((SELECT ep.title FROM exam_profile_revisions ep WHERE ep.certification_id=certification.id AND ep.scope_key=v.id ORDER BY ep.revision DESC LIMIT 1),v.title) AS version, d.id AS domainId, COALESCE((SELECT json_extract(b.payload,'$.title') FROM exam_blueprint_revisions b WHERE b.version_id=d.exam_version_id AND b.kind='domain' AND b.item_id=d.id ORDER BY b.revision DESC LIMIT 1),d.title) AS domain,
      t.id AS topicId, COALESCE((SELECT json_extract(b.payload,'$.title') FROM exam_blueprint_revisions b WHERE b.version_id=t.exam_version_id AND b.kind='topic' AND b.item_id=t.id ORDER BY b.revision DESC LIMIT 1),t.title) AS topic,`;
  const source = `WITH bank AS (
    SELECT q.id, q.question_key AS questionKey, q.lock_version AS lockVersion,
      r.id AS currentRevisionId, r.revision_number AS revisionNumber, r.stem, r.difficulty,
      ${scopeNames}
      COALESCE((SELECT event_type FROM question_revision_events WHERE question_revision_id = r.id
        ORDER BY sequence_number DESC LIMIT 1), 'draft') AS workflowState
    FROM questions q
    JOIN certifications certification ON certification.id = q.certification_id
    JOIN question_revisions r ON r.question_id = q.id AND r.revision_number = q.lock_version
      AND r.certification_id = certification.id
    JOIN exam_versions v ON v.id = r.exam_version_id AND v.certification_id = certification.id
    JOIN domains d ON d.id = r.domain_id AND d.exam_version_id = v.id
    JOIN topics t ON t.id = r.topic_id AND t.domain_id = d.id
    WHERE ${authorizedCertification(policy.allowedMethods.map(() => "?").join(", "))}
  )`;
  const fields = "certificationId, certification, examVersionId, version, domainId, domain, topicId, topic, difficulty, workflowState";
  const rows = await session.prepare(`${source}
    SELECT id, questionKey, lockVersion, currentRevisionId, revisionNumber, substr(stem,1,200) AS stem, ${fields}
    FROM bank WHERE ${filters.join(" AND ") || "1"} ${pageClause(query.cursor,"id")}
    ORDER BY id LIMIT ?`).bind(...values, ...(query.cursor ? [query.cursor] : []), query.limit+1).all<{id:string}>();
  const groups = query.cursor ? [] : (await session.prepare(`${source}
    SELECT ${fields}, count(*) AS count FROM bank GROUP BY ${fields}`)
    .bind(token, now, now-policy.maxAgeMs, now, ...policy.allowedMethods).all()).results;
  // Start from the catalogue so empty topics remain visible. A pending edit
  // must not displace the revision learners can actually receive.
  const coverage = query.cursor ? [] : (await session.prepare(`
    WITH live AS (
      SELECT r.exam_version_id, r.domain_id, r.topic_id, r.difficulty,
        r.id AS revision, seal.question_revision_id AS sealed,
        q.lock_version > r.revision_number AS newer
      FROM exam_version_questions p
      JOIN question_revisions r ON r.id=p.question_revision_id AND r.question_id=p.question_id
        AND r.exam_version_id=p.exam_version_id AND r.certification_id=p.certification_id
      JOIN questions q ON q.id=p.question_id
      LEFT JOIN question_revision_seals seal ON seal.question_revision_id=r.id
        AND seal.certification_id=r.certification_id
      WHERE p.publication_state='published'
    )
    SELECT ${scopeNames}
      COUNT(l.revision) AS published, COUNT(l.revision)-COUNT(l.sealed) AS unsealed,
      COALESCE(SUM(l.newer),0) AS newer,
      COUNT(CASE WHEN l.difficulty='easy' THEN 1 END) AS easy,
      COUNT(CASE WHEN l.difficulty='medium' THEN 1 END) AS medium,
      COUNT(CASE WHEN l.difficulty='hard' THEN 1 END) AS hard
    FROM certifications certification
    JOIN exam_versions v ON v.certification_id=certification.id
    JOIN domains d ON d.exam_version_id=v.id AND d.certification_id=certification.id
    LEFT JOIN topics t ON t.domain_id=d.id AND t.exam_version_id=v.id
    LEFT JOIN live l ON l.exam_version_id=v.id AND l.domain_id=d.id AND l.topic_id=t.id
    WHERE ${authorizedCertification(policy.allowedMethods.map(() => "?").join(", "))}
    GROUP BY certification.id,v.id,d.id,t.id
    ORDER BY certification.id,v.id,d.display_order,d.id,t.display_order,t.id`)
    .bind(token, now, now-policy.maxAgeMs, now, ...policy.allowedMethods).all()).results;
  return { ...pageResult(rows.results, query.limit), groups, coverage };
}
