import type { SecurityDatabase } from "./security/database.ts";
import { holdUntil } from "./security/student-hold.ts";

// Both builds share the same limits. Only these fixed names enter SQL.
const tables = (pilot: boolean) => pilot
  ? { campaigns: "pilot_campaigns", claims: "pilot_redemptions" }
  : { campaigns: "beta_campaigns", claims: "beta_redemptions" };

const day = 86400000;
// Legacy campaign rows store a 45-day ceiling. Apply the shorter founding
// window consistently to eligibility, the atomic grant, staff actions and reports.
function redemptionEnd(pilot: boolean, prefix: "" | "p.") {
  const end = prefix + "ends_at";
  return pilot
    ? `CASE WHEN ${prefix}code='FOUNDING100' THEN MIN(${end},${prefix}starts_at+${30 * day}) ELSE ${end} END`
    : end;
}
export function couponCode(raw: unknown) {
  return typeof raw === "string" && /^[a-zA-Z0-9_-]{4,32}$/.test(raw.trim())
    ? raw.trim().toUpperCase() : null;
}

// Only fixed SQL fragments vary. Redemption rechecks all conditions atomically.
function eligibleCampaigns(pilot: boolean, specific: boolean) {
  const { campaigns, claims } = tables(pilot);
  return `
    FROM app_sessions s JOIN users u ON u.id=s.user_id
    ${pilot ? "" : "JOIN beta_members b ON b.user_id=u.id"}
    JOIN certifications c ON c.slug='cissp'
    JOIN ${campaigns} p ON ${specific ? "p.code=?5" : "1=1"}
    WHERE s.token_digest=${specific ? "?6" : "?1"} AND s.revoked_at IS NULL AND s.expires_at>?2
      AND u.status='active' AND ${pilot ? "1" : "b.exam='CISSP'"} AND ${holdUntil("u.id")}<=?2
      AND NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=u.id)
      ${pilot ? `AND NOT EXISTS(SELECT 1 FROM commerce_checkouts x
        WHERE x.user_id=u.id AND x.certification_id=c.id AND x.status IN ('pending','needs_support'))`
        : "AND EXISTS(SELECT 1 FROM beta_brake WHERE id=1 AND paused=0)"}
      AND p.paused=0 AND p.action!='expire' AND p.starts_at<=?2 AND ${redemptionEnd(pilot,"p.")}>?2
      AND (SELECT COUNT(*) FROM ${claims} WHERE code=p.code)<p.capacity
      AND NOT EXISTS(SELECT 1 FROM ${claims} WHERE user_id=u.id)
      AND NOT EXISTS(SELECT 1 FROM learner_access_grants g
        WHERE g.user_id=u.id AND g.certification_id=c.id
        AND g.revoked_at IS NULL AND g.expires_at>?2 AND g.starts_at<?3)`;
}

export async function canRedeemPilotCoupon(db: SecurityDatabase, digest: string, now: number) {
  return !!await db.prepare(`SELECT 1 ${eligibleCampaigns(true, false)} LIMIT 1`)
    .bind(digest, now, now + 30 * day).first();
}

export async function redeem(db: SecurityDatabase, digest: string, raw: unknown, now: number, pilot = false) {
  const code = couponCode(raw);
  if (!code) return false;
  const grant = await db.prepare(`
    INSERT INTO learner_access_grants
      (id,user_id,certification_id,feature,starts_at,expires_at,created_at,sku,source,operation_id)
    SELECT ?1,u.id,c.id,'standard',?2,?3,?2,'${pilot ? 'PILOT:' : 'BETA:'}'||p.code,'grant',?4
    ${eligibleCampaigns(pilot, true)}
    RETURNING id`).bind(crypto.randomUUID(),now,now+30*day,
      (pilot ? "pilot:" : "beta:")+crypto.randomUUID(),code,digest).first();
  return !!grant;
}

export interface CampaignCommand {code:string; action:string; revision:number}
export const campaignSchema = {
  safeParse(input: unknown) {
    const data = input as CampaignCommand;
    const code = couponCode(data?.code);
    if (!code || !["create","pause","resume","expire","expand"].includes(data.action)
      || !Number.isSafeInteger(data.revision) || data.revision < 0) {
      return {success:false as const,error:{issues:[{path:["code"],code:"custom"}]}};
    }
    return {success:true as const,data:{code,action:data.action,revision:data.revision}};
  }
};

export async function changeCampaign(db:SecurityDatabase,actor:string,digest:string,
  command:CampaignCommand,now:number,pilot=false) {
  const { campaigns } = tables(pilot);
  const parsed = campaignSchema.safeParse(command);
  if (!parsed.success) return false;
  const {code,action,revision}=parsed.data;
  const authorised = `EXISTS(SELECT 1 FROM staff_roles r JOIN users u ON u.id=r.user_id
    JOIN app_sessions s ON s.user_id=u.id WHERE u.id=?1 AND u.status='active'
    AND r.role='global_admin' AND r.active=1 AND s.token_digest=?2
    AND s.revoked_at IS NULL AND s.expires_at>?3 AND s.mfa_verified_at IS NOT NULL)`;
  const args=[actor,digest,now,crypto.randomUUID(),code];
  if (action==="create") {
    if (revision!==0) return false;
    return !!await db.prepare(`INSERT INTO ${campaigns}
      (code,starts_at,ends_at,capacity,paused,revision,actor,changed_at,operation,action)
      SELECT ?5,?3,?3+3888000000,25,0,1,?1,?3,?4,'create'
      WHERE ${authorised} AND EXISTS(SELECT 1 FROM certifications WHERE slug='cissp')
      ON CONFLICT(code) DO NOTHING RETURNING code`).bind(...args).first();
  }
  return !!await db.prepare(`UPDATE ${campaigns} SET
    actor=?1,changed_at=?3,operation=?4,revision=revision+1,action=?6,
    paused=CASE WHEN ?6='pause' THEN 1 WHEN ?6='resume' THEN 0 ELSE paused END,
    capacity=CASE WHEN ?6='expand' THEN 100 ELSE capacity END
    WHERE code=?5 AND revision=?7 AND ${redemptionEnd(pilot,"")}>?3 AND action!='expire' AND ${authorised}
      AND ((?6='pause' AND paused=0) OR (?6='resume' AND paused=1)
        OR (?6='expand' AND capacity=25 ${pilot ? "AND code!='FOUNDING100'" : ""}) OR ?6='expire')
    RETURNING code`).bind(...args,action,revision).first();
}

export async function campaignReport(db:SecurityDatabase,now:number,pilot=false) {
  const { campaigns: campaignTable, claims } = tables(pilot);
  const campaigns=await db.prepare(`SELECT p.code,p.revision,p.capacity,p.starts_at,${redemptionEnd(pilot,"p.")} AS ends_at,
    CASE WHEN p.action='expire' OR ${redemptionEnd(pilot,"p.")}<=? THEN 'expired'
      WHEN p.paused THEN 'paused' WHEN count(r.user_id)>=p.capacity THEN 'full'
      ELSE 'open' END status,count(r.user_id) used
    FROM ${campaignTable} p LEFT JOIN ${claims} r ON r.code=p.code
    GROUP BY p.code ORDER BY p.starts_at DESC LIMIT 100`).bind(now).all();
  const history=await db.prepare(`SELECT r.code,r.redeemed_at,substr(r.user_id,1,8) member,
    g.expires_at,CASE WHEN g.revoked_at IS NOT NULL THEN 'revoked'
      WHEN g.expires_at<=? THEN 'expired' ELSE 'active' END status
    FROM ${claims} r JOIN learner_access_grants g ON g.id=r.grant_id
    ORDER BY r.redeemed_at DESC LIMIT 100`).bind(now).all();
  return {campaigns:campaigns.results,history:history.results};
}
