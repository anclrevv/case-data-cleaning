PRAGMA foreign_keys = ON;

CREATE TABLE auth_local_users (
  id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE auth_roles (
  role TEXT PRIMARY KEY,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE auth_user_roles (
  local_user_id TEXT NOT NULL REFERENCES auth_local_users(id) ON DELETE CASCADE,
  role TEXT NOT NULL REFERENCES auth_roles(role) ON DELETE CASCADE,
  PRIMARY KEY (local_user_id, role)
);

CREATE TABLE auth_user_map (
  central_user_id TEXT PRIMARY KEY,
  local_user_id TEXT NOT NULL UNIQUE REFERENCES auth_local_users(id) ON DELETE RESTRICT,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE auth_audit (
  id INTEGER PRIMARY KEY,
  event TEXT NOT NULL,
  actor_local_user_id TEXT REFERENCES auth_local_users(id) ON DELETE SET NULL,
  subject_local_user_id TEXT REFERENCES auth_local_users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX auth_audit_created_at_idx ON auth_audit(created_at);
