/** Wallet-vault inspection, direct LevelDB extraction and password recovery. */

export interface PhantomEncryptedFieldInfo {
  digest: string;
  encrypted: string;
  iterations: number;
  kdf: string;
  nonce: string;
  salt: string;
}

export interface PhantomVaultInfo {
  encryptionKey: PhantomEncryptedFieldInfo;
  seeds: Record<string, PhantomEncryptedFieldInfo>;
  accounts?: any;
  secrets?: any;
  seedIds?: string[];
}

export interface WalletVaultEntry {
  /** IRIS extension record id. */
  id: string;
  name: string;
  /** Chrome Web Store / manifest id. */
  extensionId: string;
  /** True when the harvested LevelDB vault folder is present. */
  vaultPresent: boolean;
  /** True when the profile's browser is running, so chrome.storage is also readable. */
  running: boolean;
  /** Detected vault format, when a vault could be read from disk. */
  format?: "metamask" | "phantom" | "generic";
}

export interface WalletVaultDetails {
  walletId: string;
  name: string;
  extensionId: string;
  format: "metamask" | "phantom" | "generic";
  kdf?: string;
  iterations: number;
  hash: "sha256" | "sha512";
  /** MetaMask base64 salt, or Phantom base58 salt. */
  salt: string;
  /** MetaMask base64 IV, or Phantom base58 nonce. */
  iv: string;
  /** MetaMask AES-GCM ciphertext, or Phantom base58 encrypted key. */
  data: string;
  raw: string;
  storageKeys: string[];
  phantom?: PhantomVaultInfo;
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
  mnemonic?: string;
  plaintext?: string;
  seeds?: Record<string, string>;
  format?: string;
  attempts: number;
  total: number;
  elapsedMs: number;
  cancelled: boolean;
}

export interface WalletDecryptResult {
  walletId: string;
  name: string;
  extensionId: string;
  format: string;
  ok: boolean;
  password?: string;
  mnemonic?: string;
  plaintext?: string;
  seeds?: Record<string, string>;
  attempts?: number;
  elapsedMs?: number;
  error?: string;
}

export interface WalletHubDecryptResult {
  profileId: string;
  results: WalletDecryptResult[];
  warnings: string[];
}

export type LedgerReplacementKind = "ledger-live" | "trezor-suite";

export interface LedgerReplacementState {
  kind: LedgerReplacementKind;
  label: string;
  zipPath?: string;
  extractedDir?: string;
  executablePath?: string;
  processNames: string[];
  updatedAt?: number;
}

export interface LedgerReplaceResult {
  ok: boolean;
  kind: LedgerReplacementKind;
  zipPath?: string;
  extractedDir?: string;
  executablePath?: string;
  killed?: string[];
  message: string;
}
