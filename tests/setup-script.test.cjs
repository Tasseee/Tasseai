const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const setupPath = path.join(__dirname, '..', 'setup', 'Setup-TasseAI.ps1');
const setup = fs.readFileSync(setupPath, 'utf8').replace(/^\uFEFF/, '');

test('Windows setup downloads the pinned official Qwen GGUF and validates SHA256', () => {
  assert.match(setup, /huggingface\.co\/Qwen\/Qwen3-4B-GGUF\/resolve\/bc640142c66e1fdd12af0bd68f40445458f3869b\/Qwen3-4B-Q4_K_M\.gguf/);
  assert.match(setup, /7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5/);
  assert.match(setup, /function Download-QwenGGUF/);
  assert.match(setup, /Get-FileHash -LiteralPath \$partialPath -Algorithm SHA256/);
  assert.match(setup, /request\.AddRange/);
  assert.match(setup, /TasseAI-Setup\/\$SetupVersion/);
  assert.match(setup, /scripts\\ensure-electron\.mjs/);
});

test('Windows setup imports GGUF locally into Ollama and verifies the local tag', () => {
  assert.match(setup, /function Ensure-QwenModel/);
  assert.match(setup, /FROM \.\/\$ModelFileName/);
  assert.match(setup, /ollama konnte das lokale GGUF nicht importieren/i);
  assert.match(setup, /create \{0\} -f/);
  assert.match(setup, /\$installed -notcontains \$ModelName/);
  assert.match(setup, /Remove-Item -LiteralPath \$modelPath -Force/);
});

test('Windows setup never uses Ollama Registry pull or rotates local SSH keys', () => {
  assert.doesNotMatch(setup, /registry\.ollama\.ai/i);
  assert.doesNotMatch(setup, /\/api\/pull/);
  assert.doesNotMatch(setup, /function Repair-OllamaRegistryAuth/);
  assert.doesNotMatch(setup, /id_ed25519.*(Remove-Item|Move-Item)/i);
  assert.match(setup, /Registry SSH keys are not rotated/);
});

test('Ollama API readiness checks use loopback without inheriting a system proxy', () => {
  assert.match(setup, /127\.0\.0\.1:11434\/api\/version/);
  assert.match(setup, /\$request\.Proxy = \$null/);
  assert.match(setup, /OLLAMA_NO_CLOUD = '1'/);
});


test('Ollama setup reuses existing installs when version parsing is unavailable', () => {
  assert.match(setup, /function ConvertTo-OllamaNumericVersion/);
  assert.match(setup, /if \(!\$currentVersionParsed\)[\s\S]*Die installierte Ollama-Version konnte nicht sicher gelesen werden[\s\S]*\$needsInstall = \$false/);
  assert.match(setup, /vorhandene Installation wird verwendet/);
});

test('Ollama setup compares numeric versions and selects the newest discovered binary', () => {
  assert.match(setup, /Get-Command 'ollama\.exe' -All/);
  assert.match(setup, /\$parsedVersion -gt \$bestVersion/);
  assert.match(setup, /\$latestVersionParsed -gt \$currentVersionParsed/);
  assert.doesNotMatch(setup, /\$currentVersion -ne \$latest\.Version/);
});

test('Windows setup presents a structured startup dashboard and live download progress', () => {
  const launcher = fs.readFileSync(path.join(__dirname, '..', 'Start-TasseAI.cmd'), 'utf8');
  assert.match(launcher, /LOCAL AI WORKSTATION/);
  assert.match(launcher, /FIRST-RUN SETUP/);
  assert.match(setup, /function Write-TasseHeader/);
  assert.match(setup, /PHASE \{0:00\}/);
  assert.match(setup, /function Invoke-TasseDownload/);
  assert.match(setup, /Write-Progress -Id 2/);
  assert.match(setup, /SHA-256-Prüfungen/);
});

test('all first-run runtime and clip downloads show transfer progress before hash verification', () => {
  const clips = fs.readFileSync(path.join(__dirname, '..', 'setup', 'Ensure-ClipTools.ps1'), 'utf8');
  assert.match(setup, /Invoke-TasseDownload -Uri \$NodeZipUrl/);
  assert.match(setup, /Invoke-TasseDownload -Uri \$downloadUrl/);
  assert.match(clips, /function Invoke-ClipDownload/);
  assert.match(clips, /Write-Progress -Id 3/);
  assert.match(clips, /Invoke-ClipDownload -Url \$Url/);
  assert.match(clips, /Test-Hash \$Destination \$ExpectedSha/);
});


test('PowerShell setup scripts use UTF-8 BOM for Windows PowerShell 5.1', () => {
  for (const relativePath of [
    path.join('setup', 'Setup-TasseAI.ps1'),
    path.join('setup', 'Ensure-ClipTools.ps1')
  ]) {
    const bytes = fs.readFileSync(path.join(__dirname, '..', relativePath));
    assert.deepEqual(
      [...bytes.subarray(0, 3)],
      [0xEF, 0xBB, 0xBF],
      relativePath + ' must start with a UTF-8 BOM so Windows PowerShell 5.1 does not parse UTF-8 punctuation as smart-quote delimiters'
    );
  }
});


test('runtime downloads resume partial files with HTTP Range and keep their SHA-256 verification', () => {
  assert.match(setup, /\$partialDestination = \$Destination \+ '\.partial'/);
  assert.match(setup, /\$request\.AddRange\(\$existingBytes\)/);
  assert.match(setup, /Content-Range/);
  assert.match(setup, /\[System\.IO\.FileMode\]::Append/);
  assert.match(setup, /Move-Item -LiteralPath \$partialDestination -Destination \$Destination -Force/);
  assert.match(setup, /Get-FileHash -LiteralPath \$partialPath -Algorithm SHA256/);
});

test('clip-tool downloads also resume partial files without bypassing integrity checks', () => {
  const clips = fs.readFileSync(path.join(__dirname, '..', 'setup', 'Ensure-ClipTools.ps1'), 'utf8').replace(/^\uFEFF/, '');
  assert.match(clips, /\$partialDestination = \$Destination \+ '\.partial'/);
  assert.match(clips, /\$request\.AddRange\(\$existingBytes\)/);
  assert.match(clips, /Content-Range/);
  assert.match(clips, /\[System\.IO\.FileMode\]::Append/);
  assert.match(clips, /Move-Item -LiteralPath \$partialDestination -Destination \$Destination -Force/);
  assert.match(clips, /Test-Hash \$Destination \$ExpectedSha/);
});
