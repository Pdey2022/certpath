import { priceList } from "../pricing.ts";
import type { SecurityDatabase } from "../security/database.ts";

export const managedPlans = [
  "standard-3m",
  "standard-6m",
  "standard-12m",
] as const;
export async function sandboxPrices(db: SecurityDatabase, exam: string) {
  const { results } = await db
    .withSession("first-primary")
    .prepare(
      `SELECT target,cents,discount,seq,created_at FROM admin_decisions
 WHERE certification_id=? AND action='price' AND seq IN
 (SELECT MAX(seq) FROM admin_decisions WHERE certification_id=? AND action='price' GROUP BY target)`,
    )
    .bind(exam, exam)
    .all<{
      target: string;
      cents: number;
      discount: number;
      seq: number;
      created_at: number;
    }>();
  return managedPlans.map((id) => {
    const row = results.find((r) => r.target === id);
    const cents = row?.cents ?? priceList[id].amountMinor,
      discount = row?.discount ?? 0;
    return {
      id,
      cents,
      discount,
      version: row?.seq ?? 0,
      at: row?.created_at ?? null,
      amount: Math.max(50, Math.round((cents * (100 - discount)) / 100)),
    };
  });
}
