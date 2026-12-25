-- Retry history is independent of the first answer and is erased with it.
CREATE TABLE beta_reviews (
  user_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  position INTEGER NOT NULL,
  attempt INTEGER NOT NULL CHECK(attempt>0),
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 3),
  correct INTEGER NOT NULL CHECK(correct IN (0,1)),
  streak INTEGER NOT NULL CHECK(streak>=0),
  reviewed_at INTEGER NOT NULL,
  due_day TEXT NOT NULL,
  PRIMARY KEY(user_id,mode,position,attempt),
  FOREIGN KEY(user_id,mode,position) REFERENCES beta_answers(user_id,mode,position) ON DELETE CASCADE
) STRICT;
