import type { VideoClipApi } from "../shared/api.js";

declare global {
  interface Window {
    videoClip?: VideoClipApi;
  }
}

export {};
