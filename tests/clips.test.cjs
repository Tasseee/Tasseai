'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseSrt, timestamp, normaliseRows, removeOverlaps, chunksOf, clipSrt, cleanName,
  visualSampleInterval, createVisualCandidates, sampleTranscriptForContext, snapClipToSpeech, selectDiverseCandidates, applyRankingFactors, buildSubtitleFilter, buildVerticalFilter, wrapSubtitleBlocks, buildTikTokPostGuide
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


test('video context sampling covers the whole transcript and includes informative moments', () => {
  const segments = Array.from({ length: 140 }, (_, index) => ({
    start: index * 2,
    end: index * 2 + 1,
    text: index === 86
      ? 'Und dann kam plötzlich die unerwartete Wendung, deshalb hat niemand damit gerechnet!'
      : 'Kurzer Satz ' + index,
  }));
  const sampled = sampleTranscriptForContext(segments, 70);
  assert.equal(sampled.length, 70);
  assert.equal(sampled[0].start, 0);
  assert.equal(sampled[sampled.length - 1].start, 278);
  assert.ok(sampled.some(item => item.start === 172));
  assert.deepEqual(sampled.map(item => item.start), [...sampled.map(item => item.start)].sort((a, b) => a - b));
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


test('visualSampleInterval respects the requested cadence and caps long recordings', () => {
  assert.equal(visualSampleInterval(60, 2, 180), 2);
  assert.equal(visualSampleInterval(3600, 2, 180), 20);
  assert.equal(visualSampleInterval(3000, 2, 360), 3000 / 360, '50-minute videos get a denser frame sample than the old 180-frame cap');
  assert.equal(visualSampleInterval(60, 99, 180), 20);
});

test('createVisualCandidates maps actual frame timestamps into bounded clips', () => {
  const candidates = createVisualCandidates([
    { frame_index: 2, title: 'Unerwarteter Fund', reason: 'Ein seltener Gegenstand erscheint.', event_type: 'discovery', score: 88 },
    { frame_index: 99, title: 'Nicht existierendes Bild', reason: 'Ungültiger Index.', event_type: 'other', score: 99 },
    { frame_index: 1, title: 'Zu schwach', reason: 'Nichts klar Erkennbares.', event_type: 'other', score: 20 },
  ], [
    { index: 1, time: 5 },
    { index: 2, time: 35 },
  ], 120, 15, 45, 'gaming');
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].source, 'visual');
  assert.equal(candidates[0].eventType, 'discovery');
  assert.equal(candidates[0].score, 88);
  assert.equal(candidates[1].score, 20, 'weak candidates stay scored and are filtered only during final selection');
  assert.equal(candidates[0].start, 21.5);
  assert.equal(candidates[0].end, 51.5);
  assert.deepEqual(candidates[0].hashtags, ['Gaming', 'Minecraft']);
});


test('speech alignment snaps cuts to nearby utterance boundaries without changing requested duration bounds', () => {
  const segments = [
    { start: 8.8, end: 11.2, text: 'Also, das war der Anfang.' },
    { start: 28.1, end: 32.0, text: 'Und genau deshalb hat es funktioniert!' },
  ];
  const aligned = snapClipToSpeech({ id: 'a', start: 10, end: 30, score: 88 }, segments, 20, 45, 100);
  assert.ok(aligned.start <= 10);
  assert.ok(aligned.end >= 30);
  assert.ok(aligned.speechAligned);
  assert.equal(aligned.speechAligned, true);
  assert.ok(aligned.end - aligned.start >= 20);
  assert.ok(aligned.end - aligned.start <= 45);

  const tooLong = snapClipToSpeech({ id: 'b', start: 10, end: 30, score: 80 }, segments, 20, 22, 100);
  assert.ok(tooLong.end - tooLong.start >= 20);
  assert.ok(tooLong.end - tooLong.start <= 22);
});

test('candidate selection spreads equally strong clips across the full video', () => {
  const rows = [
    { id: 'early-best', start: 10, end: 30, score: 95 },
    { id: 'early-nearby', start: 36, end: 56, score: 91 },
    { id: 'middle', start: 130, end: 150, score: 82 },
    { id: 'late', start: 260, end: 280, score: 80 },
  ];
  const selected = selectDiverseCandidates(rows, 3, 300);
  assert.equal(selected.length, 3);
  assert.ok(selected.some(item => item.id === 'middle' || item.id === 'late'));
  assert.deepEqual(selected.map(item => item.score), [95, 82, 80], 'results are shown in overall suitability order');
  assert.deepEqual(selected.map(item => item.rank), [1, 2, 3]);
});

test('candidate selection keeps only suitable results and respects the requested top count', () => {
  const rows = [
    { id: 'strong', start: 5, end: 25, score: 94 },
    { id: 'good', start: 180, end: 205, score: 78 },
    { id: 'weak', start: 90, end: 115, score: 59 },
    { id: 'poor', start: 260, end: 285, score: 42 },
  ];
  const selected = selectDiverseCandidates(rows, 1, 300);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].id, 'strong');
  assert.equal(selected[0].rank, 1);
  assert.deepEqual(selectDiverseCandidates(rows, 5, 300).map(item => item.id), ['strong', 'good']);
});

test('second-pass ranking combines score dimensions into a transparent overall suitability score', () => {
  const result = applyRankingFactors(
    { id: 'ranked', score: 80, title: 'Guter Moment' },
    { hook: 100, context: 90, payoff: 100, pacing: 80, standalone: 90, note: 'Klarer Einstieg und starker Abschluss.' }
  );
  assert.equal(result.initialScore, 80);
  assert.equal(result.scoreFactors.hook, 100);
  assert.equal(result.scoreNote, 'Klarer Einstieg und starker Abschluss.');
  assert.ok(result.score > 90);
  assert.ok(result.score <= 100);
});

test('subtitle filter accepts only a safe SRT basename and can be combined with vertical rendering', () => {
  const filter = buildSubtitleFilter('01-captions.srt');
  assert.match(filter, /FontSize=48/);
  assert.match(filter, /MarginV=245/);
  assert.throws(() => buildSubtitleFilter('../outside.srt'), /Dateiname ist ungültig/);
  assert.throws(() => buildSubtitleFilter('folder\\captions.srt'), /Dateiname ist ungültig/);
  assert.match(buildVerticalFilter('', filter), /subtitles=filename='01-captions.srt'/);
});

test('subtitle blocks use readable line lengths and retain every source word', () => {
  const text = 'Das ist ein ziemlich langer Satz für einen mobilen TikTok Untertitel der trotzdem gut lesbar bleiben soll.';
  const blocks = wrapSubtitleBlocks(text, 28, 2);
  assert.ok(blocks.length >= 2);
  for (const block of blocks) {
    const lines = block.split('\n');
    assert.ok(lines.length <= 2);
    assert.ok(lines.every(line => line.length <= 28));
  }
  assert.equal(blocks.join(' ').replace(/\s+/g, ' '), text);
});

test('clip SRT splits long captions into timed readable blocks without losing words', () => {
  const source = 'Das ist ein ziemlich langer Satz für einen mobilen TikTok Untertitel der trotzdem gut lesbar bleiben soll.';
  const srt = clipSrt([{ start: 0, end: 4, text: source }], 0, 4);
  assert.ok((srt.match(/--> /g) || []).length >= 2);
  for (const line of srt.split(/\r?\n/).filter(line => line && !/^\d+$/.test(line) && !line.includes('-->'))) {
    assert.ok(line.length <= 34);
  }
  for (const word of source.split(' ')) assert.ok(srt.includes(word));
});

test('TikTok post package contains titles, hashtags and a manual-only publishing checklist', () => {
  const guide = buildTikTokPostGuide([
    {
      fileName: '01-minecraft-win.mp4',
      coverFileName: '01-minecraft-win-cover.jpg',
      srtFileName: '01-minecraft-win.srt',
      title: 'Unerwarteter Sieg',
      caption: 'Der letzte Moment war knapp!',
      hashtags: ['Minecraft', '#HugoSMP', 'Gaming'],
      burnedInSubtitles: true,
    },
  ]);
  assert.match(guide, /01-minecraft-win\.mp4/);
  assert.match(guide, /Unerwarteter Sieg/);
  assert.match(guide, /#Minecraft #HugoSMP #Gaming/);
  assert.match(guide, /Erst nach deiner eigenen Kontrolle/);
  assert.match(guide, /lädt nicht automatisch hoch/);
});
