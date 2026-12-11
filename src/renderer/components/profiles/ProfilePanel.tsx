import React, { useState, useEffect } from "react";
import { X, Save } from "lucide-react";
import { Input, Select, Button } from "../ui";
import { cn } from "../../lib/utils";
import type { Profile, Folder, Tag, Proxy } from "../../../shared/database";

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
  }) => void;
}

export function ProfilePanel({
  isOpen,
  onClose,
  profile,
  folders,
  tags,
  proxies,
  onSave
}: ProfilePanelProps) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [folderId, setFolderId] = useState<string>("");
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(new Set());
  const [proxyId, setProxyId] = useState<string>("");
  const [startUrl, setStartUrl] = useState("");

  useEffect(() => {
    if (profile) {
      setName(profile.name);
      setNote(profile.note || "");
      setFolderId(profile.folder_id || "");
      setProxyId(profile.proxy_id || "");
      setStartUrl(profile.start_url || "");
    } else {
      setName("");
      setNote("");
      setFolderId("");
      setSelectedTagIds(new Set());
      setProxyId("");
      setStartUrl("");
    }
  }, [profile, isOpen]);

  const handleSave = () => {
    onSave({
      name,
      note: note || undefined,
      folder_id: folderId || undefined,
      tag_ids: Array.from(selectedTagIds),
      proxy_id: proxyId || undefined,
      start_url: startUrl || undefined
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-40 flex">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative ml-auto w-full max-w-md h-full bg-iris-bg-raised border-l border-iris-border flex flex-col">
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

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Profile name" />
          <Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" />
          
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

          <Select
            label="Proxy"
            value={proxyId}
            onChange={(e) => setProxyId(e.target.value)}
            options={[
              { value: "", label: "None" },
              ...proxies.map((p) => ({ value: p.id, label: p.label }))
            ]}
          />

          <Input label="Start URL" value={startUrl} onChange={(e) => setStartUrl(e.target.value)} placeholder="https://example.com" />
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
    </div>
  );
}
