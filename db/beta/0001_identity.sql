-- Apply only to a clean beta database after the shared migration chain.
CREATE TABLE beta_logins (
  state_hash TEXT PRIMARY KEY NOT NULL,
  verifier_hash TEXT NOT NULL,
  nonce_hash TEXT NOT NULL,
  policy TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX beta_expiry ON beta_logins(expires_at);
CREATE TABLE beta_members (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  email_key TEXT UNIQUE NOT NULL,
  exam TEXT NOT NULL CHECK(exam='CISSP'),
  policy TEXT NOT NULL,
  accepted_at INTEGER NOT NULL
);
CREATE TRIGGER beta_capacity BEFORE INSERT ON beta_members
WHEN (SELECT count(*) FROM beta_members) >= 25
BEGIN
  SELECT RAISE(ABORT, 'beta capacity reached');
END;
