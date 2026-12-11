export const migration002 = `
ALTER TABLE profiles ADD COLUMN fingerprint_mode TEXT DEFAULT 'preset';
ALTER TABLE profiles ADD COLUMN fingerprint_preset_id TEXT;
`;
