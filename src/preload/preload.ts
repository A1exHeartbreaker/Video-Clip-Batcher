import { contextBridge, ipcRenderer } from "electron";
import type { VideoClipApi } from "../shared/api.js";
import type { EncodeJobConfig, JobDone, JobError, JobEventName, JobLog, JobProgress, VideoInfo } from "../shared/types.js";

const validJobEvents = new Set<JobEventName>(["job:progress", "job:log", "job:error", "job:done"]);

const api: VideoClipApi = {
  selectInputFolder: (): Promise<string | null> => ipcRenderer.invoke("select-input-folder"),
  selectOutputFile: (): Promise<string | null> => ipcRenderer.invoke("select-output-file"),
  scanVideos: (folder: string): Promise<VideoInfo[]> => ipcRenderer.invoke("scan-videos", folder),
  startJob: (config: EncodeJobConfig): Promise<void> => ipcRenderer.invoke("start-job", config),
  cancelJob: (): Promise<void> => ipcRenderer.invoke("cancel-job"),
  onJobEvent: (
    eventName: JobEventName,
    callback: (payload: JobProgress | JobLog | JobError | JobDone) => void
  ): (() => void) => {
    if (!validJobEvents.has(eventName)) {
      throw new Error(`Unsupported job event: ${eventName}`);
    }

    const listener = (_event: Electron.IpcRendererEvent, payload: JobProgress | JobLog | JobError | JobDone) => callback(payload);
    ipcRenderer.on(eventName, listener);
    return () => ipcRenderer.removeListener(eventName, listener);
  }
};

contextBridge.exposeInMainWorld("videoClip", api);
