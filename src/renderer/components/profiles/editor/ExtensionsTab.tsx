import React, { useState } from "react";
import { Boxes, ExternalLink, Loader2 } from "lucide-react";
import { Button, Checkbox } from "../../ui";
import type { Extension } from "../../../../shared/ipc";

interface ExtensionsTabProps {
  extensions: Extension[];
  selectedIds: Set<string>;
  onChange: (ids: Set<string>) => void;
  profileId?: string;
}

export function ExtensionsTab({ extensions, selectedIds, onChange, profileId }: ExtensionsTabProps) {
  const [applying, setApplying] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const toggle = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const applyNow = async () => {
    if (!profileId) return;
    setApplying(true);
    setMessage(null);
    try {
      await window.iris.extensions.setAssignments(profileId, Array.from(selectedIds));
      setMessage("Assignments saved.");
    } catch (err) {
      setMessage((err as Error).message || "Failed to save assignments.");
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Extensions</h3>
          <p className="text-[11px] text-iris-text-muted">
            {selectedIds.size} of {extensions.length} enabled for this profile
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="#/extensions"
            className="inline-flex items-center gap-1 text-xs text-iris-text-dim transition-colors hover:text-iris-text"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Extensions page
          </a>
          {profileId && (
            <Button variant="secondary" size="sm" onClick={applyNow} disabled={applying}>
              {applying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Apply now
            </Button>
          )}
        </div>
      </div>

      {extensions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-iris-border px-4 py-10 text-center">
          <Boxes className="mx-auto mb-2 h-9 w-9 text-iris-text-muted" />
          <p className="text-sm text-iris-text">No extensions installed</p>
          <p className="mt-1 text-xs text-iris-text-dim">
            Install extensions from the Extensions page, then enable them per profile here.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-iris-border overflow-hidden rounded-lg border border-iris-border">
          {extensions.map((extension) => {
            const checked = selectedIds.has(extension.id);
            return (
              <label
                key={extension.id}
                className="flex cursor-pointer items-center gap-3 px-3 py-2 transition-colors hover:bg-iris-bg-hover/40"
              >
                <Checkbox checked={checked} onChange={() => toggle(extension.id)} aria-label={`Enable ${extension.name}`} />
                <div className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-iris-border bg-iris-bg-inset text-iris-text-dim">
                  {extension.icon_url ? (
                    <img src={extension.icon_url} alt="" className="h-5 w-5 rounded" />
                  ) : (
                    <Boxes className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-iris-text">{extension.name}</div>
                  <div className="truncate text-[10px] text-iris-text-muted">
                    {extension.version ? `v${extension.version}` : "—"} · {extension.source}
                    {extension.description ? ` · ${extension.description}` : ""}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
      )}

      {message && <p className="text-xs text-iris-success">{message}</p>}
    </div>
  );
}
