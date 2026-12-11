export const migration = {
  version: 6,
  up: (db: any) => {
    db.exec(`
      ALTER TABLE profiles ADD COLUMN source_browser TEXT
    `);
    db.exec(`
      ALTER TABLE profiles ADD COLUMN source_os TEXT
    `);
    db.exec(`
      ALTER TABLE profiles ADD COLUMN machine_hostname TEXT
    `);
    db.exec(`
      ALTER TABLE profiles ADD COLUMN imported_at INTEGER
    `);
    db.exec(`
      UPDATE profiles SET status = 'draft' WHERE status = 'active' AND proxy_id IS NULL
    `);
  }
};
