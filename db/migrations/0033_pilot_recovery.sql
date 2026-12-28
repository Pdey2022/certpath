-- Private pilot recovery. References and keyed digests only.
CREATE TABLE pilot_recovery_bindings (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  identity_mac TEXT NOT NULL UNIQUE,
  destination_ref TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL CHECK(version > 0),
  verified_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE TABLE pilot_recovery_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN ('bind','rotate')),
  identity_mac TEXT NOT NULL,
  destination_ref TEXT NOT NULL,
  version INTEGER NOT NULL,
  session_digest TEXT,
  code_mac TEXT NOT NULL,
  ip_mac TEXT NOT NULL,
  issued INTEGER NOT NULL,
  expires INTEGER NOT NULL CHECK(expires > issued),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  delivered INTEGER NOT NULL DEFAULT 0 CHECK(delivered IN (0,1)),
  operation TEXT UNIQUE,
  CHECK((purpose='bind') = (session_digest IS NOT NULL))
);
CREATE INDEX pilot_recovery_issued ON pilot_recovery_challenges(issued);
