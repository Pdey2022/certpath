-- Apply after beta/0003 on the isolated learner database only.
CREATE TABLE beta_plans (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES beta_members(user_id),
  target TEXT,
  hours INTEGER NOT NULL CHECK(hours BETWEEN 1 AND 40),
  experience INTEGER NOT NULL CHECK(experience BETWEEN 0 AND 2),
  confidence TEXT NOT NULL CHECK(length(confidence)=8 AND confidence NOT GLOB '*[^123]*'),
  reminders INTEGER NOT NULL CHECK(reminders IN (0,1)),
  anchor TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0)
);
CREATE TABLE beta_plan_days (
  user_id TEXT NOT NULL REFERENCES beta_plans(user_id),
  day TEXT NOT NULL,
  PRIMARY KEY(user_id,day)
);
