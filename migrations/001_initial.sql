CREATE TABLE IF NOT EXISTS event (
  id integer PRIMARY KEY CHECK (id = 1),
  scheduled_at timestamptz,
  result text CHECK (result IS NULL OR result IN ('girl','boy')),
  published_at timestamptz
);
INSERT INTO event (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS votes (
  token_hash text PRIMARY KEY,
  choice text NOT NULL CHECK (choice IN ('girl','boy')),
  name text,
  comment text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE IF NOT EXISTS admins (
  id serial PRIMARY KEY,
  username text UNIQUE NOT NULL,
  password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  admin_id integer NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);
