import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const FIXTURES_DIR = path.join(__dirname, '..', 'fixtures');

// Generate synthetic Chrome cookie DB (v10 format)
function generateChromeCookieDBV10(): Buffer {
  const db = new Database(':memory:');
  
  db.exec(`
    CREATE TABLE cookies (
      creation_utc INTEGER NOT NULL,
      host_key TEXT NOT NULL,
      name TEXT NOT NULL,
      value TEXT NOT NULL,
      path TEXT NOT NULL,
      expires_utc INTEGER NOT NULL,
      is_secure INTEGER NOT NULL,
      is_httponly INTEGER NOT NULL,
      last_access_utc INTEGER NOT NULL,
      has_expires INTEGER NOT NULL DEFAULT 1,
      is_persistent INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 0,
      samesite INTEGER NOT NULL DEFAULT -1,
      source_scheme INTEGER NOT NULL DEFAULT 0,
      source_port INTEGER NOT NULL DEFAULT -1,
      is_same_party INTEGER NOT NULL DEFAULT 0,
      UNIQUE (host_key, name, path)
    )
  `);

  const now = Date.now();
  const chromeEpoch = 11644473600000 * 1000; // 1601-01-01 in microseconds

  db.prepare(`
    INSERT INTO cookies (creation_utc, host_key, name, value, path, expires_utc, is_secure, is_httponly, last_access_utc, samesite)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    (now * 1000) + chromeEpoch,
    '.example.com',
    'session_id',
    'abc123def456',
    '/',
    (now + 86400000 * 7) * 1000 + chromeEpoch, // 7 days from now
    1, // secure
    1, // httponly
    (now * 1000) + chromeEpoch,
    0 // no_restriction
  );

  db.prepare(`
    INSERT INTO cookies (creation_utc, host_key, name, value, path, expires_utc, is_secure, is_httponly, last_access_utc, samesite)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    (now * 1000) + chromeEpoch,
    '.test.com',
    'user_pref',
    'dark_mode',
    '/',
    (now + 86400000 * 30) * 1000 + chromeEpoch, // 30 days
    0, // not secure
    0, // not httponly
    (now * 1000) + chromeEpoch,
    1 // lax
  );

  const serialized = db.serialize();
  return Buffer.from(serialized);
}

// Generate synthetic Chrome cookie DB (v11 format with AES-GCM prefix)
function generateChromeCookieDBV11(): Buffer {
  const db = new Database(':memory:');
  
  db.exec(`
    CREATE TABLE cookies (
      creation_utc INTEGER NOT NULL,
      host_key TEXT NOT NULL,
      name TEXT NOT NULL,
      value TEXT NOT NULL,
      path TEXT NOT NULL,
      expires_utc INTEGER NOT NULL,
      is_secure INTEGER NOT NULL,
      is_httponly INTEGER NOT NULL,
      last_access_utc INTEGER NOT NULL,
      has_expires INTEGER NOT NULL DEFAULT 1,
      is_persistent INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 0,
      samesite INTEGER NOT NULL DEFAULT -1,
      source_scheme INTEGER NOT NULL DEFAULT 0,
      source_port INTEGER NOT NULL DEFAULT -1,
      is_same_party INTEGER NOT NULL DEFAULT 0,
      UNIQUE (host_key, name, path)
    )
  `);

  const now = Date.now();
  const chromeEpoch = 11644473600000 * 1000;

  // v11 encrypted value (simplified - in real implementation this would be AES-GCM encrypted)
  const encryptedValue = 'v11' + crypto.randomBytes(32).toString('base64');

  db.prepare(`
    INSERT INTO cookies (creation_utc, host_key, name, value, path, expires_utc, is_secure, is_httponly, last_access_utc, samesite)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    (now * 1000) + chromeEpoch,
    '.encrypted.com',
    'auth_token',
    encryptedValue,
    '/',
    (now + 86400000 * 1) * 1000 + chromeEpoch,
    1,
    1,
    (now * 1000) + chromeEpoch,
    0
  );

  const serialized = db.serialize();
  return Buffer.from(serialized);
}

// Generate synthetic Firefox cookie DB
function generateFirefoxCookieDB(): Buffer {
  const db = new Database(':memory:');
  
  db.exec(`
    CREATE TABLE moz_cookies (
      id INTEGER PRIMARY KEY,
      baseDomain TEXT,
      originAttributes TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      value TEXT NOT NULL,
      host TEXT,
      path TEXT NOT NULL,
      expiry INTEGER NOT NULL,
      lastAccessed INTEGER NOT NULL,
      creationTime INTEGER,
      isSecure INTEGER NOT NULL,
      isHttpOnly INTEGER NOT NULL,
      inBrowserElement INTEGER DEFAULT 0,
      sameSite INTEGER DEFAULT 0,
      rawSameSite INTEGER DEFAULT 0,
      schemeMap INTEGER DEFAULT 0,
      CONSTRAINT moz_uniqueid UNIQUE (name, host, path, originAttributes)
    )
  `);

  const now = Math.floor(Date.now() / 1000); // Firefox uses seconds

  db.prepare(`
    INSERT INTO moz_cookies (baseDomain, originAttributes, name, value, host, path, expiry, lastAccessed, creationTime, isSecure, isHttpOnly, sameSite)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    'example.com',
    '',
    'session_id',
    'firefox_session_123',
    '.example.com',
    '/',
    now + 86400 * 7,
    now,
    now - 86400,
    1,
    1,
    0
  );

  const serialized = db.serialize();
  return Buffer.from(serialized);
}

// Generate Netscape cookies.txt
function generateNetscapeCookiesTxt(): string {
  return `# Netscape HTTP Cookie File
# This is a generated file for testing

.example.com	TRUE	/	FALSE	9999999999	session_id	abc123def456
.test.com	FALSE	/	FALSE	9999999999	user_pref	dark_mode
.auth.com	TRUE	/	TRUE	9999999999	auth_token	secret_value
`;
}

// Generate valid .irisport bundle
function generateValidIrisportBundle(): Buffer {
  const admZip = require('adm-zip');
  const zip = new admZip();

  const manifest = {
    formatVersion: "1.0",
    exportedAt: Date.now(),
    sourceBrowser: "Chrome",
    sourceOS: "Windows",
    sourceProfileName: "Default",
    machineHostname: "test-machine",
    cookieCount: 2,
    isEncrypted: false
  };

  const cookies = [
    {
      domain: ".example.com",
      name: "session_id",
      value: "test123",
      path: "/",
      expires: Math.floor(Date.now() / 1000) + 86400 * 7,
      httpOnly: true,
      secure: true,
      sameSite: "no_restriction"
    },
    {
      domain: ".test.com",
      name: "user_pref",
      value: "dark_mode",
      path: "/",
      expires: Math.floor(Date.now() / 1000) + 86400 * 30,
      httpOnly: false,
      secure: false,
      sameSite: "lax"
    }
  ];

  const fingerprint = {
    platform: "Win32",
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    screenWidth: 1920,
    screenHeight: 1080,
    timezone: "America/New_York",
    language: "en-US",
    webglVendor: "Google Inc.",
    webglRenderer: "ANGLE",
    fonts: ["Arial", "Times New Roman"]
  };

  const egress = {
    observedPublicIp: "1.2.3.4",
    country: "US",
    region: "California",
    city: "San Francisco",
    asn: "AS15169",
    ipType: "residential",
    timezone: "America/Los_Angeles",
    sourceVpnDetected: false
  };

  const meta = {
    cookies_checksum: crypto.createHash('sha256').update(JSON.stringify(cookies)).digest('hex'),
    localstorage_checksum: crypto.createHash('sha256').update('[]').digest('hex'),
    fingerprint_checksum: crypto.createHash('sha256').update(JSON.stringify(fingerprint)).digest('hex')
  };

  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  zip.addFile('cookies.json', Buffer.from(JSON.stringify(cookies, null, 2)));
  zip.addFile('fingerprint.json', Buffer.from(JSON.stringify(fingerprint, null, 2)));
  zip.addFile('egress.json', Buffer.from(JSON.stringify(egress, null, 2)));
  zip.addFile('localstorage.json', Buffer.from('[]'));
  zip.addFile('meta.json', Buffer.from(JSON.stringify(meta, null, 2)));
  zip.addFile('README.txt', Buffer.from('Test IRIS bundle'));

  return zip.toBuffer();
}

// Generate broken .irisport (missing manifest)
function generateBrokenIrisportNoManifest(): Buffer {
  const admZip = require('adm-zip');
  const zip = new admZip();

  zip.addFile('cookies.json', Buffer.from('[]'));
  zip.addFile('meta.json', Buffer.from('{}'));

  return zip.toBuffer();
}

// Generate broken .irisport (bad checksum)
function generateBrokenIrisportBadChecksum(): Buffer {
  const admZip = require('adm-zip');
  const zip = new admZip();

  const manifest = {
    formatVersion: "1.0",
    exportedAt: Date.now(),
    sourceBrowser: "Chrome",
    sourceOS: "Windows",
    sourceProfileName: "Default",
    machineHostname: "test-machine",
    cookieCount: 1,
    isEncrypted: false
  };

  const cookies = [{ domain: ".test.com", name: "test", value: "val", path: "/", expires: 0, httpOnly: false, secure: false, sameSite: "no_restriction" }];

  const meta = {
    cookies_checksum: "badchecksum123",
    localstorage_checksum: crypto.createHash('sha256').update('[]').digest('hex'),
    fingerprint_checksum: crypto.createHash('sha256').update('{}').digest('hex')
  };

  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  zip.addFile('cookies.json', Buffer.from(JSON.stringify(cookies, null, 2)));
  zip.addFile('localstorage.json', Buffer.from('[]'));
  zip.addFile('fingerprint.json', Buffer.from('{}'));
  zip.addFile('meta.json', Buffer.from(JSON.stringify(meta, null, 2)));
  zip.addFile('README.txt', Buffer.from('Test IRIS bundle'));

  return zip.toBuffer();
}

// Generate broken .irisport (encrypted with wrong passphrase)
function generateBrokenIrisportWrongPassphrase(): Buffer {
  const admZip = require('adm-zip');
  const zip = new admZip();

  const manifest = {
    formatVersion: "1.0",
    exportedAt: Date.now(),
    sourceBrowser: "Chrome",
    sourceOS: "Windows",
    sourceProfileName: "Default",
    machineHostname: "test-machine",
    cookieCount: 1,
    isEncrypted: true
  };

  const cookies = [{ domain: ".test.com", name: "test", value: "val", path: "/", expires: 0, httpOnly: false, secure: false, sameSite: "no_restriction" }];

  // Encrypt with wrong passphrase logic (simplified)
  const crypto = require('crypto');
  const key = crypto.createHash('sha256').update('wrongpassphrase').digest();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, Buffer.alloc(12));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(cookies)), cipher.final()]);

  const meta = {
    cookies_checksum: crypto.createHash('sha256').update(encrypted).digest('hex'),
    localstorage_checksum: crypto.createHash('sha256').update('[]').digest('hex'),
    fingerprint_checksum: crypto.createHash('sha256').update('{}').digest('hex')
  };

  zip.addFile('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  zip.addFile('cookies.json', encrypted);
  zip.addFile('localstorage.json', Buffer.from('[]'));
  zip.addFile('fingerprint.json', Buffer.from('{}'));
  zip.addFile('meta.json', Buffer.from(JSON.stringify(meta, null, 2)));
  zip.addFile('README.txt', Buffer.from('Test IRIS bundle'));

  return zip.toBuffer();
}

// Main generation
function main() {
  console.log('Generating test fixtures...');

  // Cookie DBs
  fs.writeFileSync(path.join(FIXTURES_DIR, 'cookies', 'chrome-v10-cookies.db'), generateChromeCookieDBV10());
  console.log('Generated: chrome-v10-cookies.db');

  fs.writeFileSync(path.join(FIXTURES_DIR, 'cookies', 'chrome-v11-cookies.db'), generateChromeCookieDBV11());
  console.log('Generated: chrome-v11-cookies.db');

  fs.writeFileSync(path.join(FIXTURES_DIR, 'cookies', 'firefox-cookies.db'), generateFirefoxCookieDB());
  console.log('Generated: firefox-cookies.db');

  fs.writeFileSync(path.join(FIXTURES_DIR, 'cookies', 'netscape-cookies.txt'), generateNetscapeCookiesTxt());
  console.log('Generated: netscape-cookies.txt');

  // Irisport bundles
  fs.writeFileSync(path.join(FIXTURES_DIR, 'irisport', 'valid.irisport'), generateValidIrisportBundle());
  console.log('Generated: valid.irisport');

  fs.writeFileSync(path.join(FIXTURES_DIR, 'irisport', 'broken-no-manifest.irisport'), generateBrokenIrisportNoManifest());
  console.log('Generated: broken-no-manifest.irisport');

  fs.writeFileSync(path.join(FIXTURES_DIR, 'irisport', 'broken-bad-checksum.irisport'), generateBrokenIrisportBadChecksum());
  console.log('Generated: broken-bad-checksum.irisport');

  fs.writeFileSync(path.join(FIXTURES_DIR, 'irisport', 'broken-wrong-passphrase.irisport'), generateBrokenIrisportWrongPassphrase());
  console.log('Generated: broken-wrong-passphrase.irisport');

  console.log('All fixtures generated successfully!');
}

main();
