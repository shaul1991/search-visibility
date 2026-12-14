CREATE TABLE IF NOT EXISTS usage_events (
  event_id TEXT PRIMARY KEY NOT NULL,
  day TEXT NOT NULL DEFAULT (date('now')),
  visitor TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('visit','start','complete','failed','json','html','prompt','github'))
);
CREATE INDEX IF NOT EXISTS usage_day ON usage_events(day);
