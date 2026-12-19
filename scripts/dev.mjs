import { createServer } from 'vite';
import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ensure = spawnSync(process.execPath, [path.join(root, 'scripts', 'ensure-electron.mjs')], {
  cwd: root,
  env: process.env,
  stdio: 'inherit',
  windowsHide: false,
});
if (ensure.error || ensure.status !== 0) {
  console.error('Electron konnte vor dem Entwicklungsstart nicht vorbereitet werden.');
  process.exit(ensure.status || 1);
}

const server = await createServer({ configFile: path.join(root, 'vite.config.mjs') });
await server.listen();
const electronExe = path.join(root, 'node_modules', 'electron', 'dist', process.platform === 'win32' ? 'electron.exe' : 'electron');
const child = spawn(electronExe, ['.'], {
  cwd: root,
  env: { ...process.env, TASSE_DEV_SERVER: 'http://127.0.0.1:5173' },
  stdio: 'inherit',
  windowsHide: false,
});
let shuttingDown = false;
const shutdown = async (code = 0) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (child.exitCode === null && !child.killed) child.kill();
  await server.close();
  process.exit(code);
};
process.on('SIGINT', () => void shutdown(130));
process.on('SIGTERM', () => void shutdown(143));
child.on('exit', async (code, signal) => {
  await server.close();
  process.exit(code ?? (signal ? 1 : 0));
});
child.on('error', async (error) => {
  console.error('Electron konnte nicht gestartet werden:', error);
  await server.close();
  process.exit(1);
});
