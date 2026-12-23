import {studyGuard} from "../security/study-lease.ts";
import { salesSchema, terms, type Sales } from "@certpath/contracts";
import { sandboxPrices } from "./admin-prices.ts";
import { priceList } from "../pricing.ts";
import { globalAdminGuard } from "../security/capabilities.ts";
import type { StaffMfaPolicy } from "../security/mfa.ts";
import type { SecurityDatabase } from "../security/database.ts";
export async function settings(
  db: SecurityDatabase,
  cert: string,
  legacy?: string,
): Promise<Sales | null> {
  const row = await db
    .withSession("first-primary")
    .prepare(
      "SELECT payload FROM exam_sales WHERE certification_id=? ORDER BY revision DESC LIMIT 1",
    )
    .bind(cert)
    .first<{ payload: string }>();
  if (!row && cert !== legacy) return null;
  return row
    ? salesSchema.parse(JSON.parse(row.payload))
    : {
        revision: 0,
        enabled: true,
        opens: null,
        closes: null,
        standard: terms.map((id) => ({
          id,
          enabled: true,
          cents: priceList[id].amountMinor,
          version: 0,
          discount: 0,
        })),
        premium: false,
        premiumCents: priceList["pro-3m"].amountMinor,
        trialVersion: null,
        trialDays: 7,
        samples: 0,
      };
}
export function open(s: Sales | null, now: number): s is Sales {
  return (
    !!s?.enabled &&
    (s.opens === null || now >= s.opens) &&
    (s.closes === null || now < s.closes)
  );
}
export function sells(s: Sales, sku: string) {
  return sku === "pro-3m"
    ? s.premium
    : s.standard.some((p) => p.enabled && p.id === sku);
}
export async function shop(
  db: SecurityDatabase,
  legacy: string | undefined,
  now: number,
) {
  const rows = await db
    .withSession("first-primary")
    .prepare(
      `SELECT c.id,COALESCE((SELECT title FROM exam_profile_revisions WHERE certification_id=c.id AND scope_key='' ORDER BY revision DESC LIMIT 1),c.display_name) title,s.payload FROM certifications c LEFT JOIN exam_sales s ON s.certification_id=c.id AND s.revision=(SELECT max(revision) FROM exam_sales WHERE certification_id=c.id) WHERE c.id=? OR s.revision IS NOT NULL ORDER BY c.display_name`,
    )
    .bind(legacy ?? null)
    .all<{ id: string; title: string; payload: string | null }>();
  return {
    items: rows.results.flatMap(({ id, title, payload }) => {
      if (!payload) return [{ id, title, samples: 0, trialDays: 0 }];
      const s = salesSchema.parse(JSON.parse(payload));
      return open(s, now)
        ? [{ id, title, samples: s.samples, trialDays: s.trialDays }]
        : [];
    }),
  };
}
export async function adminSales(
  db: SecurityDatabase,
  cert: string,
  legacy?: string,
) {
  const current = await settings(db, cert, legacy);
  const base = current ?? (await settings(db, cert, cert));
  const prices = await sandboxPrices(db, cert);
  return salesSchema.parse({
    ...base,
    enabled: current?.enabled ?? false,
    standard: prices.map(({ id, cents, discount, version }, i) => ({
      id,
      cents,
      discount,
      version,
      enabled: base!.standard[i]!.enabled,
    })),
  });
}
type Actor = {
  token: string;
  actor: string;
  policy: StaffMfaPolicy;
  now: number;
};
export async function publishSales(
  db: SecurityDatabase,
  cert: string,
  input: Sales,
  a: Actor,
) {
  const guard = globalAdminGuard(a.token, a.now, a.policy),
    op = crypto.randomUUID();
  const payload = JSON.stringify({ ...input, revision: input.revision + 1 });
  const statements = [
    db
      .prepare(
        `INSERT INTO exam_sales SELECT ?,?,?,?,?,? WHERE ${guard.sql}
 AND EXISTS(SELECT 1 FROM certifications WHERE id=?)
 AND COALESCE((SELECT max(revision) FROM exam_sales WHERE certification_id=?),0)=?
 AND NOT EXISTS(SELECT 1 FROM json_each(?,'$.standard') j WHERE json_extract(j.value,'$.version')<>COALESCE((SELECT max(seq) FROM admin_decisions WHERE certification_id=? AND action='price' AND target=json_extract(j.value,'$.id')),0))
 AND (?=0 OR (SELECT count(*) FROM exam_version_questions p JOIN question_revision_seals seal ON seal.question_revision_id=p.question_revision_id WHERE p.certification_id=? AND p.exam_version_id=? AND p.publication_state='published')>=?)
 ON CONFLICT DO NOTHING`,
      )
      .bind(
        cert,
        input.revision + 1,
        payload,
        a.actor,
        op,
        a.now,
        ...guard.values,
        cert,
        cert,
        input.revision,
        payload,
        cert,
        input.samples,
        cert,
        input.trialVersion,
        input.samples,
      ),
    db
      .prepare(
        `INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,certification_id,reason,occurred_at) SELECT operation_id,actor_id,'sandbox_sales_updated','certification',certification_id,certification_id,'Sandbox offers revision '||revision,recorded_at FROM exam_sales WHERE operation_id=?`,
      )
      .bind(op),
  ];
  for (const p of input.standard)
    statements.push(
      db
        .prepare(
          `INSERT INTO admin_decisions(operation_id,actor_id,certification_id,target,action,cents,discount,created_at) SELECT ?,actor_id,certification_id,?,'price',?,?,recorded_at FROM exam_sales WHERE operation_id=?`,
        )
        .bind(crypto.randomUUID(), p.id, p.cents, p.discount, op),
    );
  const premium = Number(input.premium && input.enabled);
  statements.push(
    db
      .prepare(
        `INSERT INTO certification_pro_enablement(id,certification_id,enabled,effective_at,changed_by_user_id,operation_id,reason) SELECT ?,certification_id,?,recorded_at,actor_id,?,'Update sandbox Premium availability' FROM exam_sales WHERE operation_id=? AND COALESCE((SELECT enabled FROM certification_pro_enablement WHERE certification_id=? ORDER BY effective_at DESC LIMIT 1),0)<>?`,
      )
      .bind(
        crypto.randomUUID(),
        premium,
        crypto.randomUUID(),
        op,
        cert,
        premium,
      ),
  );
  const [saved] = await db.batch(statements);
  return saved?.meta.changes === 1;
}
export async function trial(
  db: SecurityDatabase,
  user: string,
  cert: string,
  pos: number,
  now: number,
) {
  const s = await settings(db, cert);
  if (!open(s, now) || !s.samples || !s.trialVersion) return null;
  const session = db.withSession("first-primary");
  if (pos === 0)
    await session
      .prepare(
        `INSERT INTO exam_trials SELECT ?,?,?,?,json_group_array(id) FROM
 (SELECT p.question_revision_id id FROM exam_version_questions p JOIN question_revision_seals seal ON seal.question_revision_id=p.question_revision_id WHERE p.certification_id=? AND p.exam_version_id=? AND p.publication_state='published' ORDER BY random() LIMIT ?)
 HAVING ${studyGuard(db,"?1")} AND count(*)=? AND (SELECT max(revision) FROM exam_sales WHERE certification_id=?)=? ON CONFLICT DO NOTHING`,
      )
      .bind(
        user,
        cert,
        now,
        now + s.trialDays * 86400000,
        cert,
        s.trialVersion,
        s.samples,
        s.samples,
        cert,
        s.revision,
      )
      .run();
  const row = await session
    .prepare(
      `SELECT expires,questions FROM exam_trials WHERE user_id=? AND certification_id=? AND expires>? AND ${studyGuard(db,"exam_trials.user_id")}`,
    )
    .bind(user, cert, now)
    .first<{ expires: number; questions: string }>();
  if (!row) return null;
  const ids: string[] = JSON.parse(row.questions);
  if (!ids[pos] || pos >= s.samples) return null;
  const opts = await session
    .prepare(
      `SELECT r.stem,o.option_key AS key,o.option_text AS text,o.is_correct AS right,o.explanation FROM exam_version_questions p JOIN question_revisions r ON r.id=p.question_revision_id JOIN answer_options o ON o.question_revision_id=r.id WHERE p.certification_id=? AND p.exam_version_id=? AND p.publication_state='published' AND r.id=? ORDER BY o.option_order`,
    )
    .bind(cert, s.trialVersion, ids[pos]!)
    .all<{
      stem: string;
      key: string;
      text: string;
      right: number;
      explanation: string | null;
    }>();
  if (!opts.results.length) return null;
  return {
    expires: row.expires,
    count: Math.min(s.samples, ids.length),
    stem: opts.results[0]!.stem,
    options: opts.results.map(({ key, text, right, explanation }) => ({
      key,
      text,
      correct: !!right,
      explanation,
    })),
  };
}
