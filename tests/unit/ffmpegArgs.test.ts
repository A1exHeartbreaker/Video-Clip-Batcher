import { describe, expect, it } from "vitest";
import type { EncodeJobConfig, VideoInfo } from "../../src/shared/types.js";
import { buildConcatArgs, buildTranscodeArgs } from "../../src/shared/ffmpegArgs.js";

const input: VideoInfo = {
  path: "C:/input/clip.mp4",
  name: "clip.mp4",
  sizeBytes: 1000,
  durationSeconds: 10,
  width: 720,
  height: 1280,
  hasAudio: true
};

const config: EncodeJobConfig = {
  inputFolder: "C:/input",
  outputPath: "C:/output/final.mp4",
  videoBitrateKbps: 4500,
  fps: 30,
  files: [input]
};

describe("ffmpeg argument builders", () => {
  it("builds 1080p transcode args with black padding, h264 and aac", () => {
    const args = buildTranscodeArgs(input, "C:/tmp/segment.mp4", config);
    expect(args).toContain("scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p");
    expect(args).toContain("libx264");
    expect(args).toContain("aac");
    expect(args).toContain("4500k");
    expect(args).toContain("30");
  });

  it("adds a generated silent audio input when source has no audio", () => {
    const args = buildTranscodeArgs({ ...input, hasAudio: false }, "C:/tmp/segment.mp4", config);
    expect(args).toContain("anullsrc=channel_layout=stereo:sample_rate=48000");
    expect(args).toContain("1:a:0");
  });

  it("builds concat copy args", () => {
    expect(buildConcatArgs("C:/tmp/list.txt", "C:/output/final.mp4")).toEqual([
      "-y",
      "-hide_banner",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      "C:/tmp/list.txt",
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      "C:/output/final.mp4"
    ]);
  });
});
