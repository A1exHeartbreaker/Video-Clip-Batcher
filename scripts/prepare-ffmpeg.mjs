import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const rootDir = dirname(dirname(fileURLToPath(import.meta.url)));
const binDir = join(rootDir, "bin");

async function findExecutable(name) {
  const command = process.platform === "win32" ? "where" : "which";
  const executable = process.platform === "win32" ? `${name}.exe` : name;
  const { stdout } = await execFileAsync(command, [executable]);
  const firstPath = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);

  if (!firstPath) {
    throw new Error(`Cannot find ${executable} in PATH.`);
  }

  return firstPath;
}

async function main() {
  await mkdir(binDir, { recursive: true });

  for (const tool of ["ffmpeg", "ffprobe"]) {
    const source = await findExecutable(tool);
    const target = join(binDir, process.platform === "win32" ? `${tool}.exe` : tool);
    await copyFile(source, target);
    console.log(`Copied ${source} -> ${target}`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
