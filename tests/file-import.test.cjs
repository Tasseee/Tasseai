'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { readChatFile, extractOfficeText, extractRtfText, MAX_DOCUMENT_BYTES } = require('../electron/file-import.cjs');

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const [name, text] of Object.entries(entries)) {
    const fileName = Buffer.from(name);
    const plain = Buffer.from(text);
    const compressed = zlib.deflateRawSync(plain);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(plain.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    localParts.push(local, fileName, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(plain.length, 24);
    central.writeUInt16LE(fileName.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, fileName);
    offset += local.length + fileName.length + compressed.length;
  }
  const centralSize = centralParts.reduce((sum, item) => sum + item.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(entries).length, 8);
  end.writeUInt16LE(Object.keys(entries).length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

test('importiert Textdateien samt Inhalt', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-'));
  try {
    const file = path.join(dir, 'notiz.md');
    await fs.writeFile(file, '# Hallo Tasse', 'utf8');
    const result = await readChatFile(file);
    assert.equal(result.kind, 'text');
    assert.equal(result.content, '# Hallo Tasse');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('importiert Bilder als begrenzte Base64-Anhänge', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-image-'));
  try {
    const file = path.join(dir, 'bild.png');
    await fs.writeFile(file, Buffer.from([137,80,78,71,13,10,26,10]));
    const result = await readChatFile(file);
    assert.equal(result.kind, 'image');
    assert.equal(result.mimeType, 'image/png');
    assert.equal(Buffer.from(result.base64, 'base64').length, 8);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
test('importiert unbekannte Endungen als Referenz und liest Secret-Dateien nicht ein', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-other-'));
  try {
    const binary = path.join(dir, 'archive.7z');
    const secret = path.join(dir, '.env');
    await fs.writeFile(binary, Buffer.from([0,1,2,3]));
    await fs.writeFile(secret, 'API_KEY=not-for-model');
    const generic = await readChatFile(binary);
    const protectedFile = await readChatFile(secret);
    assert.equal(generic.kind, 'file');
    assert.equal(protectedFile.kind, 'file');
    assert.equal('content' in protectedFile, false);
    assert.match(protectedFile.note, /Sicherheitsgründen/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('RTF text import strips formatting while preserving text and paragraphs', () => {
  const text = extractRtfText(Buffer.from('{\\rtf1\\ansi Hallo \\b Tasse\\b0\\par Zweite Zeile}', 'latin1'));
  assert.match(text, /Hallo/);
  assert.match(text, /Tasse/);
  assert.match(text, /Zweite Zeile/);
});

test('DOCX archive import extracts paragraph text without exposing archive metadata', () => {
  const buffer = makeZip({
    'word/document.xml': '<w:document xmlns:w="x"><w:body><w:p><w:r><w:t>Projekt</w:t></w:r></w:p><w:p><w:r><w:t>Zusammenfassung</w:t></w:r></w:p></w:body></w:document>',
    'word/styles.xml': '<w:styles/>',
  });
  const text = extractOfficeText('.docx', buffer);
  assert.match(text, /Projekt/);
  assert.match(text, /Zusammenfassung/);
  assert.doesNotMatch(text, /styles.xml/);
});

test('PPTX and XLSX import preserve slide order and cell values', () => {
  const pptx = makeZip({
    'ppt/slides/slide2.xml': '<p:sld><a:t>Zweite Folie</a:t></p:sld>',
    'ppt/slides/slide1.xml': '<p:sld><a:t>Erste Folie</a:t></p:sld>',
  });
  const slides = extractOfficeText('.pptx', pptx);
  assert.ok(slides.indexOf('Erste Folie') < slides.indexOf('Zweite Folie'));
  const xlsx = makeZip({
    'xl/sharedStrings.xml': '<sst><si><t>Name</t></si><si><t>Wert</t></si></sst>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1"><v>42</v></c></row><row><c r="A2" t="inlineStr"><is><t>Tasse</t></is></c><c r="B2" t="s"><v>1</v></c></row></sheetData></worksheet>',
  });
  const sheet = extractOfficeText('.xlsx', xlsx);
  assert.match(sheet, /A1: Name/);
  assert.match(sheet, /B1: 42/);
  assert.match(sheet, /Tasse/);
  assert.match(sheet, /Wert/);
});

test('malformed office archives fail closed and old binary Office formats are not misread', async () => {
  assert.throws(() => extractOfficeText('.docx', Buffer.from('not a zip')), /ZIP/);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-legacy-'));
  try {
    const file = path.join(dir, 'alt.doc');
    await fs.writeFile(file, Buffer.from([0,1,2,3]));
    const result = await readChatFile(file);
    assert.equal(result.kind, 'document');
    assert.match(result.note, /altes Office-Binärformat/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('large documents are not automatically extracted', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-import-large-'));
  try {
    const file = path.join(dir, 'zu-gross.pdf');
    await fs.writeFile(file, Buffer.alloc(MAX_DOCUMENT_BYTES + 1, 0));
    const result = await readChatFile(file);
    assert.equal(result.kind, 'document');
    assert.match(result.note, /25 MB/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});
