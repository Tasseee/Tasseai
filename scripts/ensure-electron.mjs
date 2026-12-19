import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const logRoot = process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, 'TasseAI', 'logs')
  : path.join(projectRoot, 'logs');
const logFile = path.join(logRoot, 'electron-install.log');
const isWindows = process.platform === 'win32';

async function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  try {
    await fs.mkdir(logRoot, { recursive: true });
    await fs.appendFile(logFile, `${line}\n`, 'utf8');
  } catch { /* console output remains available */ }
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: projectRoot,
      env: { ...process.env, ...options.env },
      stdio: 'inherit',
      windowsHide: false,
      shell: false,
    });
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      child.kill();
      settled = true;
      reject(new Error(`Zeitlimit nach ${Math.round(options.timeoutMs / 60000)} Minuten erreicht.`));
    }, options.timeoutMs ?? 15 * 60 * 1000);
    child.once('error', error => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    });
    child.once('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (code === 0) resolve();
      else reject(new Error(`Prozess endete mit Exit-Code ${code ?? 'null'}${signal ? ` (${signal})` : ''}.`));
    });
  });
}

async function getElectronInfo() {
  let packagePath;
  try { packagePath = require.resolve('electron/package.json'); }
  catch { throw new Error('Das Electron npm-Paket fehlt. Führe zuerst npm install aus.'); }
  const pkg = JSON.parse(await fs.readFile(packagePath, 'utf8'));
  const electronDirectory = path.dirname(packagePath);
  const binaryPath = path.join(electronDirectory, 'dist', isWindows ? 'electron.exe' : 'electron');
  // Electron 42+ exposes install-electron through the package's install.js bin.
  // Calling it with Node directly avoids fragile cmd.exe quoting on Windows.
  const installerScript = path.join(electronDirectory, 'install.js');
  return { version: pkg.version, electronDirectory, binaryPath, installerScript };
}

async function binaryLooksInstalled(info) {
  try {
    const stat = await fs.stat(info.binaryPath);
    if (!stat.isFile() || stat.size < 100_000) return false;
    const distDirectory = path.join(info.electronDirectory, 'dist');
    // Official Windows Electron distributions ship electron.exe and
    // electron_wer.dll (not electron.dll). Verify real distribution files.
    const requiredFiles = isWindows
      ? [
          path.join(distDirectory, 'electron_wer.dll'),
          path.join(distDirectory, 'icudtl.dat'),
          path.join(distDirectory, 'resources.pak'),
          path.join(distDirectory, 'resources', 'default_app.asar'),
          path.join(distDirectory, 'locales', 'en-US.pak'),
        ]
      : [
          path.join(distDirectory, 'resources'),
          path.join(distDirectory, 'icudtl.dat'),
        ];
    for (const required of requiredFiles) await fs.access(required);
    return true;
  } catch { return false; }
}

async function verifyBinary(info) {
  const result = await new Promise((resolve, reject) => {
    const child = spawn(info.binaryPath, ['--version'], { cwd: projectRoot, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Electron reagiert bei --version nicht innerhalb von 30 Sekunden.')); }, 30_000);
    child.stdout.on('data', chunk => { output += chunk.toString(); });
    child.stderr.on('data', chunk => { output += chunk.toString(); });
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(`Electron-Binärdatei konnte nicht gestartet werden (Exit-Code ${code}): ${output.trim()}`));
      else resolve(output.trim());
    });
  });
  if (!String(result).includes(info.version)) {
    throw new Error(`Electron-Version stimmt nicht: erwartet ${info.version}, erhalten ${result || 'keine Ausgabe'}.`);
  }
  return result;
}

async function installBinary(info) {
  try { await fs.access(info.installerScript); }
  catch { throw new Error(`Electron-Installationsskript fehlt: ${info.installerScript}. Die npm-Abhängigkeiten wurden nicht vollständig installiert.`); }

  const childEnv = {};
  if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY) childEnv.ELECTRON_GET_USE_PROXY = 'true';
  if (isWindows) {
    childEnv.ELECTRON_INSTALL_PLATFORM = 'win32';
    childEnv.ELECTRON_INSTALL_ARCH = 'x64';
  }

  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    await log(`Electron ${info.version}: Binärdatei herunterladen/installieren (Versuch ${attempt}/2).`);
    try {
      // Electron's package.json maps the install-electron command to install.js.
      // Run it with the current Node executable directly. This avoids fragile
      // Windows .cmd shim quoting and follows Electron's documented install flow.
      await run(process.execPath, [info.installerScript, '--no'], { env: childEnv, timeoutMs: 15 * 60 * 1000 });
      if (!(await binaryLooksInstalled(info))) {
        throw new Error('Der Installer endete erfolgreich, aber electron.exe oder erforderliche Electron-Ressourcen fehlen.');
      }
      return;
    } catch (error) {
      lastError = error;
      await log(`Electron-Downloadversuch ${attempt} fehlgeschlagen: ${error.message}`);
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, attempt * 3000));
    }
  }
  throw new Error(`Electron-Binärdatei konnte nach zwei Versuchen nicht installiert werden. Letzter Fehler: ${lastError?.message || 'unbekannt'}. Details stehen in ${logFile}.`);
}

try {
  const info = await getElectronInfo();
  await log(`Prüfe Electron ${info.version} (${process.platform}/${process.arch}).`);
  if (!(await binaryLooksInstalled(info))) {
    await installBinary(info);
  } else {
    await log('Electron-Binärdatei ist bereits vorhanden; der erneute Download wird übersprungen.');
  }
  const version = await verifyBinary(info);
  await log(`Electron ${version} ist installiert und startet erfolgreich.`);
} catch (error) {
  await log(`FEHLER: ${error?.stack || error?.message || String(error)}`);
  console.error('\nElectron konnte nicht vorbereitet werden. Tasse AI wird nicht mit einer fehlenden oder unvollständigen Electron-Binärdatei gestartet.');
  process.exitCode = 1;
}
