-- Append a version on every staging price publication or refund review.
-- Review decisions cannot settle money or change a checkout.
CREATE TABLE admin_decisions (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  operation_id TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL REFERENCES users(id),
  certification_id TEXT NOT NULL REFERENCES certifications(id),
  target TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('price','review','close')),
  cents INTEGER,
  discount INTEGER,
  created_at INTEGER NOT NULL,
  CHECK ((action='price' AND target IN ('standard-3m','standard-6m','standard-12m')
      AND cents IS NOT NULL AND cents BETWEEN 500 AND 100000
      AND discount IS NOT NULL AND discount BETWEEN 0 AND 90)
    OR (action IN ('review','close') AND cents IS NULL AND discount IS NULL))
);
CREATE INDEX admin_decisions_target ON admin_decisions(certification_id,target,seq DESC);
