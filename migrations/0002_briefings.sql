CREATE TABLE briefing_settings (
  owner TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  timezone TEXT NOT NULL,
  delivery_hour INTEGER NOT NULL CHECK (delivery_hour BETWEEN 0 AND 23),
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE briefings (
  owner TEXT NOT NULL,
  local_date TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (owner, local_date)
);
