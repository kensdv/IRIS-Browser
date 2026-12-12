import React, { useMemo, useState } from "react";
import { Upload } from "lucide-react";
import { Button, Input, Modal, SegmentedControl, Textarea } from "../ui";
import { formatHostPort, MAX_PROXIES, parseBulkText } from "./helpers";

interface BulkAddModalProps {
  open: boolean;
  existingCount: number;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
}

export function BulkAddModal({ open, existingCount, onClose, onSaved }: BulkAddModalProps) {
  const [text, setText] = useState("");
  const [format, setFormat] = useState<"url" | "csv">("url");
  const [prefix, setPrefix] = useState("proxy");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseBulkText(text, format), [text, format]);
  const validRows = useMemo(() => parsed.filter((row) => !row.error), [parsed]);
  const invalidCount = parsed.length - validRows.length;

  const close = () => {
    if (saving) return;
    setText("");
    setError(null);
    onClose();
  };

  const handleImport = async () => {
    if (validRows.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      const baseLabel = prefix.trim() || "proxy";
      let created = 0;

      for (let index = 0; index < validRows.length; index += 1) {
        if (existingCount + created >= MAX_PROXIES) break;
        const row = validRows[index];
        await window.iris.proxies.create({
          label: row.label?.trim() || `${baseLabel}-${index + 1}`,
          type: row.type,
          host: row.host,
          port: row.port,
          username: row.username,
          password: row.password,
          kind: "proxy"
        });
        created += 1;
      }

      await onSaved();
      setText("");
      onClose();
    } catch (importError) {
      setError((importError as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const room = Math.max(0, MAX_PROXIES - existingCount);

  return (
    <Modal
      isOpen={open}
      onClose={close}
      title="Bulk Add"
      description="Paste proxies or VPN endpoints, one per line. Valid rows are added to the manager."
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <div className="mb-1.5 text-xs font-medium text-iris-text-dim">Format</div>
            <SegmentedControl
              value={format}
              onChange={(value) => setFormat(value)}
              ariaLabel="Bulk import format"
              options={[
                { value: "url", label: "URL" },
                { value: "csv", label: "CSV" }
              ]}
            />
          </div>
          <Input
            label="Name prefix"
            value={prefix}
            onChange={(event) => setPrefix(event.target.value)}
            placeholder="proxy"
            className="w-44"
          />
          <div className="pb-1 text-[11px] text-iris-text-muted">
            {format === "url"
              ? "protocol://login:password@host:port"
              : "label,protocol,host,port,login,password"}
          </div>
        </div>

        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={8}
          spellCheck={false}
          className="font-mono text-xs"
          placeholder={
            format === "url"
              ? [
                  "http://user:pass@127.0.0.1:8080",
                  "socks5://user:pass:127.0.0.1:1080",
                  "http://127.0.0.1:8080:user:pass",
                  "https://[2001:db8::1]:443",
                  "socks5://127.0.0.1:1080"
                ].join("\n")
              : [
                  "label,protocol,host,port,login,password",
                  "US residential,http,127.0.0.1,8080,user,pass",
                  "Frankfurt,socks5,10.0.0.4,1080,user,pass"
                ].join("\n")
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-iris-text-dim">
            {parsed.length} line{parsed.length === 1 ? "" : "s"} ·{" "}
            <span className="font-medium text-iris-success">{validRows.length} valid</span>
            {invalidCount > 0 && (
              <>
                {" · "}
                <span className="font-medium text-iris-danger">{invalidCount} error{invalidCount === 1 ? "" : "s"}</span>
              </>
            )}
          </div>
          <div className="text-iris-text-muted">{room} slots left</div>
        </div>

        <div className="max-h-44 overflow-y-auto rounded-md border border-iris-border bg-iris-bg-inset">
          {parsed.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-iris-text-muted">Nothing pasted yet.</div>
          ) : (
            <div className="divide-y divide-iris-border/60">
              {parsed.map((row) => (
                <div
                  key={`${row.line}-${row.raw}`}
                  className="flex items-start gap-2 px-2.5 py-1.5 font-mono text-[11px]"
                >
                  <span className="w-6 shrink-0 text-right text-iris-text-muted">{row.line}</span>
                  {row.error ? (
                    <span className="text-iris-danger">ERROR: {row.error}</span>
                  ) : (
                    <span className="min-w-0 truncate text-iris-text-dim">
                      <span className="text-iris-text">{row.type}://</span>
                      {row.username ? `${row.username}${row.password ? `:${row.password}` : ""}@` : ""}
                      {formatHostPort(row.host, row.port)}
                      {row.label ? <span className="text-iris-text-muted"> · {row.label}</span> : null}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {error && <div className="text-xs text-iris-danger">{error}</div>}

        <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
          <Button variant="ghost" onClick={close} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleImport} disabled={saving || validRows.length === 0 || room === 0}>
            {saving ? (
              "Adding..."
            ) : (
              <>
                <Upload className="h-4 w-4" />
                Add {validRows.length || ""} {validRows.length === 1 ? "proxy" : "proxies"}
              </>
            )}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
