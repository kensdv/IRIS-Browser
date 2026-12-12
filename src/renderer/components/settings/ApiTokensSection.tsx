import React, { useEffect, useState } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  Key,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2
} from "lucide-react";
import { Badge, Button, Input, Modal, Toggle } from "../ui";
import {
  PermissionGrid,
  SettingsRow,
  SettingsSection,
  formatRelative,
  maskToken,
  type PermissionOption
} from "./primitives";
import type { ApiToken } from "../../../shared/ipc";

const API_PERMISSIONS: PermissionOption[] = [
  { key: "profiles", label: "Profiles", hint: "Read and manage browser profiles" },
  { key: "actions", label: "Actions", hint: "Start, stop and automate profiles" },
  { key: "folders", label: "Folders", hint: "Read and manage folders" },
  { key: "tags", label: "Tags", hint: "Read and manage tags" },
  { key: "team", label: "Team", hint: "Members and workspaces" },
  { key: "log", label: "Action log", hint: "Read the activity log" }
];

const PERMISSION_LABELS: Record<string, string> = Object.fromEntries(
  API_PERMISSIONS.map((permission) => [permission.key, permission.label])
);

function permissionsFromJson(raw?: string): Record<string, boolean> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Object.fromEntries(parsed.map((key) => [String(key), true]));
    }
    if (parsed && typeof parsed === "object") {
      return Object.fromEntries(
        Object.entries(parsed as Record<string, unknown>).map(([key, value]) => [key, !!value])
      );
    }
  } catch {
    return {};
  }
  return {};
}

function summarizePermissions(raw?: string): string {
  const permissions = permissionsFromJson(raw);
  const labels = Object.keys(permissions)
    .filter((key) => permissions[key])
    .map((key) => PERMISSION_LABELS[key] ?? key);
  return labels.length ? labels.join(", ") : "Full access";
}

function tokenValue(token: ApiToken): string {
  return token.token || "";
}

export function ApiTokensSection() {
  const [tokens, setTokens] = useState<ApiToken[]>([]);
  const [legacyToken, setLegacyToken] = useState("");
  const [apiEnabled, setApiEnabled] = useState(true);
  const [apiPort, setApiPort] = useState(50325);
  const [newPort, setNewPort] = useState(50325);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPermissions, setNewPermissions] = useState<Record<string, boolean>>({
    profiles: true,
    actions: true,
    folders: true,
    tags: true
  });
  const [createdToken, setCreatedToken] = useState<{ name: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [tokenList, legacy, enabled, port] = await Promise.all([
      window.iris.apiTokens.list().catch(() => [] as ApiToken[]),
      window.iris.api.getToken().catch(() => ""),
      window.iris.api.isEnabled().catch(() => true),
      window.iris.api.getPort().catch(() => 50325)
    ]);
    setTokens(tokenList);
    setLegacyToken(legacy);
    setApiEnabled(enabled);
    setApiPort(port);
    setNewPort(port);
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), 1600);
    } catch {
      flash("Could not copy to clipboard.");
    }
  };

  const toggleReveal = (id: string) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleApi = async () => {
    const next = !apiEnabled;
    setApiEnabled(next);
    await window.iris.api.setEnabled(next);
    flash("API setting updated. Restart IRIS for changes to take effect.");
  };

  const handleSavePort = async () => {
    if (!Number.isFinite(newPort) || newPort < 1024 || newPort > 65535) {
      flash("Enter a port between 1024 and 65535.");
      return;
    }
    await window.iris.api.setPort(newPort);
    setApiPort(newPort);
    flash("Port updated. Restart IRIS for changes to take effect.");
  };

  const openCreate = () => {
    setNewName("");
    setNewPermissions({ profiles: true, actions: true, folders: true, tags: true });
    setCreateOpen(true);
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const created = await window.iris.apiTokens.create({
        name,
        permissions_json: JSON.stringify(newPermissions)
      });
      setCreateOpen(false);
      setCreatedToken({ name: created.name, token: tokenValue(created) });
      await load();
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async (token: ApiToken) => {
    if (!confirm(`Regenerate the token for "${token.name}"? Existing connections using it will fail.`)) {
      return;
    }
    const updated = await window.iris.apiTokens.regenerate(token.id);
    await load();
    if (updated) setCreatedToken({ name: updated.name, token: tokenValue(updated) });
  };

  const handleDelete = async (token: ApiToken) => {
    if (!confirm(`Delete the token "${token.name}"? This cannot be undone.`)) return;
    await window.iris.apiTokens.delete(token.id);
    await load();
  };

  const handleRegenerateLegacy = async () => {
    if (!confirm("Regenerate the legacy API token? Existing connections using it will fail.")) return;
    const token = await window.iris.api.regenerateToken();
    setLegacyToken(token);
    flash("Legacy token regenerated.");
  };

  return (
    <div className="space-y-3">
      <SettingsSection
        title="API access"
        description="Allow local tools to control IRIS over HTTP and the CDP bridge."
        actions={
          <Badge variant={apiEnabled ? "success" : "muted"}>
            {apiEnabled ? "Enabled" : "Disabled"}
          </Badge>
        }
      >
        <SettingsRow
          title="Enable local API"
          description="Exposes the REST API and WebSocket CDP bridge on this machine only."
        >
          <Toggle checked={apiEnabled} onChange={handleToggleApi} />
        </SettingsRow>
        <SettingsRow
          title="Local port"
          description={`Currently listening on ${apiPort}. Restart IRIS after changing the port.`}
        >
          <div className="flex items-center gap-2">
            <Input
              type="number"
              min={1024}
              max={65535}
              value={newPort}
              onChange={(event) => setNewPort(parseInt(event.target.value, 10) || 50325)}
              className="w-28"
            />
            <Button size="sm" onClick={handleSavePort}>
              Save
            </Button>
          </div>
        </SettingsRow>
        <SettingsRow
          title="Rate limit"
          description="60 requests per minute · 3,600 requests per hour, per token."
        >
          <Badge variant="outline">Local only</Badge>
        </SettingsRow>
        {notice && (
          <p className="mt-2 rounded-md border border-iris-info/30 bg-iris-info-soft px-3 py-2 text-xs text-iris-info">
            {notice}
          </p>
        )}
      </SettingsSection>

      <SettingsSection
        title="API tokens"
        description="Scoped tokens for scripts, integrations and teammates. Tokens are shown once at creation."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" />
            Create token
          </Button>
        }
      >
        {tokens.length === 0 ? (
          <div className="rounded-md border border-dashed border-iris-border px-4 py-8 text-center">
            <Key className="mx-auto mb-2 h-5 w-5 text-iris-text-muted" />
            <p className="text-[13px] font-medium text-iris-text">No API tokens yet</p>
            <p className="mt-0.5 text-xs text-iris-text-dim">
              Create a scoped token, or use the legacy token below.
            </p>
          </div>
        ) : (
          <div className="iris-scroll overflow-x-auto rounded-md border border-iris-border">
            <table className="w-full min-w-[720px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-iris-border bg-iris-bg-inset text-[11px] uppercase tracking-[0.08em] text-iris-text-muted">
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Token</th>
                  <th className="px-3 py-2 font-medium">Permissions</th>
                  <th className="px-3 py-2 font-medium">Last used</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tokens.map((token) => {
                  const isRevealed = revealed.has(token.id);
                  return (
                    <tr
                      key={token.id}
                      className="border-b border-iris-border last:border-b-0 hover:bg-iris-bg-hover/60"
                    >
                      <td className="px-3 py-2.5 font-medium text-iris-text">{token.name}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <code className="max-w-[220px] truncate rounded bg-iris-bg-inset px-2 py-1 font-mono text-[11px] text-iris-text-dim">
                            {isRevealed ? tokenValue(token) : maskToken(tokenValue(token))}
                          </code>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={isRevealed ? "Hide token" : "Reveal token"}
                            title={isRevealed ? "Hide token" : "Reveal token"}
                            onClick={() => toggleReveal(token.id)}
                          >
                            {isRevealed ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label="Copy token"
                            title="Copy token"
                            onClick={() => copy(tokenValue(token), token.id)}
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          {copied === token.id && (
                            <span className="text-[11px] text-iris-success">Copied</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-iris-text-dim">
                        {summarizePermissions(token.permissions_json)}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-iris-text-dim">
                        {formatRelative(token.last_used_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRegenerate(token)}
                            title="Regenerate token"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            Regenerate
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(token)}
                            title="Delete token"
                            className="text-iris-danger hover:bg-iris-danger-soft hover:text-iris-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-3 rounded-md border border-iris-border bg-iris-bg-inset/60 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[13px] font-medium text-iris-text">
                <ShieldCheck className="h-3.5 w-3.5 text-iris-text-muted" />
                Legacy bearer token
              </div>
              <p className="mt-0.5 text-xs text-iris-text-dim">
                Used by older integrations. Prefer scoped tokens above.
              </p>
              <div className="mt-1.5 flex items-center gap-1.5">
                <code className="max-w-[320px] truncate rounded bg-iris-bg-raised px-2 py-1 font-mono text-[11px] text-iris-text-dim">
                  {legacyToken ? maskToken(legacyToken) : "No legacy token"}
                </code>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => copy(legacyToken, "legacy")}
                  title="Copy legacy token"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copied === "legacy" ? "Copied" : "Copy"}
                </Button>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={handleRegenerateLegacy}>
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate
            </Button>
          </div>
        </div>
      </SettingsSection>

      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create API token"
        description="Give the token a name and choose what it may access."
        size="md"
      >
        <div className="space-y-4">
          <Input
            label="Token name"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="e.g. CI pipeline"
            autoFocus
          />
          <div>
            <div className="mb-1.5 text-xs font-medium text-iris-text-dim">Permissions</div>
            <PermissionGrid
              options={API_PERMISSIONS}
              value={newPermissions}
              onChange={setNewPermissions}
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={busy || !newName.trim()}>
              {busy ? "Creating..." : "Create token"}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={!!createdToken}
        onClose={() => setCreatedToken(null)}
        title="Token created"
        description="Copy it now — for security, it is shown only once."
        size="md"
      >
        <div className="space-y-3">
          <div className="rounded-md border border-iris-border bg-iris-bg-inset px-3 py-2">
            <div className="text-[11px] uppercase tracking-[0.08em] text-iris-text-muted">
              {createdToken?.name}
            </div>
            <code className="mt-1 block break-all font-mono text-[12px] text-iris-text">
              {createdToken?.token}
            </code>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => copy(createdToken?.token ?? "", "created")}
            >
              <Copy className="h-3.5 w-3.5" />
              {copied === "created" ? "Copied" : "Copy token"}
            </Button>
            <Button onClick={() => setCreatedToken(null)}>Done</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
