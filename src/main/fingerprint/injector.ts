import CDP from "chrome-remote-interface";

interface PageTarget {
  id: string;
  type: string;
  url?: string;
  webSocketDebuggerUrl?: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class FingerprintInjector {
  /**
   * Live CDP clients, keyed by debugging port and target id.
   *
   * Page.addScriptToEvaluateOnNewDocument registrations belong to the CDP
   * session. If the session is closed right after registering, Chromium drops
   * the script and later navigations/reloads see the native values again. The
   * clients therefore stay open for the lifetime of the launched browser.
   */
  private clients: Map<number, Map<string, any>> = new Map();

  /**
   * Inject the fingerprint script into every page target of the browser.
   *
   * Chrome exposes its CDP endpoint before the requested start page has been
   * created, and it usually exposes more than one page target (about:blank plus
   * the start URL). Connecting once, or connecting without an explicit target,
   * misses the tab the user actually sees. We therefore keep watching for new
   * page targets for a short settle window and register the script on each one,
   * then evaluate it in the current document so it applies without a reload.
   */
  async inject(host: string, port: number, script: string): Promise<number> {
    try {
      const portClients = this.clients.get(port) || new Map<string, any>();
      this.clients.set(port, portClients);

      const startedAt = Date.now();
      const maxWaitMs = 10000;
      const settleMs = 2500;
      let firstInjectionAt = 0;
      let lastSeenCount = 0;
      let injected = 0;

      while (Date.now() - startedAt < maxWaitMs) {
        let targets: PageTarget[] = [];
        try {
          targets = (await CDP.List({ host, port })) as PageTarget[];
        } catch {
          targets = [];
        }

        const pages = targets.filter((target) => target.type === "page" && target.webSocketDebuggerUrl);
        lastSeenCount = pages.length;

        // Close sessions for page targets that no longer exist.
        const liveIds = new Set(pages.map((page) => page.id));
        for (const [targetId, client] of portClients) {
          if (liveIds.has(targetId)) continue;
          portClients.delete(targetId);
          try {
            await client.close();
          } catch {
            // ignore close errors
          }
        }

        for (const target of pages) {
          if (portClients.has(target.id)) continue;
          let client;
          try {
            client = await CDP({ host, port, target: target.id });
            await client.Page.enable();
            await client.Page.addScriptToEvaluateOnNewDocument({ source: script });
            // Apply to the already-loaded document as well, so values are correct
            // even if the page is not reloaded after launch. The script guards
            // against double application.
            try {
              await client.Runtime.evaluate({ expression: script, awaitPromise: false });
            } catch (error) {
              console.warn(
                `[IRIS] Immediate fingerprint apply failed for ${target.id}:`,
                (error as Error).message
              );
            }
            portClients.set(target.id, client);
            injected++;
            if (!firstInjectionAt) firstInjectionAt = Date.now();
          } catch (error) {
            console.error(
              `[IRIS] Failed to inject fingerprint into target ${target.id}:`,
              (error as Error).message
            );
            if (client) {
              try {
                await client.close();
              } catch {
                // ignore close errors
              }
            }
          }
        }

        // Once something is injected, keep watching briefly for late targets
        // (the requested start page often appears after about:blank).
        if (firstInjectionAt && Date.now() - firstInjectionAt >= settleMs) {
          break;
        }

        await sleep(300);
      }

      if (injected === 0) {
        throw new Error(`Fingerprint injection failed on every page target (last target count: ${lastSeenCount})`);
      }

      console.log(`[IRIS] Fingerprint injected on ${host}:${port} (${injected} target${injected === 1 ? "" : "s"})`);
      return injected;
    } catch (error) {
      console.error(`[IRIS] Failed to inject fingerprint:`, error);
      throw error;
    }
  }

  /** Close all live CDP sessions for a browser (call when it stops). */
  async release(port: number): Promise<void> {
    const portClients = this.clients.get(port);
    if (!portClients) return;
    this.clients.delete(port);
    for (const client of portClients.values()) {
      try {
        await client.close();
      } catch {
        // ignore close errors
      }
    }
  }

  async releaseAll(): Promise<void> {
    const ports = Array.from(this.clients.keys());
    for (const port of ports) {
      await this.release(port);
    }
  }
}
