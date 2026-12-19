#!/usr/bin/env node
/*
 * wallet_vault command
 *
 * Read a MetaMask or Phantom vault from a Chromium Local Extension Settings
 * LevelDB folder and optionally decrypt it.
 *
 *   npm run wallet_vault -- "<profile>/Local Extension Settings/<id>"
 *   npm run wallet_vault -- "<dir>" --password "wallet password"
 *   npm run wallet_vault -- "<dir>" --wordlist "C:\path\wordlist.txt"
 */
const fs = require("fs");
const path = require("path");

function loadModule(relative) {
  const dist = path.resolve(__dirname, "..", "dist", "main", "wallets", relative);
  if (fs.existsSync(dist)) return require(dist);
  throw new Error(`Missing ${dist}. Run "npm run build:main" first.`);
}

function usage() {
  console.log(
    "Usage: wallet_vault <leveldb-dir> [--password <password>] [--wordlist <file>]"
  );
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help") || args.includes("-h")) {
    usage();
    return;
  }
  const dir = args[0];
  let password = "";
  let wordlistPath = "";
  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--password" || args[i] === "-p") password = args[++i] || "";
    else if (args[i] === "--wordlist" || args[i] === "-w") wordlistPath = args[++i] || "";
  }

  const { readVaultFromLevelDbDir } = loadModule("vaultFormats.js");
  const {
    decryptMetaMaskPayload,
    decryptPhantomVault,
    extractMnemonicFromText
  } = loadModule("vaultCrypto.js");

  const vault = readVaultFromLevelDbDir(dir);
  if (!vault) {
    throw new Error("No MetaMask or Phantom vault found in that LevelDB folder.");
  }

  const decrypt = async (candidate) => {
    if (vault.format === "phantom" && vault.phantom) {
      return decryptPhantomVault(vault.phantom, candidate);
    }
    const plaintext = await decryptMetaMaskPayload(vault, candidate);
    if (!plaintext) return { ok: false };
    return { ok: true, plaintext, mnemonic: extractMnemonicFromText(plaintext) };
  };

  const summary = {
    format: vault.format,
    kdf: vault.kdf,
    iterations: vault.iterations,
    hash: vault.hash,
    salt: vault.salt,
    nonceOrIv: vault.iv,
    encrypted: vault.data,
    storageKeys: vault.storageKeys
  };

  if (wordlistPath) {
    const lines = fs
      .readFileSync(wordlistPath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    for (const candidate of lines) {
      const result = await decrypt(candidate);
      if (result.ok) {
        console.log(JSON.stringify({ ...summary, password: candidate, ...result }, null, 2));
        return;
      }
    }
    console.log(JSON.stringify({ ...summary, decrypted: false }, null, 2));
    return;
  }

  if (password) {
    const result = await decrypt(password);
    console.log(JSON.stringify({ ...summary, password, ...result }, null, 2));
    return;
  }

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
