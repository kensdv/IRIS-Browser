export const migration = {
  version: 5,
  up: (db: any) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY,
        api_token TEXT,
        api_port INTEGER
      )
    `);
  }
};
