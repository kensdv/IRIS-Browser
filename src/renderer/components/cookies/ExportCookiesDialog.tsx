import React, { useEffect, useState } from "react";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { Badge, Button, Modal, SegmentedControl } from "../ui";

export type CookieExportFormat = "json" | "txt";

export interface ExportCookiesDialogProps {
  isOpen: boolean;
  onClose: () => void;
  profileId: string;
  profileName?: string;
  isRunning?: boolean;
}

function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function ExportCookiesDialog({
  isOpen,
  onClose,
  profileId,
  profileName,
  isRunning
}: ExportCookiesDialogProps) {
  const [format, setFormat] = useState<CookieExportFormat>("json");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [running, setRunning] = useState(!!isRunning);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setNotice(null);
    setFormat("json");
    setRunning(!!isRunning);
    let cancelled = false;
    window.iris.browser
      .getInstance(profileId)
      .then((instance) => {
        if (!cancelled) setRunning(instance?.status === "running");
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, profileId, isRunning]);

  const handleExport = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      let pulledFromBrowser = false;
      if (running) {
        // Refresh the stored cookies from the live browser first, so the file
        // reflects the current session rather than a stale snapshot.
        try {
          await window.iris.cookies.exportRunning(profileId);
          pulledFromBrowser = true;
        } catch {
          // Fall back to the stored cookies if the live pull fails.
        }
      }

      const text =
        format === "json"
          ? await window.iris.cookies.exportJSON(profileId)
          : await window.iris.cookies.exportNetscape(profileId);
      const extension = format === "json" ? "json" : "txt";
      const safeName = (profileName || profileId).replace(/[^a-z0-9_-]/gi, "_");
      downloadText(
        `${safeName}-cookies.${extension}`,
        text,
        format === "json" ? "application/json" : "text/plain"
      );
      setNotice(pulledFromBrowser ? "Exported fresh cookies from the running browser" : "Cookies exported");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Export cookies"
      description={
        profileName ? `Download cookies for ${profileName}.` : "Download this profile's cookies."
      }
      size="md"
    >
      <div className="space-y-4">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-iris-text-dim">Format</span>
          <SegmentedControl<CookieExportFormat>
            value={format}
            onChange={setFormat}
            ariaLabel="Cookie export format"
            options={[
              { value: "json", label: "JSON" },
              { value: "txt", label: "Netscape (.txt)" }
            ]}
          />
          <p className="mt-1.5 text-[11px] text-iris-text-dim">
            {format === "json"
              ? "EditThisCookie-compatible JSON array."
              : "Netscape cookie file, importable by most tools."}
          </p>
        </div>

        {running && (
          <div className="flex items-center gap-2 rounded-md border border-iris-border bg-iris-bg-raised px-3 py-2 text-xs text-iris-text-dim">
            <Badge variant="success">Browser running</Badge>
            Fresh cookies will be pulled from the live browser first.
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-iris-border bg-iris-bg-raised px-3 py-2 text-xs text-iris-danger">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && <p className="text-xs text-iris-success">{notice}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button onClick={handleExport} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default ExportCookiesDialog;
