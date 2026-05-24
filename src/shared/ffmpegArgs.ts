import type { EncodeJobConfig, VideoInfo } from "./types.js";

const VIDEO_FILTER = "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,setsar=1,format=yuv420p";

export function buildTranscodeArgs(input: VideoInfo, outputPath: string, config: EncodeJobConfig): string[] {
  const args = ["-y", "-hide_banner", "-i", input.path];

  if (!input.hasAudio) {
    args.push("-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
  }

  args.push(
    "-map",
    "0:v:0",
    "-map",
    input.hasAudio ? "0:a:0" : "1:a:0",
    "-vf",
    VIDEO_FILTER,
    "-r",
    String(config.fps),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-b:v",
    `${config.videoBitrateKbps}k`,
    "-maxrate",
    `${config.videoBitrateKbps}k`,
    "-bufsize",
    `${config.videoBitrateKbps * 2}k`,
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "48000",
    "-ac",
    "2",
    "-shortest",
    "-movflags",
    "+faststart",
    outputPath
  );

  return args;
}

export function buildConcatArgs(listFilePath: string, outputPath: string): string[] {
  return ["-y", "-hide_banner", "-f", "concat", "-safe", "0", "-i", listFilePath, "-c", "copy", "-movflags", "+faststart", outputPath];
}
