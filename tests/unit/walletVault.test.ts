import { describe, expect, it } from "vitest";
import crypto from "crypto";
import {
  base58Encode,
  decryptVault,
  decryptPhantomVault,
  hashcatHash,
  secretboxOpen,
  secretboxSeal,
  type EncryptedVault,
  type PhantomEncryptedField
} from "../../src/main/wallets/vaultCrypto";

function makeVault(password: string): EncryptedVault {
  const iterations = 1000;
  const salt = crypto.randomBytes(32);
  const iv = crypto.randomBytes(16);
  const key = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update("meta", "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iterations,
    hash: "sha256",
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    data: Buffer.concat([ciphertext, tag]).toString("base64")
  };
}

function phantomField(password: Buffer, plaintext: Buffer, kdf = "pbkdf2", iterations = 1000): PhantomEncryptedField {
  const salt = crypto.randomBytes(16);
  const nonce = crypto.randomBytes(24);
  const key =
    kdf === "pbkdf2"
      ? crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256")
      : crypto.scryptSync(password, salt, 32, { N: 4096, r: 8, p: 1 });
  const box = secretboxSeal(plaintext, nonce, key);
  return {
    digest: "sha256",
    encrypted: base58Encode(box),
    iterations,
    kdf,
    nonce: base58Encode(nonce),
    salt: base58Encode(salt)
  };
}

describe("wallet vault crypto", () => {
  it("accepts the correct password", async () => {
    const vault = makeVault("correct horse battery staple");
    await expect(decryptVault(vault, "correct horse battery staple")).resolves.toBe(true);
  });

  it("rejects a wrong password", async () => {
    const vault = makeVault("correct horse battery staple");
    await expect(decryptVault(vault, "wrong password")).resolves.toBe(false);
  });

  it("rejects a truncated ciphertext", async () => {
    const vault = makeVault("correct horse battery staple");
    const data = Buffer.from(vault.data, "base64").subarray(0, 8).toString("base64");
    await expect(decryptVault({ ...vault, data }, "correct horse battery staple")).resolves.toBe(false);
  });

  it("exports a hashcat 26600 hash", () => {
    const vault = makeVault("x");
    expect(hashcatHash(vault)).toBe(`$metamask$${vault.salt}$${vault.iv}$${vault.data}`);
  });

  it("seals and opens a NaCl secretbox", () => {
    const key = crypto.randomBytes(32);
    const nonce = crypto.randomBytes(24);
    const message = Buffer.from("phantom secret payload", "utf8");
    const box = secretboxSeal(message, nonce, key);
    expect(secretboxOpen(box, nonce, key)?.toString("utf8")).toBe("phantom secret payload");
    expect(secretboxOpen(box, nonce, crypto.randomBytes(32))).toBeNull();
  });

  it("decrypts a Phantom scrypt vault and extracts the BIP-39 mnemonic", () => {
    const password = "phantom-pass";
    const masterKey = crypto.randomBytes(32);
    const encryptionKey = phantomField(Buffer.from(password, "utf8"), masterKey, "scrypt");
    const mnemonic = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
    const seed = phantomField(masterKey, Buffer.from(JSON.stringify({ mnemonic }), "utf8"), "pbkdf2");
    const result = decryptPhantomVault(
      { encryptionKey, seeds: { "seed-1": seed } },
      password
    );
    expect(result.ok).toBe(true);
    expect(result.mnemonic).toBe(mnemonic);
    expect(decryptPhantomVault({ encryptionKey, seeds: { "seed-1": seed } }, "wrong").ok).toBe(false);
  });
});
