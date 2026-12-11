import React, { useState, useEffect, useCallback, useRef } from "react";
import { Button, Input, Badge, EmptyState, Table, Checkbox, Select, TableSkeleton } from "../components/ui";
import { ProfilePanel } from "../components/profiles/ProfilePanel";
import { Plus, Trash2, Folder, Tag, Shield, Play, Edit, Square, Terminal, Clock, CheckCircle, XCircle, AlertCircle, Download, Upload, Lock, Search, Filter, Globe, Monitor } from "lucide-react";
import type { Profile, Folder, Tag as TagType, Proxy, Fingerprint, FingerprintMode, VerifierReport, ConsistencyIssue, BundleExportOptions, BundleImportResult, DiscoveredProfile } from "../../../shared/ipc";

interface ProfileWithTags extends Profile {
  profileTags: TagType[];
}

type SortBy = "name" | "created" | "last_launched" | "status";
type SortOrder = "asc" | "desc";

export function Profiles() {
  const [profiles, setProfiles] = useState<ProfileWithTags[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<TagType[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [runningInstances, setRunningInstances] = useState<Map<string, any>>(new Map());
  const [selectedProfileIds, setSelectedProfileIds] = useState<Set<string>>(new Set());
  const [selectedFolderId, setSelectedFolderId] = useState<string>("all");
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("created");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | undefined>();
  const [detailProfileId, setDetailProfileId] = useState<string | null>(null);
  const [verifyingProfileId, setVerifyingProfileId] = useState<string | null>(null);
  const [verifierReport, setVerifierReport] = useState<VerifierReport | null>(null);
  const [consistencyIssues, setConsistencyIssues] = useState<ConsistencyIssue[]>([]);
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
  const [draggedProfileId, setDraggedProfileId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  
  const [irisportModalOpen, setIrisportModalOpen] = useState(false);
  const [irisportResult, setIrisportResult] = useState<any>(null);
  const [irisportPassphrase, setIrisportPassphrase] = useState("");
  const [irisportImporting, setIrisportImporting] = useState(false);
  const [egressMode, setEgressMode] = useState<"proxy" | "vpn" | "direct">("proxy");
  const [expectedGeo, setExpectedGeo] = useState<any>(null);

  const [discoveryModalOpen, setDiscoveryModalOpen] = useState(false);
  const [discoveredProfiles, setDiscoveredProfiles] = useState<DiscoveredProfile[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [selectedDiscoveredProfiles, setSelectedDiscoveredProfiles] = useState<Set<string>>(new Set());
  const [discoverySearch, setDiscoverySearch] = useState("");
  const [discoveryBrowserFilter, setDiscoveryBrowserFilter] = useState<string>("all");
  const [importingProfiles, setImportingProfiles] = useState<Set<string>>(new Set());

  const searchTimeoutRef = useRef<NodeJS.Timeout>();

  useEffect(() => {
    loadData();
    subscribeToStatus();
    loadRunningInstances();
    loadSettings();

    const handleCreateProfile = () => {
      setEditingProfile(undefined);
      setPanelOpen(true);
    };

    const handleLaunchSelected = () => {
      if (selectedProfileIds.size === 1) {
        const profileId = Array.from(selectedProfileIds)[0];
        handleLaunch(profileId);
      }
    };

    const handleCloseDrawer = () => {
      setDetailProfileId(null);
      setPanelOpen(false);
    };

    window.addEventListener("iris:create-profile", handleCreateProfile);
    window.addEventListener("iris:launch-selected", handleLaunchSelected);
    window.addEventListener("iris:close-drawer", handleCloseDrawer);

    return () => {
      window.removeEventListener("iris:create-profile", handleCreateProfile);
      window.removeEventListener("iris:launch-selected", handleLaunchSelected);
      window.removeEventListener("iris:close-drawer", handleCloseDrawer);
    };
  }, [selectedProfileIds]);

  const loadSettings = () => {
    const savedSortBy = localStorage.getItem("profiles_sortBy") as SortBy;
    const savedSortOrder = localStorage.getItem("profiles_sortOrder") as SortOrder;
    if (savedSortBy) setSortBy(savedSortBy);
    if (savedSortOrder) setSortOrder(savedSortOrder);
  };

  const saveSettings = () => {
    localStorage.setItem("profiles_sortBy", sortBy);
    localStorage.setItem("profiles_sortOrder", sortOrder);
  };

  const loadData = async () => {
    setIsLoading(true);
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
    setIsLoading(false);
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

  const applyFilters = useCallback(async () => {
    let filtered: Profile[] = [];

    if (searchQuery) {
      filtered = await window.iris.profiles.search(searchQuery, false);
    } else if (selectedTagIds.size > 0) {
      filtered = await window.iris.profiles.filterByTags(Array.from(selectedTagIds), false);
    } else if (selectedFolderId === "ungrouped") {
      filtered = await window.iris.profiles.filterByFolder(null, false);
    } else if (selectedFolderId !== "all") {
      filtered = await window.iris.profiles.filterByFolder(selectedFolderId, false);
    } else {
      filtered = await window.iris.profiles.list(false);
    }

    filtered = await window.iris.profiles.sortBy(sortBy, sortOrder, false);

    const profilesWithTags = await Promise.all(
      filtered.map(async (p) => ({
        ...p,
        profileTags: await window.iris.profiles.getTags(p.id)
      }))
    );

    setProfiles(profilesWithTags);
  }, [searchQuery, selectedFolderId, selectedTagIds, sortBy, sortOrder]);

  useEffect(() => {
    applyFilters();
  }, [applyFilters]);

  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  const handleSearch = (value: string) => {
    setSearchQuery(value);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = setTimeout(() => {
      // applyFilters will handle it via the effect
    }, 150);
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

    const logAction = editingProfile ? "profile_updated" : "profile_created";
    const logDetail = editingProfile ? `Updated profile: ${data.name}` : `Created profile: ${data.name}`;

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

    await window.iris.log.add(editingProfile?.id || null, logAction, logDetail);

    setPanelOpen(false);
    setConsistencyIssues([]);
    loadData();
  };

  const handleDelete = async (id: string) => {
    await window.iris.profiles.softDelete(id);
    await window.iris.log.add(id, "profile_deleted", "Profile moved to trash");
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
        await window.iris.log.add(profileId, "profile_launched", `Profile launched: ${profile.name}`);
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
    await window.iris.log.add(profileId, "profile_stopped", "Profile stopped");
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedProfileIds(new Set(profiles.map((p) => p.id)));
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

  const handleSortChange = (newSortBy: SortBy) => {
    if (newSortBy === sortBy) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortBy(newSortBy);
      setSortOrder("desc");
    }
    saveSettings();
  };

  const handleBulkMoveToFolder = async (folderId: string | null) => {
    await window.iris.profiles.batchMoveToFolder(Array.from(selectedProfileIds), folderId);
    await window.iris.log.add(null, "profiles_moved", `Moved ${selectedProfileIds.size} profiles to folder`);
    setSelectedProfileIds(new Set());
    loadData();
  };

  const handleBulkAddTag = async (tagId: string) => {
    await window.iris.profiles.batchAddTag(Array.from(selectedProfileIds), tagId);
    await window.iris.log.add(null, "profiles_tagged", `Added tag to ${selectedProfileIds.size} profiles`);
    setSelectedProfileIds(new Set());
    loadData();
  };

  const handleBulkDelete = async () => {
    if (confirm(`Move ${selectedProfileIds.size} profile(s) to trash?`)) {
      await window.iris.profiles.batchSoftDelete(Array.from(selectedProfileIds));
      await window.iris.log.add(null, "profiles_deleted", `Moved ${selectedProfileIds.size} profiles to trash`);
      setSelectedProfileIds(new Set());
      loadData();
    }
  };

  const handleDragStart = (e: React.DragEvent, profileId: string) => {
    setDraggedProfileId(profileId);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragEnd = () => {
    setDraggedProfileId(null);
  };

  const handleFolderDrop = async (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    if (draggedProfileId) {
      await window.iris.profiles.moveToFolder(draggedProfileId, folderId);
      await window.iris.log.add(draggedProfileId, "profile_moved", `Dragged to folder: ${folderId || "Ungrouped"}`);
      setDraggedProfileId(null);
      loadData();
    }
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
      await window.iris.log.add(exportingProfileId, "profile_exported", `Exported to ${result.filePath}`);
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

  const handleIrisportImport = async () => {
    setIrisportImporting(true);
    const result = await window.iris.irisport.import(irisportPassphrase || undefined);
    setIrisportImporting(false);
    
    if (!result.canceled && result.result) {
      if (result.result.valid) {
        setIrisportResult(result.result);
        setIrisportModalOpen(true);
      } else {
        alert(`Import failed: ${result.result.errors.join(", ")}`);
      }
    }
  };

  const handleIrisportConfirm = async () => {
    if (!irisportResult) return;
    
    const profileName = `${irisportResult.manifest.sourceProfileName} (Remote)`;
    const folderId = selectedFolderId === "all" ? null : selectedFolderId;
    
    // Build expected geo from egress data
    const geo = irisportResult.egress ? {
      country: irisportResult.egress.country,
      region: irisportResult.egress.region,
      city: irisportResult.egress.city,
      asn: irisportResult.egress.asn,
      ipType: irisportResult.egress.ipType,
      timezone: irisportResult.egress.timezone
    } : expectedGeo;
    
    const result = await window.iris.irisport.createProfile(irisportResult, profileName, folderId, egressMode, geo);
    
    setIrisportModalOpen(false);
    setIrisportResult(null);
    setIrisportPassphrase("");
    setEgressMode("proxy");
    setExpectedGeo(null);
    
    await loadData();
    await window.iris.log.add(result.profileId, "profile_imported_remote", "Imported from .irisport bundle");
    
    alert(`Profile created successfully${result.proxyId ? " with proxy" : ""}. ${egressMode === "proxy" ? "Proxy assignment required before launch." : ""}`);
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

    await window.iris.log.add(profile.id, "profile_imported", `Imported from bundle: ${importResult.manifest.profile.name}`);

    setImportModalOpen(false);
    setImportResult(null);
    setImportPassphrase("");
    loadData();
  };

  const handleDiscovery = async () => {
    setDiscoveryModalOpen(true);
    setDiscovering(true);
    setDiscoveredProfiles([]);
    setSelectedDiscoveredProfiles(new Set());
    
    const profiles = await window.iris.discovery.scan();
    setDiscoveredProfiles(profiles);
    setDiscovering(false);
  };

  const handleDiscoverySelectAll = (browser: string) => {
    const filtered = discoveredProfiles.filter(p => 
      (discoveryBrowserFilter === "all" || p.browser === discoveryBrowserFilter) &&
      (discoverySearch === "" || p.displayName.toLowerCase().includes(discoverySearch.toLowerCase()))
    );
    
    const browserProfiles = filtered.filter(p => p.browser === browser);
    const newSelection = new Set(selectedDiscoveredProfiles);
    
    for (const p of browserProfiles) {
      if (!p.isLocked) {
        newSelection.add(p.profilePath);
      }
    }
    
    setSelectedDiscoveredProfiles(newSelection);
  };

  const handleDiscoveryImport = async () => {
    setImportingProfiles(new Set(selectedDiscoveredProfiles));
    
    for (const profilePath of selectedDiscoveredProfiles) {
      const profile = discoveredProfiles.find(p => p.profilePath === profilePath);
      if (!profile) continue;
      
      try {
        const folderId = selectedFolderId === "all" ? null : selectedFolderId;
        const result = await window.iris.discovery.importProfile(profilePath, profile.displayName, folderId);
        
        await window.iris.log.add(result.id, "profile_imported_local", `Imported from local browser: ${profile.browser}`);
      } catch (e) {
        console.error(`Failed to import ${profilePath}:`, e);
      }
    }
    
    setImportingProfiles(new Set());
    setSelectedDiscoveredProfiles(new Set());
    setDiscoveryModalOpen(false);
    
    await loadData();
    
    alert(`Imported ${selectedDiscoveredProfiles.size} profiles successfully.`);
  };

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
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              onClick={() => setSelectedFolderId("all")}
              className={`px-3 py-1 text-sm rounded-md transition-colors whitespace-nowrap ${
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
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleFolderDrop(e, folder.id)}
                className={`px-3 py-1 text-sm rounded-md transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                  selectedFolderId === folder.id
                    ? "bg-iris-accent text-iris-text"
                    : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
                }`}
              >
                <Folder className="w-3.5 h-3.5" style={{ color: folder.color }} />
                {folder.name}
              </button>
            ))}
            <button
              onClick={() => setSelectedFolderId("ungrouped")}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => handleFolderDrop(e, null)}
              className={`px-3 py-1 text-sm rounded-md transition-colors whitespace-nowrap ${
                selectedFolderId === "ungrouped"
                  ? "bg-iris-accent text-iris-text"
                  : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
              }`}
            >
              Ungrouped
            </button>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={handleImport} disabled={importing}>
              <Upload className="w-4 h-4 mr-2" />
              Import
            </Button>
            <Button variant="secondary" size="sm" onClick={handleIrisportImport} disabled={importing}>
              <Globe className="w-4 h-4 mr-2" />
              Import Remote
            </Button>
            <Button variant="secondary" size="sm" onClick={handleDiscovery} disabled={importing}>
              <Monitor className="w-4 h-4 mr-2" />
              Import from This Machine
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2 px-4 py-2 border-b border-iris-border bg-iris-bg-raised">
          <div className="flex items-center gap-2 flex-1">
            <Search className="w-4 h-4 text-iris-text-dim" />
            <Input
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder="Search profiles..."
              className="w-64"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-iris-text-dim" />
            <div className="flex gap-1">
              {tags.map((tag) => (
                <button
                  key={tag.id}
                  onClick={() => {
                    setSelectedTagIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(tag.id)) {
                        next.delete(tag.id);
                      } else {
                        next.add(tag.id);
                      }
                      return next;
                    });
                  }}
                  className={`px-2 py-1 text-xs rounded-full border transition-colors ${
                    selectedTagIds.has(tag.id)
                      ? "bg-iris-accent text-iris-text border-iris-accent"
                      : "bg-iris-bg-base text-iris-text-dim border-iris-border hover:border-iris-accent"
                  }`}
                  style={{ borderColor: selectedTagIds.has(tag.id) ? tag.color : undefined }}
                >
                  {tag.name}
                </button>
              ))}
            </div>
          </div>
          <Select
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value as SortBy)}
            options={[
              { value: "name", label: "Name" },
              { value: "created", label: "Created" },
              { value: "last_launched", label: "Last Launched" },
              { value: "status", label: "Status" }
            ]}
            className="w-32"
          />
        </div>

        <div className="flex-1 overflow-auto">
          {isLoading ? (
            <TableSkeleton rows={5} />
          ) : (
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
            data={profiles.map((profile) => ({
              select: (
                <Checkbox
                  checked={selectedProfileIds.has(profile.id)}
                  onChange={(e) => handleSelectProfile(profile.id, e.target.checked)}
                />
              ),
              name: (
                <div 
                  draggable
                  onDragStart={(e) => handleDragStart(e, profile.id)}
                  onDragEnd={handleDragEnd}
                  className="flex items-center gap-2 cursor-move"
                >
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
                      <Badge key={tag.id} variant="default" className="text-xs" style={{ backgroundColor: tag.color }}>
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
          )}
        </div>

        {selectedProfileIds.size > 0 && (
          <div className="flex items-center justify-between px-4 py-2 border-t border-iris-border bg-iris-bg-raised">
            <span className="text-sm text-iris-text-dim">
              {selectedProfileIds.size} profile{selectedProfileIds.size !== 1 ? "s" : ""} selected
            </span>
            <div className="flex gap-2">
              <Select
                value=""
                onChange={(e) => {
                  if (e.target.value === "ungrouped") {
                    handleBulkMoveToFolder(null);
                  } else if (e.target.value) {
                    handleBulkMoveToFolder(e.target.value);
                  }
                }}
                options={[
                  { value: "", label: "Move to folder..." },
                  { value: "ungrouped", label: "Ungrouped" },
                  ...folders.map((f) => ({ value: f.id, label: f.name }))
                ]}
                className="w-40"
              />
              <Select
                value=""
                onChange={(e) => {
                  if (e.target.value) {
                    handleBulkAddTag(e.target.value);
                  }
                }}
                options={[
                  { value: "", label: "Add tag..." },
                  ...tags.map((t) => ({ value: t.id, label: t.name }))
                ]}
                className="w-40"
              />
              <Button variant="danger" size="sm" onClick={handleBulkDelete}>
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

      {irisportModalOpen && irisportResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-medium text-iris-text mb-4">Import Remote Environment</h2>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-iris-text-dim">Source Browser</label>
                  <div className="text-sm text-iris-text">{irisportResult.manifest.sourceBrowser}</div>
                </div>
                <div>
                  <label className="text-xs text-iris-text-dim">Source OS</label>
                  <div className="text-sm text-iris-text">{irisportResult.manifest.sourceOS}</div>
                </div>
                <div>
                  <label className="text-xs text-iris-text-dim">Profile Name</label>
                  <div className="text-sm text-iris-text">{irisportResult.manifest.sourceProfileName}</div>
                </div>
                <div>
                  <label className="text-xs text-iris-text-dim">Machine Hostname</label>
                  <div className="text-sm text-iris-text">{irisportResult.manifest.machineHostname}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-iris-text-dim">Cookies</label>
                  <div className="text-sm text-iris-text">{irisportResult.cookies?.length || 0} cookies</div>
                </div>
                <div>
                  <label className="text-xs text-iris-text-dim">LocalStorage Origins</label>
                  <div className="text-sm text-iris-text">{irisportResult.localStorage?.length || 0} origins</div>
                </div>
              </div>
              {irisportResult.egress && (
                <div className="bg-iris-bg-base border border-iris-border rounded p-3">
                  <label className="text-xs text-iris-text-dim">Client Egress (at export time)</label>
                  <div className="text-sm text-iris-text mt-1">
                    {irisportResult.egress.city}, {irisportResult.egress.region}, {irisportResult.egress.country}
                  </div>
                  <div className="text-xs text-iris-text-dim mt-1">
                    IP: {irisportResult.egress.observedPublicIp} • {irisportResult.egress.ipType} • {irisportResult.egress.sourceVpnDetected ? "VPN detected" : "Direct"}
                  </div>
                </div>
              )}
              {irisportResult.fingerprint && (
                <div>
                  <label className="text-xs text-iris-text-dim">Fingerprint Completeness</label>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-2 bg-iris-bg-base rounded overflow-hidden">
                      <div 
                        className="h-full bg-iris-gold transition-all"
                        style={{ width: `${irisportResult.fingerprint ? 75 : 0}%` }}
                      />
                    </div>
                    <span className="text-sm text-iris-text">75%</span>
                  </div>
                  <div className="text-xs text-iris-text-dim mt-1">
                    User-Agent, platform, screen, timezone seeded from client machine
                  </div>
                </div>
              )}
              {irisportResult.proxy && (
                <div className="bg-iris-bg-base border border-iris-border rounded p-3">
                  <label className="text-xs text-iris-text-dim">Proxy Hint (from client)</label>
                  <div className="text-sm text-iris-text mt-1">
                    {irisportResult.proxy.label} ({irisportResult.proxy.host}:{irisportResult.proxy.port})
                  </div>
                  <div className="text-xs text-iris-text-dim mt-1">
                    Will be created as a proxy option
                  </div>
                </div>
              )}
              
              {/* Egress Mode Selection */}
              <div className="bg-iris-bg-base border border-iris-border rounded p-4">
                <label className="text-xs text-iris-text-dim mb-3 block">Egress Mode</label>
                <div className="space-y-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="radio"
                      name="egressMode"
                      value="proxy"
                      checked={egressMode === "proxy"}
                      onChange={(e) => setEgressMode(e.target.value as any)}
                      className="mt-1"
                    />
                    <div>
                      <div className="text-sm text-iris-text font-medium">Use a proxy</div>
                      <div className="text-xs text-iris-text-dim">
                        {irisportResult.egress 
                          ? `Pre-fill from ${irisportResult.egress.city}, ${irisportResult.egress.country}`
                          : "Select a proxy from your list"
                        }
                      </div>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="radio"
                      name="egressMode"
                      value="vpn"
                      checked={egressMode === "vpn"}
                      onChange={(e) => setEgressMode(e.target.value as any)}
                      className="mt-1"
                    />
                    <div>
                      <div className="text-sm text-iris-text font-medium">Use my VPN</div>
                      <div className="text-xs text-iris-text-dim">
                        {irisportResult.egress 
                          ? `Expected egress: ${irisportResult.egress.city}, ${irisportResult.egress.country} (${irisportResult.egress.timezone}). You'll need your system VPN connected to this location before launching.`
                          : "Select a VPN exit location matching the client's geography"
                        }
                      </div>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="radio"
                      name="egressMode"
                      value="direct"
                      checked={egressMode === "direct"}
                      onChange={(e) => setEgressMode(e.target.value as any)}
                      className="mt-1"
                    />
                    <div>
                      <div className="text-sm text-iris-text font-medium">Use my direct connection</div>
                      <div className="text-xs text-iris-danger">
                        This profile will use your real IP. Only use this if the client is in your region.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="bg-iris-bg-base border border-iris-accent/30 rounded p-3">
                <label className="text-xs text-iris-gold">⚠️ Draft Status</label>
                <div className="text-sm text-iris-text mt-1">
                  Profile will be created in "Draft" status. {egressMode === "proxy" ? "A proxy must be assigned before launch." : "Ensure your egress matches the expected geography before launch."}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="ghost" onClick={() => {
                  setIrisportModalOpen(false);
                  setIrisportResult(null);
                  setIrisportPassphrase("");
                  setEgressMode("proxy");
                  setExpectedGeo(null);
                }}>Cancel</Button>
                <Button onClick={handleIrisportConfirm}>Create Profile</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {discoveryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-medium text-iris-text mb-4">Import from This Machine</h2>
            
            <div className="flex items-center gap-4 mb-4">
              <div className="flex items-center gap-2 flex-1">
                <Search className="w-4 h-4 text-iris-text-dim" />
                <Input
                  value={discoverySearch}
                  onChange={(e) => setDiscoverySearch(e.target.value)}
                  placeholder="Search profiles..."
                  className="flex-1"
                />
              </div>
              <select
                value={discoveryBrowserFilter}
                onChange={(e) => setDiscoveryBrowserFilter(e.target.value)}
                className="bg-iris-bg-base border border-iris-border rounded px-3 py-1.5 text-sm text-iris-text"
              >
                <option value="all">All Browsers</option>
                <option value="Chrome">Chrome</option>
                <option value="Edge">Edge</option>
                <option value="Brave">Brave</option>
                <option value="Vivaldi">Vivaldi</option>
                <option value="Opera">Opera</option>
                <option value="Firefox">Firefox</option>
              </select>
            </div>

            {discovering ? (
              <div className="text-center py-8 text-iris-text-dim">Scanning for browser profiles...</div>
            ) : (
              <>
                <div className="max-h-96 overflow-y-auto border border-iris-border rounded mb-4">
                  <table className="w-full text-sm">
                    <thead className="bg-iris-bg-base sticky top-0">
                      <tr>
                        <th className="px-3 py-2 text-left text-iris-text-dim font-medium">
                          <input
                            type="checkbox"
                            checked={selectedDiscoveredProfiles.size > 0}
                            onChange={(e) => {
                              if (e.target.checked) {
                                const filtered = discoveredProfiles.filter(p => 
                                  (discoveryBrowserFilter === "all" || p.browser === discoveryBrowserFilter) &&
                                  (discoverySearch === "" || p.displayName.toLowerCase().includes(discoverySearch.toLowerCase()))
                                );
                                const newSelection = new Set(selectedDiscoveredProfiles);
                                for (const p of filtered) {
                                  if (!p.isLocked) newSelection.add(p.profilePath);
                                }
                                setSelectedDiscoveredProfiles(newSelection);
                              } else {
                                setSelectedDiscoveredProfiles(new Set());
                              }
                            }}
                          />
                        </th>
                        <th className="px-3 py-2 text-left text-iris-text-dim font-medium">Browser</th>
                        <th className="px-3 py-2 text-left text-iris-text-dim font-medium">Profile</th>
                        <th className="px-3 py-2 text-left text-iris-text-dim font-medium">Cookies</th>
                        <th className="px-3 py-2 text-left text-iris-text-dim font-medium">Logins</th>
                        <th className="px-3 py-2 text-left text-iris-text-dim font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {discoveredProfiles
                        .filter(p => 
                          (discoveryBrowserFilter === "all" || p.browser === discoveryBrowserFilter) &&
                          (discoverySearch === "" || p.displayName.toLowerCase().includes(discoverySearch.toLowerCase()))
                        )
                        .map((profile) => (
                          <tr key={profile.profilePath} className="border-t border-iris-border hover:bg-iris-bg-hover">
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={selectedDiscoveredProfiles.has(profile.profilePath)}
                                disabled={profile.isLocked}
                                onChange={(e) => {
                                  const newSelection = new Set(selectedDiscoveredProfiles);
                                  if (e.target.checked) {
                                    newSelection.add(profile.profilePath);
                                  } else {
                                    newSelection.delete(profile.profilePath);
                                  }
                                  setSelectedDiscoveredProfiles(newSelection);
                                }}
                              />
                            </td>
                            <td className="px-3 py-2 text-iris-text">{profile.browser}</td>
                            <td className="px-3 py-2 text-iris-text">{profile.displayName}</td>
                            <td className="px-3 py-2 text-iris-text">{profile.cookieCount}</td>
                            <td className="px-3 py-2 text-iris-text">{profile.estimatedLogins}</td>
                            <td className="px-3 py-2">
                              {profile.isLocked ? (
                                <Badge variant="danger">Locked</Badge>
                              ) : (
                                <Badge variant="success">Ready</Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between text-sm text-iris-text-dim mb-4">
                  <span>{selectedDiscoveredProfiles.size} profiles selected</span>
                  <span>Total: {discoveredProfiles.length} profiles</span>
                </div>

                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => {
                    setDiscoveryModalOpen(false);
                    setDiscoveredProfiles([]);
                    setSelectedDiscoveredProfiles(new Set());
                    setDiscoverySearch("");
                    setDiscoveryBrowserFilter("all");
                  }}>
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleDiscoveryImport} 
                    disabled={selectedDiscoveredProfiles.size === 0 || importingProfiles.size > 0}
                  >
                    {importingProfiles.size > 0 ? `Importing (${importingProfiles.size}/${selectedDiscoveredProfiles.size})...` : 'Import Selected'}
                  </Button>
                </div>
              </>
            )}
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
