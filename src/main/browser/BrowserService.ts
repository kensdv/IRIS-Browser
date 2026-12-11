import { EventEmitter } from "events";
import { ProcessManager, RunningInstance, InstanceStatusEvent } from "./ProcessManager";
import { BinarySelector } from "./BinarySelector";
import { FingerprintGenerator } from "../fingerprint";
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

  launch(
    profileId: string,
    fingerprintMode: FingerprintMode = "preset",
    fingerprintPresetId?: string,
    manualFingerprint?: Fingerprint,
    startUrl?: string,
    proxy?: Proxy
  ): RunningInstance {
    const binaryPath = this.binarySelector.resolve();
    
    // Generate fingerprint
    const fingerprint = this.fingerprintGenerator.generate(
      fingerprintMode,
      fingerprintPresetId,
      manualFingerprint
    );
    
    // Generate injection script
    const injectionScript = this.fingerprintGenerator.generateInjectionScript(fingerprint);

    return this.processManager.launch(profileId, binaryPath, startUrl, injectionScript, proxy);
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
