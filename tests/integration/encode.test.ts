import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { EncodeJobConfig } from "../../src/shared/types.js";
import { EncodeJob, resolveToolPath, scanVideos } from "../../src/main/ffmpeg.js";

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
}

interface ProbeResult {
  streams?: ProbeStream[];
  format?: {
    duration?: string;
  };
}

describe("encode pipeline", () => {
  it("transcodes mixed videos to 1080p, fills silent audio, and concatenates output", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "video-clip-integration-"));

    try {
      await run(resolveToolPath("ffmpeg"), [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=1280x720:rate=30:duration=1",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=800:duration=1",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        path.join(tempDir, "clip-2.mp4")
      ]);

      await run(resolveToolPath("ffmpeg"), [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=720x1280:rate=30:duration=1",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        path.join(tempDir, "clip-10.mp4")
      ]);

      await run(resolveToolPath("ffmpeg"), [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=640x360:rate=30:duration=1",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=500:duration=1",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        path.join(tempDir, "clip-1.mkv")
      ]);

      const files = await scanVideos(tempDir);
      expect(files.map((file) => file.name)).toEqual(["clip-1.mkv", "clip-2.mp4", "clip-10.mp4"]);
      expect(files.some((file) => !file.hasAudio)).toBe(true);

      const outputPath = path.join(tempDir, "final.mp4");
      const config: EncodeJobConfig = {
        inputFolder: tempDir,
        outputPath,
        videoBitrateKbps: 1200,
        fps: 30,
        files
      };

      const job = new EncodeJob(config, {
        progress: () => undefined,
        log: () => undefined,
        error: () => undefined,
        done: () => undefined
      });

      await job.start();

      const probe = JSON.parse(
        (
          await run(resolveToolPath("ffprobe"), [
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            outputPath
          ])
        ).stdout
      ) as ProbeResult;

      const video = probe.streams?.find((stream) => stream.codec_type === "video");
      const audio = probe.streams?.find((stream) => stream.codec_type === "audio");
      const duration = Number(probe.format?.duration ?? 0);

      expect(video?.codec_name).toBe("h264");
      expect(video?.width).toBe(1920);
      expect(video?.height).toBe(1080);
      expect(video?.avg_frame_rate).toBe("30/1");
      expect(audio?.codec_name).toBe("aac");
      expect(duration).toBeGreaterThan(2.5);
      expect(duration).toBeLessThan(3.8);
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
  });
});

function run(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
        return;
      }

      reject(new Error(stderr));
    });
  });
}
