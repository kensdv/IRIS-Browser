export const migration = {
  version: 7,
  up: (db: any) => {
    db.exec(`
      ALTER TABLE profiles ADD COLUMN egress_mode TEXT NOT NULL DEFAULT 'proxy'
    `);
    db.exec(`
      ALTER TABLE profiles ADD COLUMN expected_geo_json TEXT
    `);
  }
};
