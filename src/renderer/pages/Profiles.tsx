import React, { useState, useEffect } from "react";
import { Button, Input, Badge, EmptyState, Table, Checkbox } from "../components/ui";
import { ProfilePanel } from "../components/profiles/ProfilePanel";
import { Plus, Trash2, Folder, Tag, Shield, Play, Edit } from "lucide-react";
import type { Profile, Folder, Tag as TagType, Proxy } from "../../../shared/database";

interface ProfileWithTags extends Profile {
  profileTags: TagType[];
}

export function Profiles() {
  const [profiles, setProfiles] = useState<ProfileWithTags[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<TagType[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [selectedProfileIds, setSelectedProfileIds] = useState<Set<string>>(new Set());
  const [selectedFolderId, setSelectedFolderId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [panelOpen, setPanelOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | undefined>();

  useEffect(() => {
    loadData();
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
  }) => {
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
    loadData();
  };

  const handleDelete = async (id: string) => {
    await window.iris.profiles.softDelete(id);
    loadData();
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
                <div>
                  <div className="font-medium text-iris-text">{profile.name}</div>
                  {profile.note && <div className="text-xs text-iris-text-dim">{profile.note}</div>}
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
                  <button
                    onClick={() => window.iris.profiles.updateLastLaunched(profile.id)}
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

      <ProfilePanel
        isOpen={panelOpen}
        onClose={() => setPanelOpen(false)}
        profile={editingProfile}
        folders={folders}
        tags={tags}
        proxies={proxies}
        onSave={handleSave}
      />
    </>
  );
}
