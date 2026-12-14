import React, { useMemo, useState } from "react";
import { Cookie, FileText, Upload, X } from "lucide-react";
import { Button, Input, Modal, Select, Textarea } from "../ui";
import { cn } from "../../lib/utils";
import type {
  CreateProfile,
  Folder,
  ParsedCookie,
  Proxy,
  Template
} from "../../../shared/ipc";
import { OS_OPTIONS, type QuickOs } from "./QuickProfileMenu";
import { PROFILE_NAME_MAX, clampText } from "../../../shared/limits";

function generatedName(prefix: string, number: number): string {
  const suffix = ` ${number}`;
  return `${clampText(prefix || "Profile", Math.max(1, PROFILE_NAME_MAX - suffix.length))}${suffix}`;
}

interface BulkCreateDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
  templates: Template[];
  folders: Folder[];
  proxies: Proxy[];
  existingNames: string[];
}

interface CsvRow {
  name: string;
  description?: string;
  proxy?: string;
  ua?: string;
  os?: string;
  folder?: string;
}

interface PreviewRow {
  name: string;
  source: "generated" | "csv" | "cookies";
  description?: string;
  meta?: string;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseCsv(text: string): CsvRow[] {
  const rows = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(splitCsvLine);
  if (rows.length === 0) return [];
  const header = rows[0].map((cell) => cell.toLowerCase());
  const hasHeader = header[0] === "name";
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const index = (key: string) => (hasHeader ? header.indexOf(key) : -1);
  const nameIndex = Math.max(0, index("name"));
  const descriptionIndex = index("description") >= 0 ? index("description") : index("note");
  const proxyIndex = index("proxy");
  const uaIndex = index("ua");
  const osIndex = index("os");
  const folderIndex = index("folder");

  return dataRows
    .map((cells) => ({
      name: cells[nameIndex] || "",
      description: descriptionIndex >= 0 ? cells[descriptionIndex] : undefined,
      proxy: proxyIndex >= 0 ? cells[proxyIndex] : undefined,
      ua: uaIndex >= 0 ? cells[uaIndex] : undefined,
      os: osIndex >= 0 ? cells[osIndex] : undefined,
      folder: folderIndex >= 0 ? cells[folderIndex] : undefined
    }))
    .filter((row) => row.name.length > 0);
}

function osFromLabel(label?: string) {
  if (!label) return undefined;
  const normalized = label.toLowerCase();
  return (
    OS_OPTIONS.find(
      (option) =>
        option.value === normalized ||
        option.label.toLowerCase() === normalized ||
        option.sourceOs.toLowerCase() === normalized ||
        normalized.includes(option.value.replace("_", " ")) ||
        (normalized.includes("mac") && option.value.startsWith("mac")) ||
        (normalized.includes("android") && option.value === "android") ||
        (normalized.includes("win") && option.value === "windows")
    ) || undefined
  );
}

function baseName(filename: string): string {
  return filename.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Imported profile";
}

export function BulkCreateDialog({
  isOpen,
  onClose,
  onCreated,
  templates,
  folders,
  proxies,
  existingNames
}: BulkCreateDialogProps) {
  const [amount, setAmount] = useState(5);
  const [os, setOs] = useState<QuickOs>("windows");
  const [templateId, setTemplateId] = useState("");
  const [prefix, setPrefix] = useState("Profile");
  const [folderId, setFolderId] = useState("");
  const [csvText, setCsvText] = useState("");
  const [cookieFiles, setCookieFiles] = useState<File[]>([]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const csvRows = useMemo(() => parseCsv(csvText), [csvText]);
  const template = templates.find((item) => item.id === templateId);
  const selectedOs = OS_OPTIONS.find((option) => option.value === os) || OS_OPTIONS[0];

  const startNumber = useMemo(() => {
    const escaped = (prefix.trim() || "Profile").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escaped} (\\d+)$`);
    let highest = 0;
    for (const name of existingNames) {
      const match = pattern.exec(name);
      if (match) highest = Math.max(highest, Number(match[1]));
    }
    return highest + 1;
  }, [existingNames, prefix]);

  const preview = useMemo<PreviewRow[]>(() => {
    const rows: PreviewRow[] = [];
    for (let i = 0; i < amount; i += 1) {
      rows.push({
        name: generatedName(prefix.trim(), startNumber + i),
        source: "generated",
        meta: template ? `Template · ${template.name}` : selectedOs.label
      });
    }
    for (const row of csvRows) {
      rows.push({
        name: row.name,
        source: "csv",
        description: row.description,
        meta: [row.os, row.proxy].filter(Boolean).join(" · ") || "CSV row"
      });
    }
    for (const file of cookieFiles) {
      rows.push({ name: baseName(file.name), source: "cookies", meta: file.name });
    }
    return rows;
  }, [amount, cookieFiles, csvRows, prefix, selectedOs.label, startNumber, template]);

  const total = preview.length;

  const reset = () => {
    setAmount(5);
    setOs("windows");
    setTemplateId("");
    setPrefix("Profile");
    setFolderId("");
    setCsvText("");
    setCookieFiles([]);
    setError(null);
    setCreating(false);
  };

  const handleClose = () => {
    if (creating) return;
    reset();
    onClose();
  };

  const handleCreate = async () => {
    if (total === 0) return;
    setCreating(true);
    setError(null);
    try {
      const resolvedOs = template?.os ? osFromLabel(template.os) || selectedOs : selectedOs;
      const resolvedFolder = template?.folder_id || folderId || undefined;
      const jobs: { data: CreateProfile; cookies?: ParsedCookie[] }[] = [];

      let templateStartUrl: string | undefined;
      if (template?.start_urls_json) {
        try {
          templateStartUrl = (JSON.parse(template.start_urls_json) as string[])[0];
        } catch {
          templateStartUrl = undefined;
        }
      }

      for (let i = 0; i < amount; i += 1) {
        jobs.push({
          data: {
            name: generatedName(prefix.trim(), startNumber + i),
            fingerprint_mode: template?.fingerprint_mode || "random",
            fingerprint_preset_id: template?.fingerprint_preset_id,
            fingerprint_json: template?.fingerprint_json,
            source_os: resolvedOs.sourceOs,
            icon: template?.icon || resolvedOs.emoji,
            folder_id: resolvedFolder,
            proxy_id: template?.proxy_id,
            start_url: templateStartUrl
          }
        });
      }

      for (const row of csvRows) {
        const rowOs = osFromLabel(row.os);
        const proxy = row.proxy
          ? proxies.find(
              (item) =>
                item.id === row.proxy ||
                item.label.toLowerCase() === row.proxy!.toLowerCase()
            )
          : undefined;
        const folder = row.folder
          ? folders.find(
              (item) =>
                item.id === row.folder ||
                item.name.toLowerCase() === row.folder!.toLowerCase()
            )
          : undefined;
        let fingerprintJson: string | undefined;
        if (row.ua) {
          const fingerprint = await window.iris.fingerprint.generate("random");
          fingerprintJson = JSON.stringify({ ...fingerprint, userAgent: row.ua });
        }
        jobs.push({
          data: {
            name: row.name,
            note: row.description,
            fingerprint_mode: row.ua ? "manual" : "random",
            fingerprint_json: fingerprintJson,
            source_os: row.os || rowOs?.sourceOs || resolvedOs.sourceOs,
            icon: rowOs?.emoji || resolvedOs.emoji,
            proxy_id: proxy?.id || template?.proxy_id,
            folder_id: folder?.id || resolvedFolder
          }
        });
      }

      for (const file of cookieFiles) {
        const text = await file.text();
        const parsed = await window.iris.cookies.parseImport(text, file.name);
        jobs.push({
          data: {
            name: baseName(file.name),
            fingerprint_mode: "random",
            source_os: resolvedOs.sourceOs,
            icon: template?.icon || resolvedOs.emoji,
            folder_id: resolvedFolder
          },
          cookies: parsed.cookies
        });
      }

      if (jobs.length === 0) {
        setCreating(false);
        return;
      }

      if (jobs.every((job) => !job.cookies)) {
        const created = await window.iris.profiles.batchCreate(jobs.map((job) => job.data));
        if (template?.tag_ids_json) {
          try {
            const tagIds = JSON.parse(template.tag_ids_json) as string[];
            for (const profile of created) {
              for (const tagId of tagIds) await window.iris.profiles.addTag(profile.id, tagId);
            }
          } catch {
            /* ignore malformed template tags */
          }
        }
      } else {
        let tagIds: string[] = [];
        if (template?.tag_ids_json) {
          try {
            tagIds = JSON.parse(template.tag_ids_json) as string[];
          } catch {
            tagIds = [];
          }
        }
        for (const job of jobs) {
          const profile = await window.iris.profiles.create(job.data);
          if (job.cookies && job.cookies.length > 0) {
            await window.iris.cookies.import(profile.id, job.cookies, "overwrite");
          }
          for (const tagId of tagIds) await window.iris.profiles.addTag(profile.id, tagId);
        }
      }

      await window.iris.log.add(null, "profiles_bulk_created", `Bulk created ${jobs.length} profiles`);
      reset();
      onCreated();
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setCreating(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Bulk create profiles"
      description="Generate profiles, import cookie files, or paste CSV rows."
      size="xl"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-iris-text-dim">Amount</span>
            <Input
              type="number"
              min={1}
              max={100}
              value={amount}
              onChange={(event) => setAmount(Math.max(1, Math.min(100, Number(event.target.value) || 1)))}
              className="h-8"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-iris-text-dim">Name prefix</span>
            <Input
              value={prefix}
              onChange={(event) => setPrefix(event.target.value)}
              placeholder="Profile"
              maxLength={PROFILE_NAME_MAX - 4}
              className="h-8"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-iris-text-dim">Operating system</span>
            <Select
              value={os}
              onChange={(event) => setOs(event.target.value as QuickOs)}
              options={OS_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
              className="h-8"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-iris-text-dim">Template</span>
            <Select
              value={templateId}
              onChange={(event) => setTemplateId(event.target.value)}
              options={[
                { value: "", label: "No template (OS defaults)" },
                ...templates.map((item) => ({ value: item.id, label: item.name }))
              ]}
              className="h-8"
            />
          </label>
          <label className="col-span-2 flex flex-col gap-1.5">
            <span className="text-xs font-medium text-iris-text-dim">Folder</span>
            <Select
              value={folderId}
              onChange={(event) => setFolderId(event.target.value)}
              options={[
                { value: "", label: "Ungrouped" },
                ...folders.map((folder) => ({ value: folder.id, label: folder.name }))
              ]}
              className="h-8"
            />
          </label>
        </div>

        <div className="rounded-md border border-iris-border bg-iris-bg-inset/60 p-3">
          <div className="mb-2 flex items-center gap-2 text-xs font-medium text-iris-text">
            <Cookie className="h-3.5 w-3.5 text-iris-accent" />
            Cookie files
            <span className="text-[10px] font-normal text-iris-text-muted">one profile per file</span>
          </div>
          <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-iris-border bg-iris-bg-base px-2.5 text-xs text-iris-text-dim hover:border-iris-border-light hover:text-iris-text">
            <Upload className="h-3.5 w-3.5" />
            Choose files
            <input
              type="file"
              multiple
              accept=".json,.txt,.csv,.cookies"
              className="sr-only"
              onChange={(event) => setCookieFiles(Array.from(event.target.files || []))}
            />
          </label>
          {cookieFiles.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {cookieFiles.map((file) => (
                <span
                  key={file.name}
                  className="inline-flex items-center gap-1 rounded border border-iris-border bg-iris-bg-base px-1.5 py-0.5 text-[10px] text-iris-text-dim"
                >
                  {file.name}
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setCookieFiles((files) => files.filter((item) => item !== file))}
                    className="text-iris-text-muted hover:text-iris-danger"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-iris-text-dim">CSV rows</span>
            <span className="text-[10px] text-iris-text-muted">name, description, proxy, ua, os, folder</span>
          </div>
          <Textarea
            value={csvText}
            onChange={(event) => setCsvText(event.target.value)}
            placeholder={"name,description,proxy,ua,os,folder\nFacebook 1,US residential,US-01,,Windows 11,Sales"}
            className="min-h-[76px] font-mono text-[11px]"
          />
        </div>

        <div className="rounded-md border border-iris-border">
          <div className="flex items-center justify-between border-b border-iris-border bg-iris-bg-inset/60 px-3 py-1.5">
            <span className="text-[11px] font-medium text-iris-text">Preview</span>
            <span className="text-[10px] text-iris-text-muted">{total} profiles</span>
          </div>
          <div className="iris-scroll max-h-40 overflow-auto">
            {preview.length === 0 ? (
              <div className="px-3 py-4 text-center text-[11px] text-iris-text-muted">
                Nothing to create yet.
              </div>
            ) : (
              preview.map((row, index) => (
                <div
                  key={`${row.source}-${row.name}-${index}`}
                  className="flex items-center gap-2 border-b border-iris-border/60 px-3 py-1 text-[11px] last:border-b-0"
                >
                  <FileText className="h-3 w-3 shrink-0 text-iris-text-muted" />
                  <span className="min-w-0 flex-1 truncate text-iris-text">{row.name}</span>
                  {row.description && (
                    <span className="hidden max-w-[160px] truncate text-iris-text-muted sm:block">{row.description}</span>
                  )}
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide",
                      row.source === "generated" && "bg-iris-info-soft text-iris-info",
                      row.source === "csv" && "bg-iris-accent-soft text-iris-accent",
                      row.source === "cookies" && "bg-iris-warn-soft text-iris-warn"
                    )}
                  >
                    {row.source}
                  </span>
                  {row.meta && <span className="hidden max-w-[120px] truncate text-iris-text-muted lg:block">{row.meta}</span>}
                </div>
              ))
            )}
          </div>
        </div>

        {error && (
          <div className="rounded border border-iris-danger/40 bg-iris-danger-soft px-2.5 py-1.5 text-xs text-iris-danger">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="text-[11px] text-iris-text-muted">
            {cookieFiles.length > 0 ? "Cookie files are imported into each profile." : "Profiles use random fingerprints."}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={handleClose} disabled={creating}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreate} disabled={creating || total === 0}>
              {creating ? "Creating…" : `Create ${total} profile${total === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
