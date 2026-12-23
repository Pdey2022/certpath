-- Isolated beta only. One active erasure request per account.
CREATE TABLE beta_erasure (
 id TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL REFERENCES beta_members(user_id),
 requested INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('requested','review','cancelled','purged')),
 updated INTEGER NOT NULL,
 actor TEXT REFERENCES users(id)
);
CREATE UNIQUE INDEX beta_open_erasure ON beta_erasure(user_id) WHERE state IN ('requested','review');
CREATE TABLE beta_consent_changes(
 user_id TEXT NOT NULL REFERENCES beta_members(user_id),
 recorded INTEGER NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN(0,1)), policy TEXT NOT NULL
);
CREATE INDEX beta_consent_owner ON beta_consent_changes(user_id,recorded);
CREATE TRIGGER beta_consent_start AFTER INSERT ON beta_opt_in BEGIN
 INSERT INTO beta_consent_changes SELECT NEW.user_id,NEW.since,NEW.enabled,policy FROM beta_members WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER beta_consent_change AFTER UPDATE OF enabled ON beta_opt_in
WHEN OLD.enabled!=NEW.enabled BEGIN
 INSERT INTO beta_consent_changes SELECT NEW.user_id,NEW.since,NEW.enabled,policy FROM beta_members WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER beta_erasure_log AFTER INSERT ON beta_erasure BEGIN
 INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 VALUES(lower(hex(randomblob(16))),NEW.user_id,'erasure_requested','privacy_request',NEW.id,'Learner request',NEW.requested);
 UPDATE beta_opt_in SET enabled=0,since=NEW.requested WHERE user_id=NEW.user_id AND enabled=1;
END;
CREATE TRIGGER beta_erasure_update AFTER UPDATE OF state ON beta_erasure BEGIN
 INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 VALUES(lower(hex(randomblob(16))),NEW.actor,'erasure_'||NEW.state,'privacy_request',NEW.id,'Beta privacy workflow',NEW.updated);
END;
CREATE TRIGGER beta_erasure_apply AFTER UPDATE OF state ON beta_erasure WHEN NEW.state='purged' BEGIN
 SELECT RAISE(ABORT,'invalid erasure') WHERE OLD.state!='review' OR EXISTS(SELECT 1 FROM staff_roles WHERE user_id=NEW.user_id)
   OR NOT EXISTS(SELECT 1 FROM staff_roles WHERE user_id=NEW.actor AND active=1 AND role='global_admin');
 UPDATE app_sessions SET revoked_at=NEW.updated,revoked_by_user_id=NEW.actor,revocation_operation_id=lower(hex(randomblob(16)))
   WHERE user_id=NEW.user_id AND revoked_at IS NULL;
 UPDATE users SET status='disabled',updated_at=NEW.updated,deactivation_operation_id=NEW.id WHERE id=NEW.user_id AND status='active';
 DELETE FROM beta_flags WHERE user_id=NEW.user_id;
 DELETE FROM beta_answers WHERE user_id=NEW.user_id;
 DELETE FROM beta_plan_days WHERE user_id=NEW.user_id;
 DELETE FROM beta_plans WHERE user_id=NEW.user_id;
 DELETE FROM beta_feedback WHERE user_id=NEW.user_id;
 DELETE FROM beta_activity WHERE participant IN(SELECT participant FROM beta_opt_in WHERE user_id=NEW.user_id);
 DELETE FROM beta_opt_in WHERE user_id=NEW.user_id;
 DELETE FROM beta_consent_changes WHERE user_id=NEW.user_id;
 DELETE FROM auth_identities WHERE user_id=NEW.user_id;
 UPDATE beta_members SET email_key=lower(hex(randomblob(32))) WHERE user_id=NEW.user_id;
END;
