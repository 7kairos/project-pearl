CREATE TABLE calendar_events (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  remind_at TEXT,
  email_state TEXT,
  payload TEXT NOT NULL,
  PRIMARY KEY (owner, id)
);

CREATE INDEX calendar_by_owner ON calendar_events (owner, start_at, end_at);
CREATE INDEX email_reminders_due ON calendar_events (email_state, remind_at);
