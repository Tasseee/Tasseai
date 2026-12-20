'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createExportBuffer, workbookRows } = require('../electron/document-export.cjs');

test('DOCX, PPTX und XLSX werden als Office-Open-XML-ZIP-Pakete erzeugt', () => {
  for (const format of ['docx', 'pptx', 'xlsx']) {
    const result = createExportBuffer(format, 'Tasse Übersicht', '# Titel\n\nEine Zeile: Grüße aus Köln.');
    assert.equal(result.subarray(0, 4).toString('hex'), '504b0304');
    assert.ok(result.length > 400);
  }
});
test('PDF-Export erzeugt eine vollständige PDF-Datei', () => {
  const result = createExportBuffer('pdf', 'Bericht', '# Titel\n\nText mit Umlauten äöü und ß.');
  assert.equal(result.subarray(0, 8).toString('ascii'), '%PDF-1.7');
  assert.ok(result.toString('binary').includes('%%EOF'));
});
test('XLSX erkennt Markdown-Tabellen, JSON-Datensätze und rohe CSV-Dateien', () => {
  assert.deepEqual(workbookRows('| Name | Wert |\n| --- | ---: |\n| A | 12 |'), [['Name', 'Wert'], ['A', '12']]);
  assert.deepEqual(workbookRows('[{"name":"A","count":2}]'), [['name', 'count'], ['A', '2']]);
  assert.deepEqual(workbookRows('Name;Notiz;Wert\nA;erste Zeile;4'), [['Name', 'Notiz', 'Wert'], ['A', 'erste Zeile', '4']]);
});
