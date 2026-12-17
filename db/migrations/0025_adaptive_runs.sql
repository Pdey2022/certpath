CREATE TABLE adaptive_runs (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  certification_id TEXT NOT NULL,
  exam_version_id TEXT NOT NULL,
  started INTEGER NOT NULL,
  deadline INTEGER NOT NULL CHECK(deadline > started),
  profile INTEGER NOT NULL DEFAULT 1,
  pool TEXT NOT NULL CHECK(json_valid(pool)),
  answers TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(answers)),
  finished INTEGER,
  FOREIGN KEY(certification_id, exam_version_id) REFERENCES exam_versions(certification_id,id)
);
CREATE UNIQUE INDEX adaptive_active ON adaptive_runs(user_id,certification_id,exam_version_id) WHERE finished IS NULL;
CREATE INDEX adaptive_history ON adaptive_runs(user_id,certification_id,exam_version_id,started DESC);
