-- In-flight logins must not survive disable/re-enable, mapping change, or role removal.
ALTER TABLE auth_local_users ADD COLUMN authorization_epoch INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER auth_epoch_user_enabled_changed AFTER UPDATE OF enabled ON auth_local_users
WHEN OLD.enabled IS NOT NEW.enabled
BEGIN
  UPDATE auth_local_users SET authorization_epoch = authorization_epoch + 1 WHERE id = NEW.id;
END;

CREATE TRIGGER auth_epoch_mapping_changed AFTER UPDATE OF central_user_id, local_user_id, enabled, version ON auth_user_map
WHEN OLD.central_user_id IS NOT NEW.central_user_id OR OLD.local_user_id IS NOT NEW.local_user_id
  OR OLD.enabled IS NOT NEW.enabled OR OLD.version IS NOT NEW.version
BEGIN
  UPDATE auth_local_users SET authorization_epoch = authorization_epoch + 1 WHERE id IN (OLD.local_user_id, NEW.local_user_id);
END;

CREATE TRIGGER auth_epoch_mapping_deleted AFTER DELETE ON auth_user_map
BEGIN
  UPDATE auth_local_users SET authorization_epoch = authorization_epoch + 1 WHERE id = OLD.local_user_id;
END;

CREATE TRIGGER auth_epoch_role_deleted AFTER DELETE ON auth_user_roles
BEGIN
  UPDATE auth_local_users SET authorization_epoch = authorization_epoch + 1 WHERE id = OLD.local_user_id;
  DELETE FROM auth_sessions WHERE local_user_id = OLD.local_user_id;
END;
