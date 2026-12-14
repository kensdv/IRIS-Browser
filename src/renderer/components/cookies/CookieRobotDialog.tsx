import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  Loader2,
  Play,
  Square
} from "lucide-react";
import { Badge, Button, Modal, Textarea } from "../ui";
import type { CookieRobotStatus } from "../../../shared/ipc";

export interface CookieRobotDialogProps {
  isOpen: boolean;
  onClose: () => void;
  profileId: string;
  profileName?: string;
  isRunning?: boolean;
  /** Optional: launch the profile from the caller. Defaults to window.iris.browser.launch. */
  onLaunchProfile?: () => Promise<void> | void;
  onFinished?: (visited: number) => void;
}

interface RobotLogEntry {
  id: number;
  ts: number;
  tone: "info" | "success" | "error";
  message: string;
}

const DWELL_MIN_MS = 4000;
const DWELL_MAX_MS = 12000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isValidHttpUrl(value: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(value);
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
}

export function CookieRobotDialog({
  isOpen,
  onClose,
  profileId,
  profileName,
  isRunning,
  onLaunchProfile,
  onFinished
}: CookieRobotDialogProps) {
  const [urlsText, setUrlsText] = useState("");
  const [profileRunning, setProfileRunning] = useState(!!isRunning);
  const [robotRunning, setRobotRunning] = useState(false);
  const [status, setStatus] = useState<CookieRobotStatus | null>(null);
  const [log, setLog] = useState<RobotLogEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [launching, setLaunching] = useState(false);
  const logId = useRef(0);
  const logEndRef = useRef<HTMLLIElement>(null);

  const appendLog = (tone: RobotLogEntry["tone"], message: string) => {
    setLog((current) => [
      ...current,
      { id: logId.current++, ts: Date.now(), tone, message }
    ]);
  };

  useEffect(() => {
    if (!isOpen) return;
    setUrlsText("");
    setLog([]);
    setError(null);
    setStatus(null);
    setRobotRunning(false);
    logId.current = 0;
    setProfileRunning(!!isRunning);
    // Reset only when the dialog opens or switches profile; status polling
    // keeps profileRunning in sync afterwards.
  }, [isOpen, profileId]);

  useEffect(() => {
    if (isRunning) setProfileRunning(true);
  }, [isRunning]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const tick = async () => {
      try {
        const [nextStatus, instance] = await Promise.all([
          window.iris.robot.status(profileId),
          window.iris.browser.getInstance(profileId)
        ]);
        if (cancelled) return;
        setStatus(nextStatus);
        setProfileRunning(instance?.status === "running");
      } catch {
        /* ignore transient status errors */
      }
    };

    void tick();
    const interval = setInterval(tick, 1200);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isOpen, profileId]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [log.length]);

  const parsedUrls = useMemo(
    () =>
      urlsText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [urlsText]
  );
  const validUrls = useMemo(() => parsedUrls.filter(isValidHttpUrl), [parsedUrls]);
  const invalidUrls = useMemo(() => parsedUrls.filter((url) => !isValidHttpUrl(url)), [parsedUrls]);
  const estimateMs = validUrls.length * ((DWELL_MIN_MS + DWELL_MAX_MS) / 2);
  const active = robotRunning || status?.running === true;

  const progressTotal = status?.total || validUrls.length;
  const progressVisited = status?.visited || 0;
  const progressPercent =
    progressTotal > 0 ? Math.min(100, Math.round((progressVisited / progressTotal) * 100)) : 0;

  const handleStart = async () => {
    if (validUrls.length === 0) return;
    setError(null);
    setLog([]);
    logId.current = 0;
    appendLog("info", `Starting Cookie Robot with ${validUrls.length} URL(s)`);
    setRobotRunning(true);
    try {
      const result = await window.iris.robot.start(profileId, validUrls);
      appendLog("success", `Finished · visited ${result.visited}/${result.total} URL(s)`);
      onFinished?.(result.visited);
      const nextStatus = await window.iris.robot.status(profileId);
      setStatus(nextStatus);
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      appendLog("error", message);
    } finally {
      setRobotRunning(false);
    }
  };

  const handleStop = async () => {
    try {
      const stopped = await window.iris.robot.stop(profileId);
      appendLog(stopped ? "info" : "error", stopped ? "Stop requested" : "Robot is not running");
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleLaunchProfile = async () => {
    setLaunching(true);
    setError(null);
    appendLog("info", "Launching profile…");
    try {
      if (onLaunchProfile) {
        await onLaunchProfile();
      } else {
        const result = await window.iris.browser.launch(profileId);
        if (result && result.ok === false) {
          throw new Error(
            `IP does not match this profile (${result.egress.mismatches.join("; ")}). Launch it from Profiles to pick a proxy or continue direct.`
          );
        }
      }
      for (let attempt = 0; attempt < 20; attempt++) {
        await delay(1000);
        const instance = await window.iris.browser.getInstance(profileId);
        if (instance?.status === "running") {
          setProfileRunning(true);
          appendLog("success", "Profile is running");
          return;
        }
      }
      appendLog("error", "Profile did not report as running yet");
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      appendLog("error", message);
    } finally {
      setLaunching(false);
    }
  };

  const visited = status?.visitedUrls ?? [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Cookie Robot"
      description={
        profileName
          ? `Warm up ${profileName} by visiting pages with human-like dwell times.`
          : "Warm up a profile by visiting pages with human-like dwell times."
      }
      size="xl"
    >
      <div className="space-y-4">
        {!profileRunning && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-iris-border bg-iris-bg-raised px-3 py-2">
            <AlertTriangle className="h-4 w-4 text-iris-warn" />
            <span className="flex-1 text-xs text-iris-text-dim">
              The profile must be running before the robot can visit pages.
            </span>
            <Button size="sm" onClick={handleLaunchProfile} disabled={launching}>
              {launching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Start profile first
            </Button>
          </div>
        )}

        <div>
          <Textarea
            label="URLs to visit (one per line)"
            value={urlsText}
            onChange={(event) => setUrlsText(event.target.value)}
            placeholder={"https://example.com\nhttps://example.com/about\nhttps://example.com/pricing"}
            rows={6}
            className="font-mono text-xs"
            disabled={active}
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-iris-text-dim">
            <span>{validUrls.length} valid URL(s)</span>
            {invalidUrls.length > 0 && (
              <span className="text-iris-warn">{invalidUrls.length} invalid (must start with http/https)</span>
            )}
            {validUrls.length > 0 && <span>Estimated time ~{formatDuration(estimateMs)}</span>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {active ? (
            <Button variant="danger" onClick={handleStop}>
              <Square className="h-3.5 w-3.5" />
              Stop
            </Button>
          ) : (
            <Button
              onClick={handleStart}
              disabled={validUrls.length === 0 || !profileRunning}
            >
              <Play className="h-3.5 w-3.5" />
              Start robot
            </Button>
          )}
          {active && (
            <Badge variant="success">
              <Loader2 className="h-3 w-3 animate-spin" />
              Running
            </Badge>
          )}
          {status?.currentUrl && active && (
            <span className="min-w-0 flex-1 truncate text-xs text-iris-text-dim" title={status.currentUrl}>
              <Globe className="mr-1 inline h-3 w-3" />
              {status.currentUrl}
            </span>
          )}
        </div>

        {(active || progressTotal > 0) && (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-iris-text-dim">
              <span>
                Progress · {progressVisited}/{progressTotal}
              </span>
              <span>{progressPercent}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-pill bg-iris-bg-hover">
              <div
                className="h-full rounded-pill bg-iris-accent transition-all"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-iris-border bg-iris-bg-raised px-3 py-2 text-xs text-iris-danger">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="flex-1">{error}</span>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-iris-border bg-iris-bg-raised">
            <div className="border-b border-iris-border px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
              Visited URLs
            </div>
            <div className="max-h-40 overflow-auto p-2">
              {visited.length === 0 && !status?.currentUrl ? (
                <p className="px-1 py-2 text-xs text-iris-text-muted">Nothing visited yet.</p>
              ) : (
                <ul className="space-y-1">
                  {visited.map((url, index) => (
                    <li key={`${url}-${index}`} className="flex items-start gap-1.5 text-xs text-iris-text-dim">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-iris-success" />
                      <span className="truncate" title={url}>{url}</span>
                    </li>
                  ))}
                  {status?.currentUrl && active && (
                    <li className="flex items-start gap-1.5 text-xs text-iris-text">
                      <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-iris-accent" />
                      <span className="truncate" title={status.currentUrl}>{status.currentUrl}</span>
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-iris-border bg-iris-bg-raised">
            <div className="border-b border-iris-border px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
              Activity log
            </div>
            <div className="max-h-40 overflow-auto p-2">
              {log.length === 0 ? (
                <p className="px-1 py-2 text-xs text-iris-text-muted">Log will appear here.</p>
              ) : (
                <ul className="space-y-1 font-mono text-[11px]">
                  {log.map((entry) => (
                    <li
                      key={entry.id}
                      className={
                        entry.tone === "error"
                          ? "text-iris-danger"
                          : entry.tone === "success"
                            ? "text-iris-success"
                            : "text-iris-text-dim"
                      }
                    >
                      <span className="mr-1 text-iris-text-muted">
                        {new Date(entry.ts).toLocaleTimeString()}
                      </span>
                      {entry.message}
                    </li>
                  ))}
                  <li ref={logEndRef} aria-hidden="true" />
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <Button variant="ghost" onClick={onClose}>
            {active ? "Hide" : "Close"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default CookieRobotDialog;
