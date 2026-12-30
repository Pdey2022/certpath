-- Short-lived public verification state. No address, code or password.
CREATE TABLE learner_email_challenges (
  mailbox_mac TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK(purpose IN ('register','reset')),
  proof_mac TEXT NOT NULL,
  issued INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  PRIMARY KEY(mailbox_mac,purpose)
);
CREATE INDEX learner_email_challenge_age ON learner_email_challenges(issued);
