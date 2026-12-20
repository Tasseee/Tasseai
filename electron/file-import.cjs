'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const MAX_TEXT_BYTES = 128 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const VIDEO_EXTENSIONS = new Set(['.mp4','.m4v','.mov','.mkv','.webm','.avi','.ts','.mts','.m2ts','.mpg','.mpeg','.wmv','.flv','.3gp','.mxf']);
const IMAGE_MIME = new Map([['.png','image/png'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.webp','image/webp']]);
const TEXT_EXTENSIONS = new Set(['.txt','.md','.markdown','.html','.htm','.css','.scss','.js','.jsx','.ts','.tsx','.mjs','.cjs','.json','.xml','.yaml','.yml','.csv','.tsv','.log','.py','.lua','.luau','.java','.cs','.c','.h','.cc','.cpp','.cxx','.hpp','.go','.rs','.php','.rb','.sql','.sh','.bash','.ps1','.psm1','.toml','.ini','.conf','.cfg','.bat','.cmd','.properties','.svg']);
const DOCUMENT_EXTENSIONS = new Set(['.pdf','.doc','.docx','.odt','.rtf','.xls','.xlsx','.ppt','.pptx']);
function isSensitiveName(name) {
  return /^(\.env($|\.)|id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$|credentials?(\.json)?|secrets?(\.json)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials)$/i.test(name)
    || /\.(pem|key|p12|pfx|p7b|jks|keystore|kdbx)$/i.test(name);
}
async function readChatFile(filePath) {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('Dateipfad ist ungültig.');
  const linkStat = await fs.lstat(filePath);
  if (linkStat.isSymbolicLink() || !linkStat.isFile()) throw new Error('Nur normale Dateien ohne Symlink können importiert werden.');
  const realPath = await fs.realpath(filePath);
  const stat = await fs.stat(realPath);
  const name = path.basename(realPath);
  const extension = path.extname(name).toLowerCase();
  const base = { id: crypto.randomUUID(), name, size: stat.size, extension };
  const sensitivePath = realPath.split(/[\\/]/).some(part => /^\.(ssh|aws|azure|kube|docker)$/i.test(part));
  if (sensitivePath || isSensitiveName(name)) {
    return { ...base, kind: 'file', note: 'Aus Sicherheitsgründen wird dieser Dateityp nicht automatisch ausgelesen.' };
  }
  if (VIDEO_EXTENSIONS.has(extension)) return { ...base, kind: 'video', path: realPath, duration: 0, note: 'Video ist für die lokale Clip-Analyse bereit.' };
  const mimeType = IMAGE_MIME.get(extension);
  if (mimeType) {
    if (stat.size > MAX_IMAGE_BYTES) return { ...base, kind: 'file', note: 'Bild ist größer als 8 MB und wurde nur als Dateireferenz importiert.' };
    const buffer = await fs.readFile(realPath);
    return { ...base, kind: 'image', mimeType, base64: buffer.toString('base64') };
  }
  if (TEXT_EXTENSIONS.has(extension)) {
    if (stat.size > MAX_TEXT_BYTES) return { ...base, kind: 'file', note: 'Textdatei ist größer als 128 KB und wurde nur als Dateireferenz importiert.' };
    const buffer = await fs.readFile(realPath);
    if (buffer.includes(0)) return { ...base, kind: 'file', note: 'Binärdatei wurde erkannt; ihr Inhalt wird nicht als Text übertragen.' };
    const content = buffer.toString('utf8');
    if (content.includes('\uFFFD')) return { ...base, kind: 'file', note: 'Datei ist nicht als UTF-8-Text lesbar; nur Dateiname und Größe wurden importiert.' };
    return { ...base, kind: 'text', content };
  }
  if (DOCUMENT_EXTENSIONS.has(extension)) return { ...base, kind: 'document', note: 'Datei wurde importiert. Der Textinhalt dieses Dokumentformats wird derzeit nicht automatisch extrahiert.' };
  return { ...base, kind: 'file', note: 'Datei wurde importiert; der Inhalt dieses Formats wird nicht automatisch ausgelesen.' };
}
module.exports = { readChatFile, MAX_TEXT_BYTES, MAX_IMAGE_BYTES, isSensitiveName };
