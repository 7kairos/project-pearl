CREATE TABLE subjects (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner, id)
);

CREATE TABLE workspace_files (
  owner TEXT NOT NULL,
  scope TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (owner, scope, id)
);

CREATE TABLE workspace_chats (
  owner TEXT NOT NULL,
  scope TEXT NOT NULL,
  id TEXT NOT NULL,
  lane TEXT NOT NULL,
  title TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner, scope, id)
);

CREATE TABLE workspace_turns (
  position INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL,
  scope TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  sources TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX workspace_turns_by_chat ON workspace_turns (owner, scope, chat_id, position DESC);
CREATE INDEX workspace_turns_by_scope ON workspace_turns (owner, scope, position DESC);
