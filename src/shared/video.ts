import type { Estimate, VideoInfo } from "./types.js";

export const VIDEO_EXTENSIONS = [".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".wmv", ".flv"] as const;

export const AUDIO_BITRATE_KBPS = 128;
export const CONTAINER_OVERHEAD_RATIO = 1.02;

export function isVideoFile(fileName: string): boolean {
  const lowerName = fileName.toLowerCase();
  return VIDEO_EXTENSIONS.some((extension) => lowerName.endsWith(extension));
}

export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, "zh-CN", {
    numeric: true,
    sensitivity: "base"
  });
}

export function sortVideosByName(files: VideoInfo[]): VideoInfo[] {
  return [...files].sort((left, right) => naturalCompare(left.name, right.name));
}

export function estimateOutputSize(files: VideoInfo[], videoBitrateKbps: number): Estimate {
  const totalDurationSeconds = files.reduce((total, file) => total + file.durationSeconds, 0);
  const sourceBytes = files.reduce((total, file) => total + file.sizeBytes, 0);
  const totalBitrateKbps = Math.max(1, videoBitrateKbps + AUDIO_BITRATE_KBPS);
  const estimatedBytes = Math.ceil(((totalBitrateKbps * 1000 * totalDurationSeconds) / 8) * CONTAINER_OVERHEAD_RATIO);

  return {
    totalDurationSeconds,
    estimatedBytes,
    sourceBytes
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }

  const units = ["B", "KB", "MB", "GB", "TB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;

  return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

export function formatDuration(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
