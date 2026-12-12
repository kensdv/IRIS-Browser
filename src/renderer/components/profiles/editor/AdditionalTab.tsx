import React from "react";
import { Input, Textarea, Toggle } from "../../ui";

interface AdditionalTabProps {
  dns: string;
  flags: string;
  disableImagesKb: number;
  localCache: boolean;
  protectApiDelete: boolean;
  onDnsChange: (value: string) => void;
  onFlagsChange: (value: string) => void;
  onDisableImagesChange: (value: number) => void;
  onLocalCacheChange: (value: boolean) => void;
  onProtectApiDeleteChange: (value: boolean) => void;
}

export function AdditionalTab({
  dns,
  flags,
  disableImagesKb,
  localCache,
  protectApiDelete,
  onDnsChange,
  onFlagsChange,
  onDisableImagesChange,
  onLocalCacheChange,
  onProtectApiDeleteChange
}: AdditionalTabProps) {
  const clampImages = (raw: string) => {
    const parsed = Number(raw.replace(/[^0-9]/g, ""));
    if (!raw.trim()) return 0;
    if (!Number.isFinite(parsed)) return 0;
    return Math.min(10240, Math.max(0, parsed));
  };

  return (
    <section className="space-y-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Additional settings</h3>

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="DNS servers"
          value={dns}
          onChange={(e) => onDnsChange(e.target.value)}
          placeholder="1.1.1.1, 8.8.8.8"
        />
        <Input
          label="Disable images larger than (KB)"
          value={String(disableImagesKb)}
          onChange={(e) => onDisableImagesChange(clampImages(e.target.value))}
          inputMode="numeric"
          placeholder="0 = load all images"
        />
      </div>

      <Textarea
        label="Chrome flags"
        value={flags}
        onChange={(e) => onFlagsChange(e.target.value)}
        placeholder={"--disable-gpu\n--enable-features=SomeFeature"}
        rows={3}
        className="font-mono text-xs"
      />
      <p className="-mt-2 text-[10px] text-iris-text-muted">One flag per line. Lines without -- are prefixed automatically.</p>

      <div className="grid gap-2 rounded-lg border border-iris-border bg-iris-bg-inset/50 p-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-iris-text">Local cache</div>
            <div className="text-[10px] text-iris-text-muted">Store cache on this machine</div>
          </div>
          <Toggle
            checked={localCache}
            onChange={(e) => onLocalCacheChange(e.target.checked)}
            aria-label="Toggle local cache"
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs text-iris-text">Protect API delete</div>
            <div className="text-[10px] text-iris-text-muted">Block deletion through the API</div>
          </div>
          <Toggle
            checked={protectApiDelete}
            onChange={(e) => onProtectApiDeleteChange(e.target.checked)}
            aria-label="Toggle API delete protection"
          />
        </div>
      </div>
    </section>
  );
}
