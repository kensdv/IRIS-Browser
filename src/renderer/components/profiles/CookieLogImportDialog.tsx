import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle,
  FileArchive,
  FolderOpen,
  Loader2,
  Lock,
  XCircle
} from "lucide-react";
import { Badge, Button, Checkbox, Input, Modal, Spinner } from "../ui";
import type { CookieLogImportResult, CookieLogProgress } from "../../../shared/cookies";
import { SocialIcon, platformFromIcon } from "./SocialIcon";

interface CookieLogImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}

const PHASE_LABEL: Record<CookieLogProgress["phase"], string> = {
  scan: "Scanning logs",
  validate: "Testing cookies",
  import: "Creating profiles",
  done: "Finished"
};

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
}

function basename(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

export function CookieLogImportDialog({ isOpen, onClose, onImported }: CookieLogImportDialogProps) {
  const [source, setSource] = useState("");
  const [validate, setValidate] = useState(true);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<CookieLogProgress | null>(null);
  const [result, setResult] = useState<CookieLogImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lockedArchives, setLockedArchives] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  // The password is uncontrolled on purpose: it lives in the DOM field for the
  // length of the run and is wiped afterwards. It is never put in state, in the
  // profile note, in settings or in the result.
  const passwordRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    return window.iris.cookies.onLogImportProgress((event) => setProgress(event));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setResult(null);
      setError(null);
      setProgress(null);
      setRunning(false);
      setLockedArchives([]);
      setSource("");
      if (passwordRef.current) passwordRef.current.value = "";
    }
  }, [isOpen]);

  const percent = useMemo(() => {
    if (!progress) return 0;
    if (progress.phase === "scan") return 8;
    if (progress.phase === "validate") {
      const total = progress.toTest && progress.toTest > 0 ? progress.toTest : progress.candidates;
      const ratio = total > 0 ? progress.tested / total : 0;
      return 10 + Math.min(78, ratio * 78);
    }
    if (progress.phase === "import") {
      const ratio = progress.valid > 0 ? progress.imported / progress.valid : 0;
      return 88 + Math.min(12, ratio * 12);
    }
    return 100;
  }, [progress]);

  const eta = useMemo(() => {
    if (!running || !progress?.elapsedMs || percent < 3 || percent >= 100) return null;
    const total = progress.elapsedMs / (percent / 100);
    return formatDuration(Math.max(0, total - progress.elapsedMs));
  }, [running, progress, percent]);

  const inspect = async (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed) {
      setLockedArchives([]);
      return;
    }
    setChecking(true);
    try {
      const info = await window.iris.cookies.inspectLogSource([trimmed]);
      const locked = info.sources.flatMap((item) => item.lockedArchives);
      setLockedArchives(locked);
      if (locked.length > 0) {
        setError("This archive is locked. Enter its password to unlock and import.");
      } else if (info.sources.some((item) => item.kind === "missing")) {
        setError("That path does not exist.");
      } else {
        setError(null);
      }
    } catch (inspectError) {
      setLockedArchives([]);
      setError((inspectError as Error).message);
    } finally {
      setChecking(false);
    }
  };

  const pick = async (kind: "folder" | "zip") => {
    try {
      const selected = await window.iris.cookies.pickLogSource(kind);
      if (!selected) return;
      setSource(selected);
      setResult(null);
      await inspect(selected);
    } catch (pickError) {
      setError((pickError as Error).message);
    }
  };

  const start = async () => {
    const trimmed = source.trim();
    if (!trimmed) {
      setError("Choose the folder or zip that contains the cookie logs.");
      return;
    }
    setRunning(true);
    setResult(null);
    setError(null);
    setProgress({ phase: "scan", scanned: 0, candidates: 0, tested: 0, valid: 0, imported: 0, skipped: 0 });
    const password = passwordRef.current?.value.trim() || undefined;
    try {
      const imported = await window.iris.cookies.importFromLogs({
        sources: [trimmed],
        validate,
        requireVerified: verifiedOnly,
        concurrency: 16,
        password
      });
      setResult(imported);
      if (imported.needsPassword && imported.needsPassword.length > 0) {
        setLockedArchives(imported.needsPassword);
        setError(
          password
            ? "The password did not open every archive. Check it and try again."
            : "One or more archives are password protected. Enter the password and import again."
        );
      }
      if (imported.imported > 0) onImported();
    } catch (runError) {
      setError((runError as Error).message);
    } finally {
      setRunning(false);
      // Drop the secret as soon as the run is over.
      if (passwordRef.current) passwordRef.current.value = "";
    }
  };

  const cancel = async () => {
    try {
      await window.iris.cookies.cancelLogImport();
    } catch {
      // The run will finish on its own.
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!running) onClose();
      }}
      title="Import Cookie from LOG files"
      description="Scan folders or zips, test every cookie set, and create one profile per working account."
      size="xl"
    >
      <div className="space-y-4">
        <div className="space-y-2">
          <label className="text-xs font-medium text-iris-text-dim" htmlFor="cookie-log-source">
            Cookie log folder or zip
          </label>
          <div className="flex gap-2">
            <Input
              id="cookie-log-source"
              value={source}
              onChange={(event) => setSource(event.target.value)}
              onBlur={(event) => void inspect(event.target.value)}
              placeholder="C:\Users\You\Downloads\Telegram Desktop\Cookies"
              className="flex-1"
              disabled={running}
            />
            <Button variant="secondary" size="sm" onClick={() => pick("folder")} disabled={running}>
              <FolderOpen className="h-3.5 w-3.5" />
              Folder
            </Button>
            <Button variant="secondary" size="sm" onClick={() => pick("zip")} disabled={running}>
              <FileArchive className="h-3.5 w-3.5" />
              Zip
            </Button>
          </div>
          <p className="text-[11px] leading-relaxed text-iris-text-dim">
            Netscape <code>.txt</code>, EditThisCookie <code>.json</code>, Playwright storage state, folders of
            them, and nested <code>.zip</code> / <code>.rar</code> archives are supported (RAR needs 7-Zip
            installed). Password-protected archives are unlocked in place, and duplicate accounts are merged.
          </p>
        </div>

        {lockedArchives.length > 0 && (
          <div className="space-y-2 rounded-lg border border-iris-warn/40 bg-iris-warn-soft px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-iris-warn">
              <Lock className="h-3.5 w-3.5" />
              Password protected
            </div>
            <p className="text-[11px] leading-relaxed text-iris-text-dim">
              {lockedArchives.slice(0, 3).map(basename).join(", ")}
              {lockedArchives.length > 3 ? ` +${lockedArchives.length - 3} more` : ""} needs a password. It is used
              only for this import and is never saved.
            </p>
            <Input
              ref={passwordRef}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="Archive password"
              disabled={running}
              aria-label="Archive password"
            />
          </div>
        )}

        <Checkbox
          checked={validate}
          onChange={(event) => setValidate(event.target.checked)}
          disabled={running}
          label="Test each cookie online and import only working sessions (recommended)"
        />

        <Checkbox
          checked={verifiedOnly}
          onChange={(event) => setVerifiedOnly(event.target.checked)}
          disabled={running || !validate}
          label="Verified only: skip sets the site did not confirm as logged in"
        />

        {(running || progress) && (
          <div className="space-y-2 rounded-lg border border-iris-border bg-iris-bg-inset px-3 py-2.5">
            <div className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-medium text-iris-text">
                {running ? <Spinner size="sm" /> : <CheckCircle className="h-4 w-4 text-iris-success" />}
                {progress ? PHASE_LABEL[progress.phase] : "Starting"}
                {eta && <span className="text-iris-text-dim">· ~{eta} left</span>}
              </div>
              <span className="text-iris-text-dim">{Math.round(percent)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-iris-bg-hover">
              <div
                className="h-full rounded-full bg-iris-accent transition-[width] duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="grid grid-cols-3 gap-x-3 gap-y-1 text-[11px] text-iris-text-dim">
              <span>Files: <b className="text-iris-text">{progress?.scanned ?? 0}</b></span>
              <span>Sets: <b className="text-iris-text">{progress?.candidates ?? 0}</b></span>
              <span>
                Tested: <b className="text-iris-text">{progress?.tested ?? 0}</b>
                {progress?.toTest ? <span className="text-iris-text-dim">/{progress.toTest}</span> : null}
              </span>
              <span>Valid: <b className="text-iris-success">{progress?.valid ?? 0}</b></span>
              <span>Imported: <b className="text-iris-text">{progress?.imported ?? 0}</b></span>
              <span>Skipped: <b className="text-iris-text">{progress?.skipped ?? 0}</b></span>
            </div>
            {progress?.current && (
              <p className="truncate text-[10px] text-iris-text-dim" title={progress.current}>
                {progress.current}
              </p>
            )}
            {progress?.message && <p className="text-[11px] text-iris-text-dim">{progress.message}</p>}
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-iris-danger/30 bg-iris-danger-soft px-3 py-2 text-xs text-iris-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={result.imported > 0 ? "success" : "warn"}>
                {result.imported} profile{result.imported === 1 ? "" : "s"} imported
              </Badge>
              <Badge variant="success">{result.verified ?? 0} verified</Badge>
              {result.valid - (result.verified ?? 0) > 0 && (
                <Badge variant="warn">{result.valid - (result.verified ?? 0)} unverified</Badge>
              )}
              <Badge variant="muted">{result.candidates} unique sets</Badge>
              <Badge variant="muted">{result.tested} tested</Badge>
              {result.skipped > 0 && <Badge variant="muted">{result.skipped} skipped</Badge>}
              {result.duplicates > 0 && <Badge variant="muted">{result.duplicates} duplicates</Badge>}
              {result.aborted && <Badge variant="warn">cancelled</Badge>}
            </div>
            {result.profiles.length > 0 ? (
              <div className="max-h-64 overflow-auto rounded-lg border border-iris-border">
                <table className="w-full text-left text-[11.5px]">
                  <thead className="sticky top-0 bg-iris-bg-subtle text-[10px] uppercase tracking-wide text-iris-text-dim">
                    <tr>
                      <th className="px-2.5 py-1.5 font-medium">Profile</th>
                      <th className="px-2.5 py-1.5 font-medium">Platform</th>
                      <th className="px-2.5 py-1.5 font-medium">Country</th>
                      <th className="px-2.5 py-1.5 font-medium">Description</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Cookies</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.profiles.map((profile) => {
                      const platform = platformFromIcon(profile.icon);
                      return (
                        <tr key={profile.id} className="border-t border-iris-border/70">
                          <td className="max-w-[200px] px-2.5 py-1.5 font-medium text-iris-text" title={profile.name}>
                            <span className="block truncate">{profile.name}</span>
                            <Badge variant={profile.verified ? "success" : "warn"}>
                              {profile.verified ? "verified" : "unverified"}
                            </Badge>
                          </td>
                          <td className="px-2.5 py-1.5 text-iris-text-dim">
                            <span className="inline-flex items-center gap-1.5">
                              {platform ? <SocialIcon platform={platform} className="h-3.5 w-3.5" /> : null}
                              {profile.platform}
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5 text-iris-text-dim">{profile.country || "—"}</td>
                          <td className="max-w-[260px] truncate px-2.5 py-1.5 text-iris-text-dim" title={profile.note}>
                            {profile.note || "—"}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">{profile.cookieCount}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-lg border border-iris-border bg-iris-bg-inset px-3 py-2 text-xs text-iris-text-dim">
                No working sessions were found. Turn off online testing to import the sets without checking them,
                or point the dialog at a newer log folder.
              </p>
            )}
            {result.errors.length > 0 && (
              <details className="text-[11px] text-iris-text-dim">
                <summary className="cursor-pointer">{result.errors.length} scan warnings</summary>
                <ul className="mt-1 max-h-32 list-disc overflow-auto pl-4">
                  {result.errors.map((item, index) => (
                    <li key={index} className="truncate" title={item}>{item}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          {running ? (
            <>
              <Button variant="ghost" size="sm" onClick={cancel}>
                <XCircle className="h-3.5 w-3.5" />
                Cancel
              </Button>
              <Button size="sm" disabled>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Importing…
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
              <Button size="sm" onClick={start} disabled={checking}>
                {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Scan &amp; import
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
