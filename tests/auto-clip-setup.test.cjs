'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('one-click Windows setup automatically runs the clip tools installer before the app starts', () => {
  const launcher = read('Start-TasseAI.cmd');
  const setup = read('setup/Setup-TasseAI.ps1');
  const installer = read('setup/Ensure-ClipTools.ps1');
  assert.match(launcher, /Setup-TasseAI\.ps1/);
  assert.match(setup, /Ensure-ClipTools\.ps1/);
  assert.match(setup, /Richte Clip Studio automatisch ein/);
  assert.match(setup, /Ensure-QwenModel[\s\S]*Ensure-ClipTools\.ps1[\s\S]*\$NpmCmd run build[\s\S]*\$NpmCmd start/);
  assert.match(installer, /FFmpeg-Builds\/FFmpeg-Builds/);
  assert.match(installer, /ggml-org\/whisper\.cpp/);
  assert.match(installer, /huggingface\.co\/ggerganov\/whisper\.cpp/);
});

test('clip dependencies are integrity-checked and installed in a stable local user folder', () => {
  const installer = read('setup/Ensure-ClipTools.ps1');
  const service = read('electron/clip-studio.cjs');
  for (const token of ['Get-FileHash', 'checksums.sha256', 'Download-Checked', 'WhisperSha256', 'WhisperModelSha256']) {
    assert.ok(installer.includes(token), 'missing integrity check ' + token);
  }
  assert.match(installer, /whisper-bin-x64\.zip/);
  assert.match(installer, /ggml-small\.bin/);
  assert.match(installer, /LOCALAPPDATA/);
  assert.match(installer, /clip-tools\.json/);
  assert.match(service, /path\.join\(localRoot, 'TasseAI'\)/);
  assert.match(service, /tools', 'ffmpeg', 'ffmpeg\.exe'/);
  assert.match(service, /tools', 'whisper', 'whisper-cli\.exe'/);
  assert.match(service, /models', 'whisper', 'ggml-small\.bin'/);
});

test('source links route to Yout and Clipsey and saved files start the local clip flow', () => {
  const installer = read('setup/Ensure-ClipTools.ps1');
  const service = read('electron/clip-studio.cjs');
  const view = read('src/views/ClipStudioView.jsx');
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  assert.ok(service.includes('prepareSourceLink'));
  assert.ok(service.includes('https://yout.com/'));
  assert.ok(service.includes('https://clipsey.com/twitch-vod-downloader'));
  assert.ok(service.includes('https://clipsey.com/'));
  assert.ok(main.includes('tasse:clip:open-source-page'));
  assert.ok(main.includes('shell.openExternal(prepared.officialPage)'));
  assert.ok(main.includes('clipboard.writeText(prepared.sourceUrl)'));
  assert.ok(preload.includes('openClipSourcePage'));
  assert.ok(preload.includes('onClipDownloadEvent'));
  assert.ok(main.includes('ClipDownloadWatcher'));
  assert.ok(main.includes("directory: app.getPath('downloads')"));
  assert.ok(main.includes('clipDownloadWatcher.start(prepared.provider)'));
  assert.ok(view.includes('onClipDownloadEvent'));
  assert.ok(view.includes('stopClipDownloadWatch'));
  assert.ok(view.includes('openClipSourcePage'));
  assert.ok(view.includes('startAnalysisForVideo(result, true, sourceUrl.trim())'));
  assert.ok(view.includes('sourceUrl: sourceUrlForCaptions || undefined'));
  assert.ok(view.includes('video.previewUrl'));
  assert.ok(view.includes('autoExportClips'));
  assert.ok(installer.includes('FFmpeg-Builds/FFmpeg-Builds'));
  assert.doesNotMatch(installer, /yt-dlp/i);
  assert.doesNotMatch(service, /ytDlp|startDownloadFromUrl|downloadVideoFromUrl/i);
  assert.doesNotMatch(view, /downloadClipUrl|cancelClipDownload/i);
});

test('FFmpeg startup validation drains full process output and records the real exit code', () => {
  const installer = read('setup/Ensure-ClipTools.ps1');
  assert.match(installer, /function Invoke-NativeVersionCheck/);
  assert.match(installer, /RedirectStandardOutput = \$true/);
  assert.match(installer, /RedirectStandardError = \$true/);
  assert.match(installer, /StandardOutput\.ReadToEndAsync\(\)/);
  assert.match(installer, /StandardError\.ReadToEndAsync\(\)/);
  assert.match(installer, /WaitForExit\(30000\)/);
  assert.match(installer, /\$exitCode = \$process\.ExitCode/);
  assert.ok(installer.includes("$outputText -split '\\r?\\n'"));
  assert.match(installer, /Exit-Code \{1\}.*Ausgabe: \{2\}/);
  assert.match(installer, /Invoke-NativeVersionCheck \$FfmpegExe @\('-version'\) 'FFmpeg'/);
  assert.match(installer, /Invoke-NativeVersionCheck \$FfprobeExe @\('-version'\) 'FFprobe'/);
  assert.doesNotMatch(installer, /& \$FfmpegExe -version 2>&1 \| Select-Object -First 1/);
});

test('Clip Studio does not ask users to choose executable/model files but accepts the official downloaded video', () => {
  const view = read('src/views/ClipStudioView.jsx');
  assert.doesNotMatch(view, /FFmpeg.*Datei auswählen|Whisper.*Datei auswählen/);
  assert.doesNotMatch(view, /configureTool/);
  assert.match(view, /Datei manuell auswählen/);
  assert.match(view, /Status prüfen/);
  assert.match(view, /beim Start über Start-TasseAI\.cmd automatisch ein/);
});
