import crypto from "crypto";

export interface EncryptedVault {
  iterations: number;
  hash: "sha256" | "sha512";
  /** base64 */
  salt: string;
  /** base64 */
  iv: string;
  /** base64 AES-GCM ciphertext with the 16-byte tag appended */
  data: string;
}

export interface PhantomEncryptedField {
  digest: string;
  encrypted: string;
  iterations: number;
  kdf: string;
  nonce: string;
  salt: string;
}

export interface PhantomVaultData {
  encryptionKey: PhantomEncryptedField;
  seeds: Record<string, PhantomEncryptedField>;
  accounts?: any;
  secrets?: any;
  seedIds?: string[];
}

export interface WalletDecryptPayload {
  ok: boolean;
  plaintext?: string;
  mnemonic?: string;
  seeds?: Record<string, string>;
}

function pbkdf2(password: string | Buffer, salt: Buffer, iterations: number, hash: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, iterations, 32, hash, (error, key) =>
      error ? reject(error) : resolve(key)
    );
  });
}

function pbkdf2Sync(password: string | Buffer, salt: Buffer, iterations: number, hash: string): Buffer {
  return crypto.pbkdf2Sync(password, salt, Math.max(1, iterations), 32, hash);
}

/** True when `password` decrypts the vault (AES-256-GCM auth tag verifies). */
export async function decryptVault(vault: EncryptedVault, password: string): Promise<boolean> {
  const payload = await decryptMetaMaskPayload(vault, password);
  return payload !== null;
}

/** Decrypt a MetaMask vault and return its plaintext JSON. */
export async function decryptMetaMaskPayload(
  vault: EncryptedVault,
  password: string
): Promise<string | null> {
  try {
    const salt = Buffer.from(vault.salt, "base64");
    const iv = Buffer.from(vault.iv, "base64");
    const data = Buffer.from(vault.data, "base64");
    if (data.length < 17 || iv.length === 0 || salt.length === 0) return null;
    const key = await pbkdf2(password, salt, vault.iterations, vault.hash);
    const tag = data.subarray(data.length - 16);
    const ciphertext = data.subarray(0, data.length - 16);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.length > 0 ? plain.toString("utf8") : null;
  } catch {
    return null;
  }
}

/** Hashcat 26600 (MetaMask Wallet) representation of the vault. */
export function hashcatHash(vault: EncryptedVault): string {
  return `$metamask$${vault.salt}$${vault.iv}$${vault.data}`;
}

/* -------------------------------------------------------------------------- */
/* Base58                                                                      */
/* -------------------------------------------------------------------------- */

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map<string, number>();
for (let i = 0; i < BASE58_ALPHABET.length; i++) BASE58_MAP.set(BASE58_ALPHABET[i], i);

export function base58Encode(bytes: Buffer): string {
  if (!bytes || bytes.length === 0) return "";
  let num = 0n;
  for (const byte of bytes) num = (num << 8n) | BigInt(byte);
  let out = "";
  while (num > 0n) {
    out = BASE58_ALPHABET[Number(num % 58n)] + out;
    num /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    out = "1" + out;
  }
  return out;
}

export function base58Decode(value: string): Buffer {
  const text = String(value || "").trim();
  if (!text) return Buffer.alloc(0);
  let num = 0n;
  for (const char of text) {
    const digit = BASE58_MAP.get(char);
    if (digit === undefined) throw new Error(`Invalid base58 character: ${char}`);
    num = num * 58n + BigInt(digit);
  }
  const bytes: number[] = [];
  while (num > 0n) {
    bytes.unshift(Number(num & 0xffn));
    num >>= 8n;
  }
  for (const char of text) {
    if (char !== "1") break;
    bytes.unshift(0);
  }
  return Buffer.from(bytes);
}

/* -------------------------------------------------------------------------- */
/* XSalsa20-Poly1305 (NaCl secretbox)                                          */
/* -------------------------------------------------------------------------- */

function rotl32(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

function salsa20Core(input: Uint32Array, addInput: boolean): Uint32Array {
  const x = new Uint32Array(input);
  for (let round = 0; round < 20; round += 2) {
    // column round
    x[4] = (x[4] ^ rotl32((x[0] + x[12]) >>> 0, 7)) >>> 0;
    x[8] = (x[8] ^ rotl32((x[4] + x[0]) >>> 0, 9)) >>> 0;
    x[12] = (x[12] ^ rotl32((x[8] + x[4]) >>> 0, 13)) >>> 0;
    x[0] = (x[0] ^ rotl32((x[12] + x[8]) >>> 0, 18)) >>> 0;

    x[9] = (x[9] ^ rotl32((x[5] + x[1]) >>> 0, 7)) >>> 0;
    x[13] = (x[13] ^ rotl32((x[9] + x[5]) >>> 0, 9)) >>> 0;
    x[1] = (x[1] ^ rotl32((x[13] + x[9]) >>> 0, 13)) >>> 0;
    x[5] = (x[5] ^ rotl32((x[1] + x[13]) >>> 0, 18)) >>> 0;

    x[14] = (x[14] ^ rotl32((x[10] + x[6]) >>> 0, 7)) >>> 0;
    x[2] = (x[2] ^ rotl32((x[14] + x[10]) >>> 0, 9)) >>> 0;
    x[6] = (x[6] ^ rotl32((x[2] + x[14]) >>> 0, 13)) >>> 0;
    x[10] = (x[10] ^ rotl32((x[6] + x[2]) >>> 0, 18)) >>> 0;

    x[3] = (x[3] ^ rotl32((x[15] + x[11]) >>> 0, 7)) >>> 0;
    x[7] = (x[7] ^ rotl32((x[3] + x[15]) >>> 0, 9)) >>> 0;
    x[11] = (x[11] ^ rotl32((x[7] + x[3]) >>> 0, 13)) >>> 0;
    x[15] = (x[15] ^ rotl32((x[11] + x[7]) >>> 0, 18)) >>> 0;

    // row round
    x[1] = (x[1] ^ rotl32((x[0] + x[3]) >>> 0, 7)) >>> 0;
    x[2] = (x[2] ^ rotl32((x[1] + x[0]) >>> 0, 9)) >>> 0;
    x[3] = (x[3] ^ rotl32((x[2] + x[1]) >>> 0, 13)) >>> 0;
    x[0] = (x[0] ^ rotl32((x[3] + x[2]) >>> 0, 18)) >>> 0;

    x[6] = (x[6] ^ rotl32((x[5] + x[4]) >>> 0, 7)) >>> 0;
    x[7] = (x[7] ^ rotl32((x[6] + x[5]) >>> 0, 9)) >>> 0;
    x[4] = (x[4] ^ rotl32((x[7] + x[6]) >>> 0, 13)) >>> 0;
    x[5] = (x[5] ^ rotl32((x[4] + x[7]) >>> 0, 18)) >>> 0;

    x[11] = (x[11] ^ rotl32((x[10] + x[9]) >>> 0, 7)) >>> 0;
    x[8] = (x[8] ^ rotl32((x[11] + x[10]) >>> 0, 9)) >>> 0;
    x[9] = (x[9] ^ rotl32((x[8] + x[11]) >>> 0, 13)) >>> 0;
    x[10] = (x[10] ^ rotl32((x[9] + x[8]) >>> 0, 18)) >>> 0;

    x[12] = (x[12] ^ rotl32((x[15] + x[14]) >>> 0, 7)) >>> 0;
    x[13] = (x[13] ^ rotl32((x[12] + x[15]) >>> 0, 9)) >>> 0;
    x[14] = (x[14] ^ rotl32((x[13] + x[12]) >>> 0, 13)) >>> 0;
    x[15] = (x[15] ^ rotl32((x[14] + x[13]) >>> 0, 18)) >>> 0;
  }
  if (addInput) {
    for (let i = 0; i < 16; i++) x[i] = (x[i] + input[i]) >>> 0;
  }
  return x;
}

function readUint32LE(buf: Buffer, offset: number): number {
  return buf.readUInt32LE(offset);
}

function writeUint32LE(buf: Buffer, value: number, offset: number): void {
  buf.writeUInt32LE(value >>> 0, offset);
}

const SIGMA0 = 0x61707865;
const SIGMA1 = 0x3320646e;
const SIGMA2 = 0x79622d32;
const SIGMA3 = 0x6b206574;

function hsalsa20(key: Buffer, nonce16: Buffer): Buffer {
  const state = new Uint32Array(16);
  state[0] = SIGMA0;
  for (let i = 0; i < 4; i++) state[1 + i] = readUint32LE(key, i * 4);
  state[5] = SIGMA1;
  for (let i = 0; i < 4; i++) state[6 + i] = readUint32LE(nonce16, i * 4);
  state[10] = SIGMA2;
  for (let i = 0; i < 4; i++) state[11 + i] = readUint32LE(key, 16 + i * 4);
  state[15] = SIGMA3;
  const out = salsa20Core(state, false);
  const result = Buffer.alloc(32);
  const indices = [0, 5, 10, 15, 6, 7, 8, 9];
  for (let i = 0; i < 8; i++) writeUint32LE(result, out[indices[i]], i * 4);
  return result;
}

function salsa20Block(key: Buffer, nonce8: Buffer, counter: bigint): Buffer {
  const state = new Uint32Array(16);
  state[0] = SIGMA0;
  for (let i = 0; i < 4; i++) state[1 + i] = readUint32LE(key, i * 4);
  state[5] = SIGMA1;
  state[6] = readUint32LE(nonce8, 0);
  state[7] = readUint32LE(nonce8, 4);
  state[8] = Number(counter & 0xffffffffn) >>> 0;
  state[9] = Number((counter >> 32n) & 0xffffffffn) >>> 0;
  state[10] = SIGMA2;
  for (let i = 0; i < 4; i++) state[11 + i] = readUint32LE(key, 16 + i * 4);
  state[15] = SIGMA3;
  const out = salsa20Core(state, true);
  const block = Buffer.alloc(64);
  for (let i = 0; i < 16; i++) writeUint32LE(block, out[i], i * 4);
  return block;
}

function xsalsa20Stream(subkey: Buffer, nonce8: Buffer, length: number): Buffer {
  const out = Buffer.alloc(length);
  let offset = 0;
  let counter = 0n;
  while (offset < length) {
    const block = salsa20Block(subkey, nonce8, counter++);
    const take = Math.min(64, length - offset);
    block.copy(out, offset, 0, take);
    offset += take;
  }
  return out;
}

function littleEndianToBigInt(buf: Buffer): bigint {
  let value = 0n;
  for (let i = buf.length - 1; i >= 0; i--) value = (value << 8n) | BigInt(buf[i]);
  return value;
}

function bigIntToLittleEndian(value: bigint, length: number): Buffer {
  const out = Buffer.alloc(length);
  let v = value;
  for (let i = 0; i < length; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

function poly1305Tag(key: Buffer, message: Buffer): Buffer {
  const rBytes = Buffer.from(key.subarray(0, 16));
  rBytes[3] &= 15;
  rBytes[7] &= 15;
  rBytes[11] &= 15;
  rBytes[15] &= 15;
  rBytes[4] &= 252;
  rBytes[8] &= 252;
  rBytes[12] &= 252;
  const r = littleEndianToBigInt(rBytes);
  const s = littleEndianToBigInt(key.subarray(16, 32));
  const p = (1n << 130n) - 5n;
  let acc = 0n;
  for (let offset = 0; offset < message.length; offset += 16) {
    const chunk = message.subarray(offset, Math.min(offset + 16, message.length));
    const n = littleEndianToBigInt(chunk) + (1n << BigInt(chunk.length * 8));
    acc = ((acc + n) * r) % p;
  }
  acc = (acc + s) & ((1n << 128n) - 1n);
  return bigIntToLittleEndian(acc, 16);
}

/** Open a NaCl secretbox: box = 16-byte Poly1305 tag || ciphertext. */
export function secretboxOpen(box: Buffer, nonce: Buffer, key: Buffer): Buffer | null {
  if (!box || !nonce || !key) return null;
  if (box.length < 16 || nonce.length !== 24 || key.length !== 32) return null;
  try {
    const subkey = hsalsa20(key, nonce.subarray(0, 16));
    const nonce8 = nonce.subarray(16, 24);
    const stream = xsalsa20Stream(subkey, nonce8, box.length - 16 + 32);
    const polyKey = stream.subarray(0, 32);
    const ciphertext = box.subarray(16);
    const expected = poly1305Tag(polyKey, ciphertext);
    const actual = box.subarray(0, 16);
    let diff = 0;
    for (let i = 0; i < 16; i++) diff |= expected[i] ^ actual[i];
    if (diff !== 0) return null;
    const plain = Buffer.alloc(ciphertext.length);
    for (let i = 0; i < ciphertext.length; i++) {
      plain[i] = ciphertext[i] ^ stream[32 + i];
    }
    return plain;
  } catch {
    return null;
  }
}

/** Seal a NaCl secretbox (used by tests and fixtures). */
export function secretboxSeal(plain: Buffer, nonce: Buffer, key: Buffer): Buffer {
  if (nonce.length !== 24 || key.length !== 32) throw new Error("Invalid nonce or key length");
  const subkey = hsalsa20(key, nonce.subarray(0, 16));
  const nonce8 = nonce.subarray(16, 24);
  const stream = xsalsa20Stream(subkey, nonce8, plain.length + 32);
  const polyKey = stream.subarray(0, 32);
  const ciphertext = Buffer.alloc(plain.length);
  for (let i = 0; i < plain.length; i++) ciphertext[i] = plain[i] ^ stream[32 + i];
  const tag = poly1305Tag(polyKey, ciphertext);
  return Buffer.concat([tag, ciphertext]);
}

/* -------------------------------------------------------------------------- */
/* Phantom two-layer vault                                                     */
/* -------------------------------------------------------------------------- */

function scryptKey(password: Buffer, salt: Buffer, N: number): Buffer | null {
  try {
    return crypto.scryptSync(password, salt, 32, {
      N,
      r: 8,
      p: 1,
      maxmem: 512 * 1024 * 1024
    });
  } catch {
    return null;
  }
}

function scryptCandidates(iterations: number): number[] {
  const out: number[] = [];
  const add = (value: number) => {
    if (!out.includes(value)) out.push(value);
  };
  // Phantom's current extension hardcodes N=4096, r=8, p=1. Older builds
  // used PBKDF2; keep nearby powers of two as a safety net for variants.
  add(4096);
  if (iterations > 0) {
    let lower = 1;
    while (lower * 2 <= iterations) lower *= 2;
    const upper = lower * 2;
    if (iterations - lower <= upper - iterations) {
      add(lower);
      add(upper);
    } else {
      add(upper);
      add(lower);
    }
  }
  for (const value of [8192, 16384, 32768, 2048, 1024]) add(value);
  return out;
}

export function decryptPhantomField(field: PhantomEncryptedField, password: Buffer): Buffer | null {
  try {
    const salt = base58Decode(field.salt);
    const nonce = base58Decode(field.nonce);
    const box = base58Decode(field.encrypted);
    if (nonce.length !== 24 || box.length < 17) return null;
    const kdf = String(field.kdf || "scrypt").toLowerCase();
    const iterations = Number(field.iterations) || 10000;

    if (kdf === "pbkdf2") {
      const key = pbkdf2Sync(password, salt, iterations, "sha256");
      const plain = secretboxOpen(box, nonce, key);
      if (plain) return plain;
    }

    for (const N of scryptCandidates(iterations)) {
      const key = scryptKey(password, salt, N);
      if (!key) continue;
      const plain = secretboxOpen(box, nonce, key);
      if (plain) return plain;
    }

    // Some Phantom builds label the entry "scrypt" but used PBKDF2-SHA256.
    if (kdf !== "pbkdf2") {
      const key = pbkdf2Sync(password, salt, iterations, "sha256");
      const plain = secretboxOpen(box, nonce, key);
      if (plain) return plain;
    }
    return null;
  } catch {
    return null;
  }
}

export function decryptPhantomSeed(field: PhantomEncryptedField, masterKey: Buffer): Buffer | null {
  const viaKdf = decryptPhantomField(field, masterKey);
  if (viaKdf) return viaKdf;
  try {
    const nonce = base58Decode(field.nonce);
    const box = base58Decode(field.encrypted);
    if (masterKey.length === 32) {
      const direct = secretboxOpen(box, nonce, masterKey);
      if (direct) return direct;
    } else if (masterKey.length > 32) {
      const first = secretboxOpen(box, nonce, masterKey.subarray(0, 32));
      if (first) return first;
      const last = secretboxOpen(box, nonce, masterKey.subarray(masterKey.length - 32));
      if (last) return last;
    }
    const hashed = crypto.createHash("sha256").update(masterKey).digest();
    const viaHash = secretboxOpen(box, nonce, hashed);
    if (viaHash) return viaHash;
  } catch {
    // fall through
  }
  return null;
}

export function extractMnemonicFromText(text: string): string | undefined {
  if (!text) return undefined;
  const candidates: string[] = [];
  const addCandidate = (value: string) => {
    const words = value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (![12, 15, 18, 21, 24].includes(words.length)) return;
    if (!words.every((word) => /^[a-z]+$/.test(word))) return;
    const phrase = words.join(" ");
    if (!candidates.includes(phrase)) candidates.push(phrase);
  };
  try {
    const parsed = JSON.parse(text);
    const walk = (value: any, depth: number) => {
      if (depth > 5 || value == null) return;
      if (typeof value === "string") {
        addCandidate(value);
        try {
          walk(JSON.parse(value), depth + 1);
        } catch {
          // plain string
        }
      } else if (Array.isArray(value)) {
        if (value.every((item) => typeof item === "string")) addCandidate(value.join(" "));
        for (const item of value) walk(item, depth + 1);
      } else if (typeof value === "object") {
        for (const key of Object.keys(value)) {
          if (/mnemonic|seed|phrase|secret/i.test(key)) walk(value[key], depth + 1);
          else walk(value[key], depth + 1);
        }
      }
    };
    walk(parsed, 0);
  } catch {
    addCandidate(text);
  }
  if (candidates.length > 0) return candidates[0];
  const match = text.match(/\b(?:[a-z]+\s+){11,23}[a-z]+\b/);
  if (match) {
    const words = match[0].trim().split(/\s+/);
    if ([12, 15, 18, 21, 24].includes(words.length)) return words.join(" ");
  }
  return undefined;
}

export function decryptPhantomVault(
  vault: PhantomVaultData,
  password: string
): WalletDecryptPayload {
  const master = decryptPhantomField(vault.encryptionKey, Buffer.from(password, "utf8"));
  if (!master) return { ok: false };
  const seeds: Record<string, string> = {};
  const mnemonics: string[] = [];
  for (const [id, field] of Object.entries(vault.seeds || {})) {
    const plain = decryptPhantomSeed(field, master);
    if (!plain) continue;
    const text = plain.toString("utf8");
    seeds[id] = text;
    const mnemonic = extractMnemonicFromText(text);
    if (mnemonic && !mnemonics.includes(mnemonic)) mnemonics.push(mnemonic);
  }
  if (Object.keys(seeds).length === 0) return { ok: false };
  const combined = Object.values(seeds).join("\n");
  const mnemonic = mnemonics[0] || extractMnemonicFromText(combined);
  return {
    ok: true,
    plaintext: combined,
    mnemonic,
    seeds
  };
}
