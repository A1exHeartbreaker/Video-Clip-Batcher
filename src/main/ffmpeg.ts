import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { EncodeJobConfig, JobDone, JobError, JobLog, JobProgress, VideoInfo } from "../shared/types.js";
import { buildConcatArgs, buildTranscodeArgs } from "../shared/ffmpegArgs.js";
import { isVideoFile, sortVideosByName } from "../shared/video.js";

interface FfprobeStream {
  codec_type?: string;
  width?: number;
  height?: number;
  duration?: string;
}

interface FfprobeOutput {
  streams?: FfprobeStream[];
  format?: {
    duration?: string;
  };
}

interface ProcessResult {
  stdout: string;
  stderr: string;
}

type SendEvent = {
  progress: (payload: JobProgress) => void;
  log: (payload: JobLog) => void;
  error: (payload: JobError) => void;
  done: (payload: JobDone) => void;
};

export function resolveToolPath(toolName: "ffmpeg" | "ffprobe"): string {
  const executableName = process.platform === "win32" ? `${toolName}.exe` : toolName;
  const resourcesPath = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  const candidates = [
    resourcesPath ? path.join(resourcesPath, "bin", executableName) : "",
    path.join(process.cwd(), "bin", executableName)
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return executableName;
}

export async function scanVideos(folder: string): Promise<VideoInfo[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const videoPaths = entries
    .filter((entry) => entry.isFile() && isVideoFile(entry.name))
    .map((entry) => path.join(folder, entry.name));

  const videos = await Promise.all(videoPaths.map((videoPath) => probeVideo(videoPath)));
  return sortVideosByName(videos);
}

export async function probeVideo(filePath: string): Promise<VideoInfo> {
  const fileStat = await stat(filePath);
  const result = await runProcess(resolveToolPath("ffprobe"), [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    filePath
  ]);

  const data = JSON.parse(result.stdout) as FfprobeOutput;
  const streams = data.streams ?? [];
  const videoStream = streams.find((stream) => stream.codec_type === "video");
  const audioStream = streams.find((stream) => stream.codec_type === "audio");

  if (!videoStream) {
    throw new Error(`未找到视频轨道：${path.basename(filePath)}`);
  }

  const duration = Number(data.format?.duration ?? videoStream.duration ?? 0);

  return {
    path: filePath,
    name: path.basename(filePath),
    sizeBytes: fileStat.size,
    durationSeconds: Number.isFinite(duration) ? duration : 0,
    width: videoStream.width ?? 0,
    height: videoStream.height ?? 0,
    hasAudio: Boolean(audioStream)
  };
}

export class EncodeJob {
  private cancelled = false;
  private currentProcess: ChildProcessWithoutNullStreams | null = null;
  private tempDir = "";

  constructor(
    private readonly config: EncodeJobConfig,
    private readonly events: SendEvent
  ) {}

  cancel(): void {
    this.cancelled = true;
    if (this.currentProcess?.pid) {
      terminateProcessTree(this.currentProcess.pid);
    }
  }

  async start(): Promise<void> {
    validateConfig(this.config);

    this.tempDir = await mkdtemp(path.join(os.tmpdir(), "video-clip-batcher-"));

    try {
      const segmentPaths: string[] = [];
      const totalFiles = this.config.files.length;

      this.events.log({ message: `开始处理 ${totalFiles} 个视频。` });

      for (let index = 0; index < totalFiles; index += 1) {
        this.throwIfCancelled();

        const input = this.config.files[index];
        const segmentPath = path.join(this.tempDir, `segment-${String(index + 1).padStart(4, "0")}.mp4`);
        segmentPaths.push(segmentPath);

        this.events.log({ message: `转码：${input.name}` });
        await this.runFfmpeg(buildTranscodeArgs(input, segmentPath, this.config), input.durationSeconds, (clipPercent) => {
          const overall = ((index + clipPercent / 100) / totalFiles) * 95;
          this.events.progress({
            phase: "transcoding",
            currentFileName: input.name,
            currentIndex: index + 1,
            totalFiles,
            percent: clampPercent(overall)
          });
        });
      }

      this.throwIfCancelled();
      this.events.log({ message: "开始拼接视频。" });
      this.events.progress({
        phase: "concat",
        currentIndex: totalFiles,
        totalFiles,
        percent: 96
      });

      const listFilePath = path.join(this.tempDir, "concat-list.txt");
      await writeFile(listFilePath, segmentPaths.map((segmentPath) => `file '${escapeConcatPath(segmentPath)}'`).join("\n"), "utf8");
      await this.runFfmpeg(buildConcatArgs(listFilePath, this.config.outputPath));

      this.events.progress({
        phase: "done",
        currentIndex: totalFiles,
        totalFiles,
        percent: 100
      });
      this.events.log({ message: "处理完成。" });
      this.events.done({ outputPath: this.config.outputPath });
    } finally {
      this.currentProcess = null;
      if (this.tempDir) {
        await rm(this.tempDir, { recursive: true, force: true });
      }
    }
  }

  private throwIfCancelled(): void {
    if (this.cancelled) {
      throw new Error("任务已取消。");
    }
  }

  private runFfmpeg(args: string[], durationSeconds = 0, onProgress?: (percent: number) => void): Promise<void> {
    this.throwIfCancelled();

    const ffmpegArgs = onProgress ? ["-progress", "pipe:1", "-nostats", ...args] : args;

    return new Promise((resolve, reject) => {
      const child = spawn(resolveToolPath("ffmpeg"), ffmpegArgs, { windowsHide: true });
      this.currentProcess = child;

      let stderr = "";
      let stdoutBuffer = "";

      child.stdout.setEncoding("utf8");
      child.stderr.setEncoding("utf8");

      child.stdout.on("data", (chunk: string) => {
        stdoutBuffer += chunk;
        const lines = stdoutBuffer.split(/\r?\n/);
        stdoutBuffer = lines.pop() ?? "";

        for (const line of lines) {
          const progressPercent = parseProgressLine(line, durationSeconds);
          if (progressPercent !== null) {
            onProgress?.(progressPercent);
          }
        }
      });

      child.stderr.on("data", (chunk: string) => {
        stderr += chunk;
      });

      child.on("error", (error) => {
        reject(error);
      });

      child.on("close", (code) => {
        this.currentProcess = null;

        if (this.cancelled) {
          reject(new Error("任务已取消。"));
          return;
        }

        if (code === 0) {
          onProgress?.(100);
          resolve();
          return;
        }

        reject(new Error(trimFfmpegError(stderr) || `FFmpeg 退出码：${code}`));
      });
    });
  }
}

function validateConfig(config: EncodeJobConfig): void {
  if (!config.inputFolder) {
    throw new Error("请选择输入文件夹。");
  }

  if (!config.outputPath.toLowerCase().endsWith(".mp4")) {
    throw new Error("输出文件必须是 .mp4。");
  }

  if (!config.files.length) {
    throw new Error("没有可处理的视频文件。");
  }

  if (![30, 60].includes(config.fps)) {
    throw new Error("输出帧率必须是 30 或 60。");
  }

  if (!Number.isFinite(config.videoBitrateKbps) || config.videoBitrateKbps < 300) {
    throw new Error("视频码率至少需要 300 kbps。");
  }
}

function runProcess(command: string, args: string[]): Promise<ProcessResult> {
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

      reject(new Error(trimFfmpegError(stderr) || `${command} 退出码：${code}`));
    });
  });
}

function parseProgressLine(line: string, durationSeconds: number): number | null {
  if (durationSeconds <= 0 || !line.includes("=")) {
    return null;
  }

  const [key, rawValue] = line.split("=", 2);
  if (!rawValue) {
    return null;
  }

  if (key === "out_time_us" || key === "out_time_ms") {
    const microseconds = Number(rawValue);
    return Number.isFinite(microseconds) ? clampPercent((microseconds / 1_000_000 / durationSeconds) * 100) : null;
  }

  if (key === "out_time") {
    const seconds = parseTimeToSeconds(rawValue);
    return seconds === null ? null : clampPercent((seconds / durationSeconds) * 100);
  }

  return null;
}

function parseTimeToSeconds(value: string): number | null {
  const match = /^(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(value);
  if (!match) {
    return null;
  }

  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function trimFfmpegError(stderr: string): string {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.slice(-8).join("\n");
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function escapeConcatPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").replace(/'/g, "'\\''");
}

function terminateProcessTree(pid: number): void {
  if (process.platform === "win32") {
    spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
    return;
  }

  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // Process already exited.
  }
}
