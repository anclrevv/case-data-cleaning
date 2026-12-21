PRAGMA foreign_keys = ON;

CREATE TABLE auth_sessions (
  token_hash TEXT PRIMARY KEY,
  local_user_id TEXT NOT NULL REFERENCES auth_local_users(id) ON DELETE CASCADE,
  central_user_id TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  CHECK (expires_at = issued_at + 1800)
);

CREATE INDEX auth_sessions_local_user_id_idx ON auth_sessions(local_user_id);
CREATE INDEX auth_sessions_expires_at_idx ON auth_sessions(expires_at);

CREATE TABLE auth_login_limits (
  key_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  blocked_until INTEGER
);

CREATE TRIGGER auth_revoke_sessions_when_user_disabled
AFTER UPDATE OF enabled ON auth_local_users
WHEN OLD.enabled = 1 AND NEW.enabled = 0
BEGIN
  DELETE FROM auth_sessions WHERE local_user_id = OLD.id;
END;

CREATE TRIGGER auth_revoke_sessions_when_mapping_deleted
AFTER DELETE ON auth_user_map
BEGIN
  DELETE FROM auth_sessions
  WHERE local_user_id = OLD.local_user_id OR central_user_id = OLD.central_user_id;
END;

CREATE TRIGGER auth_revoke_sessions_when_mapping_changed
AFTER UPDATE OF central_user_id, local_user_id, enabled, version ON auth_user_map
WHEN OLD.central_user_id IS NOT NEW.central_user_id
  OR OLD.local_user_id IS NOT NEW.local_user_id
  OR OLD.enabled IS NOT NEW.enabled
  OR OLD.version IS NOT NEW.version
BEGIN
  DELETE FROM auth_sessions
  WHERE local_user_id IN (OLD.local_user_id, NEW.local_user_id)
     OR central_user_id IN (OLD.central_user_id, NEW.central_user_id);
END;
