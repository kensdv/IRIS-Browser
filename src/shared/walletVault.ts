/** Wallet-vault inspection and password recovery. */

export interface WalletVaultEntry {
  /** IRIS extension record id. */
  id: string;
  name: string;
  /** Chrome Web Store / manifest id. */
  extensionId: string;
  /** True when the harvested chrome.storage vault folder is present. */
  vaultPresent: boolean;
  /** True when the profile's browser is running, so chrome.storage is readable. */
  running: boolean;
}

export interface WalletVaultDetails {
  walletId: string;
  name: string;
  extensionId: string;
  format: "metamask" | "generic";
  iterations: number;
  hash: "sha256" | "sha512";
  salt: string;
  iv: string;
  /** AES-GCM ciphertext with the 16-byte auth tag appended. */
  data: string;
  raw: string;
  storageKeys: string[];
}

export interface WalletCrackProgress {
  requestId: string;
  attempts: number;
  total: number;
  elapsedMs: number;
  current?: string;
}

export interface WalletCrackResult {
  requestId: string;
  found: boolean;
  password?: string;
  attempts: number;
  total: number;
  elapsedMs: number;
  cancelled: boolean;
}
