'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const MAX_TEXT_BYTES = 128 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;
const MAX_DOCUMENT_TEXT = 120000;
const MAX_ZIP_ENTRIES = 2500;
const MAX_ZIP_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_ZIP_TOTAL_BYTES = 16 * 1024 * 1024;
const VIDEO_EXTENSIONS = new Set(['.mp4','.m4v','.mov','.mkv','.webm','.avi','.ts','.mts','.m2ts','.mpg','.mpeg','.wmv','.flv','.3gp','.mxf']);
const IMAGE_MIME = new Map([['.png','image/png'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.webp','image/webp']]);
const TEXT_EXTENSIONS = new Set(['.txt','.md','.markdown','.html','.htm','.css','.scss','.js','.jsx','.ts','.tsx','.mjs','.cjs','.yaml','.yml','.csv','.tsv','.log','.py','.lua','.luau','.java','.cs','.c','.h','.cc','.cpp','.cxx','.hpp','.go','.rs','.php','.rb','.sql','.sh','.bash','.ps1','.psm1','.toml','.ini','.conf','.cfg','.bat','.cmd','.properties','.svg']);
const DOCUMENT_EXTENSIONS = new Set(['.pdf','.doc','.docx','.odt','.rtf','.xls','.xlsx','.ppt','.pptx']);
const LEGACY_OFFICE_EXTENSIONS = new Set(['.doc','.xls','.ppt']);

function isSensitiveName(name) {
  return /^(\.env($|\.)|id_(rsa|ed25519|ecdsa|dsa)(\.pub)?$|credentials?(\.json)?|secrets?(\.json)?|\.netrc|\.npmrc|\.pypirc|\.git-credentials)$/i.test(name)
    || /\.(pem|key|p12|pfx|p7b|jks|keystore|kdbx)$/i.test(name);
}
function decodeXml(value) {
  return String(value || '').replace(/&(?:amp|lt|gt|quot|apos|nbsp);|&#(?:x[0-9a-f]+|\d+);/gi, entity => {
    const named = { '&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&apos;':"'", '&nbsp;':' ' };
    if (Object.hasOwn(named, entity.toLowerCase())) return named[entity.toLowerCase()];
    const hex = /^&#x([0-9a-f]+);$/i.exec(entity);
    const dec = /^&#(\d+);$/.exec(entity);
    const code = hex ? parseInt(hex[1], 16) : dec ? Number(dec[1]) : NaN;
    return Number.isInteger(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  }).replace(/<[^>]*>/g, '');
}
function collectXmlTag(xml, tagPattern) {
  const values = [];
  const pattern = new RegExp('<' + tagPattern + '\\b[^>]*>([\\s\\S]*?)<\\/' + tagPattern + '\\s*>', 'gi');
  let match;
  while ((match = pattern.exec(xml)) !== null) {
    const value = decodeXml(match[1]).replace(/\s+/g, ' ').trim();
    if (value) values.push(value);
  }
  return values;
}
function cleanDocumentText(value) {
  return String(value || '').replace(/\u0000/g, '').replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_DOCUMENT_TEXT);
}
function extractRtfText(buffer) {
  let text = buffer.toString('latin1');
  text = text.replace(/\{\\\*\\(?:fonttbl|colortbl|stylesheet|info|pict|object)[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/gi, ' ');
  text = text.replace(/\\bin\d+\s[\s\S]{0,100000}/gi, ' ');
  text = text.replace(/\\'([0-9a-f]{2})/gi, (_all, hex) => Buffer.from([parseInt(hex, 16)]).toString('latin1'));
  text = text.replace(/\\u(-?\d+)\??/g, (_all, number) => String.fromCharCode((Number(number) + 65536) % 65536));
  text = text.replace(/\\(?:par|line)\b ?/gi, '\n').replace(/\\tab\b ?/gi, '\t');
  text = text.replace(/\\[a-zA-Z]+-?\d* ?/g, ' ').replace(/\\([{}\\])/g, '$1').replace(/[{}]/g, ' ');
  return cleanDocumentText(text);
}
function readZipDirectory(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new Error('Das Office-Dokument ist kein gültiges ZIP-Archiv.');
  const floor = Math.max(0, buffer.length - 65557);
  let eocd = -1;
  for (let offset = buffer.length - 22; offset >= floor; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('ZIP-Verzeichnis wurde nicht gefunden.');
  const disk = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const entries = buffer.readUInt16LE(eocd + 10);
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (disk || centralDisk || entries > MAX_ZIP_ENTRIES || entries === 0xffff
    || centralSize === 0xffffffff || centralOffset === 0xffffffff || centralOffset + centralSize > eocd) {
    throw new Error('Das ZIP-Format oder die Anzahl der Office-Einträge wird nicht unterstützt.');
  }
  const map = new Map();
  let cursor = centralOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < entries; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error('ZIP-Verzeichnis enthält einen ungültigen Eintrag.');
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    const entryEnd = cursor + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > buffer.length || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error('ZIP64- oder abgeschnittener Eintrag wird nicht unterstützt.');
    }
    const name = buffer.toString('utf8', cursor + 46, cursor + 46 + nameLength).replace(/\\/g, '/');
    if (!name || name.startsWith('/') || /^[a-z]:/i.test(name) || name.split('/').some(part => part === '..')) {
      throw new Error('Das Office-Archiv enthält einen ungültigen Dateipfad.');
    }
    if (flags & 1) throw new Error('Verschlüsselte Office-Dokumente können nicht ausgelesen werden.');
    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES || (compressedSize === 0 && uncompressedSize > 0)
      || (compressedSize > 0 && uncompressedSize / compressedSize > 250)) {
      throw new Error('Das Office-Archiv enthält einen zu großen oder ungewöhnlich stark komprimierten Eintrag.');
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) throw new Error('Das Office-Archiv überschreitet das Extraktionslimit.');
    if (!name.endsWith('/')) map.set(name, { method, compressedSize, uncompressedSize, localOffset });
    cursor = entryEnd;
  }
  return map;
}
function readZipEntry(buffer, entry) {
  const offset = entry.localOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) throw new Error('Office-Dateieintrag ist beschädigt.');
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const start = offset + 30 + nameLength + extraLength;
  const end = start + entry.compressedSize;
  if (start < 0 || end > buffer.length) throw new Error('Office-Dateieintrag ist abgeschnitten.');
  const compressed = buffer.subarray(start, end);
  let result;
  if (entry.method === 0) result = Buffer.from(compressed);
  else if (entry.method === 8) result = zlib.inflateRawSync(compressed, { maxOutputLength: MAX_ZIP_ENTRY_BYTES });
  else throw new Error('Office-Archiv verwendet eine nicht unterstützte ZIP-Kompression.');
  if (result.length !== entry.uncompressedSize || result.length > MAX_ZIP_ENTRY_BYTES) throw new Error('Office-Dateieintrag hat eine ungültige Größe.');
  return result.toString('utf8');
}
function paragraphText(xml, paragraphPattern, textPattern) {
  const result = [];
  const blockPattern = new RegExp('<' + paragraphPattern + '\\b[^>]*>([\\s\\S]*?)<\\/' + paragraphPattern + '\\s*>', 'gi');
  let block;
  while ((block = blockPattern.exec(xml)) !== null) {
    const values = collectXmlTag(block[1], textPattern);
    if (values.length) result.push(values.join(''));
  }
  return result;
}
function extractOfficeText(extension, buffer) {
  if (extension === '.rtf') return extractRtfText(buffer);
  const entries = readZipDirectory(buffer);
  const get = name => {
    const item = entries.get(name);
    return item ? readZipEntry(buffer, item) : '';
  };
  if (extension === '.docx') {
    const xml = get('word/document.xml');
    if (!xml) throw new Error('DOCX-Haupttext wurde nicht gefunden.');
    return cleanDocumentText(paragraphText(xml, 'w:p', 'w:t').join('\n'));
  }
  if (extension === '.odt') {
    const xml = get('content.xml');
    if (!xml) throw new Error('ODT-Inhalt wurde nicht gefunden.');
    const blocks = collectXmlTag(xml, 'text:p');
    return cleanDocumentText(blocks.join('\n'));
  }
  if (extension === '.pptx') {
    const slides = [...entries.keys()].filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => Number(a.match(/slide(\d+)/i)?.[1]) - Number(b.match(/slide(\d+)/i)?.[1]));
    if (!slides.length) throw new Error('PowerPoint-Folien wurden nicht gefunden.');
    return cleanDocumentText(slides.map((name, index) => {
      return ['Folie ' + (index + 1), ...collectXmlTag(get(name), 'a:t')].join('\n');
    }).join('\n\n'));
  }
  if (extension === '.xlsx') {
    const sharedXml = get('xl/sharedStrings.xml');
    const shared = sharedXml ? [...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si\s*>/gi)].map(match => collectXmlTag(match[1], 't').join('')) : [];
    const sheets = [...entries.keys()].filter(name => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
      .sort((a, b) => Number(a.match(/sheet(\d+)/i)?.[1]) - Number(b.match(/sheet(\d+)/i)?.[1]));
    if (!sheets.length) throw new Error('Tabellenblätter wurden nicht gefunden.');
    const output = [];
    for (const [sheetIndex, name] of sheets.entries()) {
      output.push('Tabellenblatt ' + (sheetIndex + 1));
      const xml = get(name);
      const rows = [...xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row\s*>/gi)];
      for (const row of rows) {
        const cells = [...row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c\s*>/gi)];
        const values = [];
        for (const cell of cells) {
          const ref = /\br="([^"]+)"/i.exec(cell[1])?.[1] || '';
          const type = /\bt="([^"]+)"/i.exec(cell[1])?.[1] || '';
          const raw = /<v\b[^>]*>([\s\S]*?)<\/v\s*>/i.exec(cell[2])?.[1] || '';
          let value = '';
          if (type === 's') value = shared[Number(decodeXml(raw))] || '';
          else if (type === 'inlineStr') value = collectXmlTag(cell[2], 't').join('');
          else value = decodeXml(raw);
          if (value) values.push((ref ? ref + ': ' : '') + value);
        }
        if (values.length) output.push(values.join(' | '));
      }
    }
    return cleanDocumentText(output.join('\n'));
  }
  throw new Error('Dieses Office-Format wird nicht unterstützt.');
}
async function extractPdfText(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = pdfjs.getDocument({
    data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: true, stopAtErrors: true, verbosity: 0,
  });
  const document = await loading.promise;
  const output = [];
  try {
    const pageLimit = Math.min(document.numPages, 80);
    for (let number = 1; number <= pageLimit; number += 1) {
      const page = await document.getPage(number);
      try {
        const content = await page.getTextContent();
        const lines = content.items.map(item => typeof item.str === 'string' ? item.str : '').filter(Boolean);
        if (lines.length) output.push('Seite ' + number + '\n' + lines.join(' '));
      } finally { page.cleanup(); }
      if (output.join('\n').length >= MAX_DOCUMENT_TEXT) break;
    }
    if (document.numPages > pageLimit) output.push('Weitere Seiten nicht eingelesen: ' + (document.numPages - pageLimit) + '.');
    return cleanDocumentText(output.join('\n\n'));
  } finally { await document.destroy().catch(() => undefined); }
}
async function readDocument(extension, buffer) {
  if (extension === '.pdf') {
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') throw new Error('PDF-Dateikopf ist ungültig.');
    return extractPdfText(buffer);
  }
  return extractOfficeText(extension, buffer);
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
  if (DOCUMENT_EXTENSIONS.has(extension)) {
    if (stat.size > MAX_DOCUMENT_BYTES) return { ...base, kind: 'document', note: 'Dokument ist größer als 25 MB und wurde nur als Dateireferenz importiert.' };
    if (LEGACY_OFFICE_EXTENSIONS.has(extension)) return { ...base, kind: 'document', note: 'Dieses alte Office-Binärformat wird nicht automatisch ausgelesen. Speichere es bitte als DOCX, XLSX oder PPTX.' };
    try {
      const buffer = await fs.readFile(realPath);
      const content = await readDocument(extension, buffer);
      if (!content) return { ...base, kind: 'document', note: 'Dokument enthält keinen maschinenlesbaren Text. Bei gescannten PDFs ist derzeit keine OCR integriert.' };
      return { ...base, kind: 'text', content, note: 'Dokumenttext extrahiert · ' + content.length.toLocaleString('de-DE') + ' Zeichen.' };
    } catch (error) {
      return { ...base, kind: 'document', note: 'Dokumenttext konnte nicht sicher extrahiert werden: ' + String(error.message || error).slice(0, 220) + '.' };
    }
  }
  return { ...base, kind: 'file', note: 'Datei wurde importiert; der Inhalt dieses Formats wird nicht automatisch ausgelesen.' };
}
module.exports = {
  readChatFile, readDocument, extractOfficeText, extractRtfText, readZipDirectory,
  MAX_TEXT_BYTES, MAX_IMAGE_BYTES, MAX_DOCUMENT_BYTES, MAX_DOCUMENT_TEXT, isSensitiveName,
};
