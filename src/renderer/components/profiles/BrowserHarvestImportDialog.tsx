import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle, FileArchive, FolderOpen, Loader2, Lock, XCircle } from "lucide-react";
import { Badge, Button, Input, Modal, Spinner } from "../ui";
import type {
  BrowserDataBulkImportResult,
  BrowserDataCatalog
} from "../../../shared/browserData";

interface BrowserHarvestImportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}

export function BrowserHarvestImportDialog({ isOpen, onClose, onImported }: BrowserHarvestImportDialogProps) {
  const [catalog, setCatalog] = useState<BrowserDataCatalog | null>(null);
  const [running, setRunning] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [result, setResult] = useState<BrowserDataBulkImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Uncontrolled so the password is not kept in React state. Wiped after use.
  const passwordRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCatalog(null);
      setResult(null);
      setError(null);
      setRunning(false);
      setUnlocking(false);
      if (passwordRef.current) passwordRef.current.value = "";
    }
  }, [isOpen]);

  const pick = async () => {
    setError(null);
    setResult(null);
    try {
      const picked = await window.iris.browserData.pick();
      if (!picked) return;
      setCatalog(picked);
      if (picked.locked) {
        setError("This harvest zip is password protected. Enter its password to unlock it.");
      } else if (picked.profiles.length === 0) {
        setError("That zip has no browser profiles IRIS can read.");
      }
    } catch (pickError) {
      setCatalog(null);
      setError((pickError as Error).message || "Could not read that zip.");
    }
  };

  const unlock = async () => {
    if (!catalog) return;
    const password = passwordRef.current?.value.trim();
    if (!password) {
      setError("Enter the archive password.");
      return;
    }
    setUnlocking(true);
    setError(null);
    try {
      const next = await window.iris.browserData.inspect(catalog.zipPath, password);
      setCatalog(next);
      if (next.locked) setError("That password did not open the archive.");
      else if (next.profiles.length === 0) setError("That zip has no browser profiles IRIS can read.");
    } catch (unlockError) {
      setError((unlockError as Error).message || "That password did not open the archive.");
    } finally {
      setUnlocking(false);
    }
  };

  const start = async () => {
    if (!catalog) return;
    setRunning(true);
    setResult(null);
    setError(null);
    const password = passwordRef.current?.value.trim() || undefined;
    try {
      const imported = await window.iris.browserData.importAll({ zipPath: catalog.zipPath, password });
      setResult(imported);
      if (imported.profiles.length > 0) onImported();
      if (imported.profiles.length === 0 && imported.warnings.length > 0) {
        setError(imported.warnings[0]);
      }
    } catch (runError) {
      setError((runError as Error).message || "Browser profile import failed.");
    } finally {
      setRunning(false);
      if (passwordRef.current) passwordRef.current.value = "";
    }
  };

  const totalCookies = catalog?.profiles.reduce((sum, profile) => sum + profile.cookies, 0) ?? 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!running) onClose();
      }}
      title="Import Browser Profiles from Harvest"
      description="Pick an IRIS harvest zip and create one profile per browser/profile inside it, grouped by browser."
      size="xl"
    >
      <div className="space-y-4">
        <div className="space-y-2 rounded-lg border border-iris-border bg-iris-bg-inset px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={pick} disabled={running}>
              <FileArchive className="h-3.5 w-3.5" />
              Choose harvest zip
            </Button>
            {catalog && (
              <span className="flex items-center gap-1.5 text-xs text-iris-text-dim">
                <FolderOpen className="h-3.5 w-3.5" />
                {catalog.zipName}
              </span>
            )}
          </div>
          <p className="text-[11px] leading-relaxed text-iris-text-dim">
            Unlike the per-profile picker in the Cookies tab, this creates every profile in the
            zip at once: cookies, history, bookmarks, autofill, cards, passwords, extensions and
            local storage are copied into each one.
          </p>
        </div>

        {catalog?.locked && (
          <div className="space-y-2 rounded-lg border border-iris-warn/40 bg-iris-warn-soft px-3 py-2.5">
            <div className="flex items-center gap-2 text-xs font-medium text-iris-warn">
              <Lock className="h-3.5 w-3.5" />
              Password protected
            </div>
            <p className="text-[11px] leading-relaxed text-iris-text-dim">
              The archive cannot be listed until it is unlocked. The password is used for this import only and is
              never saved.
            </p>
            <div className="flex gap-2">
              <Input
                ref={passwordRef}
                type="password"
                autoComplete="off"
                spellCheck={false}
                placeholder="Archive password"
                aria-label="Archive password"
                disabled={running || unlocking}
                className="flex-1"
              />
              <Button variant="secondary" size="sm" onClick={unlock} disabled={running || unlocking}>
                {unlocking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
                Unlock
              </Button>
            </div>
          </div>
        )}

        {catalog && catalog.profiles.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="muted">{catalog.profiles.length} browser profiles</Badge>
              <Badge variant="muted">{totalCookies} cookies</Badge>
              {catalog.hostname && <Badge variant="outline">{catalog.hostname}</Badge>}
              {catalog.collectedAt && (
                <span className="text-iris-text-dim">{new Date(catalog.collectedAt).toLocaleString()}</span>
              )}
            </div>
            <div className="max-h-64 overflow-auto rounded-lg border border-iris-border">
              <table className="w-full text-left text-[11.5px]">
                <thead className="sticky top-0 bg-iris-bg-subtle text-[10px] uppercase tracking-wide text-iris-text-dim">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">Browser</th>
                    <th className="px-2.5 py-1.5 font-medium">Profile</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Cookies</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">History</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Bookmarks</th>
                    <th className="px-2.5 py-1.5 text-right font-medium">Extensions</th>
                    <th className="px-2.5 py-1.5 text-center font-medium">Data</th>
                  </tr>
                </thead>
                <tbody>
                  {catalog.profiles.map((profile) => (
                    <tr key={profile.folder} className="border-t border-iris-border/70">
                      <td className="px-2.5 py-1.5 font-medium text-iris-text">{profile.browser}</td>
                      <td className="px-2.5 py-1.5 text-iris-text-dim">{profile.profile}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">{profile.cookies}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">{profile.history}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">{profile.bookmarks}</td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">{profile.extensions}</td>
                      <td className="px-2.5 py-1.5 text-center">
                        {profile.hasData ? (
                          <CheckCircle className="mx-auto h-3.5 w-3.5 text-iris-success" />
                        ) : (
                          <span className="text-iris-text-dim">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {running && (
          <div className="flex items-center gap-2 rounded-lg border border-iris-border bg-iris-bg-inset px-3 py-2 text-xs text-iris-text-dim">
            <Spinner size="sm" />
            Creating profiles and copying browser data… this can take a moment for large harvests.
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
              <Badge variant={result.profiles.length > 0 ? "success" : "warn"}>
                {result.profiles.length} profile{result.profiles.length === 1 ? "" : "s"} created
              </Badge>
              <Badge variant="muted">{result.groupName}</Badge>
            </div>
            {result.profiles.length > 0 && (
              <div className="max-h-56 overflow-auto rounded-lg border border-iris-border">
                <table className="w-full text-left text-[11.5px]">
                  <thead className="sticky top-0 bg-iris-bg-subtle text-[10px] uppercase tracking-wide text-iris-text-dim">
                    <tr>
                      <th className="px-2.5 py-1.5 font-medium">Profile</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Cookies</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">History</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Extensions</th>
                      <th className="px-2.5 py-1.5 font-medium">Wallets</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Files</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.profiles.map((profile) => (
                      <tr key={profile.profileId} className="border-t border-iris-border/70">
                        <td className="max-w-[260px] truncate px-2.5 py-1.5 font-medium text-iris-text" title={profile.name}>
                          {profile.name}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">
                          {profile.imported.cookiesAdded}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">
                          {profile.imported.history}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">
                          {profile.imported.extensionsImported}
                        </td>
                        <td className="max-w-[180px] truncate px-2.5 py-1.5 text-iris-text-dim" title={(profile.imported.wallets || []).join(", ")}>
                          {(profile.imported.wallets || []).length > 0
                            ? profile.imported.wallets.join(", ")
                            : "—"}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-iris-text-dim">
                          {profile.imported.filesCopied}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {result.warnings.length > 0 && (
              <details className="text-[11px] text-iris-text-dim">
                <summary className="cursor-pointer">{result.warnings.length} import warnings</summary>
                <ul className="mt-1 max-h-32 list-disc overflow-auto pl-4">
                  {result.warnings.map((warning, index) => (
                    <li key={index} className="truncate" title={warning}>{warning}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          {running ? (
            <>
              <Button variant="ghost" size="sm" disabled>
                <XCircle className="h-3.5 w-3.5" />
                Working…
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
              <Button
                size="sm"
                onClick={start}
                disabled={!catalog || catalog.locked || catalog.profiles.length === 0}
              >
                Import all {catalog && !catalog.locked ? catalog.profiles.length : ""} profiles
              </Button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
