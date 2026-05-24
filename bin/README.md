# FFmpeg binaries

This directory is used for local FFmpeg/FFprobe binaries when packaging the app.

The actual binaries are not committed because current Windows builds are very large and exceed normal GitHub file limits.

On Windows, install FFmpeg and then run:

```powershell
npm.cmd run prepare:ffmpeg
```

The script copies `ffmpeg.exe` and `ffprobe.exe` from your PATH into this directory.
