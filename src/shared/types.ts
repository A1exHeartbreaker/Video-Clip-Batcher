export type OutputFps = 30 | 60;

export type JobState = "idle" | "scanning" | "ready" | "running" | "done" | "error" | "cancelled";

export interface VideoInfo {
  path: string;
  name: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export interface EncodeJobConfig {
  inputFolder: string;
  outputPath: string;
  videoBitrateKbps: number;
  fps: OutputFps;
  files: VideoInfo[];
}

export interface Estimate {
  totalDurationSeconds: number;
  estimatedBytes: number;
  sourceBytes: number;
}

export interface JobProgress {
  phase: "transcoding" | "concat" | "done";
  currentFileName?: string;
  currentIndex: number;
  totalFiles: number;
  percent: number;
}

export interface JobLog {
  message: string;
}

export interface JobError {
  message: string;
}

export interface JobDone {
  outputPath: string;
}

export type JobEventName = "job:progress" | "job:log" | "job:error" | "job:done";
