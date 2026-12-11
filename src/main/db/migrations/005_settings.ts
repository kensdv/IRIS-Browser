export const migration = {
  version: 5,
  up: (db: any) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY,
        api_token TEXT,
        api_port INTEGER,
        api_enabled INTEGER DEFAULT 1,
        start_minimized INTEGER DEFAULT 0,
        launch_at_login INTEGER DEFAULT 0,
        preferred_binary TEXT,
        custom_chromium_path TEXT,
        default_start_url TEXT,
        language TEXT,
        onboarding_completed INTEGER DEFAULT 0,
        use_patched_engine INTEGER DEFAULT 0
      )
    `);
  }
};
