-- Same shape as the Streamlit MVP's SQLite tables (clients, artifacts, runs),
-- plus the OpenAI background response id so a stage can be polled.
CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  website TEXT NOT NULL,
  industry TEXT NOT NULL,
  service_area TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'US',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS artifacts (
  client_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (client_id, stage)
);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  model TEXT,
  response_id TEXT,
  status TEXT NOT NULL,
  error TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS runs_client_stage ON runs (client_id, stage, started_at);
