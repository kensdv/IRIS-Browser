import React, { useEffect, useMemo, useState } from "react";
import { Check, Copy, Link2, Mail, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { Modal, Select } from "../ui";
import type { Profile, TeamMember } from "../../../shared/ipc";

interface ProfileShare {
  id: string;
  email: string;
  role: "Full access" | "Can edit" | "Can run";
  createdAt: number;
}

function storageKey(profileId: string): string {
  return `iris.profile-shares.${profileId}`;
}

function loadShares(profileId: string): ProfileShare[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(profileId)) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function ShareProfileDialog({
  profile,
  onClose
}: {
  profile: Profile | null;
  onClose: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ProfileShare["role"]>("Can run");
  const [shares, setShares] = useState<ProfileShare[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    setShares(loadShares(profile.id));
    setEmail("");
    setNotice(null);
    setCopied(false);
    window.iris.team
      .listMembers()
      .then(setMembers)
      .catch(() => setMembers([]));
  }, [profile]);

  const shareLink = useMemo(
    () => (profile ? `irisbrowser://profile/${profile.id}?share=${encodeURIComponent(profile.name)}` : ""),
    [profile]
  );

  if (!profile) return null;

  const persist = (next: ProfileShare[]) => {
    setShares(next);
    try {
      localStorage.setItem(storageKey(profile.id), JSON.stringify(next));
    } catch {
      // Best effort.
    }
  };

  const addShare = async (value?: string) => {
    const target = (value ?? email).trim().toLowerCase();
    if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      setNotice("Enter a valid email address.");
      return;
    }
    if (shares.some((item) => item.email === target)) {
      setNotice("That person already has access.");
      return;
    }
    const next: ProfileShare[] = [
      ...shares,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, email: target, role, createdAt: Date.now() }
    ];
    persist(next);
    setEmail("");
    setNotice(null);
    try {
      await window.iris.log.add(profile.id, "profile_shared", `Shared "${profile.name}" with ${target} (${role})`);
    } catch {
      // Logging is best effort.
    }
  };

  const removeShare = async (share: ProfileShare) => {
    persist(shares.filter((item) => item.id !== share.id));
    try {
      await window.iris.log.add(profile.id, "profile_unshared", `Removed ${share.email} from "${profile.name}"`);
    } catch {
      // Best effort.
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice("Could not copy to clipboard.");
    }
  };

  return (
    <Modal
      isOpen={Boolean(profile)}
      onClose={onClose}
      title="Share profile"
      description={`Invite teammates to run "${profile.name}" without sharing the password.`}
      size="md"
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
            <input
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void addShare();
              }}
              placeholder="User email (invite one or more users)"
              className="h-9 w-full rounded-lg border border-iris-border bg-iris-bg-inset pl-8 pr-2.5 text-[12.5px] text-iris-text outline-none transition-colors placeholder:text-iris-text-muted focus:border-iris-accent focus:bg-iris-bg-raised focus:ring-2 focus:ring-iris-accent-soft"
            />
          </div>
          <Select
            value={role}
            onChange={(event) => setRole(event.target.value as ProfileShare["role"])}
            options={[
              { value: "Full access", label: "Full access" },
              { value: "Can edit", label: "Can edit" },
              { value: "Can run", label: "Can run" }
            ]}
            className="h-9 sm:w-[128px]"
            aria-label="Select role"
          />
          <button
            type="button"
            onClick={() => void addShare()}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-iris-accent px-3.5 text-[12px] font-semibold text-iris-accent-ink transition-colors hover:bg-iris-accent-hi"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Share
          </button>
        </div>

        {notice && <div className="rounded-lg bg-iris-warn-soft px-3 py-2 text-[11.5px] text-iris-warn">{notice}</div>}

        <div className="rounded-xl border border-iris-border bg-iris-bg-subtle">
          <div className="flex items-center justify-between border-b border-iris-border px-3 py-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-iris-text-muted">
              <Users className="h-3.5 w-3.5" />
              Shared with {shares.length + (members.length > 0 ? 1 : 0)}
            </span>
            <span className="text-[10.5px] text-iris-text-muted">Workspace members</span>
          </div>
          <div className="max-h-[190px] overflow-y-auto iris-scroll">
            <div className="flex items-center gap-2.5 border-b border-iris-border/70 px-3 py-2.5">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-iris-accent-soft text-[11px] font-semibold text-iris-accent">You</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium text-iris-text">Workspace owner (you)</div>
                <div className="text-[10.5px] text-iris-text-muted">Full access</div>
              </div>
              <span className="rounded-full bg-iris-bg-base px-2 py-0.5 text-[10px] font-medium text-iris-text-dim">Owner</span>
            </div>
            {members.slice(0, 4).map((member) => (
              <div key={member.id} className="flex items-center gap-2.5 border-b border-iris-border/70 px-3 py-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-iris-info-soft text-[11px] font-semibold text-iris-info">
                  {member.email.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium text-iris-text">{member.email}</div>
                  <div className="text-[10.5px] text-iris-text-muted">{member.role === "master" ? "Admin" : "Member"} · {member.status}</div>
                </div>
                <span className="rounded-full bg-iris-bg-base px-2 py-0.5 text-[10px] font-medium text-iris-text-dim">Member</span>
              </div>
            ))}
            {shares.map((share) => (
              <div key={share.id} className="flex items-center gap-2.5 px-3 py-2.5">
                <span className="grid h-7 w-7 place-items-center rounded-full bg-iris-gold-soft text-[11px] font-semibold text-iris-gold">
                  {share.email.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium text-iris-text">{share.email}</div>
                  <div className="text-[10.5px] text-iris-text-muted">Invited via link</div>
                </div>
                <span className="rounded-full bg-iris-accent-soft px-2 py-0.5 text-[10px] font-medium text-iris-accent">{share.role}</span>
                <button
                  type="button"
                  onClick={() => void removeShare(share)}
                  className="grid h-6 w-6 place-items-center rounded-md text-iris-text-muted hover:bg-iris-danger-soft hover:text-iris-danger"
                  aria-label={`Remove ${share.email}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {shares.length === 0 && members.length === 0 && (
              <div className="px-3 py-5 text-center text-[11.5px] text-iris-text-muted">
                <Plus className="mx-auto mb-1 h-4 w-4" />
                No one else has access yet. Invite a teammate above.
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-iris-border bg-iris-bg-base px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-iris-accent" />
            <span className="truncate font-mono text-[10.5px] text-iris-text-dim">{shareLink}</span>
          </div>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-iris-border bg-iris-bg-raised px-2.5 text-[11px] font-medium text-iris-text transition-colors hover:bg-iris-bg-hover"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-iris-success" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
