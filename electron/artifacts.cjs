'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const ALLOWED_EXTENSIONS = new Set([
  'html', 'htm', 'css', 'js', 'jsx', 'ts', 'tsx', 'json', 'md', 'txt',
  'py', 'lua', 'luau', 'xml', 'yaml', 'yml', 'toml', 'sql', 'csv',
  'ps1', 'sh', 'svg', 'java', 'cs', 'c', 'cpp', 'h', 'go', 'rs',
]);

function safeArtifactStem(value) {
  let name = path.basename(String(value || 'tasse-ai-datei')).replace(/\.[^.]*$/, '');
  name = name.normalize('NFKC').replace(/[<>:"/\\|?*\x00-\x1F]/g, '-')
    .replace(/[. ]+$/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 72);
  if (!name || /^\.+$/.test(name)) name = 'tasse-ai-datei';
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(name)) name = 'datei-' + name;
  return name;
}

function validateArtifactInput(input) {
  if (!input || typeof input !== 'object') throw new Error('Dateiinhalt ist ungültig.');
  if (typeof input.content !== 'string' || !input.content.trim()) throw new Error('Die KI-Antwort enthält keinen speicherbaren Dateiinhalt.');
  if (Buffer.byteLength(input.content, 'utf8') > 2 * 1024 * 1024) throw new Error('Dateien über 2 MB können über diese Aktion nicht gespeichert werden.');
  const extension = String(input.extension || 'md').replace(/^\./, '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(extension)) throw new Error('Dieser Dateityp ist für den direkten Export nicht freigegeben.');
  const fileName = safeArtifactStem(input.fileName) + '.' + extension;
  return { content: input.content, extension, fileName };
}

async function saveAssistantArtifact(input, dialog, parentWindow, downloadsDirectory) {
  const artifact = validateArtifactInput(input);
  const filters = [{ name: artifact.extension.toUpperCase() + '-Datei', extensions: [artifact.extension] }];
  const result = await dialog.showSaveDialog(parentWindow, {
    title: 'KI-Datei speichern',
    defaultPath: path.join(downloadsDirectory, artifact.fileName),
    buttonLabel: 'Datei speichern',
    filters,
  });
  if (result.canceled || !result.filePath) return null;
  const targetDirectory = path.dirname(path.resolve(result.filePath));
  const targetStem = safeArtifactStem(path.basename(result.filePath));
  const targetPath = path.join(targetDirectory, targetStem + '.' + artifact.extension);
  await fs.writeFile(targetPath, artifact.content, { encoding: 'utf8', mode: 0o600 });
  const stat = await fs.stat(targetPath);
  return { fileName: path.basename(targetPath), filePath: targetPath, sizeBytes: stat.size, extension: artifact.extension };
}

module.exports = { ALLOWED_EXTENSIONS, safeArtifactStem, validateArtifactInput, saveAssistantArtifact };