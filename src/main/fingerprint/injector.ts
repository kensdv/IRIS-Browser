import CDP from "chrome-remote-interface";
import type { UserAgentOverride } from "./generator";

interface PageTarget {
  id: string;
  type: string;
  url?: string;
  webSocketDebuggerUrl?: string;
}

export interface FingerprintEmulation {
  timezone?: string;
  locale?: string;
  hardwareConcurrency?: number;
}

interface PortState {
  script: string;
  override?: UserAgentOverride;
  emulation?: FingerprintEmulation;
  clients: Map<string, any>;
  timer: ReturnType<typeof setInterval> | null;
  sweeping: boolean;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class FingerprintInjector {
  /**
   * Live CDP clients and a watcher, keyed by debugging port.
   *
   * Page.addScriptToEvaluateOnNewDocument belongs to a CDP session, so the
   * clients stay open for the lifetime of the launched browser. A periodic
   * sweep attaches to tabs created later (restored tabs and user-opened tabs),
   * otherwise those tabs run with the real fingerprint and leak WebRTC.
   */
  private ports: Map<number, PortState> = new Map();

  async inject(
    host: string,
    port: number,
    script: string,
    override?: UserAgentOverride,
    emulation?: FingerprintEmulation
  ): Promise<number> {
    let state = this.ports.get(port);
    if (!state) {
      state = { script, clients: new Map(), timer: null, sweeping: false };
      this.ports.set(port, state);
    }
    state.script = script;

    if (override) {
      const changed = JSON.stringify(state.override) !== JSON.stringify(override);
      state.override = override;
      // Re-apply to tabs that were attached before the aligned fingerprint
      // (with the engine version) was known.
      if (changed) {
        for (const client of state.clients.values()) {
          try {
            await this.applyUserAgentOverride(client, override);
          } catch {
            // Some targets (chrome:// pages) reject the override.
          }
        }
      }
    }

    if (emulation) {
      const changed = JSON.stringify(state.emulation) !== JSON.stringify(emulation);
      state.emulation = emulation;
      if (changed) {
        for (const client of state.clients.values()) {
          try {
            await this.applyEmulation(client, emulation);
          } catch {
            // Some targets (chrome:// pages) reject emulation overrides.
          }
        }
      }
    }

    // Chrome exposes its CDP endpoint before the start page exists, so retry
    // briefly until at least one page target can be instrumented.
    const startedAt = Date.now();
    let injected = await this.sweep(host, port, state);
    while (injected === 0 && Date.now() - startedAt < 10000) {
      await sleep(300);
      injected = await this.sweep(host, port, state);
    }

    if (!state.timer) {
      // Challenge iframes are short-lived and start immediately. Sweep often
      // enough to attach before Turnstile initializes.
      state.timer = setInterval(() => {
        void this.sweep(host, port, state!);
      }, 250);
      // Do not keep the Electron main process alive just for this timer.
      state.timer.unref?.();
    }

    if (injected === 0) {
      throw new Error("Fingerprint injection failed on every page target");
    }

    return injected;
  }

  /**
   * Apply native UA overrides for cross-OS profiles only.
   *
   * For Windows profiles the launch --user-agent / --lang flags plus the
   * engine's own Client Hints already describe the same Chrome build. Calling
   * Network.setUserAgentOverride on top of that leaves a detectable CDP
   * override (Kasada on GoDaddy's login flags it even when every value is
   * identical), so keep the native path untouched on Windows.
   */
  private async applyUserAgentOverride(client: any, override: UserAgentOverride): Promise<void> {
    if (override.platform === "Win32") return;
    await client.Network.setUserAgentOverride(override);
  }

  private async applyEmulation(client: any, emulation?: FingerprintEmulation): Promise<void> {
    if (!emulation) return;
    if (emulation.timezone) {
      try {
        await client.Emulation.setTimezoneOverride({ timezoneId: emulation.timezone });
      } catch {
        // Ignore targets that do not support emulation.
      }
    }
    if (emulation.locale) {
      try {
        await client.Emulation.setLocaleOverride({
          locale: emulation.locale.replace(/-/g, "_")
        });
      } catch {
        // Ignore targets that do not support emulation.
      }
    }
    if (emulation.hardwareConcurrency) {
      try {
        await client.Emulation.setHardwareConcurrencyOverride({
          hardwareConcurrency: emulation.hardwareConcurrency
        });
      } catch {
        // Ignore targets that do not support emulation.
      }
    }
  }

  private async sweep(host: string, port: number, state: PortState): Promise<number> {
    if (state.sweeping) return state.clients.size;
    state.sweeping = true;

    try {
      let targets: PageTarget[] = [];
      try {
        targets = (await CDP.List({ host, port })) as PageTarget[];
      } catch {
        return state.clients.size;
      }

      // Cross-origin iframes (OOPIFs) are separate targets. Cloudflare
      // Turnstile runs in one; if it is not instrumented, the page reports a
      // Mac/Chicago fingerprint while the challenge iframe reports the real
      // Windows/timezone values, and verification fails.
      const pages = targets.filter(
        (target) =>
          (target.type === "page" || target.type === "iframe") &&
          target.webSocketDebuggerUrl
      );
      const liveIds = new Set(pages.map((page) => page.id));

      for (const [targetId, client] of state.clients) {
        if (liveIds.has(targetId)) continue;
        state.clients.delete(targetId);
        try {
          await client.close();
        } catch {
          // Ignore close errors.
        }
      }

      for (const target of pages) {
        if (state.clients.has(target.id)) continue;
        let client;
        try {
          client = await CDP({ host, port, target: target.id });
          await client.Page.enable();
          // Headers, Client Hints and navigator.* all come from this single
          // override, so they cannot disagree with the injected values.
          if (state.override) {
            try {
              await this.applyUserAgentOverride(client, state.override);
            } catch {
              // Some targets (chrome:// pages) reject the override.
            }
          }
          if (state.emulation) {
            await this.applyEmulation(client, state.emulation);
          }
          await client.Page.addScriptToEvaluateOnNewDocument({ source: state.script });
          // Apply to the document that is already loaded as well, so restored
          // tabs are correct without requiring a reload.
          try {
            await client.Runtime.evaluate({ expression: state.script, awaitPromise: false });
          } catch {
            // Some targets (chrome:// pages) reject Runtime.evaluate.
          }
          state.clients.set(target.id, client);
        } catch (error) {
          console.warn(
            `[IRIS] Fingerprint injection failed for ${target.id}:`,
            (error as Error).message
          );
          if (client) {
            try {
              await client.close();
            } catch {
              // Ignore close errors.
            }
          }
        }
      }

      return state.clients.size;
    } finally {
      state.sweeping = false;
    }
  }

  /** Close all live CDP sessions and watchers for a browser. */
  async release(port: number): Promise<void> {
    const state = this.ports.get(port);
    if (!state) return;
    this.ports.delete(port);
    if (state.timer) clearInterval(state.timer);
    for (const client of state.clients.values()) {
      try {
        await client.close();
      } catch {
        // Ignore close errors.
      }
    }
  }

  async releaseAll(): Promise<void> {
    for (const port of Array.from(this.ports.keys())) {
      await this.release(port);
    }
  }
}
