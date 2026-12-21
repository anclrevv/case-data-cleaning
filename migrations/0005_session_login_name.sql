ALTER TABLE auth_sessions ADD COLUMN login_name TEXT CHECK (login_name IS NULL OR length(login_name) BETWEEN 1 AND 128);
