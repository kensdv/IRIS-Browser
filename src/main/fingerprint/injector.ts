import CDP from "chrome-remote-interface";
import type { Fingerprint } from "@shared/fingerprint";

export class FingerprintInjector {
  async inject(host: string, port: number, script: string): Promise<void> {
    try {
      const client = await CDP({ host, port });
      
      await client.Page.enable();
      
      await client.Page.addScriptToEvaluateOnNewDocument({
        source: script
      });
      
      await client.close();
      console.log(`[IRIS] Fingerprint injected on ${host}:${port}`);
    } catch (error) {
      console.error(`[IRIS] Failed to inject fingerprint:`, error);
      throw error;
    }
  }
}
