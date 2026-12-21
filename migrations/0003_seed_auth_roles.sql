PRAGMA foreign_keys = ON;

INSERT INTO auth_roles(role, description) VALUES
  ('admin', 'Site administrator'),
  ('operator', 'Site operator'),
  ('viewer', 'Read-only site access');
