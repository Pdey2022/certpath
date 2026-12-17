-- Editorial metadata only. Existing exam identities and learner grants remain intact.
CREATE TABLE exam_profile_revisions (
  certification_id TEXT NOT NULL REFERENCES certifications(id),
  version_id TEXT,
  scope_key TEXT NOT NULL CHECK (scope_key = COALESCE(version_id, '')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  provider TEXT NOT NULL CHECK (length(provider) <= 120),
  description TEXT NOT NULL CHECK (length(description) <= 2000),
  stage TEXT NOT NULL CHECK (stage IN ('draft','ready','archived')),
  actor_id TEXT NOT NULL REFERENCES users(id),
  operation_id TEXT NOT NULL UNIQUE,
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY (certification_id, scope_key, revision),
  FOREIGN KEY (certification_id, version_id) REFERENCES exam_versions(certification_id, id)
);
