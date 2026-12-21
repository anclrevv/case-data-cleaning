CREATE TABLE cleaning_revisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('draft','publish','restore')),
  config TEXT NOT NULL CHECK(json_valid(config)),
  actor TEXT NOT NULL,
  created INTEGER NOT NULL,
  source INTEGER REFERENCES cleaning_revisions(id)
);
CREATE INDEX cleaning_lookup ON cleaning_revisions(template_key,action,id);
