import React, { useState, useEffect } from "react";
import { Button, Input, Badge, EmptyState, Table, Textarea, Modal } from "../components/ui";
import { Plus, Trash2, CheckCircle, XCircle, Upload, RefreshCw, Globe } from "lucide-react";
import type { Proxy, ProxyCheckResult } from "../../../shared/ipc";

export function Proxies() {
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const [importFormat, setImportFormat] = useState<"url" | "csv">("url");
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingProxy, setEditingProxy] = useState<Proxy | null>(null);
  const [editForm, setEditForm] = useState({ label: "", type: "http" as Proxy["type"], host: "", port: "", username: "", password: "" });

  useEffect(() => {
    loadProxies();
  }, []);

  const loadProxies = async () => {
    setProxies(await window.iris.proxies.list());
  };

  const handleCreate = () => {
    setEditForm({ label: "", type: "http", host: "", port: "", username: "", password: "" });
    setEditingProxy(null);
    setEditModalOpen(true);
  };

  const handleEdit = (proxy: Proxy) => {
    setEditForm({
      label: proxy.label,
      type: proxy.type,
      host: proxy.host,
      port: String(proxy.port),
      username: proxy.username || "",
      password: proxy.password || ""
    });
    setEditingProxy(proxy);
    setEditModalOpen(true);
  };

  const handleSave = async () => {
    const data = {
      label: editForm.label,
      type: editForm.type,
      host: editForm.host,
      port: parseInt(editForm.port, 10),
      username: editForm.username || undefined,
      password: editForm.password || undefined
    };

    if (editingProxy) {
      await window.iris.proxies.update(editingProxy.id, data);
    } else {
      await window.iris.proxies.create(data);
    }

    setEditModalOpen(false);
    loadProxies();
  };

  const handleDelete = async (id: string) => {
    await window.iris.proxies.delete(id);
    loadProxies();
  };

  const handleCheck = async (id: string) => {
    setChecking((prev) => new Set(prev).add(id));
    await window.iris.proxies.check(id);
    setChecking((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    loadProxies();
  };

  const handleCheckAll = async () => {
    setChecking(new Set(proxies.map((p) => p.id)));
    await window.iris.proxies.checkAll();
    setChecking(new Set());
    loadProxies();
  };

  const handleImport = async () => {
    const imported = await window.iris.proxies.importFromText(importText, importFormat);
    setImportModalOpen(false);
    setImportText("");
    loadProxies();
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(proxies.map((p) => p.id)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleSelect = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const getStatusBadge = (status: Proxy["last_status"]) => {
    const variants: Record<Proxy["last_status"], "success" | "warn" | "danger"> = {
      working: "success",
      not_working: "danger",
      unknown: "warn"
    };
    return <Badge variant={variants[status]}>{status}</Badge>;
  };

  if (proxies.length === 0) {
    return (
      <>
        <EmptyState
          title="No proxies configured"
          description="Add proxies to route traffic through different IPs."
          action={
            <div className="flex gap-2">
              <Button onClick={handleCreate}>Add Proxy</Button>
              <Button variant="secondary" onClick={() => setImportModalOpen(true)}>Import</Button>
            </div>
          }
        />
        <Modal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} title="Import Proxies">
          <div className="space-y-4">
            <div>
              <label className="block text-xs text-iris-text-dim mb-2">Format</label>
              <select
                value={importFormat}
                onChange={(e) => setImportFormat(e.target.value as "url" | "csv")}
                className="w-full px-3 py-2 bg-iris-bg-base border border-iris-border rounded text-iris-text"
              >
                <option value="url">URL (type://user:pass@host:port)</option>
                <option value="csv">CSV (label,type,host,port,username,password)</option>
              </select>
            </div>
            <Textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={importFormat === "url" ? "http://user:pass@127.0.0.1:8080\nsocks5://user:pass@127.0.0.1:1080" : "US Proxy,http,127.0.0.1,8080,user,pass"}
              rows={10}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setImportModalOpen(false)}>Cancel</Button>
              <Button onClick={handleImport}>Import</Button>
            </div>
          </div>
        </Modal>
        <Modal isOpen={editModalOpen} onClose={() => setEditModalOpen(false)} title={editingProxy ? "Edit Proxy" : "Add Proxy"}>
          <div className="space-y-4">
            <Input label="Label" value={editForm.label} onChange={(e) => setEditForm({ ...editForm, label: e.target.value })} />
            <select
              value={editForm.type}
              onChange={(e) => setEditForm({ ...editForm, type: e.target.value as Proxy["type"] })}
              className="w-full px-3 py-2 bg-iris-bg-base border border-iris-border rounded text-iris-text"
            >
              <option value="http">HTTP</option>
              <option value="https">HTTPS</option>
              <option value="socks4">SOCKS4</option>
              <option value="socks5">SOCKS5</option>
            </select>
            <Input label="Host" value={editForm.host} onChange={(e) => setEditForm({ ...editForm, host: e.target.value })} />
            <Input label="Port" value={editForm.port} onChange={(e) => setEditForm({ ...editForm, port: e.target.value })} type="number" />
            <Input label="Username (optional)" value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value })} />
            <Input label="Password (optional)" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} type="password" />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditModalOpen(false)}>Cancel</Button>
              <Button onClick={handleSave}>Save</Button>
            </div>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between mb-4">
        <div className="flex gap-2">
          <Button onClick={handleCreate}>
            <Plus className="w-4 h-4 mr-2" />
            Add Proxy
          </Button>
          <Button variant="secondary" onClick={() => setImportModalOpen(true)}>
            <Upload className="w-4 h-4 mr-2" />
            Import
          </Button>
          <Button variant="ghost" onClick={handleCheckAll} disabled={checking.size > 0}>
            <RefreshCw className={`w-4 h-4 mr-2 ${checking.size > 0 ? "animate-spin" : ""}`} />
            Check All
          </Button>
        </div>
      </div>

      <Table
        columns={[
          { key: "select", label: "" },
          { key: "label", label: "Label" },
          { key: "type", label: "Type" },
          { key: "address", label: "Host:Port" },
          { key: "auth", label: "Auth" },
          { key: "status", label: "Status" },
          { key: "lastChecked", label: "Last Checked" },
          { key: "actions", label: "" }
        ]}
        data={proxies.map((proxy) => ({
          select: (
            <input
              type="checkbox"
              checked={selectedIds.has(proxy.id)}
              onChange={(e) => handleSelect(proxy.id, e.target.checked)}
            />
          ),
          label: <span className="font-medium text-iris-text">{proxy.label}</span>,
          type: <Badge variant="default">{proxy.type.toUpperCase()}</Badge>,
          address: <span className="text-sm text-iris-text-dim">{proxy.host}:{proxy.port}</span>,
          auth: proxy.username ? <Badge variant="gold">Yes</Badge> : <span className="text-xs text-iris-text-dim">No</span>,
          status: getStatusBadge(proxy.last_status),
          lastChecked: (
            <span className="text-sm text-iris-text-dim">
              {proxy.last_checked_at ? new Date(proxy.last_checked_at).toLocaleString() : "Never"}
            </span>
          ),
          actions: (
            <div className="flex items-center gap-1">
              <button
                onClick={() => handleCheck(proxy.id)}
                disabled={checking.has(proxy.id)}
                className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors disabled:opacity-50"
                title="Check"
              >
                <RefreshCw className={`w-4 h-4 ${checking.has(proxy.id) ? "animate-spin" : ""}`} />
              </button>
              <button
                onClick={() => handleEdit(proxy)}
                className="p-1 text-iris-text-dim hover:text-iris-text hover:bg-iris-bg-hover rounded transition-colors"
                title="Edit"
              >
                <Globe className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleDelete(proxy.id)}
                className="p-1 text-iris-text-dim hover:text-iris-danger hover:bg-iris-bg-hover rounded transition-colors"
                title="Delete"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )
        }))}
      />

      {selectedIds.size > 0 && (
        <div className="flex items-center justify-between mt-4 p-2 bg-iris-bg-raised border border-iris-border rounded">
          <span className="text-sm text-iris-text-dim">{selectedIds.size} selected</span>
          <Button variant="danger" size="sm" onClick={() => {
            selectedIds.forEach((id) => handleDelete(id));
            setSelectedIds(new Set());
          }}>
            Delete Selected
          </Button>
        </div>
      )}

      <Modal isOpen={importModalOpen} onClose={() => setImportModalOpen(false)} title="Import Proxies">
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-iris-text-dim mb-2">Format</label>
            <select
              value={importFormat}
              onChange={(e) => setImportFormat(e.target.value as "url" | "csv")}
              className="w-full px-3 py-2 bg-iris-bg-base border border-iris-border rounded text-iris-text"
            >
              <option value="url">URL (type://user:pass@host:port)</option>
              <option value="csv">CSV (label,type,host,port,username,password)</option>
            </select>
          </div>
          <Textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={importFormat === "url" ? "http://user:pass@127.0.0.1:8080\nsocks5://user:pass@127.0.0.1:1080" : "US Proxy,http,127.0.0.1,8080,user,pass"}
            rows={10}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setImportModalOpen(false)}>Cancel</Button>
            <Button onClick={handleImport}>Import</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={editModalOpen} onClose={() => setEditModalOpen(false)} title={editingProxy ? "Edit Proxy" : "Add Proxy"}>
        <div className="space-y-4">
          <Input label="Label" value={editForm.label} onChange={(e) => setEditForm({ ...editForm, label: e.target.value })} />
          <select
            value={editForm.type}
            onChange={(e) => setEditForm({ ...editForm, type: e.target.value as Proxy["type"] })}
            className="w-full px-3 py-2 bg-iris-bg-base border border-iris-border rounded text-iris-text"
          >
            <option value="http">HTTP</option>
            <option value="https">HTTPS</option>
            <option value="socks4">SOCKS4</option>
            <option value="socks5">SOCKS5</option>
          </select>
          <Input label="Host" value={editForm.host} onChange={(e) => setEditForm({ ...editForm, host: e.target.value })} />
          <Input label="Port" value={editForm.port} onChange={(e) => setEditForm({ ...editForm, port: e.target.value })} type="number" />
          <Input label="Username (optional)" value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value })} />
          <Input label="Password (optional)" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} type="password" />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSave}>Save</Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
