import { describe, expect, it } from "vitest";
import type { VideoInfo } from "../../src/shared/types.js";
import { estimateOutputSize, formatBytes, formatDuration, isVideoFile, sortVideosByName } from "../../src/shared/video.js";

function video(name: string, durationSeconds = 1, sizeBytes = 1000): VideoInfo {
  return {
    path: `C:/input/${name}`,
    name,
    sizeBytes,
    durationSeconds,
    width: 1280,
    height: 720,
    hasAudio: true
  };
}

describe("video helpers", () => {
  it("filters supported video extensions case-insensitively", () => {
    expect(isVideoFile("A.MP4")).toBe(true);
    expect(isVideoFile("clip.mov")).toBe(true);
    expect(isVideoFile("clip.webm")).toBe(true);
    expect(isVideoFile("poster.png")).toBe(false);
    expect(isVideoFile("notes.mp4.txt")).toBe(false);
  });

  it("sorts videos by natural file name order", () => {
    const sorted = sortVideosByName([video("clip-10.mp4"), video("clip-2.mp4"), video("clip-1.mp4")]);
    expect(sorted.map((file) => file.name)).toEqual(["clip-1.mp4", "clip-2.mp4", "clip-10.mp4"]);
  });

  it("estimates output size from total duration and bitrate", () => {
    const estimate = estimateOutputSize([video("a.mp4", 10, 200), video("b.mp4", 5, 300)], 5000);
    expect(estimate.totalDurationSeconds).toBe(15);
    expect(estimate.sourceBytes).toBe(500);
    expect(estimate.estimatedBytes).toBe(Math.ceil(((5128 * 1000 * 15) / 8) * 1.02));
  });

  it("formats bytes and durations for display", () => {
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatDuration(65)).toBe("1:05");
    expect(formatDuration(3661)).toBe("1:01:01");
  });
});
