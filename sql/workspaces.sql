PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 3000;

CREATE TABLE IF NOT EXISTS workspaces(
    id TEXT PRIMARY KEY,
    revision INTEGER NOT NULL,
    closed TEXT NOT NULL,
    operations TEXT NOT NULL CHECK(json_valid(operations)),
    expires_at INTEGER NOT NULL,
    directory TEXT CHECK(directory IS NULL OR json_valid(directory))
) STRICT;
CREATE INDEX IF NOT EXISTS workspace_expiry ON workspaces(expires_at);
CREATE TABLE IF NOT EXISTS journal_versions(
    workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    details TEXT NOT NULL CHECK(json_valid(details)),
    PRIMARY KEY (workspace_id,revision)
) STRICT;
