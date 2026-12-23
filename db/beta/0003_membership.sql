-- Isolated beta only. Never issue a Standard grant to unlock samples.
CREATE TABLE beta_answers (
  user_id TEXT NOT NULL REFERENCES beta_members(user_id),
  mode TEXT NOT NULL CHECK(mode IN ('practice','mock')),
  position INTEGER NOT NULL CHECK(position BETWEEN 1 AND CASE mode WHEN 'practice' THEN 25 ELSE 10 END),
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 3),
  correct INTEGER NOT NULL CHECK(correct IN (0,1)),
  answered_at INTEGER NOT NULL,
  PRIMARY KEY(user_id,mode,position)
);
