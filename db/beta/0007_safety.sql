-- The pause can only restrict admission. Environment launch gates still apply.
CREATE TABLE beta_brake (
 id INTEGER PRIMARY KEY CHECK(id=1),
 paused INTEGER NOT NULL CHECK(paused IN (0,1)),
 revision INTEGER NOT NULL,
 actor TEXT REFERENCES users(id),
 changed INTEGER
);
INSERT INTO beta_brake VALUES(1,0,0,NULL,NULL);
CREATE TRIGGER beta_brake_audit AFTER UPDATE ON beta_brake BEGIN
 INSERT INTO audit_events(operation_id,actor_user_id,action,subject_type,subject_id,reason,occurred_at)
 VALUES(lower(hex(randomblob(16))),NEW.actor,
 CASE NEW.paused WHEN 1 THEN 'beta_paused' ELSE 'beta_resumed' END,
 'beta_intake','cissp','Registration and coupon emergency control',NEW.changed);
END;
CREATE TRIGGER beta_brake_registration BEFORE INSERT ON beta_members
WHEN NOT EXISTS(SELECT 1 FROM beta_brake WHERE id=1 AND paused=0)
BEGIN SELECT RAISE(ABORT,'intake paused'); END;
CREATE TRIGGER beta_brake_claim BEFORE INSERT ON beta_redemptions
WHEN NOT EXISTS(SELECT 1 FROM beta_brake WHERE id=1 AND paused=0)
BEGIN SELECT RAISE(ABORT,'intake paused'); END;
CREATE TABLE beta_warnings (
 kind TEXT NOT NULL, bucket INTEGER NOT NULL, PRIMARY KEY(kind,bucket)
);
CREATE INDEX beta_warning_time ON beta_warnings(bucket);
CREATE INDEX beta_answer_time ON beta_answers(answered_at);
