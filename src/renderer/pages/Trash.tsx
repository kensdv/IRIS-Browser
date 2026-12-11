import React, { useState, useEffect } from "react";
import { Button, Badge, EmptyState, Table, Checkbox } from "../components/ui";
import { Trash2, RotateCcw, AlertTriangle } from "lucide-react";
import type { Profile } from "../../../shared/ipc";

export function Trash() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedProfileIds, setSelectedProfileIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadTrash();
  }, []);

  const loadTrash = async () => {
    setProfiles(await window.iris.profiles.list(true));
  };

  const handleRestore = async (id: string) => {
    await window.iris.profiles.restore(id);
    loadTrash();
  };

  const handlePurge = async (id: string) => {
    if (confirm("Permanently delete this profile? This cannot be undone.")) {
      await window.iris.profiles.purge(id);
      loadTrash();
    }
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

  const handleBulkRestore = async () => {
    for (const id of selectedProfileIds) {
      await window.iris.profiles.restore(id);
    }
    setSelectedProfileIds(new Set());
    loadTrash();
  };

  const handleBulkPurge = async () => {
    if (confirm(`Permanently delete ${selectedProfileIds.size} profile(s)? This cannot be undone.`)) {
      await window.iris.profiles.batchPurge(Array.from(selectedProfileIds));
      setSelectedProfileIds(new Set());
      loadTrash();
    }
  };

  const getDaysOld = (updatedAt: number) => {
    const days = Math.floor((Date.now() - updatedAt) / (24 * 60 * 60 * 1000));
    return days;
  };

  if (profiles.length === 0) {
    return (
      <EmptyState
        title="Trash is empty"
        description="Soft-deleted profiles will appear here."
      />
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 overflow-auto p-4">
        <Table
          columns={[
            { key: "select", label: "" },
            { key: "name", label: "Name" },
            { key: "deleted", label: "Deleted" },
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
              <div>
                <div className="font-medium text-iris-text">{profile.name}</div>
                {profile.note && <div className="text-xs text-iris-text-dim">{profile.note}</div>}
              </div>
            ),
            deleted: (
              <div className="flex items-center gap-2">
                <span className="text-sm text-iris-text-dim">
                  {getDaysOld(profile.updated_at)} days ago
                </span>
                {getDaysOld(profile.updated_at) >= 25 && (
                  <Badge variant="warn" className="text-xs">
                    <AlertTriangle className="w-3 h-3 mr-1" />
                    Expiring soon
                  </Badge>
                )}
              </div>
            ),
            actions: (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleRestore(profile.id)}
                  className="p-1 text-iris-text-dim hover:text-iris-success hover:bg-iris-bg-hover rounded transition-colors"
                  title="Restore"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handlePurge(profile.id)}
                  className="p-1 text-iris-text-dim hover:text-iris-danger hover:bg-iris-bg-hover rounded transition-colors"
                  title="Delete permanently"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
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
            <Button variant="secondary" size="sm" onClick={handleBulkRestore}>
              <RotateCcw className="w-4 h-4 mr-2" />
              Restore
            </Button>
            <Button variant="danger" size="sm" onClick={handleBulkPurge}>
              <Trash2 className="w-4 h-4 mr-2" />
              Delete Permanently
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
