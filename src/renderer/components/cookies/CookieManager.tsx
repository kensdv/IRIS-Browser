import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Cookie as CookieIcon,
  Download,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { Badge, Button, IconButton, Input, Select, Table, Textarea } from "../ui";
import type { Cookie, ImportResult, ParsedCookie } from "../../../shared/ipc";

export interface CookieManagerProps {
  isOpen: boolean;
  onClose: () => void;
  profileId: string;
  profileName?: string;
  isRunning?: boolean;
  onChanged?: () => void;
}

type ExportFormat = "json" | "netscape" | "playwright";
type ConflictPolicy = "overwrite" | "skip" | "keep_both";

function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function toParsedCookie(cookie: Cookie): ParsedCookie {
  return {
    domain: cookie.domain,
    name: cookie.name,
    value: cookie.value ?? "",
    path: cookie.path,
    expires: cookie.expires,
    httpOnly: cookie.http_only === 1,
    secure: cookie.secure === 1,
    sameSite: cookie.same_site
  };
}

function formatExpiry(expires?: number): string {
  if (!expires) return "Session";
  try {
    return new Date(expires).toLocaleString();
  } catch {
    return "Invalid";
  }
}

export function CookieManager({
  isOpen,
  onClose,
  profileId,
  profileName,
  isRunning,
  onChanged
}: CookieManagerProps) {
  const [cookies, setCookies] = useState<Cookie[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [running, setRunning] = useState(!!isRunning);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [importText, setImportText] = useState("");
  const [importPolicy, setImportPolicy] = useState<ConflictPolicy>("overwrite");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await window.iris.cookies.list(profileId);
      setCookies(list);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setNotice(null);
    setQuery("");
    void load();
  }, [isOpen, load]);

  useEffect(() => {
    if (!isOpen) return;
    setRunning(!!isRunning);
    let cancelled = false;
    window.iris.browser
      .getInstance(profileId)
      .then((instance) => {
        if (!cancelled) setRunning(instance?.status === "running");
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, profileId, isRunning]);

  useEffect(() => {
    if (!importText.trim()) {
      setPreview(null);
      setParseError(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const result = await window.iris.cookies.parseImport(importText);
        if (!cancelled) {
          setPreview(result);
          setParseError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setPreview(null);
          setParseError((err as Error).message || "Unable to detect cookie format");
        }
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [importText]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return cookies;
    return cookies.filter((cookie) =>
      [cookie.domain, cookie.name, cookie.value ?? ""].some((field) =>
        field.toLowerCase().includes(needle)
      )
    );
  }, [cookies, query]);

  const safeName = (profileName || profileId).replace(/[^a-z0-9_-]/gi, "_");

  const handleDelete = async (id: string) => {
    setBusy(`delete:${id}`);
    try {
      await window.iris.cookies.delete(id);
      setCookies((current) => current.filter((cookie) => cookie.id !== id));
      onChanged?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleClearAll = async () => {
    if (!confirm("Clear all cookies for this profile? This cannot be undone.")) return;
    setBusy("clear");
    try {
      await window.iris.cookies.clear(profileId);
      setCookies([]);
      setNotice("All cookies cleared");
      onChanged?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async () => {
    if (!preview || preview.cookies.length === 0) return;
    setBusy("import");
    try {
      const result = await window.iris.cookies.import(profileId, preview.cookies, importPolicy);
      setImportText("");
      setPreview(null);
      await load();
      setNotice(
        `Imported ${result.added} added, ${result.updated} updated, ${result.skipped} skipped`
      );
      onChanged?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleExport = async (format: ExportFormat, fromRunning = false) => {
    setBusy(fromRunning ? `pull:${format}` : `export:${format}`);
    try {
      if (fromRunning) {
        await window.iris.cookies.exportRunning(profileId);
        await load();
      }
      const text =
        format === "json"
          ? await window.iris.cookies.exportJSON(profileId)
          : format === "netscape"
            ? await window.iris.cookies.exportNetscape(profileId)
            : await window.iris.cookies.exportPlaywright(profileId);
      const extension = format === "json" ? "json" : format === "netscape" ? "txt" : "js";
      downloadText(
        `${safeName}-cookies.${extension}`,
        text,
        format === "json" ? "application/json" : "text/plain"
      );
      if (fromRunning) {
        setNotice("Exported cookies from the running browser");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleImportRunning = async () => {
    setBusy("pull");
    try {
      const pulled = await window.iris.cookies.exportRunning(profileId);
      await load();
      setNotice(`Pulled ${pulled.length} cookies from the running browser`);
      onChanged?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handlePushRunning = async () => {
    setBusy("push");
    try {
      const result = await window.iris.cookies.importRunning(
        profileId,
        cookies.map(toParsedCookie)
      );
      setNotice(`Pushed ${result.imported} cookies into the running browser`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const readFile = async (file: File) => {
    try {
      const text = await file.text();
      setImportText(text);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Cookie manager"
    >
      <div
        className="flex h-full w-full max-w-[980px] flex-col border-l border-iris-border bg-iris-bg-base shadow-pop"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-iris-border px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-lg border border-iris-border bg-iris-bg-raised text-iris-gold">
              <CookieIcon className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-iris-text">Cookie manager</h2>
              <p className="mt-0.5 text-xs text-iris-text-dim">
                {profileName ? `${profileName} · ` : ""}
                {cookies.length} stored cookies
                {running ? " · browser running" : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <IconButton label="Refresh cookies" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            </IconButton>
            <IconButton label="Close" size="sm" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-iris-border px-5 py-3">
          <div className="relative min-w-[180px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search domain, name or value"
              className="pl-8"
            />
          </div>
          <Button variant="secondary" size="sm" onClick={() => void handleExport("json")} disabled={!!busy || cookies.length === 0}>
            <Download className="h-3.5 w-3.5" />
            JSON
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleExport("netscape")} disabled={!!busy || cookies.length === 0}>
            Netscape
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void handleExport("playwright")} disabled={!!busy || cookies.length === 0}>
            Playwright
          </Button>
          <Button variant="ghost" size="sm" onClick={handleClearAll} disabled={!!busy || cookies.length === 0}>
            <Trash2 className="h-3.5 w-3.5" />
            Clear all
          </Button>
        </div>

        {running && (
          <div className="flex flex-wrap items-center gap-2 border-b border-iris-border bg-iris-bg-raised px-5 py-2">
            <Badge variant="success">Browser running</Badge>
            <Button variant="secondary" size="sm" onClick={handleImportRunning} disabled={!!busy}>
              <Upload className="h-3.5 w-3.5" />
              Import from running browser
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleExport("json", true)} disabled={!!busy}>
              <Download className="h-3.5 w-3.5" />
              Export from running browser
            </Button>
            <Button variant="ghost" size="sm" onClick={handlePushRunning} disabled={!!busy || cookies.length === 0}>
              Push stored cookies to browser
            </Button>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-iris-text-dim" />}
          </div>
        )}

        {(error || notice) && (
          <div className="flex items-start gap-2 border-b border-iris-border px-5 py-2 text-xs">
            {error ? (
              <>
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-iris-danger" />
                <span className="flex-1 text-iris-danger">{error}</span>
                <button type="button" onClick={() => setError(null)} className="text-iris-text-muted hover:text-iris-text">
                  Dismiss
                </button>
              </>
            ) : (
              <>
                <span className="flex-1 text-iris-text-dim">{notice}</span>
                <button type="button" onClick={() => setNotice(null)} className="text-iris-text-muted hover:text-iris-text">
                  Dismiss
                </button>
              </>
            )}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
          {filtered.length === 0 ? (
            <div className="flex h-full min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-iris-border bg-iris-bg-raised/50 text-center">
              <CookieIcon className="mb-2 h-7 w-7 text-iris-gold" />
              <p className="text-sm font-medium text-iris-text">
                {cookies.length === 0 ? "No cookies stored" : "No cookies match your search"}
              </p>
              <p className="mt-1 max-w-sm text-xs text-iris-text-dim">
                Import a cookie file below, or pull the current cookies from the running browser.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-lg border border-iris-border bg-iris-bg-raised">
              <Table
                columns={[
                  { key: "domain", label: "Domain" },
                  { key: "name", label: "Name" },
                  { key: "value", label: "Value" },
                  { key: "expires", label: "Expires" },
                  { key: "httpOnly", label: "HTTP" },
                  { key: "secure", label: "Secure" },
                  { key: "sameSite", label: "SameSite" },
                  { key: "actions", label: "" }
                ]}
                data={filtered.map((cookie) => ({
                  domain: (
                    <span className="block max-w-[190px] truncate font-mono text-xs text-iris-text-dim" title={cookie.domain}>
                      {cookie.domain}
                    </span>
                  ),
                  name: (
                    <span className="block max-w-[150px] truncate text-[13px] font-medium text-iris-text" title={cookie.name}>
                      {cookie.name}
                    </span>
                  ),
                  value: (
                    <span className="block max-w-[220px] truncate font-mono text-xs text-iris-text-dim" title={cookie.value}>
                      {cookie.value || "—"}
                    </span>
                  ),
                  expires: (
                    <span className="whitespace-nowrap text-xs text-iris-text-dim">
                      {formatExpiry(cookie.expires)}
                    </span>
                  ),
                  httpOnly: cookie.http_only === 1 ? <Badge variant="gold">Yes</Badge> : <span className="text-xs text-iris-text-muted">No</span>,
                  secure: cookie.secure === 1 ? <Badge variant="success">Yes</Badge> : <span className="text-xs text-iris-text-muted">No</span>,
                  sameSite: <Badge variant="outline">{cookie.same_site}</Badge>,
                  actions: (
                    <IconButton
                      label="Delete cookie"
                      size="sm"
                      variant="danger"
                      onClick={() => void handleDelete(cookie.id)}
                      disabled={busy === `delete:${cookie.id}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  )
                }))}
              />
            </div>
          )}

          <div className="mt-4 rounded-lg border border-iris-border bg-iris-bg-raised p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium text-iris-text">Import cookies</h3>
                <p className="text-[11px] text-iris-text-dim">
                  Drop a JSON or Netscape cookie file, or paste it below.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Select
                  value={importPolicy}
                  onChange={(event) => setImportPolicy(event.target.value as ConflictPolicy)}
                  options={[
                    { value: "overwrite", label: "Overwrite conflicts" },
                    { value: "skip", label: "Skip conflicts" },
                    { value: "keep_both", label: "Keep both" }
                  ]}
                  className="h-8 w-[170px] text-xs"
                />
                <Button
                  size="sm"
                  onClick={handleImport}
                  disabled={!preview || preview.cookies.length === 0 || !!busy}
                >
                  {busy === "import" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  Import
                </Button>
              </div>
            </div>

            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                const file = event.dataTransfer.files?.[0];
                if (file) void readFile(file);
              }}
              className={
                dragOver
                  ? "rounded-md border border-dashed border-iris-accent bg-iris-bg-hover p-2"
                  : "rounded-md border border-dashed border-iris-border p-2"
              }
            >
              <Textarea
                value={importText}
                onChange={(event) => setImportText(event.target.value)}
                placeholder='[{"domain":".example.com","name":"session","value":"abc"}] or Netscape format'
                rows={5}
                className="font-mono text-xs"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-iris-text-dim">
                  {preview
                    ? `Detected ${preview.cookies.length} cookies (${preview.format}) · ${preview.conflicts} conflicts`
                    : parseError
                      ? parseError
                      : "Drag a file here, or paste its contents."}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,.txt,.cookies,text/plain,application/json"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void readFile(file);
                      event.target.value = "";
                    }}
                  />
                  <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()}>
                    Choose file
                  </Button>
                  {importText && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setImportText("");
                        setPreview(null);
                        setParseError(null);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default CookieManager;
