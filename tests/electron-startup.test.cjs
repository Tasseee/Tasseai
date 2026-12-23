const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const setup = fs.readFileSync(path.join(root, 'setup', 'Setup-TasseAI.ps1'), 'utf8').replace(/^\uFEFF/, '');
const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
const app = fs.readFileSync(path.join(root, 'src', 'App.jsx'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const ensure = fs.readFileSync(path.join(root, 'scripts', 'ensure-electron.mjs'), 'utf8');

test('Electron binary is explicitly preinstalled and verified before app start', () => {
  assert.equal(packageJson.version, '0.5.2-alpha.1');
  assert.equal(packageJson.scripts.prestart, 'node scripts/ensure-electron.mjs');
  assert.match(setup, /scripts\\ensure-electron\.mjs/);
  assert.match(ensure, /install\.js/);
  assert.match(ensure, /process\.execPath, \[info\.installerScript, '--no'\]/);
  assert.match(ensure, /binaryLooksInstalled/);
  assert.match(ensure, /--version/);
  assert.match(ensure, /attempt <= 2/);
  assert.doesNotMatch(ensure, /path\.join\(distDirectory, 'electron\.dll'\)/);
  assert.match(ensure, /electron_wer\.dll/);
  assert.match(ensure, /resources', 'default_app\.asar/);
});

test('Windows Electron validation matches the official distribution manifest', () => {
  assert.match(ensure, /electron_wer\.dll/);
  assert.match(ensure, /resources', 'default_app\.asar/);
  assert.match(ensure, /locales', 'en-US\.pak/);
  assert.doesNotMatch(ensure, /path\.join\(distDirectory, 'electron\.dll'\)/);
  assert.match(ensure, /process\.execPath, \[info\.installerScript, '--no'\]/);
});

test('Electron download has a finite timeout and persistent diagnostics', () => {
  assert.match(ensure, /15 \* 60 \* 1000/);
  assert.match(ensure, /electron-install\.log/);
  assert.match(setup, /fetch-timeout=900000/);
});

test('Windows Electron defaults to software rendering and records startup/load errors', () => {
  assert.match(main, /app\.disableHardwareAcceleration\(\)/);
  assert.match(main, /did-fail-load/);
  assert.match(main, /render-process-gone/);
  assert.match(main, /electron-main\.log/);
  assert.match(main, /ready-to-show/);
  assert.match(main, /showStartupError/);
});

test('optional GPU launcher is separate from safe default launcher', () => {
  const gpuLauncher = fs.readFileSync(path.join(root, 'Start-TasseAI-GPU.cmd'), 'utf8');
  assert.match(gpuLauncher, /TASSE_ENABLE_UI_GPU=1/);
  assert.match(gpuLauncher, /Start-TasseAI\.cmd/);
});

test('release metadata and Electron retry documentation stay aligned', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const changelog = fs.readFileSync(path.join(root, 'TASSE_AI_0.3.0_CHANGELOG.md'), 'utf8');
  assert.equal(packageJson.version, '0.5.2-alpha.1');
  assert.match(readme, /Electron wird durch `scripts\/ensure-electron\.mjs` vor dem App-Start separat vorbereitet/);
  assert.match(changelog, /Vier auswählbare Modi/);
  assert.match(changelog, /Projektbezogene Gedächtnisnotizen/);
  assert.match(setup, /\$SetupVersion = '0\.5\.2-alpha\.1'/);
});


test('chat, coding and clip views share animated live status for actual work events', () => {
  const chat = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  const coding = fs.readFileSync(path.join(root, 'src', 'views', 'CodingView.jsx'), 'utf8');
  const clips = fs.readFileSync(path.join(root, 'src', 'views', 'ClipStudioView.jsx'), 'utf8');
  const generating = fs.readFileSync(path.join(root, 'src', 'components', 'Generating.jsx'), 'utf8');
  const styles = fs.readFileSync(path.join(root, 'src', 'styles.css'), 'utf8');
  assert.match(chat, /<Generating label=\{researchStatus \|\| 'Antwort wird erstellt'\}/);
  assert.match(chat, /tg-track/);
  assert.match(coding, /agentActivityLabel\(events\.at\(-1\)\)/);
  assert.match(clips, /<Generating label=\{progress\}/);
  assert.match(generating, /aria-live="polite"/);
  assert.match(styles, /@keyframes tg-spin/);
  assert.match(styles, /prefers-reduced-motion: reduce/);
});

test('chat remains mounted in the background so chat video jobs can finish after navigation', () => {
  assert.match(app, /display: page === 'chat' \? 'contents' : 'none'/);
  assert.match(app, /<ChatView health=\{health\}/);
});

test('chat exposes Schnell, Nachdenken, Deep Research and Coding modes with explicit thinking', () => {
  const services = fs.readFileSync(path.join(root, 'electron', 'services.cjs'), 'utf8');
  const chatView = fs.readFileSync(path.join(root, 'src', 'views', 'ChatView.jsx'), 'utf8');
  const main = fs.readFileSync(path.join(root, 'electron', 'main.cjs'), 'utf8');
  for (const mode of ["id: 'fast'", "id: 'think'", "id: 'research'", "id: 'coding'"]) assert.ok(chatView.includes(mode), `missing mode ${mode}`);
  assert.match(services, /think: opts\.thinking === true && modelSupportsThinking\(model\)/);
  assert.match(chatView, /thinking: mode !== 'fast'/);
  assert.match(main, /thinking: mode !== 'fast' \\|\\| input\\.thinking === true/);
  assert.match(main, /mode === 'research'\s*\?/);
  assert.match(chatView, /tasse\.context/);
});


test('Electron navigation only permits the exact packaged file or configured local dev origin', () => {
  const policy = fs.readFileSync(path.join(root, 'electron', 'navigation-policy.cjs'), 'utf8');
  assert.match(main, /const \{ isAllowedAppNavigation \} = require\('\.\/navigation-policy\.cjs'\)/);
  assert.match(main, /isAllowedAppNavigation\(url,/);
  assert.match(main, /on\('will-redirect', guardAppNavigation\)/);
  assert.doesNotMatch(main, /url\.startsWith\('file:\/\/'\)/);
  assert.doesNotMatch(main, /url\.startsWith\('http:\/\/127\.0\.0\.1:5173'\)/);
  assert.match(policy, /candidate\.origin === devServer\.origin/);
  assert.match(policy, /fileURLToPath\(candidate\)/);
});
