CREATE TABLE learner_study_plans (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  certification_id TEXT NOT NULL REFERENCES certifications(id),
  exam_version_id TEXT NOT NULL REFERENCES exam_versions(id),
  hours INTEGER NOT NULL CHECK(hours BETWEEN 1 AND 40),
  ratings TEXT NOT NULL CHECK(json_valid(ratings)),
  revision INTEGER NOT NULL CHECK(revision > 0),
  PRIMARY KEY(user_id, certification_id, exam_version_id)
) STRICT;
