CREATE TABLE personal_memory (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  note TEXT NOT NULL COLLATE NOCASE,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner, id),
  UNIQUE (owner, note)
);
