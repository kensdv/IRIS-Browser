import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Clipboard,
  FileArchive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Wallet
} from "lucide-react";
import { Badge, Button, PageHeader, Select } from "../components/ui";
import type {
  LedgerReplacementKind,
  LedgerReplacementState,
  LedgerReplaceResult,
  Profile,
  WalletCrackProgress,
  WalletDecryptResult,
  WalletHubDecryptResult,
  WalletVaultEntry
} from "../../shared/ipc";

function formatDuration(ms?: number): string {
  if (!ms) return "";
  if (ms < 1000) return `${ms} ms`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function WalletHub() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileId, setProfileId] = useState("");
  const [wallets, setWallets] = useState<WalletVaultEntry[]>([]);
  const [saved, setSaved] = useState<Record<string, any>>({});
  const [wordlist, setWordlist] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<WalletCrackProgress | null>(null);
  const [result, setResult] = useState<WalletHubDecryptResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState("");

  const [replacements, setReplacements] = useState<LedgerReplacementState[]>([]);
  const [replacing, setReplacing] = useState<LedgerReplacementKind | null>(null);
  const [replaceMessage, setReplaceMessage] = useState<LedgerReplaceResult | null>(null);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  const requestId = useRef("");

  const loadProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const [list, states] = await Promise.all([
        window.iris.profiles.list(false),
        window.iris.wallets.replacementStates().catch(() => [])
      ]);
      setProfiles(list);
      setReplacements(states || []);
      setProfileId((current) => current || list[0]?.id || "");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWallets = useCallback(async (id: string) => {
    if (!id) {
      setWallets([]);
      setSaved({});
      return;
    }
    try {
      const [list, passwords] = await Promise.all([
        window.iris.wallets.list(id),
        window.iris.wallets.saved(id)
      ]);
      setWallets(list || []);
      setSaved(passwords || {});
    } catch (err) {
      setWallets([]);
      setSaved({});
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadProfiles();
  }, [loadProfiles]);

  useEffect(() => {
    setResult(null);
    setError(null);
    setProgress(null);
    void loadWallets(profileId);
  }, [profileId, loadWallets]);

  useEffect(() => {
    const off = window.iris.wallets.onProgress((event) => {
      if (event.requestId === requestId.current) setProgress(event);
    });
    return off;
  }, []);

  const profileOptions = useMemo(
    () => [
      { value: "", label: profiles.length ? "Choose a profile..." : "No profiles yet" },
      ...profiles.map((profile) => ({ value: profile.id, label: profile.name }))
    ],
    [profiles]
  );

  const decryptAll = async () => {
    if (!profileId) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setProgress(null);
    const id = `wallet-hub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    requestId.current = id;
    try {
      const decrypted = await window.iris.wallets.decryptAll(profileId, wordlist, id);
      setResult(decrypted);
      const passwords = await window.iris.wallets.saved(profileId).catch(() => ({}));
      setSaved(passwords || {});
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (requestId.current) await window.iris.wallets.cancel(requestId.current);
  };

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      // clipboard may be unavailable
    }
  };

  const pickZip = async (kind: LedgerReplacementKind) => {
    setReplaceError(null);
    setReplaceMessage(null);
    try {
      const state = await window.iris.wallets.pickReplacement(kind);
      setReplacements((current) => current.map((item) => (item.kind === kind ? state : item)));
    } catch (err) {
      setReplaceError((err as Error).message);
    }
  };

  const runReplacement = async (kind: LedgerReplacementKind) => {
    setReplacing(kind);
    setReplaceError(null);
    setReplaceMessage(null);
    try {
      const outcome = await window.iris.wallets.replaceAndLaunch(kind);
      setReplaceMessage(outcome);
      const states = await window.iris.wallets.replacementStates().catch(() => []);
      setReplacements(states || []);
    } catch (err) {
      setReplaceError((err as Error).message);
    } finally {
      setReplacing(null);
    }
  };

  const resultFor = (extensionId: string): WalletDecryptResult | undefined =>
    result?.results.find((item) => item.extensionId === extensionId);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto px-6 py-5">
      <div className="mx-auto w-full max-w-5xl space-y-5">
        <PageHeader
          eyebrow="Wallets"
          title="Wallet Hub"
          subtitle="Decrypt MetaMask and Phantom vaults directly from Local Extension Settings, and swap Ledger Live / Trezor Suite with a replacement build."
          actions={
            <Button variant="secondary" size="sm" onClick={() => void loadProfiles()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          }
        />

        <section className="rounded-xl border border-iris-border bg-iris-bg-raised p-4">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-iris-text">Wallet vaults</h2>
              <p className="mt-0.5 text-xs text-iris-text-dim">
                Reads the LevelDB vault on disk, so it works while the profile is stopped. MetaMask uses PBKDF2-SHA256 + AES-256-GCM; Phantom uses scrypt + XSalsa20-Poly1305 and BIP-39 seeds.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void decryptAll()} disabled={!profileId || busy}>
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                Decrypt wallet vaults
              </Button>
              {busy && (
                <Button size="sm" variant="secondary" onClick={() => void cancel()}>
                  Stop
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-[260px_minmax(0,1fr)]">
            <div className="space-y-3">
              <Select
                label="Profile"
                value={profileId}
                onChange={(event) => setProfileId(event.target.value)}
                options={profileOptions}
              />
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-iris-text-dim">
                  Extra passwords (one per line)
                </span>
                <textarea
                  value={wordlist}
                  onChange={(event) => setWordlist(event.target.value)}
                  rows={5}
                  placeholder="Saved harvest logins and common passwords are tried automatically. Add anything else here."
                  className="w-full rounded-md border border-iris-border bg-iris-bg px-2 py-1.5 text-xs text-iris-text outline-none focus:border-iris-accent"
                />
              </label>
              {progress && busy && (
                <div className="space-y-1">
                  <div className="h-1.5 overflow-hidden rounded-full bg-iris-border">
                    <div
                      className="h-full rounded-full bg-iris-accent transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((progress.attempts / Math.max(1, progress.total)) * 100))}%`
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-iris-text-dim">
                    {progress.attempts.toLocaleString()} / {progress.total.toLocaleString()} · {formatDuration(progress.elapsedMs)}
                  </p>
                </div>
              )}
            </div>

            <div className="space-y-2">
              {wallets.length === 0 ? (
                <div className="rounded-lg border border-dashed border-iris-border px-4 py-8 text-center">
                  <Wallet className="mx-auto mb-2 h-7 w-7 text-iris-text-muted" />
                  <p className="text-sm text-iris-text">No wallet extensions assigned</p>
                  <p className="mt-1 text-xs text-iris-text-dim">
                    Import a harvest with a wallet, or assign one on the Extensions tab.
                  </p>
                </div>
              ) : (
                wallets.map((wallet) => {
                  const outcome = resultFor(wallet.extensionId);
                  const stored = saved[wallet.extensionId];
                  const password = outcome?.password || stored?.password;
                  const mnemonic = outcome?.mnemonic || stored?.mnemonic;
                  const failed = outcome && !outcome.ok;
                  return (
                    <div
                      key={wallet.extensionId}
                      className="rounded-lg border border-iris-border bg-iris-bg-inset/40 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <Wallet className="h-4 w-4 text-iris-accent" />
                        <span className="text-sm font-medium text-iris-text">{wallet.name}</span>
                        <Badge variant={wallet.format === "phantom" ? "default" : wallet.vaultPresent ? "success" : "outline"}>
                          {wallet.format || (wallet.vaultPresent ? "vault present" : "no vault")}
                        </Badge>
                        {outcome?.ok || stored?.password ? (
                          <Badge variant="success">
                            <Unlock className="mr-1 h-3 w-3" /> decrypted
                          </Badge>
                        ) : failed ? (
                          <Badge variant="warn">not decrypted</Badge>
                        ) : null}
                        <span className="ml-auto text-[11px] text-iris-text-dim">
                          {wallet.extensionId}
                        </span>
                      </div>

                      {(password || mnemonic) && (
                        <div className="mt-2 space-y-1.5 rounded-md border border-iris-success/30 bg-iris-success/10 p-2.5">
                          {password && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] text-iris-text-dim">Password</span>
                              <code className="text-xs text-iris-text">{password}</code>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void copy(password, `pw-${wallet.extensionId}`)}
                              >
                                {copied === `pw-${wallet.extensionId}` ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Clipboard className="h-3 w-3" />
                                )}
                                Copy
                              </Button>
                            </div>
                          )}
                          {mnemonic && (
                            <div className="flex flex-wrap items-start gap-2">
                              <span className="text-[11px] text-iris-text-dim">Seed phrase</span>
                              <code className="max-w-full whitespace-pre-wrap break-words text-xs text-iris-text">
                                {mnemonic}
                              </code>
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void copy(mnemonic, `seed-${wallet.extensionId}`)}
                              >
                                {copied === `seed-${wallet.extensionId}` ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Clipboard className="h-3 w-3" />
                                )}
                                Copy
                              </Button>
                            </div>
                          )}
                        </div>
                      )}

                      {outcome?.error && (
                        <p className="mt-2 text-[11px] text-iris-text-dim">{outcome.error}</p>
                      )}
                      {outcome?.ok && outcome.attempts ? (
                        <p className="mt-1 text-[11px] text-iris-text-dim">
                          {outcome.attempts.toLocaleString()} attempts · {formatDuration(outcome.elapsedMs)}
                        </p>
                      ) : null}
                    </div>
                  );
                })
              )}
              {result?.warnings?.map((warning) => (
                <p key={warning} className="text-[11px] text-iris-warning">
                  {warning}
                </p>
              ))}
              {error && <p className="text-xs text-iris-danger">{error}</p>}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-iris-border bg-iris-bg-raised p-4">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-iris-text">Ledger Live / Trezor Suite replacer</h2>
            <p className="mt-0.5 text-xs text-iris-text-dim">
              Choose a replacement zip, stop the real desktop process, extract the zip, and launch the replacement executable.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {replacements.map((state) => (
              <div key={state.kind} className="rounded-lg border border-iris-border bg-iris-bg-inset/40 p-3">
                <div className="flex items-center gap-2">
                  <FileArchive className="h-4 w-4 text-iris-accent" />
                  <span className="text-sm font-medium text-iris-text">{state.label}</span>
                </div>
                <p className="mt-1 break-all text-[11px] text-iris-text-dim">
                  {state.zipPath || "No replacement zip selected yet."}
                </p>
                {state.executablePath && (
                  <p className="mt-1 break-all text-[11px] text-iris-text-muted">
                    Last exe: {state.executablePath}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void pickZip(state.kind)}
                    disabled={replacing !== null}
                  >
                    Choose zip
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void runReplacement(state.kind)}
                    disabled={!state.zipPath || replacing !== null}
                  >
                    {replacing === state.kind ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    Replace &amp; launch
                  </Button>
                </div>
              </div>
            ))}
          </div>
          {replaceMessage && (
            <div className="mt-3 rounded-md border border-iris-success/40 bg-iris-success/10 px-3 py-2 text-xs text-iris-text">
              {replaceMessage.message}
              {replaceMessage.executablePath && (
                <div className="mt-1 break-all text-[11px] text-iris-text-dim">
                  {replaceMessage.executablePath}
                </div>
              )}
            </div>
          )}
          {replaceError && <p className="mt-2 text-xs text-iris-danger">{replaceError}</p>}
        </section>
      </div>
    </div>
  );
}
