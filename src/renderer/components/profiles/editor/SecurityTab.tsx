import React, { useState } from "react";
import { KeyRound, Lock, ShieldAlert, Trash2 } from "lucide-react";
import { Button, Input } from "../../ui";

export async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

interface SecurityTabProps {
  passwordProtected: boolean;
  passwordHash: string;
  onChange: (hash: string, protectedFlag: boolean) => void;
}

export function SecurityTab({ passwordProtected, passwordHash, onChange }: SecurityTabProps) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleSet = async () => {
    if (password.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    onChange(await hashPassword(password), true);
    setPassword("");
    setConfirmPassword("");
    setError(null);
  };

  const handleRemove = () => {
    if (!confirm("Remove the profile password? This cannot be undone.")) return;
    onChange("", false);
  };

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-lg border border-iris-border bg-iris-bg-inset/40 p-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-iris-gold" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Profile password</h3>
        </div>

        {passwordProtected ? (
          <>
            <div className="flex items-center gap-2 rounded-md border border-iris-success/40 bg-iris-success-soft px-3 py-2 text-xs text-iris-success">
              <KeyRound className="h-3.5 w-3.5" />
              Password protection is enabled
              {passwordHash ? <span className="ml-auto font-mono text-[10px] opacity-70">hash set</span> : null}
            </div>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[11px] text-iris-text-muted">
                The profile password is required before launching or opening this profile.
              </p>
              <Button variant="danger" size="sm" onClick={handleRemove}>
                <Trash2 className="h-3.5 w-3.5" />
                Remove password
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="New password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="At least 4 characters"
              />
              <Input
                label="Confirm password"
                type="password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Repeat password"
                error={error || undefined}
              />
            </div>
            <Button size="sm" onClick={() => void handleSet()} disabled={!password || !confirmPassword}>
              <KeyRound className="h-3.5 w-3.5" />
              Set password
            </Button>
          </>
        )}
      </section>

      <div className="flex items-start gap-2 rounded-lg border border-iris-warn/40 bg-iris-warn-soft px-3 py-2 text-xs text-iris-warn">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          The password cannot be recovered if lost. It is stored as a one-way hash on this machine, so keep a copy in a
          safe place.
        </span>
      </div>
    </div>
  );
}
