import React from "react";
import { Check, Globe2, Loader2, ShieldCheck, Square, X } from "lucide-react";
import { CountryFlag } from "../ui";
import { ProfileIconValue } from "./SocialIcon";
import { cn } from "../../lib/utils";
import type { Profile, Proxy } from "../../../shared/ipc";

export type LaunchStage = 0 | 1 | 2 | 3;
export type LaunchStatus = "launching" | "running" | "error";

export interface LaunchFlowState {
  profile: Profile;
  proxy?: Proxy;
  stage: LaunchStage;
  status: LaunchStatus;
  message?: string;
  port?: number;
}

const STEPS = [
  { title: "Proxy tunnel", detail: "Routing traffic through the profile exit" },
  { title: "Fingerprint shield", detail: "Applying coherent UA, GPU, canvas and locale" },
  { title: "Session restore", detail: "Loading cookies, extensions and saved tabs" },
  { title: "Browser window", detail: "Opening the isolated Chromium window" }
];

export function ProfileLaunchOverlay({
  flow,
  onClose,
  onStop
}: {
  flow: LaunchFlowState | null;
  onClose: () => void;
  onStop: (profileId: string) => void;
}) {
  if (!flow) return null;
  const { profile, proxy, stage, status, message } = flow;
  const country = proxy?.country_code;
  const isError = status === "error";
  const isRunning = status === "running";
  const completedStage = isRunning ? 3 : stage;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[rgba(7,16,14,0.52)] p-4 backdrop-blur-[7px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && status !== "launching") onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Opening ${profile.name}`}
    >
      <div className="iris-browser-pop relative w-full max-w-[760px] overflow-hidden rounded-[22px] border border-iris-border bg-iris-bg-raised shadow-pop">
        <button
          type="button"
          onClick={onClose}
          disabled={status === "launching"}
          className="absolute right-3.5 top-3.5 z-20 grid h-7 w-7 place-items-center rounded-lg text-iris-text-muted transition-colors hover:bg-iris-bg-hover hover:text-iris-text disabled:opacity-40"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="grid gap-0 md:grid-cols-[250px_1fr]">
          {/* Profile identity */}
          <div className="relative overflow-hidden border-b border-iris-border bg-[linear-gradient(160deg,color-mix(in_srgb,var(--iris-accent)_14%,var(--iris-bg-raised)),var(--iris-bg-raised))] p-5 md:border-b-0 md:border-r">
            <div className="iris-hero-grid pointer-events-none absolute inset-0 opacity-60" />
            <div className="relative">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-iris-accent/25 bg-iris-accent-soft px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-iris-accent">
                <span className={cn("h-1.5 w-1.5 rounded-full bg-iris-accent", status === "launching" && "animate-pulse")} />
                {isError ? "Launch failed" : isRunning ? "Running" : "Launching"}
              </div>
              <div className="mt-5 flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-2xl border border-iris-border bg-iris-bg-raised text-[24px] shadow-card">
                  <ProfileIconValue icon={profile.icon} fallback="🦊" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold text-iris-text">{profile.name}</div>
                  <div className="mt-0.5 text-[11px] text-iris-text-dim">Isolated browser profile</div>
                </div>
              </div>
              <div className="mt-5 space-y-2 text-[11.5px]">
                <div className="flex items-center gap-2 rounded-lg border border-iris-border bg-iris-bg-raised/80 px-2.5 py-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-iris-accent" />
                  <span className="text-iris-text-dim">Fingerprint</span>
                  <span className="ml-auto font-medium text-iris-text">{profile.fingerprint_mode || "preset"}</span>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-iris-border bg-iris-bg-raised/80 px-2.5 py-2">
                  <Globe2 className="h-3.5 w-3.5 text-iris-info" />
                  <span className="text-iris-text-dim">Exit</span>
                  <span className="ml-auto inline-flex min-w-0 items-center gap-1.5 font-medium text-iris-text">
                    {country ? <CountryFlag code={country} name={proxy?.country} size={15} /> : null}
                    <span className="truncate">{proxy ? proxy.label : "Direct"}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Animated browser window */}
          <div className="p-5">
            <div className="iris-browser-pop relative overflow-hidden rounded-2xl border border-iris-border bg-iris-bg-base shadow-[0_18px_40px_-24px_rgba(0,0,0,0.5)]">
              <div className="flex h-8 items-center gap-1.5 border-b border-iris-border bg-iris-bg-subtle px-3">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF6B6B]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#FFD166]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#00C393]" />
                <div className="ml-2 flex h-5 flex-1 items-center gap-1.5 rounded-full border border-iris-border bg-iris-bg-base px-2.5 text-[10px] text-iris-text-muted">
                  <span className={cn("h-1.5 w-1.5 rounded-full", isRunning ? "bg-iris-success" : "bg-iris-warn")} />
                  {isRunning ? (profile.start_url || "Browser ready") : "Starting Chromium…"}
                </div>
              </div>
              <div className="relative flex h-[190px] flex-col items-center justify-center gap-3 overflow-hidden bg-[linear-gradient(180deg,var(--iris-bg-subtle),var(--iris-bg-base))] px-5 text-center">
                <div className="iris-hero-grid pointer-events-none absolute inset-0 opacity-40" />
                {isError ? (
                  <>
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-iris-danger-soft text-[20px] text-iris-danger">!</span>
                    <div className="relative">
                      <div className="text-[13px] font-semibold text-iris-text">Could not open the browser</div>
                      <div className="mt-1 max-w-[320px] text-[11px] leading-relaxed text-iris-text-dim">{message || "Check the proxy or fingerprint settings and try again."}</div>
                    </div>
                  </>
                ) : isRunning ? (
                  <>
                    <span className="iris-check-pop grid h-14 w-14 place-items-center rounded-2xl bg-iris-success-soft text-iris-success shadow-[0_10px_30px_-12px_var(--iris-accent-glow)]">
                      <Check className="h-7 w-7" strokeWidth={2.5} />
                    </span>
                    <div className="relative">
                      <div className="text-[14px] font-semibold text-iris-text">Browser launched</div>
                      <div className="mt-1 text-[11.5px] text-iris-text-dim">
                        {profile.name} is running with its own fingerprint and session.
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="relative grid h-14 w-14 place-items-center">
                      <span className="absolute inset-0 rounded-2xl border-2 border-iris-accent/20" />
                      <span className="iris-orbit absolute inset-0 rounded-2xl border-2 border-transparent border-t-iris-accent" />
                      <span className="text-[22px]">🦊</span>
                    </div>
                    <div className="relative">
                      <div className="text-[13px] font-semibold text-iris-text">Preparing your browser</div>
                      <div className="mt-1 text-[11px] text-iris-text-dim">
                        {STEPS[Math.min(stage, STEPS.length - 1)].detail}
                      </div>
                    </div>
                    <div className="relative mt-1 h-1.5 w-52 overflow-hidden rounded-full bg-iris-bg-hover">
                      <div className="iris-bar-fill h-full rounded-full bg-iris-accent" />
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Progress steps */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {STEPS.map((step, index) => {
                const done = completedStage > index || (isRunning && index <= 3);
                const active = !isRunning && !isError && stage === index;
                return (
                  <div
                    key={step.title}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors",
                      done
                        ? "border-iris-success/25 bg-iris-success-soft/50"
                        : active
                          ? "border-iris-accent/35 bg-iris-accent-soft"
                          : "border-iris-border bg-iris-bg-subtle"
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold",
                        done
                          ? "bg-iris-success text-white"
                          : active
                            ? "bg-iris-accent text-iris-accent-ink"
                            : "bg-iris-bg-hover text-iris-text-muted"
                      )}
                    >
                      {done ? <Check className="h-3 w-3" /> : active ? <Loader2 className="h-3 w-3 animate-spin" /> : index + 1}
                    </span>
                    <span className={cn("truncate text-[11.5px] font-medium", done || active ? "text-iris-text" : "text-iris-text-muted")}>
                      {step.title}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between gap-2">
              <span className="text-[10.5px] text-iris-text-muted">
                {isRunning ? "Window opened in the background." : isError ? "You can close this dialog and retry." : "This usually takes a few seconds."}
              </span>
              <div className="flex items-center gap-2">
                {isRunning && (
                  <button
                    type="button"
                    onClick={() => onStop(profile.id)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-iris-border bg-iris-bg-base px-3 text-[11.5px] font-medium text-iris-text transition-colors hover:border-iris-danger/40 hover:bg-iris-danger-soft hover:text-iris-danger"
                  >
                    <Square className="h-3 w-3" fill="currentColor" />
                    Stop profile
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  disabled={status === "launching"}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-iris-accent px-3.5 text-[11.5px] font-semibold text-iris-accent-ink transition-colors hover:bg-iris-accent-hi disabled:opacity-40"
                >
                  {isError ? "Close" : isRunning ? "Done" : "Working…"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
