-- Visitors' painting suggestions and messages. ip_hash is a salted SHA-256 of the IP,
-- kept only for the hourly limit; the real address cannot be recovered from it.

CREATE TABLE suggestions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  title      TEXT    NOT NULL,
  artist     TEXT    NOT NULL DEFAULT '',
  reason     TEXT    NOT NULL DEFAULT '',
  lang       TEXT    NOT NULL,
  ip_hash    TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_suggestions_ip_time ON suggestions (ip_hash, created_at);

CREATE TABLE messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL,
  message    TEXT    NOT NULL,
  lang       TEXT    NOT NULL,
  ip_hash    TEXT    NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_messages_ip_time ON messages (ip_hash, created_at);
