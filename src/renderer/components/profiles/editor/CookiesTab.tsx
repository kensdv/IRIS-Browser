import React, { useEffect, useMemo, useRef, useState } from "react";
import { Cookie as CookieIcon, Download, FileText, Loader2, Trash2, Upload, X } from "lucide-react";
import { Button, Select, Textarea } from "../../ui";
import { CookieManager } from "../../cookies/CookieManager";
import { cn } from "../../../lib/utils";
import type { Cookie, ImportResult, ParsedCookie } from "../../../../shared/ipc";
import type {
  BrowserDataCatalog,
  BrowserDataImportResult,
  StagedBrowserData
} from "../../../../shared/browserData";

interface CookiesTabProps {
  profileId?: string;
  /** Cookies picked while creating a profile, before it has an id. */
  stagedCookies?: ParsedCookie[];
  onStagedCookiesChange?: (cookies: ParsedCookie[]) => void;
  /** Harvest zip profile picked while creating a profile. */
  stagedBrowserData?: StagedBrowserData | null;
  onStagedBrowserDataChange?: (data: StagedBrowserData | null) => void;
}

type Policy = "skip" | "overwrite" | "keep_both";

function formatExpires(expires?: number, unit: "ms" | "s" = "ms") {
  if (!expires) return "Session";
  const date = new Date(unit === "s" ? expires * 1000 : expires);
  if (Number.isNaN(date.getTime())) return "Session";
  return date.toLocaleDateString();
}

export function CookiesTab({
  profileId,
  stagedCookies = [],
  onStagedCookiesChange,
  stagedBrowserData = null,
  onStagedBrowserDataChange
}: CookiesTabProps) {
  const [cookies, setCookies] = useState<Cookie[]>([]);
  const [loading, setLoading] = useState(false);
  const [importText, setImportText] = useState("");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [policy, setPolicy] = useState<Policy>("overwrite");
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [managerOpen, setManagerOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [catalog, setCatalog] = useState<BrowserDataCatalog | null>(null);
  const [selectedFolder, setSelectedFolder] = useState("");
  const [browserBusy, setBrowserBusy] = useState(false);
  const [browserMessage, setBrowserMessage] = useState<string | null>(null);
  const [browserError, setBrowserError] = useState<string | null>(null);

  const load = async () => {
    if (!profileId) {
      setCookies([]);
      return;
    }
    setLoading(true);
    try {
      setCookies(await window.iris.cookies.list(profileId));
    } catch {
      setCookies([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    setPreview(null);
    setImportText("");
    setMessage(null);
    setError(null);
  }, [profileId]);

  const total = useMemo(() => cookies.length, [cookies]);

  const parse = async (text: string) => {
    if (!text.trim()) return;
    setParsing(true);
    setError(null);
    setMessage(null);
    try {
      const result = await window.iris.cookies.parseImport(text);
      setPreview(result);
      if (result.cookies.length === 0) setError("No cookies were recognized in that input.");
    } catch (err) {
      setPreview(null);
      setError((err as Error).message || "Failed to parse cookies.");
    } finally {
      setParsing(false);
    }
  };

  const readFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      setImportText(text);
      parse(text);
    };
    reader.readAsText(file);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) readFile(file);
  };

  const handleImport = async () => {
    if (!preview) return;
    // No profile yet: stage the cookies in the panel. They are imported right
    // after the profile is created, before its first launch.
    if (!profileId) {
      const key = (cookie: ParsedCookie) => `${cookie.domain}|${cookie.path}|${cookie.name}`;
      const merged = new Map(stagedCookies.map((cookie) => [key(cookie), cookie]));
      for (const cookie of preview.cookies) merged.set(key(cookie), cookie);
      onStagedCookiesChange?.(Array.from(merged.values()));
      setMessage(`${preview.cookies.length} cookies ready. They are imported when you save the profile.`);
      setPreview(null);
      setImportText("");
      return;
    }
    setImporting(true);
    setError(null);
    try {
      const result = await window.iris.cookies.import(profileId, preview.cookies, policy);
      setMessage(`Imported ${result.added}, updated ${result.updated}, skipped ${result.skipped}.`);
      setPreview(null);
      setImportText("");
      await load();
    } catch (err) {
      setError((err as Error).message || "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  const handleClear = async () => {
    if (!profileId) return;
    if (!confirm("Clear all cookies for this profile?")) return;
    await window.iris.cookies.clear(profileId);
    await load();
  };

  const handleDelete = async (id: string) => {
    await window.iris.cookies.delete(id);
    await load();
  };

  const handleRemoveStaged = (index: number) => {
    onStagedCookiesChange?.(stagedCookies.filter((_, i) => i !== index));
  };

  const handleExport = async (format: "json" | "netscape") => {
    if (!profileId) return;
    const content =
      format === "json"
        ? await window.iris.cookies.exportJSON(profileId)
        : await window.iris.cookies.exportNetscape(profileId);
    const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = format === "json" ? "cookies.json" : "cookies.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const pickBrowserData = async () => {
    setBrowserBusy(true);
    setBrowserError(null);
    setBrowserMessage(null);
    try {
      const result = await window.iris.browserData.pick();
      if (!result) return;
      setCatalog(result);
      setSelectedFolder(result.profiles[0]?.folder || "");
      if (result.locked) {
        setBrowserError(
          "That harvest zip is password protected. Unlock it from Profiles → Import Browser Harvest (.zip)."
        );
      } else if (result.profiles.length === 0) {
        setBrowserError("That zip has no browser profiles IRIS can read.");
      }
    } catch (err) {
      setCatalog(null);
      setBrowserError((err as Error).message || "Could not read that zip.");
    } finally {
      setBrowserBusy(false);
    }
  };

  const selectedProfile = catalog?.profiles.find((item) => item.folder === selectedFolder);

  const applyBrowserData = async () => {
    if (!catalog || !selectedProfile) return;
    if (!profileId) {
      onStagedBrowserDataChange?.({
        zipPath: catalog.zipPath,
        folder: selectedProfile.folder,
        browser: selectedProfile.browser,
        profile: selectedProfile.profile,
        cookies: selectedProfile.cookies,
        history: selectedProfile.history,
        bookmarks: selectedProfile.bookmarks,
        extensions: selectedProfile.extensions
      });
      setBrowserMessage(
        `${selectedProfile.folder} ready. History, bookmarks, extensions and cookies are imported when you save the profile.`
      );
      setCatalog(null);
      setSelectedFolder("");
      return;
    }

    setBrowserBusy(true);
    setBrowserError(null);
    try {
      const result: BrowserDataImportResult = await window.iris.browserData.import({
        zipPath: catalog.zipPath,
        folder: selectedProfile.folder,
        profileId
      });
      setBrowserMessage(
        `Imported ${result.cookiesAdded} cookies, ${result.history} history rows, ` +
          `${result.bookmarks} bookmarks, ${result.extensionsImported} extensions, ` +
          `${result.filesCopied} files.`
      );
      setCatalog(null);
      setSelectedFolder("");
      await load();
    } catch (err) {
      setBrowserError((err as Error).message || "Browser data import failed.");
    } finally {
      setBrowserBusy(false);
    }
  };

  const creating = !profileId;
  const listCount = creating ? stagedCookies.length : cookies.length;

  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-lg border border-iris-border bg-iris-bg-inset/30 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">
            Import browser data
          </h3>
          <span className="text-[10px] text-iris-text-muted">
            History, bookmarks, cards, extensions, localStorage
          </span>
        </div>
        <p className="text-[11px] text-iris-text-dim">
          Pick the zip made by <span className="font-mono">IRIS-CookieHarvest.ps1</span>, then choose the
          browser/profile to copy. Cookies are imported as well, so the first launch is already logged in.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={pickBrowserData} disabled={browserBusy}>
            {browserBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Choose IRIS harvest zip
          </Button>
          {catalog && (
            <>
              <div className="w-56">
                <Select
                  value={selectedFolder}
                  onChange={(e) => setSelectedFolder(e.target.value)}
                  options={catalog.profiles.map((item) => ({
                    value: item.folder,
                    label: `${item.folder} · ${item.cookies} cookies`
                  }))}
                  aria-label="Browser profile in harvest"
                />
              </div>
              <Button
                size="sm"
                onClick={applyBrowserData}
                disabled={!selectedProfile || browserBusy}
              >
                {creating ? "Add browser data" : "Import into profile"}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setCatalog(null);
                  setSelectedFolder("");
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </>
          )}
        </div>

        {selectedProfile && (
          <div className="flex flex-wrap gap-2 text-[10px] text-iris-text-muted">
            <span>{selectedProfile.cookies} cookies</span>
            <span>· {selectedProfile.history} history</span>
            <span>· {selectedProfile.bookmarks} bookmarks</span>
            <span>· {selectedProfile.autofill} autofill</span>
            <span>· {selectedProfile.cards} cards</span>
            <span>· {selectedProfile.extensions} extensions</span>
            <span>· {selectedProfile.passwords} passwords</span>
            {!selectedProfile.hasData && <span className="text-iris-gold">· cookies only</span>}
          </div>
        )}

        {stagedBrowserData && creating && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-iris-border bg-iris-bg-raised px-2 py-1.5">
            <span className="text-[11px] text-iris-text">
              {stagedBrowserData.folder} ready: {stagedBrowserData.cookies} cookies,{" "}
              {stagedBrowserData.history} history, {stagedBrowserData.bookmarks} bookmarks,{" "}
              {stagedBrowserData.extensions} extensions
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                onStagedBrowserDataChange?.(null);
                setBrowserMessage(null);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </Button>
          </div>
        )}

        {browserError && <p className="text-xs text-iris-danger">{browserError}</p>}
        {browserMessage && <p className="text-xs text-iris-success">{browserMessage}</p>}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Import cookies</h3>
          <span className="text-[10px] text-iris-text-muted">JSON, Netscape or document.cookie</span>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            "rounded-lg border border-dashed p-3 transition-colors",
            dragging ? "border-iris-gold bg-iris-gold-soft" : "border-iris-border bg-iris-bg-inset/40"
          )}
        >
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Choose file
            </Button>
            <span className="text-[11px] text-iris-text-muted">or drag a cookie file here / paste below</span>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.txt,.cookies,text/plain,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) readFile(file);
                e.target.value = "";
              }}
            />
          </div>
          <Textarea
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setPreview(null);
            }}
            placeholder="Paste cookie JSON, Netscape rows, or document.cookie string"
            rows={4}
            className="font-mono text-[11px]"
          />
          <div className="mt-2 flex items-center gap-2">
            <Button size="sm" onClick={() => parse(importText)} disabled={!importText.trim() || parsing}>
              {parsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Parse
            </Button>
            {preview && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setPreview(null);
                  setImportText("");
                }}
              >
                <X className="h-3.5 w-3.5" />
                Reset
              </Button>
            )}
          </div>
        </div>

        {preview && (
          <div className="space-y-2 rounded-lg border border-iris-border bg-iris-bg-inset/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-iris-text">
                Found <span className="font-semibold">{preview.cookies.length}</span> cookies
                {preview.format ? ` · ${preview.format}` : ""}
                {preview.skipped > 0 ? ` · ${preview.skipped} skipped` : ""}
                {preview.conflicts > 0 ? ` · ${preview.conflicts} conflicts` : ""}
              </span>
              <div className="flex items-center gap-2">
                <div className="w-40">
                  <Select
                    value={policy}
                    onChange={(e) => setPolicy(e.target.value as Policy)}
                    options={[
                      { value: "overwrite", label: "Overwrite existing" },
                      { value: "skip", label: "Skip existing" },
                      { value: "keep_both", label: "Keep both" }
                    ]}
                    aria-label="Conflict policy"
                  />
                </div>
                <Button size="sm" onClick={handleImport} disabled={importing}>
                  {importing ? "Importing..." : creating ? `Add ${preview.cookies.length}` : `Import ${preview.cookies.length}`}
                </Button>
              </div>
            </div>
            <div className="iris-scroll max-h-40 overflow-auto rounded-md border border-iris-border">
              {preview.cookies.slice(0, 40).map((cookie, index) => (
                <div
                  key={`${cookie.domain}-${cookie.name}-${index}`}
                  className="flex items-center gap-2 border-b border-iris-border/60 px-2 py-1 text-[11px] last:border-b-0"
                >
                  <span className="w-40 truncate text-iris-text-dim">{cookie.domain}</span>
                  <span className="flex-1 truncate text-iris-text">{cookie.name}</span>
                  <span className="w-20 shrink-0 text-right text-iris-text-muted">
                    {cookie.expires ? formatExpires(cookie.expires) : "Session"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && <p className="text-xs text-iris-danger">{error}</p>}
        {message && <p className="text-xs text-iris-success">{message}</p>}
      </section>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">
            {creating ? "Cookies ready to import" : "Stored cookies"}{" "}
            <span className="text-iris-text-muted">({listCount})</span>
          </h3>
          {creating ? (
            <span className="text-[10px] text-iris-text-muted">Saved to the profile when you save it</span>
          ) : (
            <div className="flex items-center gap-1.5">
              <Button variant="secondary" size="sm" onClick={() => setManagerOpen(true)}>
                <CookieIcon className="h-3.5 w-3.5" />
                Cookie manager
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleExport("json")} disabled={total === 0}>
                <Download className="h-3.5 w-3.5" />
                JSON
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleExport("netscape")} disabled={total === 0}>
                <Download className="h-3.5 w-3.5" />
                Netscape
              </Button>
              <Button variant="ghost" size="sm" onClick={handleClear} disabled={total === 0}>
                <Trash2 className="h-3.5 w-3.5" />
                Clear all
              </Button>
            </div>
          )}
        </div>

        {creating ? (
          stagedCookies.length === 0 ? (
            <div className="rounded-lg border border-dashed border-iris-border px-4 py-8 text-center">
              <FileText className="mx-auto mb-2 h-8 w-8 text-iris-text-muted" />
              <p className="text-sm text-iris-text">No cookies added yet</p>
              <p className="mt-1 text-xs text-iris-text-dim">
                Add a JSON or Netscape file above and the new profile starts logged in.
              </p>
            </div>
          ) : (
            <div className="iris-scroll max-h-[calc(100vh-430px)] overflow-auto rounded-lg border border-iris-border">
              <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-iris-border bg-iris-bg-raised px-2 py-1.5 text-[10px] uppercase tracking-wide text-iris-text-muted">
                <span className="w-40 shrink-0">Domain</span>
                <span className="flex-1">Name</span>
                <span className="w-24 shrink-0 text-right">Expires</span>
                <span className="w-6 shrink-0" />
              </div>
              {stagedCookies.map((cookie, index) => (
                <div
                  key={`${cookie.domain}-${cookie.path}-${cookie.name}-${index}`}
                  className="flex items-center gap-2 border-b border-iris-border/60 px-2 py-1 text-[11px] last:border-b-0 hover:bg-iris-bg-hover/40"
                >
                  <span className="w-40 shrink-0 truncate text-iris-text-dim" title={cookie.domain}>
                    {cookie.domain}
                  </span>
                  <span className="flex-1 truncate text-iris-text" title={cookie.name}>
                    {cookie.name}
                    {cookie.secure ? <span className="ml-1 text-[9px] text-iris-success">S</span> : null}
                    {cookie.httpOnly ? <span className="ml-1 text-[9px] text-iris-gold">H</span> : null}
                  </span>
                  <span className="w-24 shrink-0 text-right text-iris-text-muted">{formatExpires(cookie.expires)}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveStaged(index)}
                    aria-label={`Remove cookie ${cookie.name}`}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-danger"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : loading ? (
          <div className="rounded-lg border border-iris-border px-4 py-8 text-center text-xs text-iris-text-dim">
            Loading cookies...
          </div>
        ) : total === 0 ? (
          <div className="rounded-lg border border-dashed border-iris-border px-4 py-8 text-center">
            <FileText className="mx-auto mb-2 h-8 w-8 text-iris-text-muted" />
            <p className="text-sm text-iris-text">No cookies yet</p>
            <p className="mt-1 text-xs text-iris-text-dim">Import cookies to preserve logged-in sessions.</p>
          </div>
        ) : (
          <div className="iris-scroll max-h-[calc(100vh-430px)] overflow-auto rounded-lg border border-iris-border">
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-iris-border bg-iris-bg-raised px-2 py-1.5 text-[10px] uppercase tracking-wide text-iris-text-muted">
              <span className="w-40 shrink-0">Domain</span>
              <span className="flex-1">Name</span>
              <span className="w-24 shrink-0 text-right">Expires</span>
              <span className="w-6 shrink-0" />
            </div>
            {cookies.map((cookie) => (
              <div
                key={cookie.id}
                className="flex items-center gap-2 border-b border-iris-border/60 px-2 py-1 text-[11px] last:border-b-0 hover:bg-iris-bg-hover/40"
              >
                <span className="w-40 shrink-0 truncate text-iris-text-dim" title={cookie.domain}>
                  {cookie.domain}
                </span>
                <span className="flex-1 truncate text-iris-text" title={cookie.name}>
                  {cookie.name}
                  {cookie.secure ? <span className="ml-1 text-[9px] text-iris-success">S</span> : null}
                  {cookie.http_only ? <span className="ml-1 text-[9px] text-iris-gold">H</span> : null}
                </span>
                <span className="w-24 shrink-0 text-right text-iris-text-muted">{formatExpires(cookie.expires)}</span>
                <button
                  type="button"
                  onClick={() => handleDelete(cookie.id)}
                  aria-label={`Delete cookie ${cookie.name}`}
                  className="grid h-6 w-6 shrink-0 place-items-center rounded text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-danger"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {profileId && (
        <CookieManager
          isOpen={managerOpen}
          onClose={() => setManagerOpen(false)}
          profileId={profileId}
          onChanged={load}
        />
      )}
    </div>
  );
}
