CREATE TABLE staff_requests (
 id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL COLLATE NOCASE,
 purpose TEXT NOT NULL CHECK(purpose IN ('invite','reset')),
 role TEXT NOT NULL CHECK(role IN ('manager','global_admin')),
 exams TEXT NOT NULL CHECK(json_valid(exams)),
 target TEXT NOT NULL,
 issuer TEXT NOT NULL REFERENCES users(id),
 issuer_revision TEXT NOT NULL,
 target_revision TEXT,
 digest TEXT NOT NULL UNIQUE,
 created INTEGER NOT NULL,
 expires INTEGER NOT NULL,
 closed TEXT UNIQUE
);
CREATE UNIQUE INDEX staff_pending_email ON staff_requests(email) WHERE closed IS NULL;
