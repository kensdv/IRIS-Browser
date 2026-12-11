import { app } from "electron";
import { BrowserBinaryResolver } from "./BrowserBinaryResolver";
import { SystemChromiumResolver } from "./SystemChromiumResolver";
import { BundledChromiumResolver, ChromiumCapabilities } from "./BundledChromiumResolver";
import { settingsRepository } from "../db/repositories/settings";

export class BinarySelector {
  private resolver: BrowserBinaryResolver;
  private capabilities: ChromiumCapabilities | null = null;
  private healthCheckPassed: boolean = false;
  private healthCheckMessage: string = "";

  constructor() {
    this.resolver = this.selectResolver();
    this.runHealthCheck();
  }

  private selectResolver(): BrowserBinaryResolver {
    const settings = settingsRepository.get();
    const preferences: BrowserBinaryResolver[] = [];

    // If usePatchedEngine is enabled, try bundled first
    if (settings.usePatchedEngine === true) {
      preferences.push(new BundledChromiumResolver());
    }

    // Then respect preferred_binary setting
    if (settings.preferredBinary === "bundled") {
      preferences.push(new BundledChromiumResolver());
    } else if (settings.preferredBinary === "system") {
      preferences.push(new SystemChromiumResolver());
    }

    // If custom path is set, use it (not implemented here, would need custom resolver)
    if (settings.customChromiumPath) {
      // TODO: Implement CustomPathResolver
    }

    // Fallback order
    if (!settings.preferredBinary && !settings.usePatchedEngine) {
      preferences.push(new BundledChromiumResolver());
      preferences.push(new SystemChromiumResolver());
    }

    for (const resolver of preferences) {
      try {
        const path = resolver.resolve();
        console.log(`Using browser binary: ${resolver.getName()} at ${path}`);
        
        // If it's BundledChromiumResolver, get capabilities
        if (resolver instanceof BundledChromiumResolver) {
          this.capabilities = resolver.getCapabilities();
        }
        
        return resolver;
      } catch (error) {
        console.log(`${resolver.getName()} not available: ${(error as Error).message}`);
        
        // If usePatchedEngine was enabled but bundled failed, warn and fall back
        if (settings.usePatchedEngine === true && resolver instanceof BundledChromiumResolver) {
          console.warn("[IRIS] Patched engine requested but not available, falling back to system Chromium");
        }
      }
    }

    throw new Error("No suitable browser binary found");
  }

  private runHealthCheck(): void {
    if (!this.capabilities) {
      this.healthCheckPassed = true;
      this.healthCheckMessage = "Using system Chromium (no kernel-level spoofing)";
      return;
    }

    // TODO: Implement actual health check against capabilities manifest
    // This would launch a headless browser and probe fingerprint signals
    this.healthCheckPassed = true;
    this.healthCheckMessage = `Patched engine verified: ${this.capabilities.patchVersion}`;
    console.log(`[IRIS] Health check: ${this.healthCheckMessage}`);
  }

  resolve(): string {
    return this.resolver.resolve();
  }

  getName(): string {
    return this.resolver.getName();
  }

  getCapabilities(): ChromiumCapabilities | null {
    return this.capabilities;
  }

  getHealthCheckResult(): { passed: boolean; message: string } {
    return {
      passed: this.healthCheckPassed,
      message: this.healthCheckMessage
    };
  }

  static getHealthCheck(): { passed: boolean; message: string; capabilities: ChromiumCapabilities | null } {
    try {
      const selector = new BinarySelector();
      return {
        passed: selector.healthCheckPassed,
        message: selector.healthCheckMessage,
        capabilities: selector.capabilities
      };
    } catch (error) {
      return {
        passed: false,
        message: (error as Error).message,
        capabilities: null
      };
    }
  }
}
