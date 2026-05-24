import type { EncodeJobConfig, JobDone, JobError, JobEventName, JobLog, JobProgress, VideoInfo } from "./types.js";

export interface VideoClipApi {
  selectInputFolder: () => Promise<string | null>;
  selectOutputFile: () => Promise<string | null>;
  scanVideos: (folder: string) => Promise<VideoInfo[]>;
  startJob: (config: EncodeJobConfig) => Promise<void>;
  cancelJob: () => Promise<void>;
  onJobEvent: (
    eventName: JobEventName,
    callback: (payload: JobProgress | JobLog | JobError | JobDone) => void
  ) => () => void;
}
