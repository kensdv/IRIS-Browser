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

function pbkdf2(password: string, salt: Buffer, iterations: number, hash: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, salt, iterations, 32, hash, (error, key) =>
      error ? reject(error) : resolve(key)
    );
  });
}

/** True when `password` decrypts the vault (AES-256-GCM auth tag verifies). */
export async function decryptVault(vault: EncryptedVault, password: string): Promise<boolean> {
  try {
    const salt = Buffer.from(vault.salt, "base64");
    const iv = Buffer.from(vault.iv, "base64");
    const data = Buffer.from(vault.data, "base64");
    if (data.length < 17 || iv.length === 0 || salt.length === 0) return false;
    const key = await pbkdf2(password, salt, vault.iterations, vault.hash);
    const tag = data.subarray(data.length - 16);
    const ciphertext = data.subarray(0, data.length - 16);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.length > 0;
  } catch {
    return false;
  }
}

/** Hashcat 26600 (MetaMask Wallet) representation of the vault. */
export function hashcatHash(vault: EncryptedVault): string {
  return `$metamask$${vault.salt}$${vault.iv}$${vault.data}`;
}
