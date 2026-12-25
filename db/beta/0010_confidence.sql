-- Historic answers have no recorded confidence. Erasure already removes beta_answers.
ALTER TABLE beta_answers ADD COLUMN confidence TEXT
  CHECK(confidence IN ('confident','unsure','guess'));
ALTER TABLE beta_answers ADD COLUMN bookmarked INTEGER NOT NULL DEFAULT 0
  CHECK(bookmarked IN (0,1));
