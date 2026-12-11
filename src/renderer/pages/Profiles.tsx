import React, { useState, useEffect } from "react";
import { Button, Input, Badge, EmptyState, Table, Checkbox } from "../components/ui";
import { ProfilePanel } from "../components/profiles/ProfilePanel";
import { Plus, Trash2, Folder, Tag, Shield, Play, Edit, Square, Terminal, Clock, CheckCircle, XCircle, AlertCircle } from "lucide-react";
import type { Profile, Folder, Tag as TagType, Proxy, Fingerprint, FingerprintMode, VerifierReport, ConsistencyIssue } from "../../../shared/ipc";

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

    // Load tags for each profile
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
    // Validate fingerprint before save
    const fingerprint = await window.iris.fingerprint.generate(
      data.fingerprint_mode,
      data.fingerprint_preset_id,
      data.fingerprint_json ? JSON.parse(data.fingerprint_json) as Fingerprint : undefined
    );
    const issues = await window.iris.fingerprint.validate(fingerprint);
    const errors = issues.filter((i) => i.severity === "error");
    
    if (errors.length > 0) {
      setConsistencyIssues(issues);
      return; // Block save with errors
    }

    if (editingProfile) {
      await window.iris.profiles.update(editingProfile.id, data);
      // Update tags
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
      // Add tags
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
      
      // Validate before launch
      const fingerprint = await window.iris.fingerprint.generate(fingerprintMode, fingerprintPresetId, manualFingerprint);
      const issues = await window.iris.fingerprint.validate(fingerprint);
      const errors = issues.filter((i) => i.severity === "error");
      
      if (errors.length > 0) {
        setConsistencyIssues(issues);
        return; // Block launch with errors
      }

      try {
        await window.iris.browser.launch(
          profileId,
          fingerprintMode,
          fingerprintPresetId,
          manualFingerprint,
          profile.start_url,
          false // no override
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
          true // headless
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
        {/* Folder tabs */}
        <div className="flex items-center gap-2 px-4 py-2 border-b border-iris-border bg-iris-bg-raised">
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

        {/* Table */}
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

        {/* Bulk actions bar */}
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

      {/* Session detail drawer */}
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

      {/* Consistency errors dialog */}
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
                // Force launch/save with override
                if (editingProfile) {
                  // Override save
                } else {
                  // Override launch
                }
              }}>
                Override & Continue
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Verifier report dialog */}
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
