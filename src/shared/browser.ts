export interface RunningInstance {
  profileId: string;
  pid: number;
  port: number;
  startedAt: number;
  status: "starting" | "running" | "stopped" | "crashed";
}

export interface InstanceStatusEvent {
  profileId: string;
  status: RunningInstance["status"];
  port?: number;
  pid?: number;
}
