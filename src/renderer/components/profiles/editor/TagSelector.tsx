import React, { useMemo, useState } from "react";
import { Pin, Plus, Search, Tag as TagIcon } from "lucide-react";
import { Input } from "../../ui";
import { cn } from "../../../lib/utils";
import type { Tag } from "../../../../shared/ipc";

const TAG_COLORS = [
  "#5B8DEF",
  "#22A06B",
  "#D97706",
  "#C2410C",
  "#9333EA",
  "#DB2777",
  "#0891B2",
  "#65A30D"
];

interface TagSelectorProps {
  tags: Tag[];
  selectedIds: Set<string>;
  pinnedTagId: string;
  onChange: (ids: Set<string>) => void;
  onPinChange: (id: string) => void;
  onCreate: (name: string, color: string) => Promise<Tag | null>;
}

export function TagSelector({ tags, selectedIds, pinnedTagId, onChange, onPinChange, onCreate }: TagSelectorProps) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tags;
    return tags.filter((tag) => tag.name.toLowerCase().includes(q));
  }, [tags, query]);

  const exact = tags.find((tag) => tag.name.toLowerCase() === query.trim().toLowerCase());

  const toggle = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
      if (pinnedTagId === id) onPinChange("");
    } else {
      next.add(id);
    }
    onChange(next);
  };

  const handleCreate = async () => {
    const name = query.trim();
    if (!name || exact || creating) return;
    setCreating(true);
    try {
      const color = TAG_COLORS[tags.length % TAG_COLORS.length];
      const created = await onCreate(name, color);
      if (created) {
        const next = new Set(selectedIds);
        next.add(created.id);
        onChange(next);
        setQuery("");
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-iris-text-dim">Tags</span>
        <span className="text-[10px] text-iris-text-muted">
          {selectedIds.size} selected · pin one to show first
        </span>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (exact) toggle(exact.id);
              else handleCreate();
            }
          }}
          placeholder="Search or create a tag..."
          className="pl-8"
        />
      </div>

      <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
        {filtered.map((tag) => {
          const selected = selectedIds.has(tag.id);
          const pinned = pinnedTagId === tag.id;
          return (
            <span
              key={tag.id}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition-colors",
                selected ? "text-iris-text" : "border-iris-border bg-iris-bg-inset text-iris-text-dim"
              )}
              style={
                selected
                  ? { borderColor: tag.color, backgroundColor: `${tag.color}22`, color: tag.color }
                  : undefined
              }
            >
              <button
                type="button"
                onClick={() => toggle(tag.id)}
                className="inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
                aria-pressed={selected}
              >
                <TagIcon className="h-2.5 w-2.5" style={{ color: selected ? tag.color : tag.color }} />
                {tag.name}
              </button>
              {selected && (
                <button
                  type="button"
                  onClick={() => onPinChange(pinned ? "" : tag.id)}
                  title={pinned ? "Unpin tag" : "Pin tag"}
                  aria-label={pinned ? `Unpin ${tag.name}` : `Pin ${tag.name}`}
                  className={cn(
                    "grid h-4 w-4 place-items-center rounded-full transition-colors",
                    pinned ? "bg-iris-gold text-iris-bg-base" : "text-iris-text-muted hover:text-iris-text"
                  )}
                >
                  <Pin className="h-2.5 w-2.5" />
                </button>
              )}
            </span>
          );
        })}

        {query.trim() && !exact && (
          <button
            type="button"
            onClick={handleCreate}
            disabled={creating}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-iris-gold/60 bg-iris-gold-soft px-2 py-0.5 text-xs text-iris-gold transition-colors hover:border-iris-gold disabled:opacity-50"
          >
            <Plus className="h-3 w-3" />
            {creating ? "Creating..." : `Create "${query.trim()}"`}
          </button>
        )}

        {filtered.length === 0 && !query.trim() && (
          <span className="text-xs text-iris-text-muted">No tags yet — type a name to create one.</span>
        )}
      </div>
    </div>
  );
}
