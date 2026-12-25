CREATE TABLE beta_diagnostic (
  user_id TEXT NOT NULL REFERENCES beta_members(user_id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 24),
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 3),
  correct INTEGER NOT NULL CHECK(correct IN (0,1)),
  answered_at INTEGER NOT NULL,
  PRIMARY KEY(user_id,position)
) STRICT;

CREATE TRIGGER beta_diagnostic_erase AFTER UPDATE OF state ON beta_erasure
WHEN NEW.state='purged' BEGIN
  DELETE FROM beta_diagnostic WHERE user_id=NEW.user_id;
END;
