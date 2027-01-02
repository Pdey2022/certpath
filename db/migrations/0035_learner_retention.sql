-- Only the email learner issuer. Historical page activity is unknown:
-- start the first full window at upgrade rather than guessing from registration.
CREATE TABLE learner_activity (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  last_at INTEGER NOT NULL CHECK(last_at > 0)
) STRICT;
CREATE INDEX learner_activity_age ON learner_activity(last_at);
INSERT INTO learner_activity(user_id,last_at)
SELECT DISTINCT user_id,unixepoch()*1000+999 FROM auth_identities
WHERE issuer='https://app.certpath.uk/auth/email';

CREATE TRIGGER learner_activity_register AFTER INSERT ON auth_identities
WHEN NEW.issuer='https://app.certpath.uk/auth/email'
BEGIN
  INSERT INTO learner_activity(user_id,last_at) VALUES(NEW.user_id,NEW.created_at)
  ON CONFLICT(user_id) DO UPDATE SET last_at=max(last_at,excluded.last_at);
END;
CREATE TRIGGER learner_activity_sign_in AFTER INSERT ON app_sessions
BEGIN
  UPDATE learner_activity SET last_at=max(last_at,NEW.created_at) WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER learner_activity_password AFTER UPDATE OF password_hash ON learner_password_credentials
BEGIN
  UPDATE learner_activity SET last_at=max(last_at,NEW.updated_at) WHERE user_id=NEW.user_id;
END;
CREATE TRIGGER learner_activity_monotonic BEFORE UPDATE ON learner_activity
WHEN NEW.user_id<>OLD.user_id OR NEW.last_at<OLD.last_at
BEGIN
  SELECT RAISE(ABORT,'learner activity cannot move backwards');
END;

-- This marker exists only during a single atomic statement. Never accept
-- a caller-supplied cutoff. Use the DB clock, UTC and calendar arithmetic.
CREATE TABLE learner_expiry (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES learner_activity(user_id)
) STRICT;

DROP TRIGGER practice_attempt_items_immutable_delete;
CREATE TRIGGER practice_attempt_items_immutable_delete
BEFORE DELETE ON practice_attempt_items
WHEN NOT EXISTS (SELECT 1 FROM learner_expiry WHERE user_id=(SELECT user_id FROM practice_attempts WHERE id=OLD.attempt_id))
BEGIN
  SELECT RAISE(ABORT, 'practice attempt snapshots cannot be deleted');
END;

DROP TRIGGER practice_answer_events_immutable_delete;
CREATE TRIGGER practice_answer_events_immutable_delete
BEFORE DELETE ON practice_answer_events
WHEN NOT EXISTS (SELECT 1 FROM learner_expiry WHERE user_id=(SELECT user_id FROM practice_attempts WHERE id=OLD.attempt_id))
BEGIN
  SELECT RAISE(ABORT, 'practice answer events cannot be deleted');
END;

DROP TRIGGER practice_attempts_immutable_delete;
CREATE TRIGGER practice_attempts_immutable_delete
BEFORE DELETE ON practice_attempts
WHEN NOT EXISTS (SELECT 1 FROM learner_expiry WHERE user_id=OLD.user_id)
BEGIN
  SELECT RAISE(ABORT, 'practice attempts are retained as history');
END;

DROP TRIGGER timed_mock_items_immutable_delete;
CREATE TRIGGER timed_mock_items_immutable_delete
BEFORE DELETE ON timed_mock_items
WHEN NOT EXISTS (SELECT 1 FROM learner_expiry WHERE user_id=(SELECT user_id FROM timed_mock_attempts WHERE id=OLD.attempt_id))
BEGIN
  SELECT RAISE(ABORT, 'timed mock snapshots cannot be deleted');
END;

DROP TRIGGER timed_mock_commands_immutable_delete;
CREATE TRIGGER timed_mock_commands_immutable_delete
BEFORE DELETE ON timed_mock_commands
WHEN NOT EXISTS (SELECT 1 FROM learner_expiry WHERE user_id=(SELECT user_id FROM timed_mock_attempts WHERE id=OLD.attempt_id))
BEGIN
  SELECT RAISE(ABORT, 'timed mock commands cannot be deleted');
END;

DROP TRIGGER timed_mock_attempts_immutable_delete;
CREATE TRIGGER timed_mock_attempts_immutable_delete
BEFORE DELETE ON timed_mock_attempts
WHEN NOT EXISTS (SELECT 1 FROM learner_expiry WHERE user_id=OLD.user_id)
BEGIN
  SELECT RAISE(ABORT, 'timed mock attempts are retained as history');
END;

DROP TRIGGER readiness_snapshots_append_only_delete;
CREATE TRIGGER readiness_snapshots_append_only_delete
BEFORE DELETE ON readiness_snapshots
WHEN NOT EXISTS (SELECT 1 FROM learner_expiry WHERE user_id=OLD.user_id)
BEGIN
  SELECT RAISE(ABORT, 'readiness snapshots are append-only');
END;


CREATE VIEW expired_learners AS
    SELECT a.user_id,a.last_at FROM learner_activity a
    JOIN auth_identities i ON i.user_id=a.user_id
    JOIN learner_password_credentials c ON c.user_id=a.user_id AND c.subject=i.subject
    WHERE i.issuer='https://app.certpath.uk/auth/email'
      AND unixepoch(a.last_at/1000,'unixepoch','+12 months')*1000+a.last_at%1000 <= unixepoch()*1000
      AND NOT EXISTS (SELECT 1 FROM auth_identities WHERE user_id=a.user_id AND issuer<>i.issuer)
      AND NOT EXISTS (SELECT 1 FROM app_sessions WHERE user_id=a.user_id AND expires_at>unixepoch()*1000 AND revoked_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM staff_roles WHERE user_id=a.user_id)
      AND NOT EXISTS (SELECT 1 FROM staff_password_credentials WHERE user_id=a.user_id)
      AND NOT EXISTS (SELECT 1 FROM staff_totp_credentials WHERE user_id=a.user_id)
      AND NOT EXISTS (SELECT 1 FROM commerce_checkouts WHERE user_id=a.user_id)
      AND NOT EXISTS (SELECT 1 FROM commerce_receipts WHERE user_id=a.user_id);

CREATE TRIGGER learner_expiry_apply AFTER INSERT ON learner_expiry
BEGIN
  SELECT RAISE(ABORT,'account is not eligible for expiry')
  WHERE NOT EXISTS (
    SELECT 1 FROM expired_learners WHERE user_id=NEW.user_id
  );
  DELETE FROM readiness_snapshots WHERE user_id=NEW.user_id;
  DELETE FROM timed_mock_commands WHERE attempt_id IN (SELECT id FROM timed_mock_attempts WHERE user_id=NEW.user_id);
  DELETE FROM timed_mock_answers WHERE attempt_id IN (SELECT id FROM timed_mock_attempts WHERE user_id=NEW.user_id);
  DELETE FROM timed_mock_items WHERE attempt_id IN (SELECT id FROM timed_mock_attempts WHERE user_id=NEW.user_id);
  DELETE FROM timed_mock_attempts WHERE user_id=NEW.user_id;
  DELETE FROM practice_answer_events WHERE attempt_id IN (SELECT id FROM practice_attempts WHERE user_id=NEW.user_id);
  DELETE FROM practice_attempt_items WHERE attempt_id IN (SELECT id FROM practice_attempts WHERE user_id=NEW.user_id);
  DELETE FROM practice_attempts WHERE user_id=NEW.user_id;
  DELETE FROM adaptive_runs WHERE user_id=NEW.user_id;
  DELETE FROM exam_engine_runs WHERE user_id=NEW.user_id;
  DELETE FROM exam_trials WHERE user_id=NEW.user_id;
  DELETE FROM learner_study_plans WHERE user_id=NEW.user_id;
  DELETE FROM pilot_recovery_challenges WHERE user_id=NEW.user_id;
  DELETE FROM pilot_recovery_bindings WHERE user_id=NEW.user_id;
  DELETE FROM learner_email_sign_in_tokens WHERE user_id=NEW.user_id;
  DELETE FROM learner_email_sign_in_invites WHERE user_id=NEW.user_id;
  DELETE FROM learner_auth_tokens WHERE user_id=NEW.user_id;
  DELETE FROM app_sessions WHERE user_id=NEW.user_id;
  DELETE FROM learner_password_credentials WHERE user_id=NEW.user_id;
  DELETE FROM auth_identities WHERE user_id=NEW.user_id;

  -- Keep a disabled opaque key for independent grant, campaign and audit ledgers.
  UPDATE users SET status='disabled',deactivation_operation_id=lower(hex(randomblob(16))),
    updated_at=unixepoch()*1000 WHERE id=NEW.user_id AND status='active';
  DELETE FROM learner_expiry WHERE user_id=NEW.user_id;
  DELETE FROM learner_activity WHERE user_id=NEW.user_id;
END;
