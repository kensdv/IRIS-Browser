import React from "react";
import { Apple, ChevronDown, Monitor, Smartphone, Terminal, Zap } from "lucide-react";
import { Button, Menu, MenuItem, MenuLabel, MenuSeparator } from "../ui";
import type { Template } from "../../../shared/ipc";

export type QuickOs = "windows" | "mac_intel" | "mac_arm" | "android";

export const OS_OPTIONS: {
  value: QuickOs;
  label: string;
  sourceOs: string;
  emoji: string;
  icon: React.ReactNode;
}[] = [
  { value: "windows", label: "Windows 11", sourceOs: "Windows 11", emoji: "🪟", icon: <Monitor className="h-3.5 w-3.5" /> },
  { value: "mac_intel", label: "macOS Intel", sourceOs: "macOS 14 (Intel)", emoji: "🍎", icon: <Apple className="h-3.5 w-3.5" /> },
  { value: "mac_arm", label: "macOS ARM", sourceOs: "macOS 14 (Apple Silicon)", emoji: "🍎", icon: <Apple className="h-3.5 w-3.5" /> },
  { value: "android", label: "Android", sourceOs: "Android 13", emoji: "🤖", icon: <Smartphone className="h-3.5 w-3.5" /> }
];

interface QuickProfileMenuProps {
  templates: Template[];
  creating: boolean;
  onCreate: (os: QuickOs, template?: Template) => void;
}

export function QuickProfileMenu({ templates, creating, onCreate }: QuickProfileMenuProps) {
  return (
    <div className="inline-flex items-stretch">
      <Button
        variant="secondary"
        size="sm"
        className="rounded-r-none border-r-0"
        disabled={creating}
        onClick={() => onCreate("windows")}
      >
        <Zap className="h-3.5 w-3.5 text-iris-accent" />
        {creating ? "Creating…" : "Quick Profile"}
      </Button>
      <Menu
        align="right"
        panelClassName="w-56"
        trigger={
          <Button variant="secondary" size="sm" className="rounded-l-none px-1.5" aria-label="Quick Profile options">
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>
        }
      >
        <MenuLabel>Operating system</MenuLabel>
        {OS_OPTIONS.map((option) => (
          <MenuItem key={option.value} icon={option.icon} onSelect={() => onCreate(option.value)}>
            {option.label}
          </MenuItem>
        ))}
        {templates.length > 0 && (
          <>
            <MenuSeparator />
            <MenuLabel>Templates</MenuLabel>
            {templates.slice(0, 8).map((template) => (
              <MenuItem
                key={template.id}
                icon={<Terminal className="h-3.5 w-3.5" />}
                hint={template.os}
                onSelect={() => onCreate("windows", template)}
              >
                {template.name}
              </MenuItem>
            ))}
          </>
        )}
        <MenuSeparator />
        <div className="px-2.5 py-1 text-[10px] leading-relaxed text-iris-text-muted">
          A random, coherent fingerprint is generated for the chosen OS.
        </div>
      </Menu>
    </div>
  );
}
