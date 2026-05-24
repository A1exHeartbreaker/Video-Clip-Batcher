import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { CheckCircle2, FileVideo2, FolderOpen, Gauge, Play, RefreshCw, Save, Square, TriangleAlert } from "lucide-react";
import type { EncodeJobConfig, JobDone, JobError, JobLog, JobProgress, JobState, OutputFps, VideoInfo } from "../shared/types";
import { estimateOutputSize, formatBytes, formatDuration } from "../shared/video";
import type { VideoClipApi } from "../shared/api";
import "./styles.css";

const DEFAULT_BITRATE_KBPS = 5000;
const videoClip = getVideoClipApi();

function App(): React.ReactElement {
  const [inputFolder, setInputFolder] = useState("");
  const [outputPath, setOutputPath] = useState("");
  const [files, setFiles] = useState<VideoInfo[]>([]);
  const [bitrate, setBitrate] = useState(DEFAULT_BITRATE_KBPS);
  const [fps, setFps] = useState<OutputFps>(30);
  const [state, setState] = useState<JobState>("idle");
  const [progress, setProgress] = useState<JobProgress | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [error, setError] = useState("");

  const estimate = useMemo(() => estimateOutputSize(files, bitrate), [files, bitrate]);
  const canStart = files.length > 0 && Boolean(inputFolder) && Boolean(outputPath) && state !== "running" && state !== "scanning";

  useEffect(() => {
    const cleanups = [
      videoClip.onJobEvent("job:progress", (payload) => {
        const nextProgress = payload as JobProgress;
        setProgress(nextProgress);
        setState(nextProgress.phase === "done" ? "done" : "running");
      }),
      videoClip.onJobEvent("job:log", (payload) => {
        const nextLog = payload as JobLog;
        setLogs((current) => [nextLog.message, ...current].slice(0, 80));
      }),
      videoClip.onJobEvent("job:error", (payload) => {
        const nextError = payload as JobError;
        setError(nextError.message);
        setState(nextError.message.includes("取消") ? "cancelled" : "error");
      }),
      videoClip.onJobEvent("job:done", (payload) => {
        const done = payload as JobDone;
        setLogs((current) => [`输出完成：${done.outputPath}`, ...current].slice(0, 80));
        setState("done");
      })
    ];

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  }, []);

  async function chooseInputFolder(): Promise<void> {
    const folder = await videoClip.selectInputFolder();
    if (!folder) {
      return;
    }

    setInputFolder(folder);
    setFiles([]);
    setError("");
    setProgress(null);
    setState("scanning");

    try {
      const scannedFiles = await videoClip.scanVideos(folder);
      setFiles(scannedFiles);
      setState(scannedFiles.length > 0 ? "ready" : "idle");
      setLogs((current) => [`扫描完成：${scannedFiles.length} 个视频`, ...current].slice(0, 80));
    } catch (scanError) {
      setState("error");
      setError(scanError instanceof Error ? scanError.message : String(scanError));
    }
  }

  async function refreshScan(): Promise<void> {
    if (!inputFolder) {
      return;
    }

    setError("");
    setProgress(null);
    setState("scanning");

    try {
      const scannedFiles = await videoClip.scanVideos(inputFolder);
      setFiles(scannedFiles);
      setState(scannedFiles.length > 0 ? "ready" : "idle");
      setLogs((current) => [`重新扫描完成：${scannedFiles.length} 个视频`, ...current].slice(0, 80));
    } catch (scanError) {
      setState("error");
      setError(scanError instanceof Error ? scanError.message : String(scanError));
    }
  }

  async function chooseOutputFile(): Promise<void> {
    const filePath = await videoClip.selectOutputFile();
    if (filePath) {
      setOutputPath(filePath);
    }
  }

  async function startJob(): Promise<void> {
    if (!canStart) {
      return;
    }

    const config: EncodeJobConfig = {
      inputFolder,
      outputPath,
      videoBitrateKbps: bitrate,
      fps,
      files
    };

    setError("");
    setProgress({
      phase: "transcoding",
      currentIndex: 0,
      totalFiles: files.length,
      percent: 0
    });
    setState("running");
    setLogs((current) => ["任务开始", ...current].slice(0, 80));

    try {
      await videoClip.startJob(config);
    } catch (jobError) {
      setState(jobError instanceof Error && jobError.message.includes("取消") ? "cancelled" : "error");
      setError(jobError instanceof Error ? jobError.message : String(jobError));
    }
  }

  async function cancelJob(): Promise<void> {
    await videoClip.cancelJob();
    setState("cancelled");
    setLogs((current) => ["已请求取消任务", ...current].slice(0, 80));
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <h1>视频批量拼接工具</h1>
          <p>1080p 标准化、按文件名拼接、按码率估算输出大小</p>
        </div>
        <StatusBadge state={state} />
      </header>

      <section className="path-panel">
        <PathField label="输入文件夹" value={inputFolder || "未选择"} />
        <div className="path-actions">
          <button type="button" className="secondary" onClick={chooseInputFolder} disabled={state === "running" || state === "scanning"}>
            <FolderOpen size={18} />
            选择
          </button>
          <button type="button" className="icon-button" onClick={refreshScan} disabled={!inputFolder || state === "running" || state === "scanning"} title="重新扫描">
            <RefreshCw size={18} />
          </button>
        </div>
        <PathField label="输出文件" value={outputPath || "未选择"} />
        <button type="button" className="secondary" onClick={chooseOutputFile} disabled={state === "running"}>
          <Save size={18} />
          保存到
        </button>
      </section>

      <section className="workspace">
        <div className="file-panel">
          <div className="panel-heading">
            <div>
              <h2>文件列表</h2>
              <span>{files.length} 个视频，按文件名排序</span>
            </div>
            <FileVideo2 size={22} />
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>序号</th>
                  <th>文件名</th>
                  <th>时长</th>
                  <th>分辨率</th>
                  <th>音轨</th>
                  <th>大小</th>
                </tr>
              </thead>
              <tbody>
                {files.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty">
                      {state === "scanning" ? "正在扫描..." : "请选择包含视频的文件夹"}
                    </td>
                  </tr>
                ) : (
                  files.map((file, index) => (
                    <tr key={file.path}>
                      <td>{index + 1}</td>
                      <td title={file.path}>{file.name}</td>
                      <td>{formatDuration(file.durationSeconds)}</td>
                      <td>
                        {file.width} x {file.height}
                      </td>
                      <td>{file.hasAudio ? "有" : "补静音"}</td>
                      <td>{formatBytes(file.sizeBytes)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="control-panel">
          <div className="panel-heading">
            <div>
              <h2>输出参数</h2>
              <span>MP4 / H.264 / AAC / 1920x1080</span>
            </div>
            <Gauge size={22} />
          </div>

          <label className="field-label" htmlFor="bitrate">
            视频码率
          </label>
          <div className="bitrate-row">
            <input
              id="bitrate"
              type="range"
              min="800"
              max="20000"
              step="100"
              value={bitrate}
              onChange={(event) => setBitrate(Number(event.target.value))}
              disabled={state === "running"}
            />
            <input
              type="number"
              min="300"
              step="100"
              value={bitrate}
              onChange={(event) => setBitrate(Number(event.target.value))}
              disabled={state === "running"}
            />
            <span>kbps</span>
          </div>

          <label className="field-label">输出帧率</label>
          <div className="segmented">
            <button type="button" className={fps === 30 ? "selected" : ""} onClick={() => setFps(30)} disabled={state === "running"}>
              30fps
            </button>
            <button type="button" className={fps === 60 ? "selected" : ""} onClick={() => setFps(60)} disabled={state === "running"}>
              60fps
            </button>
          </div>

          <div className="stats-grid">
            <Metric label="总时长" value={formatDuration(estimate.totalDurationSeconds)} />
            <Metric label="源文件大小" value={formatBytes(estimate.sourceBytes)} />
            <Metric label="预估输出" value={formatBytes(estimate.estimatedBytes)} highlight />
            <Metric label="音频码率" value="128 kbps" />
          </div>

          <div className="progress-block">
            <div className="progress-header">
              <span>{progress?.currentFileName ?? progressLabel(state)}</span>
              <strong>{progress?.percent ?? 0}%</strong>
            </div>
            <div className="progress-track">
              <div style={{ width: `${progress?.percent ?? 0}%` }} />
            </div>
          </div>

          {error ? (
            <div className="message error-message">
              <TriangleAlert size={18} />
              <span>{error}</span>
            </div>
          ) : state === "done" ? (
            <div className="message success-message">
              <CheckCircle2 size={18} />
              <span>输出完成</span>
            </div>
          ) : null}

          <div className="action-row">
            <button type="button" className="primary" onClick={startJob} disabled={!canStart}>
              <Play size={18} />
              开始输出
            </button>
            <button type="button" className="danger" onClick={cancelJob} disabled={state !== "running"}>
              <Square size={16} />
              取消
            </button>
          </div>

          <div className="log-panel">
            <h3>日志</h3>
            <div>
              {logs.length === 0 ? <p>暂无日志</p> : logs.map((item, index) => <p key={`${item}-${index}`}>{item}</p>)}
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}

function PathField({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="path-field">
      <span>{label}</span>
      <strong title={value}>{value}</strong>
    </div>
  );
}

function Metric({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }): React.ReactElement {
  return (
    <div className={highlight ? "metric highlight" : "metric"}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function StatusBadge({ state }: { state: JobState }): React.ReactElement {
  const labelMap: Record<JobState, string> = {
    idle: "待选择",
    scanning: "扫描中",
    ready: "就绪",
    running: "处理中",
    done: "已完成",
    error: "出错",
    cancelled: "已取消"
  };

  return <span className={`status ${state}`}>{labelMap[state]}</span>;
}

function progressLabel(state: JobState): string {
  if (state === "scanning") {
    return "正在扫描";
  }

  if (state === "running") {
    return "正在处理";
  }

  if (state === "done") {
    return "已完成";
  }

  return "未开始";
}

function getVideoClipApi(): VideoClipApi {
  if (window.videoClip) {
    return window.videoClip;
  }

  return {
    selectInputFolder: async () => null,
    selectOutputFile: async () => null,
    scanVideos: async () => [],
    startJob: async () => undefined,
    cancelJob: async () => undefined,
    onJobEvent: () => () => undefined
  };
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
