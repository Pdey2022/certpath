import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { activeStudentPage, expireInactiveLearners } from "../src/index.ts";
import { learnerIssuer } from "../src/local-learner-auth.ts";
import { sessionDigest, STAGING_SESSION_COOKIE } from "../src/security/http-session.ts";
import { grantTestRole } from "./factories.ts";

const db = env.DB;
const day = 86400000;
const old = Date.now() - 400 * day;
async function learner(id:string, at=old, issuer:string=learnerIssuer) {
  const email = id+"@example.test";
  await db.batch([
    db.prepare("INSERT INTO users(id,status,created_at,updated_at) VALUES(?,'active',?,?)").bind(id,at,at),
    db.prepare("INSERT INTO auth_identities VALUES(?,?,?,?)").bind(issuer,id,id,at),
    db.prepare(`INSERT INTO learner_password_credentials
      (user_id,email,email_normalized,subject,created_at,updated_at) VALUES(?,?,?,?,?,?)`)
      .bind(id,email,email,id,at,at),
  ]);
}
async function remaining(prefix="") {
  return (await db.prepare("SELECT user_id FROM learner_password_credentials WHERE user_id LIKE ? ORDER BY user_id").bind(prefix+"%")
    .all<{user_id:string}>()).results.map(r=>r.user_id);
}

it("expires only inactive email learners and rechecks eligibility inside the write",async()=>{
  await learner("expired");
  await learner("recent", Date.now()-364*day);
  await learner("staff");
  await grantTestRole(db,"staff","manager");
  await learner("other",old,"https://example.test");
  await learner("mixed");
  await db.prepare("INSERT INTO auth_identities VALUES('other','other','mixed',?)").bind(old).run();
  await learner("reset");
  await db.prepare("UPDATE learner_password_credentials SET password_hash=?,email_verified_at=?,updated_at=? WHERE user_id='reset'")
    .bind("a".repeat(90),Date.now(),Date.now()).run();
  await expect(db.prepare("INSERT INTO learner_expiry VALUES ('recent')").run()).rejects.toThrow();
  await expect(db.prepare("UPDATE learner_activity SET last_at=1 WHERE user_id='recent'").run()).rejects.toThrow();
  await expireInactiveLearners(db);
  await expireInactiveLearners(db);
  expect(await remaining()).toEqual(["mixed","other","recent","reset","staff"]);
  expect(await db.prepare("SELECT status FROM users WHERE id='expired'").first()).toEqual({status:"disabled"});
  for(const table of ["auth_identities","learner_expiry","learner_activity"]) {
    expect(await db.prepare("SELECT 1 FROM "+table+" WHERE user_id='expired'").first()).toBeNull();
  }
});

it("records valid authenticated activity and ignores a bad cookie",async()=>{
  await learner("reader");
  const token="A".repeat(43);
  await db.prepare("INSERT INTO app_sessions(token_digest,user_id,created_at,expires_at) VALUES (?,'reader',?,?)")
    .bind(await sessionDigest(token),old+1,Date.now()+day).run();
  const last=()=>db.prepare("SELECT last_at FROM learner_activity WHERE user_id='reader'").first<{last_at:number}>();
  await expireInactiveLearners(db);
  expect(await activeStudentPage(db,"bad",true)).toBe(false);
  expect(await last()).toEqual({last_at:old+1});
  const before=Date.now();
  expect(await activeStudentPage(db,STAGING_SESSION_COOKIE+"="+token,true)).toBe(true);
  expect((await last())?.last_at).toBeGreaterThanOrEqual(before);
});

it("rolls back a failed purge and drains bounded batches on retry",async()=>{
  for(let i=0;i<6;i++) await learner("old"+i);
  await db.prepare("CREATE TRIGGER fail_cleanup BEFORE DELETE ON auth_identities BEGIN SELECT RAISE(ABORT,'test failure'); END").run();
  await expect(expireInactiveLearners(db)).rejects.toThrow();
  expect(await remaining("old")).toHaveLength(6);
  expect(await db.prepare("SELECT 1 FROM learner_expiry").first()).toBeNull();
  await db.prepare("DROP TRIGGER fail_cleanup").run();
  await expireInactiveLearners(db);
  expect(await remaining("old")).toEqual(["old5"]);
  await expireInactiveLearners(db);
  expect(await remaining("old")).toEqual([]);
});
