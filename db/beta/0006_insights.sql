-- Isolated beta DB only. Optional analytics defaults off.
ALTER TABLE beta_logins ADD COLUMN measurement TEXT;
CREATE TABLE beta_opt_in(
 user_id TEXT PRIMARY KEY REFERENCES beta_members(user_id),
 participant TEXT UNIQUE NOT NULL,
 since INTEGER NOT NULL,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1))
);
CREATE TABLE beta_test_accounts(user_id TEXT PRIMARY KEY REFERENCES beta_members(user_id));
CREATE TABLE beta_activity(
 participant TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('start','registered','plan','study','practice','mock','practice_done','mock_done','coupon')),
 bucket INTEGER NOT NULL,
 occurred INTEGER NOT NULL,
 PRIMARY KEY(participant,kind,bucket)
);
CREATE INDEX beta_activity_time ON beta_activity(occurred);
CREATE TABLE beta_feedback(
 user_id TEXT NOT NULL REFERENCES beta_members(user_id),
 kind TEXT NOT NULL CHECK(kind IN ('survey','feature','bug')),
 topic TEXT NOT NULL,
 detail TEXT NOT NULL,
 submitted INTEGER NOT NULL,
 PRIMARY KEY(user_id,kind,topic)
);
CREATE INDEX beta_feedback_time ON beta_feedback(submitted);
