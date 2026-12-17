CREATE TABLE exam_blueprint_revisions (
  certification_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('plan','domain','topic')),
  item_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  operation_id TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL REFERENCES users(id),
  recorded_at INTEGER NOT NULL,
  PRIMARY KEY (version_id,kind,item_id,revision),
  FOREIGN KEY (certification_id,version_id) REFERENCES exam_versions(certification_id,id)
);
