import React, { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Globe2, ShieldCheck } from "lucide-react";
import { Badge, Button, Checkbox, CountryFlag, Modal } from "../ui";
import { cn } from "../../lib/utils";
import type { EgressCheckResult, Proxy } from "../../../shared/ipc";
import { countryName, resolveCountryCode } from "../ui/CountryFlag";

interface EgressMismatchDialogProps {
  profileName: string;
  egress: EgressCheckResult;
  proxies: Proxy[];
  busy?: boolean;
  onUseProxy: (proxy: Proxy) => void;
  onContinueDirect: (dontWarnAgain: boolean) => void;
  onClose: () => void;
}

function normalize(value?: string | null): string {
  return String(value || "").trim().toLowerCase();
}

function geoLine(city?: string, timezone?: string): string {
  const parts = [city, timezone].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Unknown location";
}

export function EgressMismatchDialog({
  profileName,
  egress,
  proxies,
  busy = false,
  onUseProxy,
  onContinueDirect,
  onClose
}: EgressMismatchDialogProps) {
  const [dontWarnAgain, setDontWarnAgain] = useState(false);

  const expected = egress.expected;
  const actual = egress.actual;
  const expectedCode = resolveCountryCode(expected?.countryCode, expected?.country);
  const actualCode = resolveCountryCode(actual?.countryCode, actual?.country);

  const matching = useMemo(() => {
    const wantedCode = expectedCode;
    const wantedCity = normalize(expected?.city);
    const wantedTimezone = normalize(expected?.timezone);

    return proxies
      .map((proxy) => {
        const proxyCode = resolveCountryCode(proxy.country_code, proxy.country);
        const unknown = !proxyCode;
        const countryMatch = wantedCode ? proxyCode === wantedCode : true;
        const cityMatch = Boolean(wantedCity) && normalize(proxy.city) === wantedCity;
        const timezoneMatch = Boolean(wantedTimezone) && normalize(proxy.timezone) === wantedTimezone;
        const working = proxy.last_status === "working";
        const score =
          (countryMatch && !unknown ? 100 : 0) +
          (cityMatch ? 10 : 0) +
          (timezoneMatch ? 5 : 0) +
          (working ? 1 : 0);
        return { proxy, countryMatch, unknown, cityMatch, timezoneMatch, working, score };
      })
      .filter((item) => item.countryMatch)
      .sort((a, b) => b.score - a.score || a.proxy.label.localeCompare(b.proxy.label));
  }, [proxies, expectedCode, expected?.city, expected?.timezone]);

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="IP does not match this profile"
      description={`The exit IP for “${profileName}” is in a different place than the profile expects.`}
      size="xl"
    >
      <div className="space-y-4 px-5 pb-5">
        <div className="flex items-start gap-3 rounded-lg border border-iris-warn/35 bg-iris-warn-soft/50 p-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-iris-warn" />
          <div className="min-w-0 text-[12px] leading-relaxed text-iris-text-dim">
            {egress.mismatches.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-4">
                {egress.mismatches.map((mismatch) => (
                  <li key={mismatch}>{mismatch}</li>
                ))}
              </ul>
            ) : (
              <span>The connection looks different from the profile's saved geography.</span>
            )}
            {egress.warnings.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-iris-text-muted">
                {egress.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-iris-border bg-iris-bg-inset/60 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-iris-text-muted">
              <ShieldCheck className="h-3.5 w-3.5" />
              Profile expects
            </div>
            <div className="flex items-center gap-2">
              <CountryFlag
                code={expected?.countryCode}
                name={expected?.country}
                size={22}
                title={expected?.country || expectedCode || "Unknown"}
              />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-iris-text">
                  {countryName(expectedCode, expected?.country) || "Not set"}
                </div>
                <div className="truncate text-[11px] text-iris-text-muted">
                  {geoLine(expected?.city, expected?.timezone)}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-iris-border bg-iris-bg-inset/60 p-3">
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-iris-text-muted">
              <Globe2 className="h-3.5 w-3.5" />
              Current exit IP
            </div>
            <div className="flex items-center gap-2">
              <CountryFlag
                code={actual?.countryCode}
                name={actual?.country}
                size={22}
                title={actual?.country || actualCode || "Unknown"}
              />
              <div className="min-w-0">
                <div className="truncate text-[13px] font-semibold text-iris-text">
                  {countryName(actualCode, actual?.country) || "Unknown"}
                </div>
                <div className="truncate text-[11px] text-iris-text-muted">
                  {geoLine(actual?.city, actual?.timezone)}
                  {actual?.ip ? ` · ${actual.ip}` : ""}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-iris-text-muted">
              Proxies in the profile's country
            </div>
            <span className="text-[11px] text-iris-text-muted">
              {matching.length > 0 ? `${matching.length} found` : "None found"}
            </span>
          </div>
          <p className="mb-2 text-[11px] leading-relaxed text-iris-text-muted">
            Using a proxy also updates this profile's expected location and timezone to match it.
          </p>

          {matching.length === 0 ? (
            <div className="rounded-lg border border-dashed border-iris-border p-3 text-[12px] text-iris-text-muted">
              No saved proxy matches {countryName(expectedCode, expected?.country) || "this country"}
              {expected?.city ? ` / ${expected.city}` : ""}. Add one in Proxies, then try again.
            </div>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-auto pr-1">
              {matching.map(({ proxy, unknown, cityMatch, timezoneMatch, working }) => (
                <div
                  key={proxy.id}
                  className="flex items-center gap-2 rounded-lg border border-iris-border bg-iris-bg-raised px-2.5 py-2"
                >
                  <CountryFlag code={proxy.country_code} name={proxy.country} size={18} />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[12px] font-semibold text-iris-text">{proxy.label}</span>
                      {unknown && <Badge variant="outline">location unknown</Badge>}
                      {cityMatch && <Badge variant="success">city match</Badge>}
                      {timezoneMatch && <Badge variant="default">timezone</Badge>}
                    </div>
                    <div className="truncate text-[11px] text-iris-text-muted">
                      {proxy.type.toUpperCase()} · {proxy.host}:{proxy.port}
                      {proxy.city ? ` · ${proxy.city}` : ""}
                      {proxy.timezone ? ` · ${proxy.timezone}` : ""}
                    </div>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-[10px] font-medium",
                      working ? "text-iris-success" : "text-iris-text-muted"
                    )}
                  >
                    {working ? "working" : proxy.last_status === "not_working" ? "failing" : "unchecked"}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => onUseProxy(proxy)}
                  >
                    Use proxy &amp; match
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-iris-text-dim">
          <Checkbox
            checked={dontWarnAgain}
            onChange={(event) => setDontWarnAgain(event.target.checked)}
          />
          Don't show this warning again for this profile
        </label>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-iris-border pt-3">
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => onContinueDirect(dontWarnAgain)}
          >
            Use direct &amp; match
          </Button>
        </div>
      </div>
    </Modal>
  );
}
