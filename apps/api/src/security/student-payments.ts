import type { StudentProfileData } from "@certpath/contracts";
import type { SecurityDatabase } from "./database.ts";

type Payments = NonNullable<StudentProfileData["payments"]>;
type Order = Payments["orders"][number];
type Row = Omit<Order,"event"|"lines"|"refund"|"receipt"|"issues"> & {
  matched:number; conflict:number; receipt:number; refundReceipt:number;
  refundState:NonNullable<Order["refund"]>["state"] | null;
  refundAmount:number|null; refundAt:number|null; refundCurrency:string|null;
  linesJson:string; lineTotal:number|null;
};

// Match the directory's plus-alias heuristic. Never return another account's
// contact, ID or transactions. A possible match is not proof of identity.
const summarySql = `WITH contacts AS (
 SELECT u.id,coalesce(p.email_normalized,i.email_normalized,'') AS contact
 FROM users u LEFT JOIN learner_password_credentials p ON p.user_id=u.id
 LEFT JOIN learner_email_sign_in_invites i ON i.user_id=u.id
 WHERE NOT EXISTS(SELECT 1 FROM staff_roles s WHERE s.user_id=u.id)
), aliases AS (
 SELECT id,CASE WHEN instr(contact,'+')>1 AND instr(contact,'+')<instr(contact,'@')
 THEN substr(contact,1,instr(contact,'+')-1)||substr(contact,instr(contact,'@'))
 ELSE contact END AS alias FROM contacts WHERE contact<>''
)
SELECT EXISTS(SELECT 1 FROM aliases a JOIN aliases b ON b.alias=a.alias AND b.id<>a.id
 WHERE a.id=?1) AS duplicate,
 (SELECT count(*) FROM commerce_checkouts WHERE user_id=?1 AND (?2 IS NULL OR status=?2)) AS total`;

// Checkout operation IDs are checkoutId:feature. A different purchase for the
// same exam cannot stand in for a missing grant, even if access is active.
const ordersSql = `WITH orders AS (
 SELECT * FROM commerce_checkouts WHERE user_id=?1 AND (?2 IS NULL OR status=?2)
 ORDER BY created_at DESC,id DESC LIMIT 10 OFFSET ?3
), refunds AS (
 SELECT l.checkout_id,l.amount_minor,r.status,r.currency,coalesce(r.settled_at,r.requested_at) AS at,
 row_number() OVER(PARTITION BY l.checkout_id ORDER BY r.status='settled' DESC,r.requested_at DESC,r.id DESC) AS rn
 FROM orders o JOIN commerce_refund_lines l ON l.checkout_id=o.id
 JOIN commerce_refunds r ON r.id=l.refund_id AND r.user_id=o.user_id AND r.certification_id=o.certification_id
)
SELECT o.id AS orderId,o.certification_id AS examId,c.display_name AS exam,o.sku,o.provider,
 o.currency,o.total_minor AS amount,o.status,o.created_at AS created,o.paid_at AS paid,o.expires_at AS expires,
 EXISTS(SELECT 1 FROM commerce_provider_events e WHERE e.checkout_id=o.id AND e.provider=o.provider
 AND e.outcome='applied' AND (
 (o.status='failed' AND e.kind='checkout.failed' AND (e.amount_minor IS NULL OR e.amount_minor=0 OR e.amount_minor=o.total_minor)
 AND (e.currency IS NULL OR upper(e.currency)=upper(o.currency))) OR
 (o.paid_at IS NOT NULL AND e.kind='checkout.completed' AND e.amount_minor=o.total_minor AND upper(e.currency)=upper(o.currency))
 )) AS matched,
 EXISTS(SELECT 1 FROM commerce_provider_events e WHERE e.checkout_id=o.id AND
 (e.provider<>o.provider OR e.outcome='ignored-inconsistent' OR
 (e.kind='checkout.completed' AND (o.paid_at IS NULL OR e.amount_minor IS NOT o.total_minor OR upper(e.currency) IS NOT upper(o.currency))))) AS conflict,
 EXISTS(SELECT 1 FROM commerce_receipts p WHERE p.checkout_id=o.id AND p.user_id=o.user_id
 AND p.certification_id=o.certification_id AND p.kind='purchase' AND p.total_minor=o.total_minor
 AND p.provider=o.provider AND p.currency=o.currency) AS receipt,
 EXISTS(SELECT 1 FROM commerce_receipts p WHERE p.checkout_id=o.id AND p.user_id=o.user_id
 AND p.certification_id=o.certification_id AND p.kind='refund' AND p.total_minor=o.total_minor
 AND p.currency=o.currency) AS refundReceipt,
 r.status AS refundState,r.amount_minor AS refundAmount,r.currency AS refundCurrency,r.at AS refundAt,
 (SELECT sum(amount_minor) FROM commerce_checkout_lines WHERE checkout_id=o.id) AS lineTotal,
 (SELECT json_group_array(json_object('feature',l.grants_feature,'start',g.starts_at,'end',g.expires_at,
 'state',CASE WHEN g.id IS NULL THEN 'missing' WHEN g.revoked_at IS NOT NULL THEN 'revoked'
 WHEN g.starts_at>?4 THEN 'scheduled' WHEN g.expires_at<=?4 THEN 'expired' ELSE 'active' END))
 FROM commerce_checkout_lines l LEFT JOIN learner_access_grants g
 ON g.operation_id=o.id||':'||l.grants_feature AND g.user_id=o.user_id
 AND g.certification_id=o.certification_id AND g.feature=l.grants_feature
 WHERE l.checkout_id=o.id) AS linesJson
FROM orders o JOIN certifications c ON c.id=o.certification_id
LEFT JOIN refunds r ON r.checkout_id=o.id AND r.rn=1
ORDER BY o.created_at DESC,o.id DESC`;

function reconcile(row:Row, now:number):Order {
  const {matched,conflict,receipt,refundReceipt,refundState,refundAmount,refundAt,
    refundCurrency,linesJson,lineTotal,...order}=row;
  const lines = JSON.parse(linesJson) as Order["lines"];
  const refund = refundState && refundAmount!==null && refundAt!==null
    ? {state:refundState,amount:refundAmount,at:refundAt} : null;
  const issues:Order["issues"]=[];
  const event = conflict ? "conflict" : matched ? "matched" :
    order.paid!==null || order.status==="failed" ? "missing" : "waiting";
  if (event==="conflict" || event==="missing") issues.push("payment");
  if (order.status==="needs_support") issues.push("support");
  if (order.status==="pending" && order.expires<=now) issues.push("timeout");
  if (!!receipt !== (order.paid!==null) || lineTotal!==order.amount) issues.push("receipt");
  const refunded = order.status==="refunded";
  if (refunded !== (refundState==="settled") || refunded !== !!refundReceipt ||
    refundState==="failed" || (refund && (refundAmount!==order.amount || refundCurrency!==order.currency)))
    issues.push("refund");
  if (!lines.length || lines.some(l=>refunded ? l.state!=="revoked" :
    order.paid!==null ? l.state==="missing" || l.state==="revoked" : l.state!=="missing"))
    issues.push("access");
  return {...order,event,receipt:!!receipt,refund,lines,issues};
}

export async function readStudentPayments(db:SecurityDatabase,userId:string,now:number,
  page:number,status?:string):Promise<Payments> {
  const session=db.withSession("first-primary");
  const summary=await session.prepare(summarySql).bind(userId,status??null)
    .first<{duplicate:number;total:number}>();
  if (!summary) throw Error("Missing payment summary");
  const rows=await session.prepare(ordersSql).bind(userId,status??null,(page-1)*10,now).all<Row>();
  return {possibleDuplicate:!!summary.duplicate,total:summary.total,orders:rows.results.map(row=>reconcile(row,now))};
}
