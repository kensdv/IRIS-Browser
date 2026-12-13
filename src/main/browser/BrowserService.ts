import { EventEmitter } from "events";
import { ProcessManager, RunningInstance, InstanceStatusEvent } from "./ProcessManager";
import { BinarySelector } from "./BinarySelector";
import { getBrandedBrowserBinary, getProfileIconPath } from "./ProfileBranding";
import { FingerprintGenerator } from "../fingerprint";
import { profilesRepository } from "../db/repositories";
import type { Fingerprint, FingerprintMode } from "@shared/fingerprint";
import type { Proxy } from "@shared/proxy";

export class BrowserService extends EventEmitter {
  private processManager: ProcessManager;
  private binarySelector: BinarySelector;
  private fingerprintGenerator: FingerprintGenerator;

  constructor() {
    super();
    this.processManager = new ProcessManager();
    this.binarySelector = new BinarySelector();
    this.fingerprintGenerator = new FingerprintGenerator();

    // Forward process manager events
    this.processManager.on("status", (event: InstanceStatusEvent) => {
      this.emit("status", event);
    });
  }

  async launch(
    profileId: string,
    fingerprintMode: FingerprintMode = "preset",
    fingerprintPresetId?: string,
    manualFingerprint?: Fingerprint,
    startUrl?: string,
    proxy?: Proxy
  ): Promise<RunningInstance> {
    let binaryPath = this.binarySelector.resolve();
    const profile = profilesRepository.getById(profileId);

    // Give the launched window IRIS branding with a per-profile tag instead of
    // the stock Chrome icon. Falls back to the original binary on any error.
    let iconPath: string | undefined;
    try {
      if (profile) {
        binaryPath = await getBrandedBrowserBinary(binaryPath, {
          id: profile.id,
          name: profile.name,
          icon: profile.icon
        });
        iconPath = await getProfileIconPath({
          id: profile.id,
          name: profile.name,
          icon: profile.icon
        });
      }
    } catch (error) {
      console.warn("[IRIS] Could not brand the profile browser:", (error as Error).message);
    }

    // Generate fingerprint
    const fingerprint = this.fingerprintGenerator.generate(
      fingerprintMode,
      fingerprintPresetId,
      manualFingerprint
    );
    
    // Generate injection script
    const injectionScript = this.fingerprintGenerator.generateInjectionScript(fingerprint);

    return await this.processManager.launch(
      profileId,
      binaryPath,
      startUrl,
      injectionScript,
      proxy,
      iconPath,
      fingerprint
    );
  }

  stop(profileId: string): boolean {
    return this.processManager.stop(profileId);
  }

  getInstance(profileId: string): RunningInstance | undefined {
    return this.processManager.getInstance(profileId);
  }

  getAllInstances(): RunningInstance[] {
    return this.processManager.getAllInstances();
  }

  stopAll(): void {
    this.processManager.stopAll();
  }

  cleanupProfileData(profileId: string): void {
    this.processManager.cleanupProfileData(profileId);
  }

  getBinaryInfo(): { name: string; path: string } {
    return {
      name: this.binarySelector.getName(),
      path: this.binarySelector.resolve()
    };
  }

  getFingerprintPresets() {
    return this.fingerprintGenerator.getPresets();
  }
}
