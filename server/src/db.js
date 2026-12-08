// Database layer. Uses Node's built-in SQLite (node:sqlite), so there is no
// native module to compile. Stores users, events, saved events and preferences
// (SRS 4.1 "Database").
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const CATEGORIES = ['Academic', 'Career', 'Sports', 'Arts & Culture', 'Social', 'Volunteer'];
export const EVENT_TYPES = ['In person', 'Online', 'Hybrid'];
export const ROLES = ['student', 'organizer', 'admin'];

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  euid          TEXT    UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL DEFAULT 'student' CHECK (role IN ('student','organizer','admin')),
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS preferences (
  user_id          INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  categories       TEXT    NOT NULL DEFAULT '[]',
  notify_reminders INTEGER NOT NULL DEFAULT 1 CHECK (notify_reminders IN (0,1)),
  notify_updates   INTEGER NOT NULL DEFAULT 1 CHECK (notify_updates IN (0,1)),
  notify_weekly    INTEGER NOT NULL DEFAULT 1 CHECK (notify_weekly IN (0,1)),
  large_text       INTEGER NOT NULL DEFAULT 0 CHECK (large_text IN (0,1)),
  reduce_motion    INTEGER NOT NULL DEFAULT 0 CHECK (reduce_motion IN (0,1)),
  high_contrast    INTEGER NOT NULL DEFAULT 0 CHECK (high_contrast IN (0,1))
);

CREATE TABLE IF NOT EXISTS events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  title          TEXT    NOT NULL,
  description    TEXT    NOT NULL,
  category       TEXT    NOT NULL,
  event_type     TEXT    NOT NULL DEFAULT 'In person',
  location       TEXT    NOT NULL,
  start_time     TEXT    NOT NULL,
  end_time       TEXT    NOT NULL,
  organizer_name TEXT    NOT NULL,
  organizer_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  accessibility  TEXT    NOT NULL DEFAULT '',
  status         TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','cancelled')),
  created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (end_time > start_time)
);
CREATE INDEX IF NOT EXISTS idx_events_start     ON events(start_time);
CREATE INDEX IF NOT EXISTS idx_events_organizer ON events(organizer_id);

CREATE TABLE IF NOT EXISTS saved_events (
  user_id  INTEGER NOT NULL REFERENCES users(id)  ON DELETE CASCADE,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  saved_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (user_id, event_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_event ON saved_events(event_id);
`;

// Schema changes after the first release. Each entry runs once; the applied
// version is kept in PRAGMA user_version so existing databases upgrade in place.
const MIGRATIONS = [
  // v1 — Risk mitigation features (Risk Management plan, R1–R10).
  `
  ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended'));
  ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0,1));
  ALTER TABLE users ADD COLUMN last_login_at TEXT;

  -- Security + reliability log used for risk triggers and the admin security log.
  CREATE TABLE audit_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    type       TEXT    NOT NULL,
    user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
    identifier TEXT,
    ip         TEXT,
    detail     TEXT    NOT NULL DEFAULT '',
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_audit_type_time ON audit_log(type, created_at);
  CREATE INDEX idx_audit_user      ON audit_log(user_id, created_at);

  -- "Report a problem" from users (R1 exposed info, R4 login, R5 search, R6 saving).
  CREATE TABLE issue_reports (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
    category    TEXT    NOT NULL CHECK (category IN ('security','login','search','saving','event-info','other')),
    event_id    INTEGER REFERENCES events(id) ON DELETE SET NULL,
    message     TEXT    NOT NULL,
    status      TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    resolved_at TEXT
  );
  CREATE INDEX idx_reports_status ON issue_reports(status, created_at);

  -- Risk register (Risk Management part d), editable by the project manager/admin.
  CREATE TABLE risks (
    id          TEXT    PRIMARY KEY,
    title       TEXT    NOT NULL,
    probability TEXT    NOT NULL CHECK (probability IN ('L','M','H')),
    impact      TEXT    NOT NULL CHECK (impact IN ('L','M','H')),
    owner       TEXT    NOT NULL,
    response    TEXT    NOT NULL,
    status      TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active','monitoring','closed')),
    notes       TEXT    NOT NULL DEFAULT '',
    updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
];

function migrate(db) {
  const current = db.prepare('PRAGMA user_version').get().user_version;
  for (let v = current; v < MIGRATIONS.length; v++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
    });
  }
}

export function openDatabase(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

/** Tables holding user/event data, parents first (used by backup restore). */
export const DATA_TABLES = ['users', 'events', 'preferences', 'saved_events', 'issue_reports', 'risks', 'app_settings'];

/** Run fn inside a transaction; rolls back on any error. */
export function transaction(db, fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
