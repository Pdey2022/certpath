import type { SecurityDatabase } from "./database.ts";
import { pilotDigest, stagingPasswordIssuer } from "../local-learner-auth.ts";
import { createOpaqueToken } from "./local-learner-request.ts";
import { holdUntil } from "./student-hold.ts";
import { sessionDigest } from "./http-session.ts";

// Only the isolated test harness constructs this service. Never take this
// context from request headers, JSON or a boolean audience check.
type Scope = {
  enabled: boolean;
  user: string;
  issuer: string;
  subject: string;
  destination: string;
  key: CryptoKey;
  deliver: (reference: string, code: string, purpose: Purpose) => Promise<void>;
};
type Proof = {
  access: { issuer: string; subject: string } | null;
  csrfVerified: boolean;
  ip: string;
  session?: string;
};
type Purpose = "bind" | "rotate";

export function pilotRecovery(db: SecurityDatabase, config: Scope, now = Date.now) {
  async function mac(...fields: string[]) {
    const data = new TextEncoder().encode(JSON.stringify(["pilot-recovery-v1", ...fields]));
    const bytes = await crypto.subtle.sign("HMAC", config.key, data);
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
  }

  async function context(proof: Proof, purpose: Purpose) {
    if (!config.enabled || !config.user || !config.subject || !config.issuer ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(config.destination) ||
        !proof.ip || proof.csrfVerified !== true || !proof.access ||
        proof.access.issuer !== config.issuer || proof.access.subject !== config.subject) return;
    const identity = await mac("access", config.issuer, config.subject, config.user);
    const session = purpose === "bind" && proof.session ? await sessionDigest(proof.session) : null;
    if (purpose === "bind" && !session) return;
    return { identity, session };
  }

  // Evaluate inside each conditional write, including the final D1 batch.
  function eligible(purpose: Purpose) {
    return `EXISTS (SELECT 1 FROM users u
      JOIN learner_password_credentials c ON c.user_id=u.id
      JOIN auth_identities a ON a.user_id=u.id AND a.subject=c.subject
      WHERE u.id=? AND a.issuer=? AND u.status='active'
        AND c.password_hash GLOB '$pilot-random-v1$*'
        AND ${holdUntil("u.id")} <= ?
        AND NOT EXISTS (SELECT 1 FROM staff_roles WHERE user_id=u.id AND active=1)
        AND ${purpose === "bind" ? `NOT EXISTS (SELECT 1 FROM pilot_recovery_bindings WHERE user_id=u.id OR destination_ref=? OR identity_mac=?)
          AND EXISTS (SELECT 1 FROM app_sessions s WHERE s.user_id=u.id
            AND s.token_digest=? AND s.revoked_at IS NULL AND s.expires_at>?
            AND s.created_at > ? AND s.created_at <= ? AND s.mfa_method IS NULL)`
        : `EXISTS (SELECT 1 FROM pilot_recovery_bindings b WHERE b.user_id=u.id
          AND b.identity_mac=? AND b.destination_ref=? AND b.version=1 AND b.revoked_at IS NULL)`})`;
  }

  function params(purpose: Purpose, identity: string, session: string | null, time: number) {
    return [config.user, stagingPasswordIssuer, time, ...(purpose === "bind"
      ? [config.destination, identity, session, time, time - 300_000, time] : [identity, config.destination])];
  }

  async function start(proof: Proof, purpose: Purpose) {
    const id = crypto.randomUUID();
    const receipt = { status: 202, id };
    const ctx = await context(proof, purpose);
    if (!ctx) return receipt;
    const time = now();
    const code = crypto.getRandomValues(new Uint32Array(1))[0]!.toString(16).padStart(8, "0");
    const ip = await mac("ip", proof.ip);
    const digest = await mac(purpose, id, ctx.identity, config.destination, code);
    const result = await db.prepare(`INSERT INTO pilot_recovery_challenges
      (id,user_id,purpose,identity_mac,destination_ref,version,session_digest,code_mac,ip_mac,issued,expires)
      SELECT ?,?,?,?,?,1,?,?,?,?,CASE WHEN ? = 'bind'
        THEN (SELECT created_at + 300000 FROM app_sessions WHERE token_digest=?) ELSE ? END
      WHERE ${eligible(purpose)}
        AND NOT EXISTS (SELECT 1 FROM pilot_recovery_challenges WHERE user_id=? AND issued>?)
        AND (SELECT count(*) FROM pilot_recovery_challenges WHERE issued>? AND user_id=?)<5
        AND (SELECT count(*) FROM pilot_recovery_challenges WHERE issued>? AND ip_mac=?)<10
        AND (SELECT count(*) FROM pilot_recovery_challenges WHERE issued>?)<20`)
      .bind(id, config.user, purpose, ctx.identity, config.destination, ctx.session, digest, ip,
        time, purpose, ctx.session, time + 600_000, ...params(purpose, ctx.identity, ctx.session, time),
        config.user, time - 60_000, time - 3600_000, config.user, time - 3600_000, ip,
        time - 3600_000).run();
    if (result.meta.changes === 1) {
      try {
        await config.deliver(config.destination, code, purpose);
      } catch { return receipt; }
      await db.prepare("UPDATE pilot_recovery_challenges SET delivered=1 WHERE id=?")
        .bind(id).run();
    }
    return receipt;
  }

  async function confirm(proof: Proof, purpose: Purpose, id: string, code: string) {
    const ctx = await context(proof, purpose);
    if (!ctx || !/^[0-9a-f]{8}$/.test(code)) return null;
    const operation = crypto.randomUUID();
    const password = createOpaqueToken();
    const hash = await pilotDigest(password);
    const digest = await mac(purpose, id, ctx.identity, config.destination, code);
    const time = now();
    const claimed = "(SELECT user_id FROM pilot_recovery_challenges WHERE operation=?)";
    const claim = db.prepare(`UPDATE pilot_recovery_challenges
      SET attempts=attempts+1, operation=CASE WHEN code_mac=? THEN ? ELSE NULL END
      WHERE id=? AND purpose=? AND user_id=? AND identity_mac=? AND destination_ref=?
        AND session_digest IS ? AND version=1 AND delivered=1 AND operation IS NULL
        AND issued<=? AND expires>? AND attempts<5 AND ${eligible(purpose)}`)
      .bind(digest, operation, id, purpose, config.user, ctx.identity, config.destination,
        ctx.session, time, time, ...params(purpose, ctx.identity, ctx.session, time));
    const effects = purpose === "bind" ? [
      db.prepare(`INSERT INTO pilot_recovery_bindings
        (user_id,identity_mac,destination_ref,version,verified_at)
        SELECT user_id,identity_mac,destination_ref,version,?
        FROM pilot_recovery_challenges WHERE operation=?`).bind(time, operation),
    ] : [
      db.prepare(`UPDATE learner_password_credentials SET password_hash=?,updated_at=?
        WHERE user_id=${claimed}`).bind(hash, time, operation),
      db.prepare(`UPDATE app_sessions SET revoked_at=?,revoked_by_user_id=user_id,
        revocation_operation_id='password-reset:' || lower(hex(randomblob(16)))
        WHERE revoked_at IS NULL AND user_id=${claimed}`).bind(time, operation),
    ];
    const [, changed] = await db.batch([
      claim, ...effects,
      db.prepare(`INSERT INTO audit_events
        (operation_id,actor_user_id,actor_ref,action,subject_type,subject_id,certification_id,reason,occurred_at)
        SELECT ?,user_id,NULL,?,'user',user_id,NULL,?,?
        FROM pilot_recovery_challenges WHERE operation=?`).bind(operation,
          purpose === "bind" ? "pilot_recovery_bound" : "learner_password_reset",
          purpose === "bind" ? "Recovery mailbox verified" : "Pilot credential rotated", time, operation),
      db.prepare(`UPDATE pilot_recovery_challenges SET expires=issued+1, delivered=0, attempts=5
        WHERE user_id=${claimed} AND operation IS NULL`).bind(operation),
    ]);
    if (changed?.meta.changes !== 1) return null;
    return purpose === "bind" ? { bound: true } : { password };
  }

  return { start, confirm };
}

// Keep the full rolling abuse window even after a code expires.
export async function pruneRecoveryChallenges(db: SecurityDatabase, now: number) {
  return db.prepare(`DELETE FROM pilot_recovery_challenges WHERE id IN (
    SELECT id FROM pilot_recovery_challenges
    WHERE expires <= ? AND issued <= ? ORDER BY issued LIMIT 100
  )`).bind(now, now - 3_600_000).run();
}
