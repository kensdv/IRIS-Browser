import React, { useState, useEffect } from "react";
import { Button, Input, Badge, EmptyState, Table, Checkbox, Select } from "../components/ui";
import { ProfilePanel } from "../components/profiles/ProfilePanel";
import { Plus, Trash2, Folder, Tag, Shield, Play, Edit, Square, Terminal, Clock, CheckCircle, XCircle, AlertCircle, Download, Upload, Lock } from "lucide-react";
import type { Profile, Folder, Tag as TagType, Proxy, Fingerprint, FingerprintMode, VerifierReport, ConsistencyIssue, BundleExportOptions, BundleImportResult } from "../../../shared/ipc";

interface ProfileWithTags extends Profile {
  profileTags: TagType[];
}

export function Profiles() {
  const [profiles, setProfiles] = useState<ProfileWithTags[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<TagType[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [runningInstances, setRunningInstances] = useState<Map<string, any>>(new Map());
  const [selectedProfileIds, setSelectedProfileIds] = useState<Set<string>>(new Set());
  const [selectedFolderId, setSelectedFolderId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | undefined>();
  const [detailProfileId, setDetailProfileId] = useState<string | null>(null);
  const [verifyingProfileId, setVerifyingProfileId] = useState<string | null>(null);
  const [verifierReport, setVerifierReport] = useState<VerifierReport | null>(null);
  const [consistencyIssues, setConsistencyIssues] = useState<ConsistencyIssue[]>([]);
  
  // Bundle export/import state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportingProfileId, setExportingProfileId] = useState<string | null>(null);
  const [exportOptions, setExportOptions] = useState<BundleExportOptions>({
    includeCookies: true,
    includeProxyCredentials: false,
    passphrase: ""
  });
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importResult, setImportResult] = useState<BundleImportResult | null>(null);
  const [importPassphrase, setImportPassphrase] = useState("");
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    loadData();
    subscribeToStatus();
    loadRunningInstances();
  }, []);

  const loadData = async () => {
    const [profilesData, foldersData, tagsData, proxiesData] = await Promise.all([
      window.iris.profiles.list(),
      window.iris.folders.list(),
      window.iris.tags.list(),
      window.iris.proxies.list()
    ]);

    const profilesWithTags = await Promise.all(
      profilesData.map(async (p) => ({
        ...p,
        profileTags: await window.iris.profiles.getTags(p.id)
      }))
    );

    setProfiles(profilesWithTags);
    setFolders(foldersData);
    setTags(tagsData);
    setProxies(proxiesData);
  };

  const loadRunningInstances = async () => {
    const instances = await window.iris.browser.getAllInstances();
    const instanceMap = new Map(instances.map((i) => [i.profileId, i]));
    setRunningInstances(instanceMap);
  };

  const subscribeToStatus = () => {
    const unsubscribe = window.iris.browser.onStatus((event) => {
      setRunningInstances((prev) => {
        const next = new Map(prev);
        if (event.status === "stopped" || event.status === "crashed") {
          next.delete(event.profileId);
        } else {
          next.set(event.profileId, {
            profileId: event.profileId,
            pid: event.pid || 0,
            port: event.port || 0,
            startedAt: Date.now(),
            status: event.status
          });
        }
        return next;
      });
    });
    return unsubscribe;
  };

  const handleCreate = () => {
    setEditingProfile(undefined);
    setPanelOpen(true);
  };

  const handleEdit = (profile: Profile) => {
    setEditingProfile(profile);
    setPanelOpen(true);
  };

  const handleSave = async (data: {
    name: string;
    note?: string;
    folder_id?: string;
    tag_ids: string[];
    proxy_id?: string;
    start_url?: string;
    fingerprint_mode: FingerprintMode;
    fingerprint_preset_id?: string;
    fingerprint_json?: string;
  }) => {
    const fingerprint = await window.iris.fingerprint.generate(
      data.fingerprint_mode,
      data.fingerprint_preset_id,
      data.fingerprint_json ? JSON.parse(data.fingerprint_json) as Fingerprint : undefined
    );
    const issues = await window.iris.fingerprint.validate(fingerprint);
    const errors = issues.filter((i) => i.severity === "error");
    
    if (errors.length > 0) {
      setConsistencyIssues(issues);
      return;
    }

    if (editingProfile) {
      await window.iris.profiles.update(editingProfile.id, data);
      const currentTags = await window.iris.profiles.getTags(editingProfile.id);
      const currentTagIds = new Set(currentTags.map((t) => t.id));
      const newTagIds = new Set(data.tag_ids);

      for (const tagId of newTagIds) {
        if (!currentTagIds.has(tagId)) {
          await window.iris.profiles.addTag(editingProfile.id, tagId);
        }
      }
      for (const tagId of currentTagIds) {
        if (!newTagIds.has(tagId)) {
          await window.iris.profiles.removeTag(editingProfile.id, tagId);
        }
      }
    } else {
      const newProfile = await window.iris.profiles.create(data);
      for (const tagId of data.tag_ids) {
        await window.iris.profiles.addTag(newProfile.id, tagId);
      }
    }
    setPanelOpen(false);
    setConsistencyIssues([]);
    loadData();
  };

  const handleDelete = async (id: string) => {
    await window.iris.profiles.softDelete(id);
    loadData();
  };

  const handleLaunch = async (profileId: string) => {
    const profile = profiles.find((p) => p.id === profileId);
    if (profile) {
      const fingerprintMode = (profile.fingerprint_mode as FingerprintMode) || "preset";
      const fingerprintPresetId = profile.fingerprint_preset_id || undefined;
      const manualFingerprint = profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) as Fingerprint : undefined;
      
      const fingerprint = await window.iris.fingerprint.generate(fingerprintMode, fingerprintPresetId, manualFingerprint);
      const issues = await window.iris.fingerprint.validate(fingerprint);
      const errors = issues.filter((i) => i.severity === "error");
      
      if (errors.length > 0) {
        setConsistencyIssues(issues);
        return;
      }

      try {
        await window.iris.browser.launch(
          profileId,
          fingerprintMode,
          fingerprintPresetId,
          manualFingerprint,
          profile.start_url,
          false,
          profile.proxy_id
        );
        await window.iris.profiles.updateLastLaunched(profileId);
      } catch (error) {
        alert(`Launch failed: ${(error as Error).message}`);
      }
    }
  };

  const handleVerify = async (profileId: string) => {
    const profile = profiles.find((p) => p.id === profileId);
    if (profile) {
      setVerifyingProfileId(profileId);
      try {
        const report = await window.iris.fingerprint.verify(
          (profile.fingerprint_mode as FingerprintMode) || "preset",
          profile.fingerprint_preset_id || undefined,
          profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) as Fingerprint : undefined,
          true
        );
        setVerifierReport(report);
      } catch (error) {
        alert(`Verification failed: ${(error as Error).message}`);
      } finally {
        setVerifyingProfileId(null);
      }
    }
  };

  const handleStop = async (profileId: string) => {
    await window.iris.browser.stop(profileId);
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedProfileIds(new Set(filteredProfiles.map((p) => p.id)));
    } else {
      setSelectedProfileIds(new Set());
    }
  };

  const handleSelectProfile = (id: string, checked: boolean) => {
    setSelectedProfileIds((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  };

  const handleExport = async (profileId: string) => {
    setExportingProfileId(profileId);
    setExportModalOpen(true);
  };

  const handleExportConfirm = async () => {
    if (!exportingProfileId) return;
    const result = await window.iris.bundles.export(exportingProfileId, exportOptions);
    setExportModalOpen(false);
    setExportingProfileId(null);
    if (!result.canceled && result.filePath) {
      alert(`Exported to ${result.filePath}`);
    }
  };

  const handleImport = async () => {
    setImporting(true);
    const result = await window.iris.bundles.import();
    setImporting(false);
    
    if (!result.canceled && result.result) {
      if (result.result.valid) {
        setImportResult(result.result);
        setImportModalOpen(true);
      } else {
        alert(`Import failed: ${result.result.errors.join(", ")}`);
      }
    }
  };

  const handleImportConfirm = async () => {
    if (!importResult) return;
    
    const profile = await window.iris.profiles.create({
      name: importResult.manifest.profile.name,
      note: importResult.manifest.profile.note,
      start_url: importResult.manifest.profile.startUrl,
      fingerprint_mode: "manual",
      fingerprint_json: JSON.stringify(importResult.manifest.fingerprint)
    });

    if (importResult.cookies.length > 0) {
      await window.iris.cookies.import(profile.id, importResult.cookies, "overwrite");
    }

    if (importResult.manifest.proxy) {
      const proxy = await window.iris.proxies.create({
        label: importResult.manifest.proxy.label,
        type: importResult.manifest.proxy.type,
        host: importResult.manifest.proxy.host,
        port: importResult.manifest.proxy.port,
        username: importResult.manifest.proxy.username,
        password: importResult.manifest.proxy.password
      });
      await window.iris.profiles.update(profile.id, { proxy_id: proxy.id });
    }

    setImportModalOpen(false);
    setImportResult(null);
    setImportPassphrase("");
    loadData();
  };

  const filteredProfiles = profiles.filter((p) => {
    const matchesFolder = selectedFolderId === "all" || p.folder_id === selectedFolderId;
    const matchesSearch = p.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesFolder && matchesSearch;
  });

  const getProxyLabel = (proxyId: string | undefined) => {
    if (!proxyId) return "None";
    const proxy = proxies.find((p) => p.id === proxyId);
    return proxy?.label || "Unknown";
  };

  const getStatusBadge = (status: Profile["status"]) => {
    const variants: Record<Profile["status"], "success" | "warn" | "danger"> = {
      active: "success",
      stopped: "warn",
      error: "danger"
    };
    return <Badge variant={variants[status]}>{status}</Badge>;
  };

  const getRunningStatusBadge = (profileId: string) => {
    const instance = runningInstances.get(profileId);
    if (!instance) return null;

    const variants: Record<string, "success" | "warn" | "danger"> = {
      starting: "warn",
      running: "success",
      stopped: "default",
      crashed: "danger"
    };

    return <Badge variant={variants[instance.status]}>{instance.status}</Badge>;
  };

  const getUptime = (startedAt: number) => {
    const elapsed = Date.now() - startedAt;
    const seconds = Math.floor(elapsed / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m`;
    return `${seconds}s`;
  };

  const instance = detailProfileId ? runningInstances.get(detailProfileId) : null;
  const profile = detailProfileId ? profiles.find((p) => p.id === detailProfileId) : null;

  if (profiles.length === 0) {
    return (
      <>
        <EmptyState
          title="No profiles yet"
          description="Create browser profiles with unique fingerprints."
          action={<Button onClick={handleCreate}>Create Profile</Button>}
        />
        <ProfilePanel
          isOpen={panelOpen}
          onClose={() => setPanelOpen(false)}
          profile={editingProfile}
          folders={folders}
          tags={tags}
          proxies={proxies}
          onSave={handleSave}
          consistencyIssues={consistencyIssues}
        />
      </>
    );
  }

  return (
    <>
      <div className="h-full flex flex-col">
        <div className="flex items-center justify-between px-4 py-2 border-b border-iris-border bg-iris-bg-raised">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedFolderId("all")}
              className={`px-3 py-1 text-sm rounded-md transition-colors ${
                selectedFolderId === "all"
                  ? "bg-iris-accent text-iris-text"
                  : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
              }`}
            >
              All
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                onClick={() => setSelectedFolderId(folder.id)}
                className={`px-3 py-1 text-sm rounded-md transition-colors flex items-center gap-1.5 ${
                  selectedFolderId === folder.id
                    ? "bg-iris-accent text-iris-text"
                    : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
                }`}
              >
                <Folder className="w-3.5 h-3.5" style={{ color: folder.color }} />
                {folder.name}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleImport} disabled={importing}>
              <Upload className="w-4 h-4 mr-2" />
              Import
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <Table
            columns={[
              { key: "select", label: "" },
              { key: "name", label: "Name" },
              { key: "tags", label: "Tags" },
              { key: "proxy", label: "Proxy" },
              { key: "status", label: "Status" },
              { key: "lastLaunched", label: "Last Launched" },
              { key: "actions", label: "" }
            ]}
            data={filteredProfiles.map((profile) => ({
              select: (
                <Checkbox
                  checked={selectedProfileIds.has(profile.id)}
                  onChange={(e) => handleSelectProfile(profile.id, e.target.checked)}
                />
              ),
              name: (
                <div className="flex items-center gap-2">
                  <div>
                    <div className="font-medium text-iris-text">{profile.name}</div>
                    {profile.note && <div className="text-xs text-iris-text-dim">{profile.note}</div>}
                  </div>
                  {getRunningStatusBadge(profile.id)}
                </div>
              ),
              tags: (
                <div className="flex gap-1 flex-wrap">
                  {profile.profileTags.length > 0 ? (
                    profile.profileTags.map((tag) => (
                      <Badge key={tag.id} variant="default" className="text-xs">
                        {tag.name}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-xs text-iris-text-dim">—</span>
                  )}
                </div>
              ),
              proxy: <span className="text-sm text-iris-text-dim">{getProxyLabel(profile.proxy_id)}</span>,
              status: getStatusBadge(profile.status),
              lastLaunched: (
                <span className="text-sm text-iris-text-dim">
                  {profile.last_launched_at
                    ? new Date(profile.last_launched_at).toLocaleDateString()
                    : "Never"}
                </span>
              ),
              actions: (
                <div className="flex items-center gap-1">
                  {runningInstances.has(profile.id) ? (
                    <>
                      <button
                        onClick={() => setDetailProfileId(profile.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors"
                        title="Session Details"
                      >
                        <Terminal className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleStop(profile.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-danger hover:bg-iris-bg-hover rounded transition-colors"
                        title="Stop"
                      >
                        <Square className="w-4 h-4" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => handleExport(profile.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-gold hover:bg-iris-bg-hover rounded transition-colors"
                        title="Export"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleVerify(profile.id)}
                        disabled={verifyingProfileId === profile.id}
                        className="p-1 text-iris-text-dim hover:text-iris-gold hover:bg-iris-bg-hover rounded transition-colors disabled:opacity-50"
                        title="Verify Fingerprint"
                      >
                        <Shield className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleLaunch(profile.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors"
                        title="Launch"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleEdit(profile)}
                        className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors"
                        title="Edit"
                      >
                        <Edit className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(profile.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-danger hover:bg-iris-bg-hover rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              )
            }))}
          />
        </div>

        {selectedProfileIds.size > 0 && (
          <div className="flex items-center justify-between px-4 py-2 border-t border-iris-border bg-iris-bg-raised">
            <span className="text-sm text-iris-text-dim">
              {selectedProfileIds.size} profile{selectedProfileIds.size !== 1 ? "s" : ""} selected
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" size="sm">
                <Folder className="w-4 h-4 mr-2" />
                Move to Folder
              </Button>
              <Button variant="ghost" size="sm">
                <Tag className="w-4 h-4 mr-2" />
                Add Tag
              </Button>
              <Button variant="danger" size="sm">
                <Trash2 className="w-4 h-4 mr-2" />
                Delete
              </Button>
            </div>
          </div>
        )}
      </div>

      {detailProfileId && instance && (
        <div className="fixed inset-y-0 right-0 z-50 w-80 bg-iris-bg-raised border-l border-iris-border shadow-xl">
          <div className="flex items-center justify-between px-4 py-3 border-b border-iris-border">
            <h2 className="text-base font-medium text-iris-text">Session Details</h2>
            <button
              onClick={() => setDetailProfileId(null)}
              className="p-1 text-iris-text-dim hover:text-iris-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold rounded"
            >
              ✕
            </button>
          </div>
          <div className="p-4 space-y-4">
            <div>
              <label className="text-xs text-iris-text-dim">Profile</label>
              <div className="text-sm text-iris-text mt-1">{profile?.name}</div>
            </div>
            <div>
              <label className="text-xs text-iris-text-dim">Status</label>
              <div className="mt-1">{getRunningStatusBadge(detailProfileId)}</div>
            </div>
            <div>
              <label className="text-xs text-iris-text-dim">PID</label>
              <div className="text-sm text-iris-text mt-1">{instance.pid}</div>
            </div>
            <div>
              <label className="text-xs text-iris-text-dim">Debug Port</label>
              <div className="text-sm text-iris-text mt-1">{instance.port}</div>
            </div>
            <div>
              <label className="text-xs text-iris-text-dim">Uptime</label>
              <div className="text-sm text-iris-text mt-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {getUptime(instance.startedAt)}
              </div>
            </div>
            <div className="pt-4 border-t border-iris-border space-y-2">
              <Button variant="secondary" size="sm" className="w-full" onClick={() => setDetailProfileId(null)}>
                Close
              </Button>
              <Button variant="primary" size="sm" className="w-full" onClick={() => handleStop(detailProfileId)}>
                <Square className="w-4 h-4 mr-2" />
                Stop Session
              </Button>
            </div>
          </div>
        </div>
      )}

      {consistencyIssues.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-md w-full">
            <h2 className="text-lg font-medium text-iris-text mb-4 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-iris-danger" />
              Fingerprint Validation Errors
            </h2>
            <div className="space-y-2 mb-4 max-h-64 overflow-auto">
              {consistencyIssues.map((issue, i) => (
                <div key={i} className={`p-2 rounded ${issue.severity === "error" ? "bg-iris-danger/20 border border-iris-danger" : "bg-iris-warn/20 border border-iris-warn"}`}>
                  <div className="font-medium text-sm">{issue.field}</div>
                  <div className="text-xs text-iris-text-dim">{issue.message}</div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConsistencyIssues([])}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => {
                setConsistencyIssues([]);
              }}>
                Override & Continue
              </Button>
            </div>
          </div>
        </div>
      )}

      {verifierReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-2xl w-full max-h-[80vh] overflow-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-medium text-iris-text">Fingerprint Verification Report</h2>
              <button onClick={() => setVerifierReport(null)} className="p-1 text-iris-text-dim hover:text-iris-text">
                ✕
              </button>
            </div>
            
            <div className="mb-4 text-center">
              <div className={`text-4xl font-bold ${verifierReport.score >= 90 ? "text-iris-success" : verifierReport.score >= 70 ? "text-iris-warn" : "text-iris-danger"}`}>
                {verifierReport.score}/100
              </div>
              <div className="text-sm text-iris-text-dim">Consistency Score</div>
            </div>

            <div className="space-y-2">
              {verifierReport.results.map((result, i) => (
                <div key={i} className={`p-3 rounded border ${result.pass ? "border-iris-success bg-iris-success/10" : "border-iris-danger bg-iris-danger/10"}`}>
                  <div className="flex items-center gap-2 mb-1">
                    {result.pass ? <CheckCircle className="w-4 h-4 text-iris-success" /> : <XCircle className="w-4 h-4 text-iris-danger" />}
                    <span className="font-medium text-sm">{result.name}</span>
                  </div>
                  <div className="text-xs text-iris-text-dim">
                    <div>Expected: {result.expected}</div>
                    <div>Actual: {result.actual}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex justify-end">
              <Button onClick={() => setVerifierReport(null)}>Close</Button>
            </div>
          </div>
        </div>
      )}

      {exportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-md w-full">
            <h2 className="text-lg font-medium text-iris-text mb-4">Export Profile</h2>
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="includeCookies"
                  checked={exportOptions.includeCookies}
                  onChange={(e) => setExportOptions({ ...exportOptions, includeCookies: e.target.checked })}
                />
                <label htmlFor="includeCookies" className="text-sm text-iris-text">Include cookies</label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="includeProxyCredentials"
                  checked={exportOptions.includeProxyCredentials}
                  onChange={(e) => setExportOptions({ ...exportOptions, includeProxyCredentials: e.target.checked })}
                />
                <label htmlFor="includeProxyCredentials" className="text-sm text-iris-text">Include proxy credentials</label>
              </div>
              {exportOptions.includeProxyCredentials && (
                <div>
                  <label className="text-xs text-iris-text-dim mb-1 block">Passphrase for encryption</label>
                  <input
                    type="password"
                    value={exportOptions.passphrase}
                    onChange={(e) => setExportOptions({ ...exportOptions, passphrase: e.target.value })}
                    placeholder="Enter passphrase"
                    className="w-full px-3 py-2 bg-iris-bg-base border border-iris-border rounded text-iris-text focus:outline-none focus:border-iris-gold"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="ghost" onClick={() => setExportModalOpen(false)}>Cancel</Button>
                <Button onClick={handleExportConfirm}>Export</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {importModalOpen && importResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-md w-full">
            <h2 className="text-lg font-medium text-iris-text mb-4">Import Profile</h2>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-iris-text-dim">Name</label>
                <div className="text-sm text-iris-text">{importResult.manifest.profile.name}</div>
              </div>
              {importResult.manifest.profile.note && (
                <div>
                  <label className="text-xs text-iris-text-dim">Note</label>
                  <div className="text-sm text-iris-text">{importResult.manifest.profile.note}</div>
                </div>
              )}
              <div>
                <label className="text-xs text-iris-text-dim">Cookies</label>
                <div className="text-sm text-iris-text">{importResult.cookieCount} cookies</div>
              </div>
              {importResult.manifest.proxy && (
                <div>
                  <label className="text-xs text-iris-text-dim">Proxy</label>
                  <div className="text-sm text-iris-text">{importResult.manifest.proxy.label} ({importResult.manifest.proxy.host}:{importResult.manifest.proxy.port})</div>
                </div>
              )}
              {importResult.manifest.hasCredentials && (
                <div>
                  <label className="text-xs text-iris-text-dim mb-1 block">Passphrase for decryption</label>
                  <input
                    type="password"
                    value={importPassphrase}
                    onChange={(e) => setImportPassphrase(e.target.value)}
                    placeholder="Enter passphrase"
                    className="w-full px-3 py-2 bg-iris-bg-base border border-iris-border rounded text-iris-text focus:outline-none focus:border-iris-gold"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="ghost" onClick={() => {
                  setImportModalOpen(false);
                  setImportResult(null);
                  setImportPassphrase("");
                }}>Cancel</Button>
                <Button onClick={handleImportConfirm}>Import</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ProfilePanel
        isOpen={panelOpen}
        onClose={() => setPanelOpen(false)}
        profile={editingProfile}
        folders={folders}
        tags={tags}
        proxies={proxies}
        onSave={handleSave}
        consistencyIssues={consistencyIssues}
      />
    </>
  );
}
