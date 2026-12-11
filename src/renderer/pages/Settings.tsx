import React, { useState, useEffect } from "react";
import { Button, Input, Badge, EmptyState, Table } from "../components/ui";
import { Plus, Trash2, Folder as FolderIcon, Tag as TagIcon, X, Edit2 } from "lucide-react";
import type { Folder, Tag } from "../../../shared/ipc";

export function Settings() {
  const [activeTab, setActiveTab] = useState<"folders" | "tags">("folders");
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tagUsage, setTagUsage] = useState<Map<string, number>>(new Map());
  
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState("#6366f1");
  
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [tagName, setTagName] = useState("");
  const [tagColor, setTagColor] = useState("#6366f1");

  const colors = [
    "#6366f1", "#8b5cf6", "#d946ef", "#ec4899", "#f43f5e",
    "#f97316", "#eab308", "#84cc16", "#22c55e", "#14b8a6",
    "#06b6d4", "#3b82f6", "#64748b"
  ];

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const [foldersData, tagsData] = await Promise.all([
      window.iris.folders.list(),
      window.iris.tags.list()
    ]);
    setFolders(foldersData);
    setTags(tagsData);
    
    const usageMap = new Map<string, number>();
    for (const tag of tagsData) {
      usageMap.set(tag.id, await window.iris.tags.getUsage(tag.id));
    }
    setTagUsage(usageMap);
  };

  const handleSaveFolder = async () => {
    if (!folderName.trim()) return;
    
    if (editingFolder) {
      await window.iris.folders.update(editingFolder.id, { name: folderName, color: folderColor });
    } else {
      await window.iris.folders.create({ name: folderName, color: folderColor });
    }
    
    setFolderModalOpen(false);
    setEditingFolder(null);
    setFolderName("");
    setFolderColor("#6366f1");
    loadData();
  };

  const handleDeleteFolder = async (id: string) => {
    if (confirm("Delete this folder? Profiles will be moved to Ungrouped.")) {
      await window.iris.folders.delete(id);
      loadData();
    }
  };

  const handleEditFolder = (folder: Folder) => {
    setEditingFolder(folder);
    setFolderName(folder.name);
    setFolderColor(folder.color);
    setFolderModalOpen(true);
  };

  const handleSaveTag = async () => {
    if (!tagName.trim()) return;
    
    if (editingTag) {
      await window.iris.tags.update(editingTag.id, { name: tagName, color: tagColor });
    } else {
      await window.iris.tags.create({ name: tagName, color: tagColor });
    }
    
    setTagModalOpen(false);
    setEditingTag(null);
    setTagName("");
    setTagColor("#6366f1");
    loadData();
  };

  const handleDeleteTag = async (id: string) => {
    const usage = tagUsage.get(id) || 0;
    if (usage > 0) {
      if (!confirm(`This tag is used by ${usage} profile(s). Delete anyway?`)) {
        return;
      }
    }
    await window.iris.tags.delete(id);
    loadData();
  };

  const handleEditTag = (tag: Tag) => {
    setEditingTag(tag);
    setTagName(tag.name);
    setTagColor(tag.color);
    setTagModalOpen(true);
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex border-b border-iris-border">
        <button
          onClick={() => setActiveTab("folders")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "folders"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          Folders
        </button>
        <button
          onClick={() => setActiveTab("tags")}
          className={`px-4 py-2 text-sm font-medium transition-colors ${
            activeTab === "tags"
              ? "text-iris-text border-b-2 border-iris-accent bg-iris-bg-raised"
              : "text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover"
          }`}
        >
          Tags
        </button>
      </div>

      <div className="flex-1 overflow-auto p-4">
        {activeTab === "folders" ? (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-medium text-iris-text">Folders</h2>
              <Button size="sm" onClick={() => {
                setEditingFolder(null);
                setFolderName("");
                setFolderColor("#6366f1");
                setFolderModalOpen(true);
              }}>
                <Plus className="w-4 h-4 mr-2" />
                New Folder
              </Button>
            </div>

            {folders.length === 0 ? (
              <EmptyState
                title="No folders yet"
                description="Create folders to organize your profiles."
              />
            ) : (
              <Table
                columns={[
                  { key: "name", label: "Name" },
                  { key: "color", label: "Color" },
                  { key: "actions", label: "" }
                ]}
                data={folders.map((folder) => ({
                  name: (
                    <div className="flex items-center gap-2">
                      <FolderIcon className="w-4 h-4" style={{ color: folder.color }} />
                      <span className="text-sm text-iris-text">{folder.name}</span>
                    </div>
                  ),
                  color: (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded" style={{ backgroundColor: folder.color }} />
                      <span className="text-xs text-iris-text-dim font-mono">{folder.color}</span>
                    </div>
                  ),
                  actions: (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleEditFolder(folder)}
                        className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors"
                        title="Edit"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteFolder(folder.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-danger hover:bg-iris-bg-hover rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                }))}
              />
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-medium text-iris-text">Tags</h2>
              <Button size="sm" onClick={() => {
                setEditingTag(null);
                setTagName("");
                setTagColor("#6366f1");
                setTagModalOpen(true);
              }}>
                <Plus className="w-4 h-4 mr-2" />
                New Tag
              </Button>
            </div>

            {tags.length === 0 ? (
              <EmptyState
                title="No tags yet"
                description="Create tags to categorize your profiles."
              />
            ) : (
              <Table
                columns={[
                  { key: "name", label: "Name" },
                  { key: "color", label: "Color" },
                  { key: "usage", label: "Usage" },
                  { key: "actions", label: "" }
                ]}
                data={tags.map((tag) => ({
                  name: (
                    <div className="flex items-center gap-2">
                      <TagIcon className="w-4 h-4" style={{ color: tag.color }} />
                      <span className="text-sm text-iris-text">{tag.name}</span>
                    </div>
                  ),
                  color: (
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded" style={{ backgroundColor: tag.color }} />
                      <span className="text-xs text-iris-text-dim font-mono">{tag.color}</span>
                    </div>
                  ),
                  usage: <span className="text-sm text-iris-text-dim">{(tagUsage.get(tag.id) || 0) + " profiles"}</span>,
                  actions: (
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleEditTag(tag)}
                        className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors"
                        title="Edit"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteTag(tag.id)}
                        className="p-1 text-iris-text-dim hover:text-iris-danger hover:bg-iris-bg-hover rounded transition-colors"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )
                }))}
              />
            )}
          </div>
        )}
      </div>

      {folderModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-md w-full">
            <h2 className="text-lg font-medium text-iris-text mb-4">
              {editingFolder ? "Edit Folder" : "New Folder"}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-iris-text-dim mb-1 block">Name</label>
                <Input
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  placeholder="Folder name"
                />
              </div>
              <div>
                <label className="text-xs text-iris-text-dim mb-2 block">Color</label>
                <div className="flex flex-wrap gap-2">
                  {colors.map((color) => (
                    <button
                      key={color}
                      onClick={() => setFolderColor(color)}
                      className={`w-8 h-8 rounded border-2 transition-colors ${
                        folderColor === color ? "border-iris-gold" : "border-transparent"
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="ghost" onClick={() => setFolderModalOpen(false)}>Cancel</Button>
                <Button onClick={handleSaveFolder}>Save</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tagModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-iris-bg-raised border border-iris-border rounded-lg p-6 max-w-md w-full">
            <h2 className="text-lg font-medium text-iris-text mb-4">
              {editingTag ? "Edit Tag" : "New Tag"}
            </h2>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-iris-text-dim mb-1 block">Name</label>
                <Input
                  value={tagName}
                  onChange={(e) => setTagName(e.target.value)}
                  placeholder="Tag name"
                />
              </div>
              <div>
                <label className="text-xs text-iris-text-dim mb-2 block">Color</label>
                <div className="flex flex-wrap gap-2">
                  {colors.map((color) => (
                    <button
                      key={color}
                      onClick={() => setTagColor(color)}
                      className={`w-8 h-8 rounded border-2 transition-colors ${
                        tagColor === color ? "border-iris-gold" : "border-transparent"
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-4">
                <Button variant="ghost" onClick={() => setTagModalOpen(false)}>Cancel</Button>
                <Button onClick={handleSaveTag}>Save</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
