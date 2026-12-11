export const migration004 = `
-- Add id column to cookies table for proper row identification
ALTER TABLE cookies ADD COLUMN id TEXT;
-- Generate IDs for existing rows
UPDATE cookies SET id = lower(hex(randomblob(16)));
-- Make id NOT NULL and unique
CREATE TABLE cookies_new (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  domain TEXT NOT NULL,
  name TEXT NOT NULL,
  value TEXT,
  path TEXT NOT NULL DEFAULT '/',
  expires REAL,
  http_only INTEGER DEFAULT 0,
  secure INTEGER DEFAULT 0,
  same_site TEXT DEFAULT 'lax',
  FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
);
INSERT INTO cookies_new (id, profile_id, domain, name, value, path, expires, http_only, secure, same_site)
SELECT id, profile_id, domain, name, value, path, expires, http_only, secure, same_site FROM cookies;
DROP TABLE cookies;
ALTER TABLE cookies_new RENAME TO cookies;
CREATE INDEX idx_cookies_profile_id ON cookies(profile_id);
CREATE INDEX idx_cookies_domain_name ON cookies(domain, name);
`;
