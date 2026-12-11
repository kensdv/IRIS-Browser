import { EventEmitter } from "events";
import { ProcessManager, RunningInstance, InstanceStatusEvent } from "./ProcessManager";
import { BinarySelector } from "./BinarySelector";

export class BrowserService extends EventEmitter {
  private processManager: ProcessManager;
  private binarySelector: BinarySelector;

  constructor() {
    super();
    this.processManager = new ProcessManager();
    this.binarySelector = new BinarySelector();

    // Forward process manager events
    this.processManager.on("status", (event: InstanceStatusEvent) => {
      this.emit("status", event);
    });
  }

  launch(profileId: string, startUrl?: string): RunningInstance {
    const binaryPath = this.binarySelector.resolve();
    return this.processManager.launch(profileId, binaryPath, startUrl);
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
}
