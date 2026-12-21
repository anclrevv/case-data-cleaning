#!/usr/bin/env python3
"""Local SQLite smoke tests for the auth D1 migrations; all rows are synthetic."""

import sqlite3
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = [
    ROOT / "migrations/0001_auth_identity.sql",
    ROOT / "migrations/0002_auth_sessions_and_revocation.sql",
    ROOT / "migrations/0003_seed_auth_roles.sql",
    ROOT / "migrations/0004_auth_revocation_epoch.sql",
    ROOT / "migrations/0005_session_login_name.sql",
    ROOT / "migrations/0006_maintenance.sql",
]


def database():
    handle = tempfile.NamedTemporaryFile(suffix=".sqlite", delete=False)
    handle.close()
    db = sqlite3.connect(handle.name)
    db.execute("PRAGMA foreign_keys = ON")
    return db, Path(handle.name)


def apply(db, migration):
    db.executescript(migration.read_text())


def seed_identity(db):
    db.execute("INSERT INTO auth_local_users(id,display_name,enabled,created_at,updated_at) VALUES ('local-demo', 'Demo User', 1, 100, 100)")
    db.execute("INSERT INTO auth_user_map VALUES ('central-demo', 'local-demo', 1, 1, 100, 100)")
    db.execute("INSERT INTO auth_audit(event, actor_local_user_id, subject_local_user_id, created_at) VALUES ('mapping.created', NULL, 'local-demo', 100)")


def add_session(db, suffix="1", local="local-demo", central="central-demo"):
    db.execute(
        "INSERT INTO auth_sessions(token_hash,local_user_id,central_user_id,issued_at,expires_at) VALUES (?, ?, ?, 100, 1900)",
        ("sha256-test-hash-" + suffix, local, central),
    )


def assert_sessionless(db):
    assert db.execute("SELECT COUNT(*) FROM auth_sessions").fetchone()[0] == 0


def fresh_install():
    db, path = database()
    try:
        for migration in MIGRATIONS:
            apply(db, migration)
        seed_identity(db)
        db.execute("INSERT INTO auth_user_roles VALUES ('local-demo', 'operator')")
        add_session(db)
        assert db.execute("SELECT expires_at - issued_at FROM auth_sessions").fetchone()[0] == 1800
        session_columns = {row[1] for row in db.execute("PRAGMA table_info(auth_sessions)")}
        assert "token" not in session_columns and "token_hash" in session_columns
        assert db.execute("SELECT role FROM auth_user_roles").fetchone()[0] == "operator"
        assert {row[0] for row in db.execute("SELECT role FROM auth_roles")} == {"admin", "operator", "viewer"}
        assert db.execute("SELECT COUNT(*) FROM auth_user_roles").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM auth_login_limits").fetchone()[0] == 0

        db.execute("UPDATE auth_local_users SET enabled = 0 WHERE id = 'local-demo'")
        assert_sessionless(db)
        db.execute("UPDATE auth_local_users SET enabled = 1 WHERE id = 'local-demo'")
        add_session(db, "2")
        db.execute("UPDATE auth_user_map SET enabled = 0, version = version + 1 WHERE central_user_id = 'central-demo'")
        assert_sessionless(db)
        db.execute("UPDATE auth_user_map SET enabled = 1, version = version + 1 WHERE central_user_id = 'central-demo'")
        add_session(db, "3")
        db.execute("DELETE FROM auth_user_map WHERE central_user_id = 'central-demo'")
        assert_sessionless(db)
        assert db.execute("SELECT COUNT(*) FROM auth_local_users").fetchone()[0] == 1
        assert db.execute("SELECT COUNT(*) FROM auth_audit").fetchone()[0] == 1
    finally:
        db.close()
        path.unlink(missing_ok=True)


def upgrade_existing_identity():
    db, path = database()
    try:
        apply(db, MIGRATIONS[0])
        seed_identity(db)
        db.commit()
        apply(db, MIGRATIONS[1])
        apply(db, MIGRATIONS[2])
        apply(db, MIGRATIONS[3])
        db.execute("INSERT INTO auth_user_roles VALUES ('local-demo', 'operator')")
        assert db.execute("SELECT id, enabled FROM auth_local_users").fetchone() == ("local-demo", 1)
        assert db.execute("SELECT central_user_id, local_user_id FROM auth_user_map").fetchone() == ("central-demo", "local-demo")
        assert db.execute("SELECT role FROM auth_user_roles").fetchone()[0] == "operator"
        assert {row[0] for row in db.execute("SELECT role FROM auth_roles")} == {"admin", "operator", "viewer"}
        assert db.execute("SELECT event FROM auth_audit").fetchone()[0] == "mapping.created"
        add_session(db, "upgrade")
        apply(db, MIGRATIONS[4])
        apply(db, MIGRATIONS[5])
        assert db.execute("SELECT COUNT(*) FROM cleaning_revisions").fetchone() == (0,)
        assert db.execute("SELECT login_name FROM auth_sessions").fetchone() == (None,)
        db.execute("UPDATE auth_user_map SET version = version + 1 WHERE central_user_id = 'central-demo'")
        assert_sessionless(db)
    finally:
        db.close()
        path.unlink(missing_ok=True)


fresh_install()
upgrade_existing_identity()
print("Auth migrations: fresh install and upgrade passed with synthetic SQLite data.")
