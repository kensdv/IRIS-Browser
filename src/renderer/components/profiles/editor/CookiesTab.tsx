import React, { useEffect, useMemo, useRef, useState } from "react";
import { Cookie as CookieIcon, Download, FileText, Loader2, Trash2, Upload, X } from "lucide-react";
import { Button, Select, Textarea } from "../../ui";
import { CookieManager } from "../../cookies/CookieManager";
import { cn } from "../../../lib/utils";
import type { Cookie, ImportResult } from "../../../../shared/ipc";

interface CookiesTabProps {
  profileId?: string;
}

type Policy = "skip" | "overwrite" | "keep_both";

function formatExpires(expires?: number, unit: "ms" | "s" = "ms") {
  if (!expires) return "Session";
  const date = new Date(unit === "s" ? expires * 1000 : expires);
  if (Number.isNaN(date.getTime())) return "Session";
  return date.toLocaleDateString();
}

export function CookiesTab({ profileId }: CookiesTabProps) {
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
    if (!profileId || !preview) return;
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

  if (!profileId) {
    return (
      <div className="rounded-lg border border-dashed border-iris-border px-4 py-12 text-center">
        <FileText className="mx-auto mb-2 h-9 w-9 text-iris-text-muted" />
        <p className="text-sm text-iris-text">Save the profile first</p>
        <p className="mt-1 text-xs text-iris-text-dim">Cookies can be imported once the profile exists.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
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
                  {importing ? "Importing..." : `Import ${preview.cookies.length}`}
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
                    {cookie.expires ? formatExpires(cookie.expires, "s") : "Session"}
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
            Stored cookies <span className="text-iris-text-muted">({total})</span>
          </h3>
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
        </div>

        {loading ? (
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

      <CookieManager
        isOpen={managerOpen}
        onClose={() => setManagerOpen(false)}
        profileId={profileId}
        onChanged={load}
      />
    </div>
  );
}
