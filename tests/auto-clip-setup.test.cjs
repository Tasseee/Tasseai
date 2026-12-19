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
  assert.match(installer, /api\.github\.com\/repos\/yt-dlp\/yt-dlp\/releases\/latest/);
  assert.match(installer, /SHA2-256SUMS/);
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

test('one-click setup installs yt-dlp before the app starts and verifies its checksum', () => {
  const installer = read('setup/Ensure-ClipTools.ps1');
  const service = read('electron/clip-studio.cjs');
  const view = read('src/views/ClipStudioView.jsx');
  const main = read('electron/main.cjs');
  const preload = read('electron/preload.cjs');
  assert.match(installer, /api\.github\.com\/repos\/yt-dlp\/yt-dlp\/releases\/latest/);
  assert.match(installer, /SHA2-256SUMS/);
  assert.match(installer, /Get-ExpectedChecksum \$ytChecksPath 'yt-dlp\.exe'/);
  assert.match(installer, /Download-Checked \$ytExeUrl \$YtDlpExe \$ytExpected/);
  assert.match(installer, /ytDlp = \$YtDlpExe/);
  assert.match(service, /tools', 'yt-dlp', 'yt-dlp\.exe'/);
  assert.match(service, /--js-runtimes', 'node'/);
  assert.match(service, /defaultOutputDirectory\(\)/);
  assert.match(view, /downloadClipUrl/);
  assert.match(view, /rightsConfirmed/);
  assert.match(main, /tasse:clip:download-url/);
  assert.match(main, /tasse:clip:auto-export/);
  assert.match(preload, /downloadClipUrl/);
  assert.match(preload, /autoExportClips/);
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

test('Clip Studio no longer asks the user to select four executable/model files', () => {
  const view = read('src/views/ClipStudioView.jsx');
  assert.doesNotMatch(view, /Datei auswählen/);
  assert.doesNotMatch(view, /configureTool/);
  assert.match(view, /Status prüfen/);
  assert.match(view, /beim Start über Start-TasseAI\.cmd automatisch ein/);
});
