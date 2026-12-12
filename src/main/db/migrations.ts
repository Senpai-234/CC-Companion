import type Database from 'better-sqlite3'

export interface Migration {
  version: number
  description: string
  up: (db: Database.Database) => void
}

/**
 * Versioned schema migrations, tracked via `PRAGMA user_version`.
 * Append new migrations; never edit one that has shipped.
 */
export const migrations: Migration[] = [
  {
    version: 1,
    description: 'Initial schema (spec section 4)',
    up: (db) => {
      db.exec(`
        CREATE TABLE projects (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          path TEXT UNIQUE,
          source TEXT NOT NULL CHECK (source IN ('auto', 'manual')),
          color TEXT,
          archived INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        -- My private to-dos and ideas.
        CREATE TABLE tasks (
          id TEXT PRIMARY KEY,
          project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
          title TEXT NOT NULL,
          idea TEXT,
          priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
          status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'done')),
          sort_order REAL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          done_at TEXT
        );
        CREATE INDEX idx_tasks_project ON tasks(project_id, status);

        CREATE TABLE tags (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          color TEXT
        );

        CREATE TABLE task_tags (
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (task_id, tag_id)
        );

        CREATE TABLE attachments (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          file_name TEXT NOT NULL,
          stored_path TEXT NOT NULL,
          mime TEXT,
          size INTEGER,
          created_at TEXT NOT NULL
        );

        CREATE TABLE reminders (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
          type TEXT NOT NULL CHECK (type IN ('datetime', 'on_cc_waiting', 'on_cc_stop')),
          fire_at TEXT,
          fired_at TEXT
        );
        CREATE INDEX idx_reminders_open ON reminders(fired_at, fire_at);

        -- Data coming from Claude Code (read-only for the user).
        CREATE TABLE cc_sessions (
          session_id TEXT PRIMARY KEY,
          project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
          status TEXT,
          status_detail TEXT,
          title TEXT,
          model TEXT,
          project_dir TEXT,
          last_cwd TEXT,
          last_event_at TEXT,
          last_tool TEXT,
          last_prompt TEXT,
          open_tool_since TEXT,
          started_at TEXT,
          ended_at TEXT
        );
        CREATE INDEX idx_cc_sessions_project ON cc_sessions(project_id);

        CREATE TABLE cc_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id TEXT,
          event TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          received_at TEXT NOT NULL
        );
        CREATE INDEX idx_cc_events_session ON cc_events(session_id, received_at);

        CREATE TABLE cc_todos (
          session_id TEXT NOT NULL,
          task_id TEXT NOT NULL,
          subject TEXT,
          status TEXT,
          sort_order INTEGER,
          updated_at TEXT,
          PRIMARY KEY (session_id, task_id)
        );
      `)
    }
  },
  {
    version: 2,
    description: 'Colour and icon per task',
    up: (db) => {
      db.exec(`
        ALTER TABLE tasks ADD COLUMN color TEXT;
        ALTER TABLE tasks ADD COLUMN icon TEXT;
      `)
    }
  },
  {
    version: 3,
    description: 'Hook event ids, open tool tracking, last action',
    up: (db) => {
      db.exec(`
        ALTER TABLE cc_events ADD COLUMN event_id TEXT;
        CREATE UNIQUE INDEX idx_cc_events_event_id ON cc_events(event_id);
        CREATE INDEX idx_cc_events_received ON cc_events(received_at);
        ALTER TABLE cc_sessions ADD COLUMN open_tool_use_id TEXT;
        ALTER TABLE cc_sessions ADD COLUMN open_tool_name TEXT;
        ALTER TABLE cc_sessions ADD COLUMN last_action TEXT;
        CREATE INDEX idx_cc_sessions_last_event ON cc_sessions(last_event_at);
      `)
    }
  },
  {
    version: 4,
    description: 'Key/value app settings',
    up: (db) => {
      db.exec(`
        CREATE TABLE app_settings (
          key TEXT PRIMARY KEY,
          value_json TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `)
    }
  }
]

export const LATEST_SCHEMA_VERSION = migrations.reduce((max, m) => Math.max(max, m.version), 0)

export function getSchemaVersion(db: Database.Database): number {
  return db.pragma('user_version', { simple: true }) as number
}

/** Applies all pending migrations, each in its own transaction. Returns the new version. */
export function migrate(db: Database.Database, list: Migration[] = migrations): number {
  const sorted = [...list].sort((a, b) => a.version - b.version)
  let current = getSchemaVersion(db)
  const latest = sorted.at(-1)?.version ?? 0
  if (current > latest) {
    throw new Error(
      `Datenbank-Schema v${current} ist neuer als diese App-Version (v${latest}). Bitte die App aktualisieren.`
    )
  }
  for (const migration of sorted) {
    if (migration.version <= current) continue
    db.transaction(() => {
      migration.up(db)
      db.pragma(`user_version = ${migration.version}`)
    })()
    current = migration.version
  }
  return current
}
