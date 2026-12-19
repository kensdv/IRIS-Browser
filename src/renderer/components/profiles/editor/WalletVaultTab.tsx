import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Clipboard, Loader2, Lock, Unlock, Wallet } from "lucide-react";
import { Button } from "../../ui";
import type {
  WalletCrackProgress,
  WalletCrackResult,
  WalletVaultDetails,
  WalletVaultEntry
} from "../../../../shared/ipc";

interface WalletVaultTabProps {
  profileId?: string;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function WalletVaultTab({ profileId }: WalletVaultTabProps) {
  const [wallets, setWallets] = useState<WalletVaultEntry[]>([]);
  const [selected, setSelected] = useState("");
  const [vault, setVault] = useState<WalletVaultDetails | null>(null);
  const [saved, setSaved] = useState<Record<string, any>>({});
  const [wordlist, setWordlist] = useState("");
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState<"extract" | "crack" | null>(null);
  const [progress, setProgress] = useState<WalletCrackProgress | null>(null);
  const [result, setResult] = useState<WalletCrackResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const requestId = useRef("");

  const selectedWallet = useMemo(
    () => wallets.find((wallet) => wallet.extensionId === selected),
    [wallets, selected]
  );

  const load = async () => {
    if (!profileId) return;
    try {
      const [list, passwords, instance] = await Promise.all([
        window.iris.wallets.list(profileId),
        window.iris.wallets.saved(profileId),
        window.iris.browser.getInstance(profileId)
      ]);
      setWallets(list);
      setSaved(passwords || {});
      setRunning(instance?.status === "running");
      setSelected((current) => current || list[0]?.extensionId || "");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    void load();
    if (!profileId) return;
    const timer = setInterval(async () => {
      try {
        const instance = await window.iris.browser.getInstance(profileId);
        setRunning(instance?.status === "running");
      } catch {
        // ignore transient IPC errors while the browser starts
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [profileId]);

  useEffect(() => {
    const off = window.iris.wallets.onProgress((event) => {
      if (event.requestId === requestId.current) setProgress(event);
    });
    return off;
  }, []);

  useEffect(() => {
    setVault(null);
    setResult(null);
    setError(null);
    setProgress(null);
  }, [selected]);

  const extract = async () => {
    if (!profileId || !selected) return;
    setBusy("extract");
    setError(null);
    try {
      const details = await window.iris.wallets.extract(profileId, selected);
      setVault(details);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const crack = async () => {
    if (!profileId || !selected) return;
    setBusy("crack");
    setError(null);
    setResult(null);
    setProgress(null);
    const id = `crack-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    requestId.current = id;
    try {
      const found = await window.iris.wallets.crack(profileId, selected, wordlist, id);
      setResult(found);
      if (found.found) {
        setSaved((current) => ({
          ...current,
          [selected]: { password: found.password, attempts: found.attempts }
        }));
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (requestId.current) await window.iris.wallets.cancel(requestId.current);
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard may be unavailable
    }
  };

  const loadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setWordlist((current) => (current ? `${current}\n${text}` : text));
    event.target.value = "";
  };

  if (!profileId) {
    return <p className="text-xs text-iris-text-dim">Save the profile first, then reopen it.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Wallet vaults</h3>
          <p className="text-[11px] text-iris-text-muted">
            Reads the encrypted vault the extension kept, then tries saved logins, common passwords and your list.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void load()}>
          Refresh
        </Button>
      </div>

      {!running && (
        <div className="rounded-lg border border-iris-border bg-iris-bg-inset/40 px-3 py-2 text-xs text-iris-text-dim">
          Profile is stopped. Vaults are read directly from Local Extension Settings; if a wallet has no vault yet, start the profile and open the wallet once.
        </div>
      )}

      {wallets.length === 0 ? (
        <div className="rounded-lg border border-dashed border-iris-border px-4 py-8 text-center">
          <Wallet className="mx-auto mb-2 h-8 w-8 text-iris-text-muted" />
          <p className="text-sm text-iris-text">No wallet extensions assigned</p>
          <p className="mt-1 text-xs text-iris-text-dim">Import a harvest with a wallet, or assign one on the Extensions tab.</p>
        </div>
      ) : (
        <div className="divide-y divide-iris-border overflow-hidden rounded-lg border border-iris-border">
          {wallets.map((wallet) => {
            const stored = saved[wallet.extensionId];
            const active = wallet.extensionId === selected;
            return (
              <button
                key={wallet.extensionId}
                type="button"
                onClick={() => setSelected(wallet.extensionId)}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left transition-colors ${
                  active ? "bg-iris-gold/10" : "hover:bg-iris-bg-hover/40"
                }`}
              >
                <Wallet className={`h-4 w-4 ${active ? "text-iris-gold" : "text-iris-text-muted"}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-iris-text">{wallet.name}</span>
                  <span className="block truncate text-[11px] text-iris-text-dim">
                    {wallet.format || (wallet.vaultPresent ? "vault storage present" : "no vault storage")}
                    {wallet.running ? " · running" : " · stopped"}
                  </span>
                </span>
                {stored?.password ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-iris-success/15 px-2 py-0.5 text-[11px] text-iris-success">
                    <Unlock className="h-3 w-3" /> found
                  </span>
                ) : (
                  <Lock className="h-3.5 w-3.5 text-iris-text-muted" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {selectedWallet && (
        <div className="space-y-2 rounded-lg border border-iris-border p-3">
          {saved[selectedWallet.extensionId]?.password && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-iris-success/40 bg-iris-success/10 px-2.5 py-2">
              <Unlock className="h-4 w-4 text-iris-success" />
              <span className="text-[11px] text-iris-text-dim">Saved password</span>
              <code className="text-sm text-iris-text">{saved[selectedWallet.extensionId].password}</code>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void copy(saved[selectedWallet.extensionId].password)}
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
              {saved[selectedWallet.extensionId].mnemonic && (
                <div className="w-full border-t border-iris-success/20 pt-2">
                  <span className="mr-2 text-[11px] text-iris-text-dim">Seed phrase</span>
                  <code className="whitespace-pre-wrap break-words text-xs text-iris-text">{saved[selectedWallet.extensionId].mnemonic}</code>
                </div>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => void extract()} disabled={busy !== null}>
              {busy === "extract" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Extract vault
            </Button>
            <Button size="sm" variant="secondary" onClick={() => void crack()} disabled={busy !== null}>
              {busy === "crack" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Crack password
            </Button>
            {busy === "crack" && (
              <Button size="sm" variant="secondary" onClick={() => void cancel()}>
                Stop
              </Button>
            )}
            {vault && (
              <>
                <span className="text-[11px] text-iris-text-dim">
                  {vault.format} · {vault.kdf || "PBKDF2"} · {vault.iterations.toLocaleString()} iterations · {vault.hash.toUpperCase()}
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void copy(vault.format === "metamask" ? `$metamask$${vault.salt}$${vault.iv}$${vault.data}` : vault.raw)}
                  title="Copy a hashcat 26600 hash for GPU cracking"
                >
                  <Clipboard className="h-3.5 w-3.5" />
                  {vault.format === "metamask" ? "Copy hash" : "Copy vault"}
                </Button>
              </>
            )}
          </div>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-iris-text-dim">
              Extra passwords (one per line)
            </span>
            <textarea
              value={wordlist}
              onChange={(event) => setWordlist(event.target.value)}
              rows={4}
              placeholder="Saved logins and common passwords are tried automatically. Add anything else here."
              className="w-full rounded-md border border-iris-border bg-iris-bg px-2 py-1.5 text-xs text-iris-text outline-none focus:border-iris-gold"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer text-[11px] text-iris-text-dim underline-offset-2 hover:underline">
              Load .txt wordlist
              <input type="file" accept=".txt,.lst,.csv,text/plain" className="hidden" onChange={(event) => void loadFile(event)} />
            </label>
            <span className="text-[11px] text-iris-text-dim">
              Saved logins from this profile: {wallets.length > 0 ? "included automatically" : "none"}
            </span>
          </div>

          {progress && busy === "crack" && (
            <div className="space-y-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-iris-border">
                <div
                  className="h-full rounded-full bg-iris-gold transition-all"
                  style={{ width: `${Math.min(100, Math.round((progress.attempts / Math.max(1, progress.total)) * 100))}%` }}
                />
              </div>
              <p className="text-[11px] text-iris-text-dim">
                {progress.attempts.toLocaleString()} / {progress.total.toLocaleString()} · {formatDuration(progress.elapsedMs)}
              </p>
            </div>
          )}

          {result?.found && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-iris-success/40 bg-iris-success/10 px-2.5 py-2">
              <Unlock className="h-4 w-4 text-iris-success" />
              <code className="text-sm text-iris-text">{result.password}</code>
              <Button size="sm" variant="secondary" onClick={() => void copy(result.password || "")}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Clipboard className="h-3.5 w-3.5" />}
                {copied ? "Copied" : "Copy"}
              </Button>
              <span className="text-[11px] text-iris-text-dim">
                found after {result.attempts.toLocaleString()} attempts in {formatDuration(result.elapsedMs)}
              </span>
              {result.mnemonic && (
                <div className="w-full border-t border-iris-success/20 pt-2">
                  <span className="mr-2 text-[11px] text-iris-text-dim">Seed phrase</span>
                  <code className="whitespace-pre-wrap break-words text-xs text-iris-text">{result.mnemonic}</code>
                </div>
              )}
            </div>
          )}

          {result && !result.found && !result.cancelled && (
            <p className="text-[11px] text-iris-text-dim">
              No match in {result.attempts.toLocaleString()} candidates. Add more passwords or a bigger wordlist.
            </p>
          )}

          {vault && (
            <details className="text-[11px] text-iris-text-dim">
              <summary className="cursor-pointer">Vault details</summary>
              <pre className="mt-1 max-h-32 overflow-auto rounded bg-iris-bg p-2 text-[10px] leading-relaxed">
{JSON.stringify(
  {
    wallet: vault.name,
    format: vault.format,
    iterations: vault.iterations,
    hash: vault.hash,
    salt: vault.salt,
    iv: vault.iv,
    ciphertextBytes: Math.round((vault.data.length * 3) / 4)
  },
  null,
  2
)}
              </pre>
            </details>
          )}

          {error && <p className="text-[11px] text-iris-danger">{error}</p>}
        </div>
      )}
    </div>
  );
}
