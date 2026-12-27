CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  uri TEXT NOT NULL,
  issuer TEXT NOT NULL DEFAULT '',
  account TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'SHA1',
  digits INTEGER NOT NULL DEFAULT 6,
  period INTEGER NOT NULL DEFAULT 30,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_accounts_sort_order ON accounts (sort_order);
