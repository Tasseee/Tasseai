'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseSrt, timestamp, normaliseRows, removeOverlaps, chunksOf, clipSrt, cleanName
} = require('../electron/clip-studio.cjs');

test('parseSrt liest Zeitstempel, Text und Komma-/Punktformat', () => {
  const result = parseSrt('\uFEFF1\r\n00:00:01,250 --> 00:00:02,750\r\nHallo <i>Welt</i>\r\n\r\n2\r\n00:00:03.000 --> 00:00:04.500\r\nNoch ein Satz');
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], { start: 1.25, end: 2.75, text: 'Hallo Welt' });
  assert.equal(result[1].start, 3);
});

test('parseSrt ignoriert defekte oder leere Untertitel', () => {
  assert.deepEqual(parseSrt('keine Untertitel\n\n00:00:03,000 --> 00:00:02,000\nfalsch'), []);
});

test('timestamp formatiert Millisekunden und Stunden stabil', () => {
  assert.equal(timestamp(61.234), '00:01:01,234');
  assert.equal(timestamp(3661.007), '01:01:01,007');
});

test('chunksOf teilt lange Transkripte, ohne Segmente zu verlieren', () => {
  const input = Array.from({ length: 160 }, (_, i) => ({ start: i * 5, end: i * 5 + 2, text: 'Satz ' + i }));
  const chunks = chunksOf(input);
  assert.ok(chunks.length > 1);
  assert.equal(chunks.reduce((sum, item) => sum + item.segments.length, 0), input.length);
});

test('normaliseRows begrenzt Clipdauer, Zeiten, Hashtags und Textfelder', () => {
  const rows = normaliseRows([{
    start_seconds: 18, end_seconds: 200, title: '  Highlight  ', reason: 'Grund',
    score: 120, caption: 'Caption', hashtags: ['#Minecraft!', ' #HugoSMP ', '###Minecraft']
  }], { start: 10, end: 80 }, 120, 20, 60);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].end - rows[0].start <= 60.001);
  assert.ok(rows[0].start >= 0);
  assert.equal(rows[0].score, 100);
  assert.deepEqual(rows[0].hashtags, ['Minecraft', 'HugoSMP']);
});

test('normaliseRows verwirft Zeitstempel außerhalb des Quellvideos', () => {
  const rows = normaliseRows([
    { start_seconds: 500, end_seconds: 540, title: 'Outside' },
    { start_seconds: -50, end_seconds: -20, title: 'Negative' }
  ], { start: 10, end: 50 }, 100, 15, 60);
  assert.equal(rows.length, 0);
});

test('removeOverlaps behält bei stark überlappenden Clips den höher bewerteten', () => {
  const rows = [
    { id: 'a', start: 10, end: 50, score: 60 },
    { id: 'b', start: 12, end: 52, score: 90 },
    { id: 'c', start: 80, end: 110, score: 75 }
  ];
  const output = removeOverlaps(rows);
  assert.deepEqual(output.map(x => x.id), ['b', 'c']);
});

test('clipSrt schneidet Untertitel auf Clipgrenzen und verschiebt Zeiten', () => {
  const text = clipSrt([
    { start: 4, end: 8, text: 'Anfang' },
    { start: 9, end: 14, text: 'Mitte' },
    { start: 18, end: 25, text: 'Ende' }
  ], 7, 20);
  assert.match(text, /00:00:00,000 --> 00:00:01,000/);
  assert.match(text, /00:00:02,000 --> 00:00:07,000/);
  assert.match(text, /00:00:11,000 --> 00:00:13,000/);
  assert.equal((text.match(/^\d+$/gm) || []).length, 3);
});

test('cleanName entfernt ungültige Dateinamenzeichen', () => {
  assert.equal(cleanName('../mein:clip?'), '..-mein-clip');
  assert.equal(cleanName(''), 'clip');
});
