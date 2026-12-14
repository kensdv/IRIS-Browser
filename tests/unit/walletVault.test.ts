import { describe, expect, it } from "vitest";
import crypto from "crypto";
import { decryptVault, hashcatHash, type EncryptedVault } from "../../src/main/wallets/vaultCrypto";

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
});
