# 视频批量拼接工具

Electron + React + TypeScript 桌面应用，用于选择文件夹中的视频，统一转为 1920x1080 MP4 后按文件名拼接为一条长视频。

## 功能

- 扫描所选文件夹第一层的视频文件：`.mp4 .mov .mkv .avi .webm .m4v .wmv .flv`
- 按文件名自然排序
- 输出 MP4 / H.264 / AAC / 1920x1080
- 等比缩放并补黑边，不裁切画面
- 支持 30fps / 60fps
- 无音轨视频自动补静音音轨
- 按视频码率实时估算输出大小
- 内置 FFmpeg / FFprobe，打包后不依赖系统 PATH

## 常用命令

```powershell
npm.cmd install
npm.cmd run prepare:ffmpeg
npm.cmd run dev
npm.cmd test
npm.cmd run build
npm.cmd run dist:win
```

如果 Electron 下载很慢，可以在当前 PowerShell 中设置镜像后再安装或打包：

```powershell
$env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR='https://npmmirror.com/mirrors/electron-builder-binaries/'
```

## 产物

Windows portable exe：

```text
release\Video Clip Batcher 0.1.0.exe
```

未压缩运行目录：

```text
release\win-unpacked\
```

## 发布说明

`bin/*.exe`、`dist/`、`release/` 和 `node_modules/` 不提交到仓库。需要打包时先运行 `npm.cmd run prepare:ffmpeg`，把本机 PATH 中的 FFmpeg/FFprobe 复制到 `bin/`。
