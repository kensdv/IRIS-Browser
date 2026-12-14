import React from "react";
import { ArrowDown, ArrowUp, Plus, RotateCcw } from "lucide-react";
import { Button, IconButton, Menu } from "../ui";
import { cn } from "../../lib/utils";
import { COLUMN_LABEL, OPTIONAL_COLUMNS, type ColumnKey } from "./ProfileTable";

interface ColumnEditorProps {
  columns: ColumnKey[];
  onChange: (columns: ColumnKey[]) => void;
  onReset: () => void;
}

export function ColumnEditor({ columns, onChange, onReset }: ColumnEditorProps) {
  const move = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const toggle = (key: ColumnKey) => {
    if (columns.includes(key)) {
      onChange(columns.filter((column) => column !== key));
    } else {
      const order = OPTIONAL_COLUMNS.map((column) => column.key);
      const next = [...columns, key];
      next.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      onChange(next);
    }
  };

  return (
    <Menu
      align="right"
      panelClassName="w-64 p-2"
      trigger={
        <Button variant="secondary" size="sm" title="Add or edit columns">
          <Plus className="h-3.5 w-3.5" />
          Columns
        </Button>
      }
    >
      <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-iris-text-muted">
        Visible columns
      </div>
      <div className="space-y-0.5">
        {columns.length === 0 && (
          <div className="px-1 py-2 text-[11px] text-iris-text-muted">Only Title and actions are shown.</div>
        )}
        {columns.map((key, index) => (
          <div
            key={key}
            className="flex items-center gap-1 rounded px-1 py-1 text-[12px] text-iris-text hover:bg-iris-bg-hover"
          >
            <button
              type="button"
              onClick={() => toggle(key)}
              className="flex flex-1 items-center gap-2 text-left"
            >
              <span className="grid h-3.5 w-3.5 place-items-center rounded border border-iris-accent bg-iris-accent text-iris-accent-ink">
                <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M2 5.5 4 7.5 8 2.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              {COLUMN_LABEL[key]}
            </button>
            <button
              type="button"
              aria-label={`Move ${COLUMN_LABEL[key]} up`}
              disabled={index === 0}
              onClick={() => move(index, -1)}
              className="grid h-5 w-5 place-items-center rounded text-iris-text-muted hover:bg-iris-bg-inset hover:text-iris-text disabled:opacity-30"
            >
              <ArrowUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              aria-label={`Move ${COLUMN_LABEL[key]} down`}
              disabled={index === columns.length - 1}
              onClick={() => move(index, 1)}
              className="grid h-5 w-5 place-items-center rounded text-iris-text-muted hover:bg-iris-bg-inset hover:text-iris-text disabled:opacity-30"
            >
              <ArrowDown className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>

      <div className="my-1.5 h-px bg-iris-border" />
      <div className="px-1 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-iris-text-muted">
        Add column
      </div>
      <div className="max-h-48 overflow-auto">
        {OPTIONAL_COLUMNS.filter((column) => !columns.includes(column.key)).map((column) => (
          <button
            key={column.key}
            type="button"
            onClick={() => toggle(column.key)}
            className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[12px] text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
          >
            <span className={cn("grid h-3.5 w-3.5 place-items-center rounded border border-iris-border text-iris-text-muted")}>
              +
            </span>
            {column.label}
          </button>
        ))}
        {OPTIONAL_COLUMNS.every((column) => columns.includes(column.key)) && (
          <div className="px-1.5 py-1 text-[11px] text-iris-text-muted">All columns visible.</div>
        )}
      </div>

      <div className="my-1.5 h-px bg-iris-border" />
      <div className="flex items-center justify-between px-0.5">
        <span className="text-[10px] text-iris-text-muted">Saved automatically</span>
        <IconButton
          label="Reset columns"
          variant="ghost"
          size="sm"
          onClick={onReset}
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </IconButton>
      </div>
    </Menu>
  );
}
