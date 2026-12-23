-- Room codes and connection offers for online 1v1 (D1 database: blacktop-rooms)
CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, secret TEXT NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS joins (id TEXT PRIMARY KEY, code TEXT NOT NULL, offer TEXT NOT NULL, answer TEXT, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS joins_code ON joins (code, created);
CREATE INDEX IF NOT EXISTS rooms_seen ON rooms (seen);
