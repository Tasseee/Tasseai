'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const FORMATS = {
  docx: { extension: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  pdf: { extension: 'pdf', mime: 'application/pdf' },
  pptx: { extension: 'pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  xlsx: { extension: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
};
function xmlEscape(value) {
  return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
function safeStem(value) {
  let name = path.basename(String(value || 'tasse-ai-artefakt')).replace(/\.[^.]*$/, '');
  name = name.normalize('NFKC').replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').replace(/[. ]+$/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 72);
  if (!name || /^\.{1,2}$/.test(name)) name = 'tasse-ai-artefakt';
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(name)) name = 'datei-' + name;
  return name;
}
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let n = i;
    for (let b = 0; b < 8; b += 1) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    table[i] = n >>> 0;
  }
  return table;
})();
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function zipEntries(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  const names = Object.keys(entries);
  for (const name of names) {
    const filename = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(entries[name]) ? entries[name] : Buffer.from(String(entries[name]), 'utf8');
    const compressed = zlib.deflateRawSync(raw, { level: 6 });
    const crc = crc32(raw);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x0800, 6);
    header.writeUInt16LE(8, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(33, 12);
    header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(raw.length, 22);
    header.writeUInt16LE(filename.length, 26);
    header.writeUInt16LE(0, 28);
    local.push(header, filename, compressed);
    const row = Buffer.alloc(46);
    row.writeUInt32LE(0x02014b50, 0);
    row.writeUInt16LE(20, 4);
    row.writeUInt16LE(20, 6);
    row.writeUInt16LE(0x0800, 8);
    row.writeUInt16LE(8, 10);
    row.writeUInt16LE(0, 12);
    row.writeUInt16LE(33, 14);
    row.writeUInt32LE(crc, 16);
    row.writeUInt32LE(compressed.length, 20);
    row.writeUInt32LE(raw.length, 24);
    row.writeUInt16LE(filename.length, 28);
    row.writeUInt16LE(0, 30);
    row.writeUInt16LE(0, 32);
    row.writeUInt16LE(0, 34);
    row.writeUInt16LE(0, 36);
    row.writeUInt32LE(0, 38);
    row.writeUInt32LE(offset, 42);
    central.push(row, filename);
    offset += header.length + filename.length + compressed.length;
  }
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat(local.concat(central, [end]));
}
function cleanText(value) {
  return String(value || '').replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)').replace(/[*_~]/g, '')
    .replace(new RegExp(String.fromCharCode(96), 'g'), '').replace(/<[^>]*>/g, '').trim();
}
function parseLines(content) {
  const lines = String(content || '').replace(/\r\n/g, '\n').split('\n');
  const output = [];
  let inCode = false;
  for (const line of lines) {
    const text = line.trimEnd();
    if (new RegExp('^\\s*' + String.fromCharCode(96).repeat(3)).test(text)) { inCode = !inCode; continue; }
    if (!text.trim()) { output.push({ type: 'blank', text: '' }); continue; }
    const heading = /^(#{1,6})\s+(.+)$/.exec(text.trim());
    if (!inCode && heading) output.push({ type: 'heading', level: heading[1].length, text: heading[2] });
    else if (!inCode && /^\s*[-*+]\s+/.test(text)) output.push({ type: 'bullet', text: text.replace(/^\s*[-*+]\s+/, '') });
    else if (!inCode && /^\s*\|?[\s:|-]+\|?\s*$/.test(text)) continue;
    else if (!inCode && /^\s*\|/.test(text)) output.push({ type: 'body', text: text.trim().replace(/^\||\|$/g, '').split('|').map(v => v.trim()).join('  ·  ') });
    else output.push({ type: inCode ? 'code' : 'body', text: text.replace(/^\s*>\s?/, '') });
  }
  return output;
}
function docxEntries(title, content) {
  const blocks = parseLines(content);
  const paragraphs = [];
  if (!(blocks[0] && blocks[0].type === 'heading') && title) {
    paragraphs.push('<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="36"/><w:color w:val="514A91"/></w:rPr><w:t>' + xmlEscape(title) + '</w:t></w:r></w:p>');
  }
  for (const block of blocks) {
    if (block.type === 'blank') { paragraphs.push('<w:p/>'); continue; }
    const heading = block.type === 'heading';
    const size = heading ? (block.level === 1 ? 30 : 25) : (block.type === 'code' ? 18 : 22);
    const value = cleanText(block.type === 'bullet' ? '• ' + block.text : block.text);
    const props = heading ? '<w:pPr><w:pStyle w:val="Heading' + Math.min(3, block.level) + '"/></w:pPr>' : '<w:pPr><w:spacing w:after="100"/></w:pPr>';
    paragraphs.push('<w:p>' + props + '<w:r><w:rPr><w:rFonts w:ascii="Aptos" w:hAnsi="Aptos"/>' + (heading ? '<w:b/>' : '') + '<w:sz w:val="' + size + '"/></w:rPr><w:t xml:space="preserve">' + xmlEscape(value) + '</w:t></w:r></w:p>');
  }
  const document = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paragraphs.join('') + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>';
  const styles = '<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/></w:style></w:styles>';
  return {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': document,
    'word/styles.xml': styles,
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>',
  };
}
function asciiPdf(text) {
  return cleanText(text).normalize('NFKD').replace(/[äÄ]/g, 'a').replace(/[öÖ]/g, 'o').replace(/[üÜ]/g, 'u')
    .replace(/ß/g, 'ss').replace(/[–—]/g, '-').replace(/[“”„]/g, '"').replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}
function wrapText(text, width) {
  const words = cleanText(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line && line.length + word.length + 1 > width) { lines.push(line); line = word; }
    else line += (line ? ' ' : '') + word;
  }
  if (line) lines.push(line);
  return lines;
}
function pdfBuffer(title, content) {
  const blocks = parseLines(content).filter(b => b.type !== 'blank');
  const rows = [];
  if (!(blocks[0] && blocks[0].type === 'heading') && title) rows.push({ type: 'heading', text: title });
  for (const block of blocks) {
    for (const text of wrapText((block.type === 'bullet' ? '• ' : '') + block.text, 90)) rows.push({ type: block.type, text: asciiPdf(text) });
  }
  if (!rows.length) rows.push({ type: 'body', text: ' ' });
  const pages = [];
  for (let i = 0; i < rows.length; i += 47) pages.push(rows.slice(i, i + 47));
  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = '<< /Type /Pages /Kids [' + pages.map((p, i) => (4 + i * 2) + ' 0 R').join(' ') + '] /Count ' + pages.length + ' >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((page, i) => {
    const pageId = 4 + i * 2;
    const streamId = pageId + 1;
    let y = 790;
    const commands = [];
    for (const row of page) {
      const heading = row.type === 'heading';
      commands.push('BT /F1 ' + (heading ? 16 : row.type === 'code' ? 8 : 10) + ' Tf 48 ' + y + ' Td (' + row.text + ') Tj ET');
      y -= heading ? 23 : 15;
    }
    const stream = commands.join('\n');
    objects[pageId] = '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + streamId + ' 0 R >>';
    objects[streamId] = '<< /Length ' + Buffer.byteLength(stream, 'ascii') + ' >>\nstream\n' + stream + '\nendstream';
  });
  let output = '%PDF-1.7\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [0];
  for (let i = 1; i < objects.length; i += 1) {
    offsets[i] = Buffer.byteLength(output, 'binary');
    output += i + ' 0 obj\n' + objects[i] + '\nendobj\n';
  }
  const xref = Buffer.byteLength(output, 'binary');
  output += 'xref\n0 ' + objects.length + '\n0000000000 65535 f \n';
  for (let i = 1; i < objects.length; i += 1) output += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  output += 'trailer\n<< /Size ' + objects.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
  return Buffer.from(output, 'binary');
}

function parseCsvMatrix(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const count = delimiter => (firstLine.match(new RegExp(delimiter === '\t' ? '\\t' : delimiter, 'g')) || []).length;
  const delimiter = [';', '\t', ','].sort((a, b) => count(b) - count(a))[0];
  if (!count(delimiter)) return null;
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
      if (rows.length >= 501) break;
    } else cell += char;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  const normalized = rows.filter(line => line.some(value => String(value).trim())).slice(0, 501).map(line => line.slice(0, 32));
  if (normalized.length < 2 || normalized[0].length < 2) return null;
  const width = normalized[0].length;
  if (!normalized.some(line => line.length > 1)) return null;
  return normalized.map(line => Array.from({ length: width }, (_, index) => line[index] == null ? '' : String(line[index])));
}

function workbookRows(content) {
  const text = String(content || '');
  try {
    const data = JSON.parse(text);
    if (Array.isArray(data) && data.length && data.every(row => row && typeof row === 'object' && !Array.isArray(row))) {
      const headers = Array.from(new Set(data.slice(0, 500).flatMap(row => Object.keys(row)))).slice(0, 32);
      return [headers, ...data.slice(0, 500).map(row => headers.map(key => row[key] == null ? '' : typeof row[key] === 'object' ? JSON.stringify(row[key]) : String(row[key])))];
    }
  } catch {}
  const csvRows = parseCsvMatrix(text);
  if (csvRows) return csvRows;
  const tableLines = text.split(/\r?\n/).filter(line => /^\s*\|.*\|\s*$/.test(line));
  if (tableLines.length >= 2) {
    const rows = tableLines.filter(line => !/^\s*\|?[\s:|-]+\|?\s*$/.test(line))
      .map(line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cleanText(cell.trim())));
    if (rows.length >= 2) return rows.slice(0, 501).map(row => row.slice(0, 32));
  }
  return parseLines(text).filter(row => row.type !== 'blank').slice(0, 500)
    .map(row => [row.type === 'heading' ? '# '.repeat(Math.max(1, row.level)) + cleanText(row.text) : cleanText(row.text)]);
}
function columnName(index) {
  let n = index + 1;
  let label = '';
  while (n > 0) { const remainder = (n - 1) % 26; label = String.fromCharCode(65 + remainder) + label; n = Math.floor((n - 1) / 26); }
  return label;
}
function xlsxEntries(title, content) {
  const rows = workbookRows(content);
  const data = rows.map((row, ri) => '<row r="' + (ri + 1) + '">' + row.map((value, ci) => {
    const ref = columnName(ci) + (ri + 1);
    const numeric = String(value).trim() !== '' && Number.isFinite(Number(value));
    return numeric ? '<c r="' + ref + '"><v>' + Number(value) + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEscape(value) + '</t></is></c>';
  }).join('') + '</row>').join('');
  return {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xmlEscape(safeStem(title).slice(0, 31) || 'Tasse AI') + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="18"/><sheetData>' + data + '</sheetData></worksheet>',
  };
}
function pptShape(id, name, x, y, w, h, text, size, bold) {
  return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + xmlEscape(name) + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + w + '" cy="' + h + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/><a:p><a:r><a:rPr lang="de-DE" sz="' + size + '"' + (bold ? ' b="1"' : '') + '/><a:t xml:space="preserve">' + xmlEscape(cleanText(text)) + '</a:t></a:r></a:p></p:txBody></p:sp>';
}
function pptxEntries(title, content) {
  const blocks = parseLines(content).filter(b => b.type !== 'blank');
  const slides = [];
  let current = { title: String(title || 'Tasse AI'), lines: [] };
  for (const block of blocks) {
    if (block.type === 'heading' && block.level <= 2 && current.lines.length) {
      slides.push(current);
      current = { title: cleanText(block.text), lines: [] };
    } else if (block.type === 'heading' && !current.lines.length) current.title = cleanText(block.text);
    else current.lines.push(cleanText(block.type === 'bullet' ? '• ' + block.text : block.text));
    if (current.lines.length >= 12) { slides.push(current); current = { title: 'Fortsetzung', lines: [] }; }
  }
  if (current.lines.length || !slides.length) slides.push(current);
  const pages = slides.slice(0, 40);
  const slideIds = pages.map((s, i) => '<p:sldId id="' + (256 + i) + '" r:id="rId' + (i + 2) + '"/>').join('');
  const relationships = '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' +
    pages.map((s, i) => '<Relationship Id="rId' + (i + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + (i + 1) + '.xml"/>').join('');
  const entries = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' + pages.map((s, i) => '<Override PartName="/ppt/slides/slide' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>').join('') + '</Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>',
    'ppt/presentation.xml': '<?xml version="1.0" encoding="UTF-8"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>' + slideIds + '</p:sldIdLst><p:sldSz cx="12192000" cy="6858000" type="wide"/></p:presentation>',
    'ppt/_rels/presentation.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + relationships + '</Relationships>',
    'ppt/slideMasters/slideMaster1.xml': '<?xml version="1.0" encoding="UTF-8"?><p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvGrpSpPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="hlink"/><p:sldLayoutIdLst><p:sldLayoutId id="1" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>',
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>',
    'ppt/slideLayouts/slideLayout1.xml': '<?xml version="1.0" encoding="UTF-8"?><p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvGrpSpPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>',
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>',
  };
  pages.forEach((page, i) => {
    const title = pptShape(2, 'Titel', 685800, 457200, 10820400, 1150000, page.title, 3000, true);
    const body = page.lines.slice(0, 24).map(line => '<a:p><a:r><a:rPr lang="de-DE" sz="1800"/><a:t xml:space="preserve">' + xmlEscape(line) + '</a:t></a:r></a:p>').join('');
    const content = '<p:sp><p:nvSpPr><p:cNvPr id="3" name="Inhalt"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="800100" y="1905000"/><a:ext cx="10515600" cy="4300000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>' + body + '</p:txBody></p:sp>';
    entries['ppt/slides/slide' + (i + 1) + '.xml'] = '<?xml version="1.0" encoding="UTF-8"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvGrpSpPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' + title + content + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
    entries['ppt/slides/_rels/slide' + (i + 1) + '.xml.rels'] = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>';
  });
  return entries;
}
function createExportBuffer(format, title, content) {
  const key = String(format || '').toLowerCase().replace(/^\./, '');
  if (!FORMATS[key]) throw new Error('Dieses Exportformat wird nicht unterstützt.');
  if (typeof content !== 'string' || content.length > 2000000) throw new Error('Der Artefaktinhalt ist ungültig oder zu groß.');
  const safeTitle = String(title || 'Tasse AI Artefakt').trim().slice(0, 200);
  if (key === 'pdf') return pdfBuffer(safeTitle, content);
  const entries = key === 'docx' ? docxEntries(safeTitle, content) : key === 'pptx' ? pptxEntries(safeTitle, content) : xlsxEntries(safeTitle, content);
  return zipEntries(entries);
}
async function saveArtifactExport(input, dialog, parentWindow, downloadsDirectory) {
  if (!input || typeof input !== 'object') throw new Error('Exportdaten sind ungültig.');
  const format = String(input.format || '').toLowerCase().replace(/^\./, '');
  const spec = FORMATS[format];
  if (!spec) throw new Error('Dieses Exportformat wird nicht unterstützt.');
  const title = String(input.title || 'Tasse AI Artefakt').trim().slice(0, 200);
  const buffer = createExportBuffer(format, title, input.content);
  const fileName = safeStem(title || 'Tasse AI Artefakt') + '.' + spec.extension;
  const result = await dialog.showSaveDialog(parentWindow, {
    title: format.toUpperCase() + '-Artefakt speichern',
    defaultPath: path.join(downloadsDirectory, fileName),
    buttonLabel: 'Datei speichern',
    filters: [{ name: format.toUpperCase() + '-Datei', extensions: [spec.extension] }],
  });
  if (result.canceled || !result.filePath) return null;
  const targetPath = path.join(path.dirname(path.resolve(result.filePath)), safeStem(path.basename(result.filePath)) + '.' + spec.extension);
  await fs.writeFile(targetPath, buffer, { mode: 0o600 });
  const stat = await fs.stat(targetPath);
  return { fileName: path.basename(targetPath), filePath: targetPath, sizeBytes: stat.size, format, mime: spec.mime };
}
module.exports = { FORMATS, safeStem, zipEntries, parseLines, workbookRows, createExportBuffer, saveArtifactExport };
