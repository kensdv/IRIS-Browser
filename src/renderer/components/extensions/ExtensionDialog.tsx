import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileArchive, FolderOpen, Globe, Upload } from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  Input,
  Modal,
  SegmentedControl,
  Textarea
} from "../ui";
import { cn } from "../../lib/utils";
import type { CreateExtension, Extension } from "../../../shared/ipc";

type TabId = "webstore" | "local";
type LocalSource = "file" | "folder";

const EXTENSION_ID_RE = /[a-p]{32}/;

interface ParsedWebStore {
  id?: string;
  name?: string;
  url?: string;
}

/** Pull a Chrome Web Store extension id (32 chars, a-p) out of a URL or raw id. */
export function parseWebStoreInput(input: string): ParsedWebStore {
  const value = input.trim();
  if (!value) return {};

  const idMatch = value.match(EXTENSION_ID_RE);
  if (!idMatch) return {};

  const id = idMatch[0];
  let name: string | undefined;
  const slugMatch = value.match(/\/detail\/([^/]+)\/[a-p]{32}/i);
  if (slugMatch) {
    const slug = decodeURIComponent(slugMatch[1]).replace(/[-_+]+/g, " ").trim();
    if (slug) {
      name = slug.replace(/\b[a-z]/g, (character) => character.toUpperCase());
    }
  }

  return {
    id,
    name,
    url: `https://chromewebstore.google.com/detail/${id}`
  };
}

interface ExtensionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  extension?: Extension | null;
  onSaved: () => void | Promise<void>;
}

export function ExtensionDialog({ isOpen, onClose, extension, onSaved }: ExtensionDialogProps) {
  const [tab, setTab] = useState<TabId>("webstore");
  const [source, setSource] = useState<LocalSource>("file");
  const [storeInput, setStoreInput] = useState("");
  const [name, setName] = useState("");
  const [version, setVersion] = useState("");
  const [description, setDescription] = useState("");
  const [path, setPath] = useState("");
  const [autoUpdate, setAutoUpdate] = useState(true);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseWebStoreInput(storeInput), [storeInput]);
  const editing = Boolean(extension);

  useEffect(() => {
    if (!isOpen) return;

    if (extension) {
      setTab(extension.source === "webstore" ? "webstore" : "local");
      setSource(extension.source === "folder" ? "folder" : "file");
      setStoreInput(extension.url || "");
      setName(extension.name);
      setVersion(extension.version || "");
      setDescription(extension.description || "");
      setPath(extension.path || "");
      setAutoUpdate(extension.auto_update === 1);
    } else {
      setTab("webstore");
      setSource("file");
      setStoreInput("");
      setName("");
      setVersion("");
      setDescription("");
      setPath("");
      setAutoUpdate(true);
    }
    setSaving(false);
  }, [isOpen, extension?.id]);

  const handleStoreInput = (value: string) => {
    setStoreInput(value);
    const next = parseWebStoreInput(value);
    if (next.name && !name.trim()) {
      setName(next.name);
    }
  };

  const handleBrowse = () => {
    fileInputRef.current?.click();
  };

  const handleFilePicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] as (File & { path?: string }) | undefined;
    if (!file) return;
    const pickedPath = file.path || file.name;
    setSource("file");
    setPath(pickedPath);
    if (!name.trim()) {
      const base = pickedPath.split(/[\\/]/).pop() || "";
      setName(base.replace(/\.(crx|zip)$/i, ""));
    }
    event.target.value = "";
  };

  const canSave = name.trim().length > 0 && (tab === "webstore" ? Boolean(parsed.id) : path.trim().length > 0);

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      const base = {
        name: name.trim(),
        version: version.trim() || undefined,
        description: description.trim() || undefined,
        auto_update: (autoUpdate ? 1 : 0) as 0 | 1
      };

      const payload: CreateExtension =
        tab === "webstore"
          ? {
              ...base,
              source: "webstore",
              url: parsed.url,
              path: editing ? "" : undefined
            }
          : {
              ...base,
              source,
              path: path.trim(),
              url: editing ? "" : undefined
            };

      if (extension) {
        await window.iris.extensions.update(extension.id, payload);
      } else {
        await window.iris.extensions.create(payload);
      }
      await onSaved();
      onClose();
    } catch (error) {
      alert(`Could not save extension: ${(error as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editing ? "Edit extension" : "Add extension"}
      description="Extensions are installed when a profile launches."
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex border-b border-iris-border" role="tablist" aria-label="Extension source">
          {[
            { id: "webstore" as const, label: "From the Web Store", icon: Globe },
            { id: "local" as const, label: "From file or folder", icon: FileArchive }
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  "-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                  active
                    ? "border-iris-accent text-iris-text"
                    : "border-transparent text-iris-text-dim hover:text-iris-text"
                )}
              >
                <item.icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {tab === "webstore" ? (
          <div className="space-y-4">
            <div>
              <Input
                label="Chrome Web Store URL or extension ID"
                value={storeInput}
                onChange={(event) => handleStoreInput(event.target.value)}
                placeholder="https://chromewebstore.google.com/detail/name/abcdefghijklmnopabcdefghijklmnop"
                autoFocus
              />
              <div className="mt-1.5 flex items-center gap-2">
                {parsed.id ? (
                  <>
                    <Badge variant="success">ID detected</Badge>
                    <span className="truncate font-mono text-[11px] text-iris-text-muted">{parsed.id}</span>
                  </>
                ) : (
                  <span className="text-[11px] text-iris-text-muted">
                    Paste a Web Store link or the 32-character extension id (letters a-p).
                  </span>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
              <Input
                label="Name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. uBlock Origin"
              />
              <Input
                label="Version (optional)"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="1.0.0"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <div className="mb-1.5 text-xs font-medium text-iris-text-dim">Source</div>
              <SegmentedControl
                value={source}
                onChange={(value) => setSource(value)}
                ariaLabel="Extension source"
                options={[
                  { value: "file", label: "File (.crx / .zip)", icon: <FileArchive className="h-3.5 w-3.5" /> },
                  { value: "folder", label: "Unpacked folder", icon: <FolderOpen className="h-3.5 w-3.5" /> }
                ]}
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-medium text-iris-text-dim">
                {source === "file" ? "Extension file" : "Extension folder"}
              </div>
              <div className="flex gap-2">
                <Input
                  value={path}
                  onChange={(event) => setPath(event.target.value)}
                  placeholder={source === "file" ? "C:\\extensions\\ublock.crx" : "C:\\extensions\\ublock"}
                  className="flex-1 font-mono text-xs"
                />
                {source === "file" && (
                  <Button variant="secondary" onClick={handleBrowse}>
                    <Upload className="h-3.5 w-3.5" />
                    Browse
                  </Button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".crx,.zip"
                className="hidden"
                onChange={handleFilePicked}
              />
              <div className="mt-1.5 text-[11px] text-iris-text-muted">
                {source === "file"
                  ? "Pick a packaged .crx or .zip, or paste its path."
                  : "Point to an unpacked extension directory on this device."}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
              <Input
                label="Name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. uBlock Origin"
                autoFocus
              />
              <Input
                label="Version (optional)"
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="1.0.0"
              />
            </div>
          </div>
        )}

        <Textarea
          label="Description (optional)"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What does this extension do?"
          rows={2}
        />

        <Checkbox
          label="Keep this extension updated automatically"
          checked={autoUpdate}
          onChange={(event) => setAutoUpdate(event.target.checked)}
        />

        <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || !canSave}>
            {saving ? "Saving..." : editing ? "Save changes" : "Add extension"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
