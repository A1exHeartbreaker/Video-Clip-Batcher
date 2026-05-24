import { app, BrowserWindow, dialog, ipcMain, type OpenDialogOptions, type SaveDialogOptions } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { EncodeJobConfig } from "../shared/types.js";
import { EncodeJob, scanVideos } from "./ffmpeg.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow: BrowserWindow | null = null;
let activeJob: EncodeJob | null = null;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 980,
    minHeight: 700,
    title: "视频批量拼接工具",
    backgroundColor: "#f6f7f9",
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  if (!app.isPackaged) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL ?? "http://127.0.0.1:5173");
    mainWindow.webContents.openDevTools({ mode: "detach" });
    return;
  }

  mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
}

function sendToRenderer<T>(channel: string, payload: T): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.webContents.send(channel, payload);
}

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

ipcMain.handle("select-input-folder", async () => {
  const options: OpenDialogOptions = {
    title: "选择视频文件夹",
    properties: ["openDirectory"]
  };
  const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);

  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("select-output-file", async () => {
  const options: SaveDialogOptions = {
    title: "选择输出视频",
    defaultPath: "output.mp4",
    filters: [{ name: "MP4 视频", extensions: ["mp4"] }]
  };
  const result = mainWindow ? await dialog.showSaveDialog(mainWindow, options) : await dialog.showSaveDialog(options);

  return result.canceled ? null : result.filePath;
});

ipcMain.handle("scan-videos", async (_event, folder: string) => scanVideos(folder));

ipcMain.handle("start-job", async (_event, config: EncodeJobConfig) => {
  if (activeJob) {
    throw new Error("已有任务正在运行。");
  }

  const job = new EncodeJob(config, {
    progress: (payload) => sendToRenderer("job:progress", payload),
    log: (payload) => sendToRenderer("job:log", payload),
    error: (payload) => sendToRenderer("job:error", payload),
    done: (payload) => sendToRenderer("job:done", payload)
  });

  activeJob = job;

  try {
    await job.start();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    sendToRenderer("job:error", { message });
    throw error;
  } finally {
    activeJob = null;
  }
});

ipcMain.handle("cancel-job", async () => {
  activeJob?.cancel();
});
