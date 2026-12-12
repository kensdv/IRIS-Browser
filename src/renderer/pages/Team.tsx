import React, { useEffect, useMemo, useState } from "react";
import {
  Crown,
  Folder as FolderIcon,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users
} from "lucide-react";
import {
  Badge,
  Button,
  IconButton,
  Input,
  Modal,
  PageHeader
} from "../components/ui";
import { cn } from "../lib/utils";
import {
  PermissionGrid,
  SettingsSection,
  formatTimestamp,
  type PermissionOption
} from "../components/settings/primitives";
import type { Folder, TeamMember, Workspace } from "../../shared/ipc";

const MAX_MEMBERS = 5;

const PROFILE_PERMISSIONS: PermissionOption[] = [
  { key: "profiles.edit", label: "Edit profiles" },
  { key: "profiles.create", label: "Create profiles" },
  { key: "profiles.delete", label: "Delete profiles" },
  { key: "profiles.transfer", label: "Transfer profiles" },
  { key: "profiles.clone", label: "Clone profiles" }
];

const WORKSPACE_PERMISSIONS: PermissionOption[] = [
  { key: "proxies", label: "Proxies & VPN" },
  { key: "templates", label: "Templates" },
  { key: "extensions", label: "Extensions" },
  { key: "tasks", label: "Tasks" },
  { key: "folders.manage", label: "Manage folders" },
  { key: "tags.manage", label: "Manage tags" },
  { key: "team.manage", label: "Manage team" },
  { key: "log.view", label: "Action log" }
];

const ALL_PERMISSIONS = [...PROFILE_PERMISSIONS, ...WORKSPACE_PERMISSIONS];

function parseRecord(raw?: string): Record<string, boolean> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value)) {
      return Object.fromEntries(value.map((key) => [String(key), true]));
    }
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, flag]) => [key, !!flag])
      );
    }
  } catch {
    return {};
  }
  return {};
}

function parseIds(raw?: string): string[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value)) return value.map(String);
  } catch {
    return [];
  }
  return [];
}

function accessSummary(member: TeamMember): string {
  const permissions = parseRecord(member.permissions_json);
  const folderIds = parseIds(member.folder_ids_json);
  const permissionCount = Object.values(permissions).filter(Boolean).length;
  const parts = [
    permissionCount === ALL_PERMISSIONS.length
      ? "Full permissions"
      : permissionCount > 0
        ? `${permissionCount} permission${permissionCount === 1 ? "" : "s"}`
        : "No permissions",
    folderIds.length > 0
      ? `${folderIds.length} folder${folderIds.length === 1 ? "" : "s"}`
      : "No folder access"
  ];
  return parts.join(" · ");
}

const STATUS_VARIANT: Record<TeamMember["status"], "success" | "warn" | "muted"> = {
  active: "success",
  invited: "warn",
  disabled: "muted"
};

interface MemberModalState {
  mode: "invite" | "edit";
  member?: TeamMember;
  email: string;
  permissions: Record<string, boolean>;
  folderIds: string[];
}

interface WorkspaceModalState {
  email: string;
  label: string;
}

export function Team() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [memberModal, setMemberModal] = useState<MemberModalState | null>(null);
  const [workspaceModal, setWorkspaceModal] = useState<WorkspaceModalState | null>(null);
  const [busy, setBusy] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    const [memberList, workspaceList, folderList] = await Promise.all([
      window.iris.team.listMembers().catch(() => [] as TeamMember[]),
      window.iris.team.listWorkspaces().catch(() => [] as Workspace[]),
      window.iris.folders.list().catch(() => [] as Folder[])
    ]);
    setMembers(memberList);
    setWorkspaces(workspaceList);
    setFolders(folderList);
  };

  useEffect(() => {
    load();
  }, []);

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const activeCount = useMemo(
    () => members.filter((member) => member.status === "active").length,
    [members]
  );
  const activeWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.active === 1),
    [workspaces]
  );

  const openInvite = () => {
    setMemberModal({
      mode: "invite",
      email: "",
      permissions: {
        "profiles.edit": true,
        "profiles.create": true,
        proxies: true,
        templates: true
      },
      folderIds: []
    });
  };

  const openEdit = (member: TeamMember) => {
    setMemberModal({
      mode: "edit",
      member,
      email: member.email,
      permissions: parseRecord(member.permissions_json),
      folderIds: parseIds(member.folder_ids_json)
    });
  };

  const handleSaveMember = async () => {
    if (!memberModal) return;
    const email = memberModal.email.trim();
    if (!email || !email.includes("@")) {
      flash("Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      const permissionsJson = JSON.stringify(memberModal.permissions);
      const folderIdsJson = JSON.stringify(memberModal.folderIds);
      if (memberModal.mode === "invite") {
        await window.iris.team.createMember({
          email,
          role: "member",
          status: "invited",
          permissions_json: permissionsJson,
          folder_ids_json: folderIdsJson
        });
        flash(`Invite sent to ${email}.`);
      } else if (memberModal.member) {
        await window.iris.team.updateMember(memberModal.member.id, {
          email,
          permissions_json: permissionsJson,
          folder_ids_json: folderIdsJson
        });
        flash("Member permissions updated.");
      }
      setMemberModal(null);
      await load();
      window.dispatchEvent(new CustomEvent("iris:data-changed"));
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (member: TeamMember) => {
    if (!confirm(`Remove ${member.email} from the workspace?`)) return;
    await window.iris.team.deleteMember(member.id);
    await load();
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
  };

  const handleCreateWorkspace = async () => {
    if (!workspaceModal) return;
    const email = workspaceModal.email.trim();
    const label = workspaceModal.label.trim();
    if (!email || !label) {
      flash("Enter an email and a label.");
      return;
    }
    setBusy(true);
    try {
      await window.iris.team.createWorkspace({
        email,
        label,
        active: workspaces.length === 0
      });
      setWorkspaceModal(null);
      await load();
      window.dispatchEvent(new CustomEvent("iris:data-changed"));
      flash("Workspace added.");
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchWorkspace = async (workspace: Workspace) => {
    if (workspace.active === 1) return;
    if (
      !confirm(
        `Switch to "${workspace.label}" (${workspace.email})? All running profiles will stop first.`
      )
    ) {
      return;
    }
    setSwitchingId(workspace.id);
    try {
      await window.iris.browser.stopAll();
      await window.iris.team.activateWorkspace(workspace.id);
      await load();
      window.dispatchEvent(new CustomEvent("iris:data-changed"));
      flash(`Switched to ${workspace.label}.`);
    } finally {
      setSwitchingId(null);
    }
  };

  const handleDeleteWorkspace = async (workspace: Workspace) => {
    if (!confirm(`Remove the workspace "${workspace.label}"? This does not delete profiles.`)) {
      return;
    }
    await window.iris.team.deleteWorkspace(workspace.id);
    await load();
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
  };

  const toggleFolder = (folderId: string) => {
    setMemberModal((current) => {
      if (!current) return current;
      const has = current.folderIds.includes(folderId);
      return {
        ...current,
        folderIds: has
          ? current.folderIds.filter((id) => id !== folderId)
          : [...current.folderIds, folderId]
      };
    });
  };

  const atLimit = members.length >= MAX_MEMBERS;

  return (
    <div className="iris-scroll h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-5 pb-12 pt-4">
        <PageHeader
          eyebrow="Workspace"
          title="Team"
          subtitle="Invite teammates, scope their access and switch between saved workspaces."
          actions={
            <>
              <Badge variant="outline" className="gap-1.5 px-2.5 py-1 text-[12px]">
                <Users className="h-3.5 w-3.5" />
                {activeCount}/{MAX_MEMBERS} active
              </Badge>
              <Button onClick={openInvite} disabled={atLimit}>
                <UserPlus className="h-4 w-4" />
                Invite
              </Button>
            </>
          }
        />

        {notice && (
          <div className="mt-4 rounded-md border border-iris-success/30 bg-iris-success-soft px-3 py-2 text-xs text-iris-success">
            {notice}
          </div>
        )}

        <div className="mt-5 space-y-4">
          <SettingsSection
            title="Members"
            description="Seats are counted per workspace. Master accounts always keep full access."
            actions={
              <Button variant="secondary" size="sm" onClick={load}>
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh
              </Button>
            }
          >
            {members.length === 0 ? (
              <div className="rounded-md border border-dashed border-iris-border px-4 py-10 text-center">
                <Users className="mx-auto mb-2 h-5 w-5 text-iris-text-muted" />
                <p className="text-[13px] font-medium text-iris-text">No teammates yet</p>
                <p className="mt-0.5 text-xs text-iris-text-dim">
                  Invite someone to share folders and profiles.
                </p>
                <Button size="sm" className="mt-3" onClick={openInvite}>
                  <UserPlus className="h-3.5 w-3.5" />
                  Invite member
                </Button>
              </div>
            ) : (
              <div className="iris-scroll overflow-x-auto rounded-md border border-iris-border">
                <table className="w-full min-w-[820px] text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-iris-border bg-iris-bg-inset text-[11px] uppercase tracking-[0.08em] text-iris-text-muted">
                      <th className="px-3 py-2 font-medium">Email</th>
                      <th className="px-3 py-2 font-medium">Role</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                      <th className="px-3 py-2 font-medium">Joined</th>
                      <th className="px-3 py-2 font-medium">Access</th>
                      <th className="px-3 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => (
                      <tr
                        key={member.id}
                        className="border-b border-iris-border last:border-b-0 hover:bg-iris-bg-hover/60"
                      >
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="grid h-7 w-7 place-items-center rounded-full border border-iris-border bg-iris-bg-inset text-[11px] font-semibold uppercase text-iris-text-dim">
                              {member.email.slice(0, 2)}
                            </span>
                            <span className="truncate font-medium text-iris-text">{member.email}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          {member.role === "master" ? (
                            <Badge variant="gold" className="gap-1">
                              <Crown className="h-3 w-3" />
                              Master
                            </Badge>
                          ) : (
                            <Badge variant="outline">Member</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={STATUS_VARIANT[member.status]} className="capitalize">
                            {member.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-iris-text-dim">
                          {formatTimestamp(member.joined_at || member.created_at)}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-iris-text-dim">
                          {accessSummary(member)}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <IconButton
                              label={`Edit permissions for ${member.email}`}
                              size="sm"
                              onClick={() => openEdit(member)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </IconButton>
                            <IconButton
                              label={`Remove ${member.email}`}
                              size="sm"
                              onClick={() => handleRemoveMember(member)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </IconButton>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {atLimit && (
              <p className="mt-2 text-[11px] text-iris-text-muted">
                The {MAX_MEMBERS}-seat limit for this workspace is reached. Remove a member to invite
                another.
              </p>
            )}
          </SettingsSection>

          <SettingsSection
            title="Workspaces"
            description="Saved accounts on this machine. The active workspace is highlighted."
            actions={
              <Button variant="secondary" size="sm" onClick={() => setWorkspaceModal({ email: "", label: "" })}>
                <Plus className="h-3.5 w-3.5" />
                Add workspace
              </Button>
            }
          >
            {activeWorkspace && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-iris-accent/30 bg-iris-accent-soft px-3 py-2">
                <div className="flex items-center gap-2 text-[12px] text-iris-accent">
                  <span className="h-2 w-2 rounded-full bg-iris-accent" />
                  Current workspace: <strong className="font-semibold">{activeWorkspace.label}</strong>
                  <span className="text-iris-text-dim">({activeWorkspace.email})</span>
                </div>
                <Badge variant="default">Active</Badge>
              </div>
            )}
            {workspaces.length === 0 ? (
              <div className="rounded-md border border-dashed border-iris-border px-4 py-8 text-center">
                <FolderIcon className="mx-auto mb-2 h-5 w-5 text-iris-text-muted" />
                <p className="text-[13px] font-medium text-iris-text">No saved workspaces</p>
                <p className="mt-0.5 text-xs text-iris-text-dim">
                  Add an email and label to keep a separate workspace.
                </p>
              </div>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {workspaces.map((workspace) => {
                  const isActive = workspace.active === 1;
                  return (
                    <div
                      key={workspace.id}
                      className={cn(
                        "rounded-lg border px-3 py-3 transition-colors",
                        isActive
                          ? "border-iris-accent bg-iris-accent-soft"
                          : "border-iris-border bg-iris-bg-raised hover:border-iris-border-light"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "truncate text-[13px] font-semibold",
                                isActive ? "text-iris-accent" : "text-iris-text"
                              )}
                            >
                              {workspace.label}
                            </span>
                            {isActive && <Badge variant="default">Active</Badge>}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-iris-text-dim">
                            {workspace.email}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {!isActive && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleSwitchWorkspace(workspace)}
                              disabled={switchingId === workspace.id}
                            >
                              {switchingId === workspace.id ? "Switching..." : "Switch"}
                            </Button>
                          )}
                          <IconButton
                            label={`Remove ${workspace.label}`}
                            size="sm"
                            onClick={() => handleDeleteWorkspace(workspace)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="mt-3 text-[11px] leading-relaxed text-iris-text-muted">
              Switching workspaces stops all running profiles first. Profiles, cookies and settings
              stay in their local data directories.
            </p>
          </SettingsSection>
        </div>
      </div>

      <Modal
        isOpen={!!memberModal}
        onClose={() => setMemberModal(null)}
        title={memberModal?.mode === "invite" ? "Invite teammate" : "Edit member"}
        description={
          memberModal?.mode === "invite"
            ? "Send an invite and choose what this person can access."
            : "Adjust permissions and folder access."
        }
        size="lg"
      >
        {memberModal && (
          <div className="space-y-4">
            <Input
              label="Email"
              type="email"
              value={memberModal.email}
              onChange={(event) =>
                setMemberModal((current) =>
                  current ? { ...current, email: event.target.value } : current
                )
              }
              placeholder="teammate@company.com"
              autoFocus={memberModal.mode === "invite"}
            />

            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-iris-text-muted">
                Profiles
              </div>
              <PermissionGrid
                options={PROFILE_PERMISSIONS}
                value={memberModal.permissions}
                onChange={(permissions) =>
                  setMemberModal((current) => (current ? { ...current, permissions } : current))
                }
              />
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-iris-text-muted">
                Workspace
              </div>
              <PermissionGrid
                options={WORKSPACE_PERMISSIONS}
                value={memberModal.permissions}
                onChange={(permissions) =>
                  setMemberModal((current) => (current ? { ...current, permissions } : current))
                }
              />
            </div>

            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-iris-text-muted">
                Folder access
              </div>
              {folders.length === 0 ? (
                <p className="rounded-md border border-dashed border-iris-border px-3 py-3 text-xs text-iris-text-dim">
                  No folders yet. Create folders in Settings to scope access.
                </p>
              ) : (
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {folders.map((folder) => {
                    const checked = memberModal.folderIds.includes(folder.id);
                    return (
                      <label
                        key={folder.id}
                        className="flex cursor-pointer items-center gap-2 rounded-md border border-iris-border px-2.5 py-2 text-[13px] text-iris-text hover:bg-iris-bg-hover"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFolder(folder.id)}
                          className="h-4 w-4 rounded border-iris-border accent-[var(--iris-accent)]"
                        />
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: folder.color }}
                        />
                        <span className="truncate">{folder.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
              <Button variant="secondary" onClick={() => setMemberModal(null)}>
                Cancel
              </Button>
              <Button onClick={handleSaveMember} disabled={busy}>
                {busy
                  ? "Saving..."
                  : memberModal.mode === "invite"
                    ? "Send invite"
                    : "Save changes"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={!!workspaceModal}
        onClose={() => setWorkspaceModal(null)}
        title="Add workspace"
        description="Save an account for quick switching. Stored locally."
        size="sm"
      >
        {workspaceModal && (
          <div className="space-y-4">
            <Input
              label="Email"
              type="email"
              value={workspaceModal.email}
              onChange={(event) =>
                setWorkspaceModal((current) =>
                  current ? { ...current, email: event.target.value } : current
                )
              }
              placeholder="you@team.com"
              autoFocus
            />
            <Input
              label="Label"
              value={workspaceModal.label}
              onChange={(event) =>
                setWorkspaceModal((current) =>
                  current ? { ...current, label: event.target.value } : current
                )
              }
              placeholder="e.g. Client accounts"
            />
            <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
              <Button variant="secondary" onClick={() => setWorkspaceModal(null)}>
                Cancel
              </Button>
              <Button
                onClick={handleCreateWorkspace}
                disabled={busy || !workspaceModal.email.trim() || !workspaceModal.label.trim()}
              >
                {busy ? "Adding..." : "Add workspace"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
