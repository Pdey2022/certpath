-- Beta database only, after 0001_identity.sql. No campaign starts on install.
CREATE TABLE beta_campaigns (
  code TEXT PRIMARY KEY NOT NULL CHECK(length(code) BETWEEN 4 AND 32 AND code NOT GLOB '*[^A-Z0-9_-]*'),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL CHECK(ends_at=starts_at+3888000000),
  capacity INTEGER NOT NULL CHECK(capacity IN (25,100)),
  paused INTEGER NOT NULL CHECK(paused IN (0,1)),
  revision INTEGER NOT NULL,
  actor TEXT NOT NULL REFERENCES users(id),
  changed_at INTEGER NOT NULL,
  operation TEXT NOT NULL UNIQUE,
  action TEXT NOT NULL CHECK(action IN ('create','pause','resume','expand','expire'))
);
CREATE TABLE beta_redemptions (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES beta_members(user_id),
  code TEXT NOT NULL REFERENCES beta_campaigns(code),
  grant_id TEXT NOT NULL UNIQUE REFERENCES learner_access_grants(id),
  redeemed_at INTEGER NOT NULL
);
CREATE INDEX beta_campaign_usage ON beta_redemptions(code,redeemed_at);
CREATE TRIGGER beta_campaign_created AFTER INSERT ON beta_campaigns BEGIN
  INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
  VALUES(NEW.operation,NEW.actor,'coupon_created','campaign',NEW.code,'CISSP Standard, 25 places',NEW.changed_at);
END;
CREATE TRIGGER beta_campaign_changed AFTER UPDATE ON beta_campaigns BEGIN
  INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
  VALUES(NEW.operation,NEW.actor,'coupon_'||NEW.action,'campaign',NEW.code,'CISSP Standard',NEW.changed_at);
END;
-- A grant and its redemption share one SQLite statement and rollback boundary.
CREATE TRIGGER beta_record_claim AFTER INSERT ON learner_access_grants
WHEN NEW.source='grant' AND substr(NEW.sku,1,5)='BETA:'
BEGIN
  INSERT INTO beta_redemptions(user_id,code,grant_id,redeemed_at)
  VALUES(NEW.user_id,substr(NEW.sku,6),NEW.id,NEW.created_at);
END;
