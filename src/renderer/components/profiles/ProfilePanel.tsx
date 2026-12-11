import React, { useState, useEffect } from "react";
import { X, Save, Eye, EyeOff, AlertCircle, CheckCircle, Upload, Download, Trash2, Search, FileText } from "lucide-react";
import { Input, Select, Button, Textarea, Table, Badge } from "../ui";
import { cn } from "../../lib/utils";
import type { Profile, Folder, Tag, Proxy, Fingerprint, FingerprintPreset, FingerprintMode, ConsistencyIssue, ParsedCookie, ImportResult, Cookie } from "../../../shared/ipc";

interface ProfilePanelProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: Profile;
  folders: Folder[];
  tags: Tag[];
  proxies: Proxy[];
  onSave: (data: {
    name: string;
    note?: string;
    folder_id?: string;
    tag_ids: string[];
    proxy_id?: string;
    start_url?: string;
    fingerprint_mode: FingerprintMode;
    fingerprint_preset_id?: string;
    fingerprint_json?: string;
  }) => void;
  consistencyIssues?: ConsistencyIssue[];
}

export function ProfilePanel({
  isOpen,
  onClose,
  profile,
  folders,
  tags,
  proxies,
  onSave,
  consistencyIssues = []
}: ProfilePanelProps) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [folderId, setFolderId] = useState<string>("");
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(new Set());
  const [proxyId, setProxyId] = useState<string>("");
  const [startUrl, setStartUrl] = useState("");
  const [proxyCheckResult, setProxyCheckResult] = useState<"working" | "not_working" | "unknown" | null>(null);
  const [checkingProxy, setCheckingProxy] = useState(false);
  
  const [activeTab, setActiveTab] = useState<"basic" | "fingerprint" | "cookies">("basic");
  const [fingerprintMode, setFingerprintMode] = useState<FingerprintMode>("preset");
  const [fingerprintPresetId, setFingerprintPresetId] = useState<string>("");
  const [presets, setPresets] = useState<FingerprintPreset[]>([]);
  const [manualFingerprint, setManualFingerprint] = useState<Fingerprint | null>(null);
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [jsonPreview, setJsonPreview] = useState("");

  const [cookies, setCookies] = useState<Cookie[]>([]);
  const [cookieSearch, setCookieSearch] = useState("");
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importPreview, setImportPreview] = useState<ImportResult | null>(null);
  const [importConflictPolicy, setImportConflictPolicy] = useState<"skip" | "overwrite" | "keep_both">("overwrite");
  const [selectedCookieIds, setSelectedCookieIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setNote(profile.note || "");
      setFolderId(profile.folder_id || "");
      setProxyId(profile.proxy_id || "");
      setStartUrl(profile.start_url || "");
      setFingerprintMode((profile.fingerprint_mode as FingerprintMode) || "preset");
      setFingerprintPresetId(profile.fingerprint_preset_id || "");
      loadCookies();
    } else {
      setName("");
      setNote("");
      setFolderId("");
      setSelectedTagIds(new Set());
      setProxyId("");
      setStartUrl("");
      setFingerprintMode("preset");
      setFingerprintPresetId("");
      setManualFingerprint(null);
      setCookies([]);
    }
  }, [profile, isOpen]);

  useEffect(() => {
    window.iris.fingerprint.getPresets().then(setPresets);
  }, []);

  const loadCookies = async () => {
    if (profile) {
      setCookies(await window.iris.cookies.list(profile.id));
    }
  };

  useEffect(() => {
    const updatePreview = async () => {
      if (fingerprintMode === "manual" && manualFingerprint) {
        setJsonPreview(JSON.stringify(manualFingerprint, null, 2));
      } else if (fingerprintMode === "preset" && fingerprintPresetId) {
        const generated = await window.iris.fingerprint.generate("preset", fingerprintPresetId);
        setJsonPreview(JSON.stringify(generated, null, 2));
      } else if (fingerprintMode === "random") {
        const generated = await window.iris.fingerprint.generate("random");
        setJsonPreview(JSON.stringify(generated, null, 2));
      } else {
        setJsonPreview("");
      }
    };
    updatePreview();
  }, [fingerprintMode, fingerprintPresetId, manualFingerprint]);

  const handleSave = () => {
    onSave({
      name,
      note: note || undefined,
      folder_id: folderId || undefined,
      tag_ids: Array.from(selectedTagIds),
      proxy_id: proxyId || undefined,
      start_url: startUrl || undefined,
      fingerprint_mode,
      fingerprint_preset_id: fingerprintMode === "preset" ? fingerprintPresetId : undefined,
      fingerprint_json: fingerprintMode === "manual" ? JSON.stringify(manualFingerprint) : undefined
    });
  };

  const toggleTag = (tagId: string) => {
    setSelectedTagIds((prev) => {
      const next = new Set(prev);
      if (next.has(tagId)) {
        next.delete(tagId);
      } else {
        next.add(tagId);
      }
      return next;
    });
  };

  const handleTestProxy = async () => {
    if (!proxyId) return;
    setCheckingProxy(true);
    try {
      const result = await window.iris.proxies.check(proxyId);
      setProxyCheckResult(result.success ? "working" : "not_working");
    } catch (error) {
      setProxyCheckResult("not_working");
    } finally {
      setCheckingProxy(false);
    }
  };

  const handleParseImport = async () => {
    try {
      const result = await window.iris.cookies.parseImport(importText);
      setImportPreview(result);
    } catch (error) {
      alert(`Failed to parse cookies: ${(error as Error).message}`);
    }
  };

  const handleImportCookies = async () => {
    if (!profile || !importPreview) return;
    const result = await window.iris.cookies.import(profile.id, importPreview.cookies, importConflictPolicy);
    setImportModalOpen(false);
    setImportText("");
    setImportPreview(null);
    loadCookies();
    alert(`Imported ${result.added} cookies, skipped ${result.skipped}, updated ${result.updated}`);
  };

  const handleDeleteCookie = async (id: string) => {
    await window.iris.cookies.delete(id);
    loadCookies();
  };

  const handleExportCookies = async (format: "netscape" | "json" | "playwright") => {
    if (!profile) return;
    let content = "";
    let filename = "";
    
    if (format === "netscape") {
      content = await window.iris.cookies.exportNetscape(profile.id);
      filename = "cookies.txt";
    } else if (format === "json") {
      content = await window.iris.cookies.exportJSON(profile.id);
      filename = "cookies.json";
    } else {
      content = await window.iris.cookies.exportPlaywright(profile.id);
      filename = "storage-state.json";
    }

    const blob = new Blob([content], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCookieSearch = async () => {
    if (!profile) return;
    if (cookieSearch) {
      setCookies(await window.iris.cookies.search(profile.id, cookieSearch));
    } else {
      setCookies(await window.iris.cookies.list(profile.id));
    }
  };

  const maskValue = (value: string) => {
    if (!value) return "";
    if (value.length <= 4) return "****";
    return value.substring(0, 2) + "..." + value.substring(value.length - 2);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative ml-auto w-full max-w-3xl h-full bg-iris-bg-raised border-l border-iris-border flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-iris-border">
          <h2 className="text-base font-medium text-iris-text">
            {profile ? "Edit Profile" : "New Profile"}
          </h2>
          <button
            onClick={onClose}
            className="p-1 text-iris-text-dim hover:text-iris-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {consistencyIssues.length > 0 && (
          <div className="px-4 py-2 bg-iris-danger/20 border-b border-iris-danger">
            <div className="flex items-center gap-2 text-iris-danger">
              <AlertCircle className="w-4 h-4" />
              <span className="text-sm font-medium">Validation Errors</span>
            </div>
            <div className="mt-1 text-xs text-iris-text-dim">
              {consistencyIssues.map((issue, i) => (
                <div key={i}>• {issue.message}</div>
              ))}
            </div>
          </div>
        )}

        <div className="flex border-b border-iris-border">
          <button
            onClick={() => setActiveTab("basic")}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === "basic"
                ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
                : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
            }`}
          >
            Basic
          </button>
          <button
            onClick={() => setActiveTab("fingerprint")}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === "fingerprint"
                ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
                : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
            }`}
          >
            Fingerprint
          </button>
          <button
            onClick={() => setActiveTab("cookies")}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === "cookies"
                ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
                : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
            }`}
          >
            Cookies
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {activeTab === "basic" ? (
            <div className="p-4 space-y-4">
              <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Profile name" />
              <Textarea label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" rows={3} />
              
              <Select
                label="Folder"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                options={[
                  { value: "", label: "No folder" },
                  ...folders.map((f) => ({ value: f.id, label: f.name }))
                ]}
              />

              <div>
                <label className="block text-xs font-medium text-iris-text-dim mb-2">Tags</label>
                <div className="flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <button
                      key={tag.id}
                      onClick={() => toggleTag(tag.id)}
                      className={cn(
                        "px-2 py-1 text-xs rounded-full border transition-colors",
                        selectedTagIds.has(tag.id)
                          ? "bg-iris-accent text-iris-text border-iris-accent"
                          : "bg-iris-bg-base text-iris-text-dim border-iris-border hover:border-iris-accent"
                      )}
                    >
                      {tag.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <div className="flex-1">
                  <Select
                    label="Proxy"
                    value={proxyId}
                    onChange={(e) => setProxyId(e.target.value)}
                    options={[
                      { value: "", label: "None" },
                      ...proxies.map((p) => ({ value: p.id, label: p.label }))
                    ]}
                  />
                </div>
                {proxyId && (
                  <div className="flex items-end">
                    <Button variant="secondary" size="sm" onClick={handleTestProxy} disabled={checkingProxy}>
                      {checkingProxy ? "Testing..." : "Test"}
                    </Button>
                  </div>
                )}
              </div>
              {proxyCheckResult && (
                <div className="flex items-center gap-2 text-xs">
                  {proxyCheckResult === "working" ? (
                    <CheckCircle className="w-4 h-4 text-iris-success" />
                  ) : (
                    <XCircle className="w-4 h-4 text-iris-danger" />
                  )}
                  <span className={proxyCheckResult === "working" ? "text-iris-success" : "text-iris-danger"}>
                    {proxyCheckResult === "working" ? "Proxy is working" : "Proxy check failed"}
                  </span>
                </div>
              )}

              <Input label="Start URL" value={startUrl} onChange={(e) => setStartUrl(e.target.value)} placeholder="https://example.com" />
            </div>
          ) : activeTab === "fingerprint" ? (
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-iris-text-dim mb-2">Fingerprint Mode</label>
                <Select
                  value={fingerprintMode}
                  onChange={(e) => setFingerprintMode(e.target.value as FingerprintMode)}
                  options={[
                    { value: "preset", label: "Preset" },
                    { value: "random", label: "Random" },
                    { value: "manual", label: "Manual" }
                  ]}
                />
              </div>

              {fingerprintMode === "preset" && (
                <div>
                  <label className="block text-xs font-medium text-iris-text-dim mb-2">Preset</label>
                  <Select
                    value={fingerprintPresetId}
                    onChange={(e) => setFingerprintPresetId(e.target.value)}
                    options={[
                      { value: "", label: "Select a preset..." },
                      ...presets.map((p) => ({ value: p.id, label: `${p.name} - ${p.description}` }))
                    ]}
                  />
                </div>
              )}

              {fingerprintMode === "manual" && (
                <div>
                  <label className="block text-xs font-medium text-iris-text-dim mb-2">Manual Fingerprint (JSON)</label>
                  <Textarea
                    value={manualFingerprint ? JSON.stringify(manualFingerprint, null, 2) : ""}
                    onChange={(e) => {
                      try {
                        setManualFingerprint(JSON.parse(e.target.value));
                      } catch {
                        // Invalid JSON, ignore
                      }
                    }}
                    placeholder='{"userAgent": "...", ...}'
                    rows={10}
                    className="font-mono text-xs"
                  />
                </div>
              )}

              <div className="pt-4 border-t border-iris-border">
                <button
                  onClick={() => setShowJsonPreview(!showJsonPreview)}
                  className="flex items-center gap-2 text-xs text-iris-text-dim hover:text-iris-text transition-colors"
                >
                  {showJsonPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {showJsonPreview ? "Hide" : "Show"} JSON Preview
                </button>
                {showJsonPreview && (
                  <pre className="mt-2 p-3 bg-iris-bg-deep rounded text-xs text-iris-text-dim overflow-auto max-h-64">
                    {jsonPreview}
                  </pre>
                )}
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setImportModalOpen(true)}>
                    <Upload className="w-4 h-4 mr-2" />
                    Import
                  </Button>
                  <div className="relative">
                    <Button variant="secondary" size="sm">
                      <Download className="w-4 h-4 mr-2" />
                      Export
                    </Button>
                    <div className="absolute top-full right-0 mt-1 bg-iris-bg-raised border border-iris-border rounded shadow-lg z-10">
                      <button onClick={() => handleExportCookies("netscape")} className="block w-full text-left px-3 py-2 text-sm text-iris-text hover:bg-iris-bg-hover">Netscape .txt</button>
                      <button onClick={() => handleExportCookies("json")} className="block w-full text-left px-3 py-2 text-sm text-iris-text hover:bg-iris-bg-hover">JSON (EditThisCookie)</button>
                      <button onClick={() => handleExportCookies("playwright")} className="block w-full text-left px-3 py-2 text-sm text-iris-text hover:bg-iris-bg-hover">Playwright</button>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Search className="w-4 h-4 text-iris-text-dim" />
                  <Input
                    value={cookieSearch}
                    onChange={(e) => setCookieSearch(e.target.value)}
                    placeholder="Search cookies..."
                    className="w-48 h-8"
                    onKeyUp={(e) => e.key === "Enter" && handleCookieSearch()}
                  />
                </div>
              </div>

              {cookies.length === 0 ? (
                <div className="text-center py-8 text-iris-text-dim">
                  <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
                  <p>No cookies imported yet</p>
                  <p className="text-xs mt-1">Import cookies to maintain session state</p>
                </div>
              ) : (
                <Table
                  columns={[
                    { key: "select", label: "" },
                    { key: "domain", label: "Domain" },
                    { key: "name", label: "Name" },
                    { key: "value", label: "Value" },
                    { key: "expires", label: "Expires" },
                    { key: "flags", label: "Flags" },
                    { key: "actions", label: "" }
                  ]}
                  data={cookies.map((cookie) => ({
                    select: (
                      <input
                        type="checkbox"
                        checked={selectedCookieIds.has(cookie.id)}
                        onChange={(e) => setSelectedCookieIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(cookie.id);
                          else next.delete(cookie.id);
                          return next;
                        })}
                      />
                    ),
                    domain: <span className="text-sm text-iris-text">{cookie.domain}</span>,
                    name: <span className="text-sm text-iris-text">{cookie.name}</span>,
                    value: <span className="text-sm text-iris-text-dim font-mono">{maskValue(cookie.value || "")}</span>,
                    expires: (
                      <span className="text-xs text-iris-text-dim">
                        {cookie.expires ? new Date(cookie.expires).toLocaleDateString() : "Session"}
                      </span>
                    ),
                    flags: (
                      <div className="flex gap-1">
                        {cookie.http_only && <Badge variant="default" className="text-xs">H</Badge>}
                        {cookie.secure && <Badge variant="gold" className="text-xs">S</Badge>}
                      </div>
                    ),
                    actions: (
                      <button
                        onClick={() => handleDeleteCookie(cookie.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-danger hover:bg-iris-bg-hover rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )
                  }))}
                />
              )}

              {cookies.length > 0 && (
                <div className="flex items-center justify-between pt-2 border-t border-iris-border">
                  <span className="text-xs text-iris-text-dim">{cookies.length} cookies</span>
                  <Button variant="ghost" size="sm" onClick={async () => {
                    if (profile) {
                      await window.iris.cookies.clear(profile.id);
                      loadCookies();
                    }
                  }}>
                    Clear All
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-iris-border">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>
            <Save className="w-4 h-4 mr-2" />
            Save
          </Button>
        </div>
      </div>

      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-2xl w-full max-h-[80vh] overflow-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-medium text-iris-text">Import Cookies</h2>
              <button onClick={() => setImportModalOpen(false)} className="p-1 text-iris-text-dim hover:text-iris-text">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <Textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste cookie data here (Netscape format, JSON, or document.cookie string)"
                rows={10}
                className="font-mono text-xs"
              />
              
              <div className="flex gap-2">
                <Button onClick={handleParseImport}>Parse</Button>
                <Button variant="ghost" onClick={() => setImportModalOpen(false)}>Cancel</Button>
              </div>

              {importPreview && (
                <>
                  <div className="pt-4 border-t border-iris-border">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-iris-text">
                        Found {importPreview.cookies.length} cookies ({importPreview.format})
                      </span>
                      {importPreview.skipped > 0 && (
                        <span className="text-xs text-iris-warn">{importPreview.skipped} skipped</span>
                      )}
                    </div>

                    {importPreview.conflicts > 0 && (
                      <div className="mb-4">
                        <label className="block text-xs text-iris-text-dim mb-2">Conflict Policy</label>
                        <Select
                          value={importConflictPolicy}
                          onChange={(e) => setImportConflictPolicy(e.target.value as "skip" | "overwrite" | "keep_both")}
                          options={[
                            { value: "skip", label: "Skip conflicting" },
                            { value: "overwrite", label: "Overwrite existing" },
                            { value: "keep_both", label: "Keep both" }
                          ]}
                        />
                      </div>
                    )}

                    <div className="max-h-48 overflow-auto">
                      <Table
                        columns={[
                          { key: "domain", label: "Domain" },
                          { key: "name", label: "Name" },
                          { key: "value", label: "Value" }
                        ]}
                        data={importPreview.cookies.slice(0, 20).map((cookie) => ({
                          domain: <span className="text-sm text-iris-text">{cookie.domain}</span>,
                          name: <span className="text-sm text-iris-text">{cookie.name}</span>,
                          value: <span className="text-sm text-iris-text-dim font-mono">{maskValue(cookie.value)}</span>
                        }))}
                      />
                      {importPreview.cookies.length > 20 && (
                        <div className="text-xs text-iris-text-dim text-center mt-2">
                          ... and {importPreview.cookies.length - 20} more
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-4 border-t border-iris-border">
                    <Button variant="ghost" onClick={() => setImportModalOpen(false)}>Cancel</Button>
                    <Button onClick={handleImportCookies}>Import {importPreview.cookies.length} Cookies</Button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
