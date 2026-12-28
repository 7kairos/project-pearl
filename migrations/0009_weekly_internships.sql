CREATE TABLE internship_search_settings (
  owner TEXT PRIMARY KEY,
  criteria TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE internship_search_runs (
  owner TEXT NOT NULL,
  week TEXT NOT NULL,
  status TEXT NOT NULL,
  jobs TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (owner, week)
);
