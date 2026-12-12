import CDP from "chrome-remote-interface";
import type { CookieRobotStatus, CookieRobotStartResult } from "@shared/ipc";

export interface CookieRobotOptions {
  /** Minimum time to stay on each page, in milliseconds. */
  dwellMinMs?: number;
  /** Maximum time to stay on each page, in milliseconds. */
  dwellMaxMs?: number;
  /** Scroll the page a little while dwelling. Defaults to true. */
  scroll?: boolean;
}

interface RobotRun {
  profileId: string;
  urls: string[];
  visitedUrls: string[];
  currentUrl: string | null;
  startedAt: number;
  running: boolean;
  stopRequested: boolean;
}

const DEFAULT_DWELL_MIN = 4000;
const DEFAULT_DWELL_MAX = 12000;
const NAVIGATION_TIMEOUT_MS = 20000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function randomBetween(min: number, max: number): number {
  if (max <= min) return min;
  return Math.floor(min + Math.random() * (max - min));
}

/** Sleep in small chunks so stop() can interrupt a long dwell. */
async function interruptibleDelay(ms: number, run: RobotRun): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (run.stopRequested) return;
    await delay(Math.min(250, end - Date.now()));
  }
}

/**
 * Drives a running profile's Chromium over CDP: visits a list of URLs in
 * sequence, waits for each page to load, then dwells for a random interval.
 * No LLM or extra automation is involved.
 */
export class CookieRobot {
  private runs = new Map<string, RobotRun>();

  isRunning(profileId: string): boolean {
    return this.runs.get(profileId)?.running === true;
  }

  status(profileId: string): CookieRobotStatus {
    const run = this.runs.get(profileId);
    if (!run) {
      return {
        running: false,
        profileId,
        total: 0,
        visited: 0,
        currentUrl: null,
        visitedUrls: [],
        urls: []
      };
    }
    return {
      running: run.running,
      profileId,
      total: run.urls.length,
      visited: run.visitedUrls.length,
      currentUrl: run.currentUrl,
      visitedUrls: [...run.visitedUrls],
      urls: [...run.urls],
      startedAt: run.startedAt
    };
  }

  async start(
    profileId: string,
    port: number,
    urls: string[],
    opts: CookieRobotOptions = {}
  ): Promise<CookieRobotStartResult> {
    if (this.isRunning(profileId)) {
      throw new Error(`Cookie Robot is already running for profile ${profileId}`);
    }

    const cleanUrls = urls.map((url) => url.trim()).filter(Boolean);
    if (cleanUrls.length === 0) {
      throw new Error("No URLs provided");
    }

    const dwellMinMs = Math.max(0, opts.dwellMinMs ?? DEFAULT_DWELL_MIN);
    const dwellMaxMs = Math.max(dwellMinMs, opts.dwellMaxMs ?? DEFAULT_DWELL_MAX);
    const shouldScroll = opts.scroll !== false;

    const run: RobotRun = {
      profileId,
      urls: cleanUrls,
      visitedUrls: [],
      currentUrl: null,
      startedAt: Date.now(),
      running: true,
      stopRequested: false
    };
    this.runs.set(profileId, run);

    let client: Awaited<ReturnType<typeof CDP>> | null = null;
    try {
      client = await CDP({ port });
      await client.Page.enable();
      await client.Runtime.enable();

      for (const url of cleanUrls) {
        if (run.stopRequested) break;

        run.currentUrl = url;

        try {
          await client.Page.navigate({ url });
        } catch (error) {
          console.warn(`[IRIS] Cookie Robot navigate failed for ${url}:`, (error as Error).message);
          continue;
        }

        // Wait for document.readyState === "complete" (or timeout).
        const loadDeadline = Date.now() + NAVIGATION_TIMEOUT_MS;
        while (!run.stopRequested && Date.now() < loadDeadline) {
          try {
            const result = await client.Runtime.evaluate({
              expression: "document.readyState",
              returnByValue: true
            });
            if (result.result?.value === "complete") break;
          } catch {
            // The page may still be swapping execution contexts; keep polling.
          }
          await delay(300);
        }

        if (run.stopRequested) break;

        const dwellMs = randomBetween(dwellMinMs, dwellMaxMs);
        if (shouldScroll) {
          await this.scrollDuringDwell(client, dwellMs, run);
        } else {
          await interruptibleDelay(dwellMs, run);
        }

        if (run.stopRequested) break;

        run.visitedUrls.push(url);
      }

      run.currentUrl = null;
      return { started: true, total: cleanUrls.length, visited: run.visitedUrls.length };
    } finally {
      if (client) {
        try {
          await client.close();
        } catch {
          // Ignore close errors; the browser may already be gone.
        }
      }
      run.running = false;
      run.currentUrl = null;
      run.stopRequested = false;
    }
  }

  stop(profileId: string): boolean {
    const run = this.runs.get(profileId);
    if (!run || !run.running) return false;
    run.stopRequested = true;
    return true;
  }

  private async scrollDuringDwell(
    client: Awaited<ReturnType<typeof CDP>>,
    dwellMs: number,
    run: RobotRun
  ): Promise<void> {
    const end = Date.now() + dwellMs;
    // A couple of gentle, randomized scrolls spread across the dwell.
    const scrollSteps = 2;
    const stepGap = Math.max(400, Math.floor(dwellMs / (scrollSteps + 1)));

    for (let step = 0; step < scrollSteps; step++) {
      if (run.stopRequested) return;
      await interruptibleDelay(stepGap, run);
      if (run.stopRequested) return;
      const amount = randomBetween(200, 900);
      try {
        await client.Runtime.evaluate({
          expression: `window.scrollBy({ top: ${amount}, behavior: "smooth" });`
        });
      } catch {
        // Scrolling is best-effort.
      }
    }

    if (Date.now() < end && !run.stopRequested) {
      await interruptibleDelay(end - Date.now(), run);
    }
  }
}
