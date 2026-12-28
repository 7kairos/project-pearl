CREATE TABLE subject_folders (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT COLLATE NOCASE NOT NULL,
  PRIMARY KEY (owner, id),
  UNIQUE (owner, name)
);

ALTER TABLE subjects ADD COLUMN folder_id TEXT;
