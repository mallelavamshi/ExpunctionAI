CREATE TABLE workspaces (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, last_seen TEXT NOT NULL);
CREATE TABLE cases (workspace_id TEXT NOT NULL, id TEXT NOT NULL, source TEXT NOT NULL, read_at TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (workspace_id, id));
CREATE TABLE records (workspace_id TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, json TEXT NOT NULL, PRIMARY KEY (workspace_id, kind, id));
CREATE INDEX records_by_id ON records (kind, id);
CREATE TABLE usage (workspace_id TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (workspace_id, day, kind));
