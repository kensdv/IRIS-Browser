import React, { useState, useEffect } from "react";
import { Button, Input, EmptyState, Select, Badge } from "../components/ui";
import { Download, Trash2, Filter } from "lucide-react";
import type { ActionLog, Profile } from "../../../shared/ipc";

export function Log() {
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [profileFilter, setProfileFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    const [logsData, profilesData] = await Promise.all([
      window.iris.log.list(500),
      window.iris.profiles.list()
    ]);
    setLogs(logsData);
    setProfiles(profilesData);
  };

  const handleExportCSV = async () => {
    const csv = await window.iris.log.exportCSV();
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `iris-log-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClear = async () => {
    if (confirm("Clear all log entries?")) {
      await window.iris.log.clear();
      loadData();
    }
  };

  const filteredLogs = logs.filter((log) => {
    const matchesProfile = !profileFilter || log.profile_id === profileFilter;
    const matchesSearch = !searchQuery || 
      log.action.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (log.detail && log.detail.toLowerCase().includes(searchQuery.toLowerCase()));
    return matchesProfile && matchesSearch;
  });

  const getProfileName = (profileId: string | undefined) => {
    if (!profileId) return "System";
    const profile = profiles.find((p) => p.id === profileId);
    return profile?.name || "Unknown";
  };

  const getActionBadge = (action: string) => {
    const variant: "success" | "warn" | "danger" | "default" | "gold" = 
      action.includes("create") ? "success" :
      action.includes("delete") ? "danger" :
      action.includes("launch") ? "gold" :
      action.includes("stop") ? "warn" :
      "default";
    return <Badge variant={variant} className="text-xs">{action}</Badge>;
  };

  const formatDate = (ts: number) => {
    return new Date(ts).toLocaleString();
  };

  if (logs.length === 0) {
    return (
      <EmptyState
        title="No log entries yet"
        description="Actions will be logged here as you use IRIS."
      />
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-iris-border bg-iris-bg-raised">
        <div className="flex items-center gap-2 flex-1">
          <Filter className="w-4 h-4 text-iris-text-dim" />
          <Select
            value={profileFilter}
            onChange={(e) => setProfileFilter(e.target.value)}
            options={[
              { value: "", label: "All profiles" },
              ...profiles.map((p) => ({ value: p.id, label: p.name }))
            ]}
            className="w-48"
          />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search logs..."
            className="w-64"
          />
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={handleExportCSV}>
            <Download className="w-4 h-4 mr-2" />
            Export CSV
          </Button>
          <Button variant="ghost" size="sm" onClick={handleClear}>
            <Trash2 className="w-4 h-4 mr-2" />
            Clear
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <div className="divide-y divide-iris-border">
          {filteredLogs.map((log) => (
            <div key={log.id} className="px-4 py-3 hover:bg-iris-bg-hover transition-colors">
              <div className="flex items-start gap-3">
                <div className="text-xs text-iris-text-dim whitespace-nowrap pt-1">
                  {formatDate(log.ts)}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    {getActionBadge(log.action)}
                    <span className="text-sm text-iris-text">{getProfileName(log.profile_id)}</span>
                  </div>
                  {log.detail && (
                    <div className="text-xs text-iris-text-dim">{log.detail}</div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
