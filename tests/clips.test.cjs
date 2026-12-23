'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  ClipStudioService, parseSrt, timestamp, normaliseRows, removeOverlaps, chunksOf, clipSrt, cleanName,
  visualSampleInterval, recommendVisualFrameBudget, createVisualCandidates, sampleTranscriptForContext, snapClipToSpeech, selectDiverseCandidates, applyRankingFactors, buildSubtitleFilter, buildVerticalFilter, wrapSubtitleBlocks, buildTikTokPostGuide,
  createPacingEditList, buildPacingFilterComplex, mapOriginalTimeToEditedTime, clipSrtWithCuts, buildKaraokeAss, parseSceneChanges,
  scoreAudioDynamics, scoreAudioWindow, calculateFeedbackAdjustment, applyAudioAndFeedback, analysePcmWave, shouldImportYouTubeCaptions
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

test('only YouTube URLs attempt YouTube caption import; Twitch VODs use local Whisper', () => {
  assert.equal(shouldImportYouTubeCaptions('https://www.youtube.com/watch?v=AbC123_defG'), true);
  assert.equal(shouldImportYouTubeCaptions('https://www.twitch.tv/videos/2964056095'), false);
  assert.equal(shouldImportYouTubeCaptions('https://clips.twitch.tv/SomeClipSlug_123'), false);
  assert.equal(shouldImportYouTubeCaptions('not-a-video-url'), false);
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


test('Clip Studio uses the hardware profile and safely falls back when telemetry is unavailable', async () => {
  const hardwareService = { inspect: async () => ({ recommendation: 'small' }) };
  const studio = new ClipStudioService(path.join(os.tmpdir(), 'tasse-test-clip-studio'), {}, hardwareService);
  assert.equal(await studio.getVisualFrameBudget(), 180);

  const failingStudio = new ClipStudioService(
    path.join(os.tmpdir(), 'tasse-test-clip-studio-fallback'),
    {},
    { inspect: async () => { throw new Error('telemetry unavailable'); } },
  );
  assert.equal(await failingStudio.getVisualFrameBudget(), 360);

  const noTelemetryStudio = new ClipStudioService(path.join(os.tmpdir(), 'tasse-test-clip-studio-default'), {});
  assert.equal(await noTelemetryStudio.getVisualFrameBudget(), 360);
});

test('Clip analysis checks the selected local text model before inspecting or transcribing a video', async () => {
  const calls = [];
  const offline = new ClipStudioService(
    path.join(os.tmpdir(), 'tasse-test-ollama-offline'),
    { health: async () => ({ ok: false, models: [] }) },
  );
  offline.inspectVideo = async () => { calls.push('inspect'); return { name: 'clip.mp4', duration: 30 }; };
  offline.status = async () => ({ ready: true });
  await assert.rejects(
    offline.startAnalysis({ videoPath: 'clip.mp4', model: 'qwen3:4b', visual: false }, () => {}),
    /Ollama ist unter http:\/\/127\.0\.0\.1:11434 nicht erreichbar/,
  );
  assert.deepEqual(calls, []);

  const missing = new ClipStudioService(
    path.join(os.tmpdir(), 'tasse-test-ollama-model-missing'),
    { health: async () => ({ ok: true, models: [{ name: 'llama3:8b' }] }) },
  );
  missing.inspectVideo = async () => { calls.push('inspect-missing'); return { name: 'clip.mp4', duration: 30 }; };
  missing.status = async () => ({ ready: true });
  await assert.rejects(
    missing.startAnalysis({ videoPath: 'clip.mp4', model: 'qwen3:4b', visual: false }, () => {}),
    /Text-Modell „qwen3:4b“ ist nicht installiert/,
  );
  assert.deepEqual(calls, []);
});

test('visual frame budget scales with the detected hardware tier', () => {
  assert.equal(recommendVisualFrameBudget('small'), 180);
  assert.equal(recommendVisualFrameBudget('balanced'), 240);
  assert.equal(recommendVisualFrameBudget('medium'), 360);
  assert.equal(recommendVisualFrameBudget('large'), 540);
  assert.equal(recommendVisualFrameBudget('ultra'), 720);
  assert.equal(recommendVisualFrameBudget('unknown'), 360);
});

test('visualSampleInterval respects the requested cadence and caps long recordings', () => {
  assert.equal(visualSampleInterval(60, 1, 720), 1);
  assert.equal(visualSampleInterval(3600, 1, 720), 5);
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

test('second-pass ranking pool can include borderline candidates for possible recovery', () => {
  const rows = [
    { id: 'strong', start: 5, end: 25, score: 88 },
    { id: 'borderline', start: 100, end: 125, score: 52 },
    { id: 'weak', start: 210, end: 235, score: 35 },
  ];
  assert.deepEqual(selectDiverseCandidates(rows, 3, 300).map(item => item.id), ['strong']);
  const reviewPool = selectDiverseCandidates(rows, 3, 300, { minimumScore: 40 });
  assert.deepEqual(reviewPool.map(item => item.id), ['strong', 'borderline']);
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
  assert.match(filter, /FontSize=52/);
  assert.match(filter, /MarginV=390/);
  assert.match(filter, /MarginR=190/);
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


test('Audio-Dynamik bewertet Lautstärkeanstiege gegenüber lokalem Pegel statt absolute Lautstärke', () => {
  const steady = Array.from({ length: 25 }, (_, second) => ({ second, rmsDb: -18, peakDb: -8 }));
  const withSpike = steady.map(row => row.second === 12 ? { ...row, rmsDb: -3, peakDb: -1 } : row);
  const steadyScores = scoreAudioDynamics(steady);
  const spikeScores = scoreAudioDynamics(withSpike);
  assert.ok(spikeScores[12].score > steadyScores[12].score + 35);
  assert.equal(spikeScores[12].second, 12);
  assert.ok(spikeScores.every(row => row.score >= 0 && row.score <= 100));
});

test('Audio-Dynamik erkennt einen lauten Moment nach kurzer Ruhephase', () => {
  const buckets = [
    { second: 0, rmsDb: -72, peakDb: -60 },
    { second: 1, rmsDb: -68, peakDb: -57 },
    { second: 2, rmsDb: -4, peakDb: -1 },
    { second: 3, rmsDb: -5, peakDb: -2 },
  ];
  const scores = scoreAudioDynamics(buckets);
  assert.equal(scores[2].silenceBefore, true);
  assert.ok(scores[2].score >= 50);
});

test('Audio-Fenster liefert nur Messwerte, die den Clip zeitlich überlappen', () => {
  const dynamics = scoreAudioDynamics(Array.from({ length: 10 }, (_, second) => ({
    second, rmsDb: second === 5 ? -2 : -20, peakDb: second === 5 ? -1 : -12,
  })));
  const window = scoreAudioWindow(dynamics, 5, 7);
  assert.ok(window);
  assert.equal(window.strongestSecond, 5);
  assert.equal(scoreAudioWindow(dynamics, 20, 30), null);
});

test('Lokales Feedback bleibt klein, benötigt mehrere Entscheidungen und wirkt in beide Richtungen', () => {
  assert.equal(calculateFeedbackAdjustment({ kept: 1, rejected: 0 }), 0);
  assert.ok(calculateFeedbackAdjustment({ kept: 10, rejected: 0 }) > 0);
  assert.ok(calculateFeedbackAdjustment({ kept: 0, rejected: 10 }) < 0);
  assert.ok(Math.abs(calculateFeedbackAdjustment({ kept: 10, rejected: 0 })) <= 8);
});

test('Audio erhält 18 Prozent Gewicht und kann die redaktionelle Bewertung nicht ersetzen', () => {
  const candidate = { start: 5, end: 9, score: 60, title: 'Ruhige Erklärung' };
  const dynamics = [
    { second: 5, rmsDb: -18, peakDb: -12, score: 0 },
    { second: 6, rmsDb: -2, peakDb: -1, score: 100 },
    { second: 7, rmsDb: -18, peakDb: -12, score: 0 },
    { second: 8, rmsDb: -18, peakDb: -12, score: 0 },
  ];
  const result = applyAudioAndFeedback(candidate, dynamics, null);
  assert.equal(result.editorialScore, 60);
  assert.ok(result.score >= 60 && result.score <= 78);
  assert.equal(result.scoreSignals.editorial, 60);
  assert.ok(result.scoreSignals.audio >= 0 && result.scoreSignals.audio <= 100);
});

test('WAV analyser extracts local one-second RMS and peak buckets from mono PCM', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-audio-analysis-'));
  const filename = path.join(root, 'sample.wav');
  try {
    const sampleRate = 16000;
    const seconds = 3;
    const pcm = Buffer.alloc(sampleRate * seconds * 2);
    for (let index = sampleRate; index < sampleRate * 2; index += 1) {
      const sample = Math.round(Math.sin(2 * Math.PI * 440 * index / sampleRate) * 0.8 * 32767);
      pcm.writeInt16LE(sample, index * 2);
    }
    const header = Buffer.alloc(44);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write('WAVE', 8, 'ascii');
    header.write('fmt ', 12, 'ascii');
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36, 'ascii');
    header.writeUInt32LE(pcm.length, 40);
    await fs.writeFile(filename, Buffer.concat([header, pcm]));
    const buckets = await analysePcmWave(filename);
    assert.equal(buckets.length, seconds);
    assert.equal(buckets[1].second, 1);
    assert.ok(buckets[1].peakDb > -3);
    assert.ok(buckets[1].score > 50);
    assert.equal(buckets[0].rmsDb, -90);
    assert.equal(buckets[2].rmsDb, -90);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});


test('pacing edit list removes long transcript pauses but retains short pauses and enough context', () => {
  const result = createPacingEditList([
    { start: 0, end: 2, text: 'Erster Satz.' },
    { start: 6, end: 8, text: 'Zweiter Satz.' },
    { start: 10, end: 12, text: 'Dritter Satz.' },
  ], 0, 15);
  assert.equal(result.cutCount, 1);
  assert.ok(result.removedSeconds > 3.5 && result.removedSeconds < 4);
  assert.equal(result.ranges.length, 2);
  assert.ok(result.ranges[0].end > 2);
  assert.ok(result.ranges[1].start < 6);
  assert.equal(createPacingEditList([
    { start: 0, end: 2, text: 'Satz eins.' },
    { start: 3, end: 5, text: 'Satz zwei.' },
  ], 0, 8).cutCount, 0, 'short natural pauses stay untouched');
});

test('pacing FFmpeg graph concatenates video and audio on one synchronized timeline', () => {
  const graph = buildPacingFilterComplex([{ start: 0, end: 2 }, { start: 4, end: 7 }]);
  assert.match(graph, /\[0:v\]trim=start=0\.000:end=2\.000/);
  assert.match(graph, /\[0:a\]atrim=start=4\.000:end=7\.000/);
  assert.match(graph, /concat=n=2:v=1:a=1\[vbase\]\[abase\]/);
});

test('subtitle timestamps follow the edited timeline after pause removal', () => {
  const srt = clipSrtWithCuts([
    { start: 0, end: 2, text: 'Erster Teil.' },
    { start: 6, end: 8, text: 'Zweiter Teil.' },
  ], 0, 10, [{ start: 0, end: 2.14 }, { start: 5.86, end: 10 }]);
  assert.match(srt, /00:00:00,000 --> 00:00:02,000/);
  assert.match(srt, /00:00:02,280 --> 00:00:04,280/);
});

test('karaoke ASS subtitles create timed word highlights and valid ASS event sections', () => {
  const ass = buildKaraokeAss([
    { start: 0, end: 2.5, text: 'Das ist wirklich unglaublich!' },
  ], 0, 3, [{ start: 0, end: 3 }]);
  assert.match(ass, /\[V4\+ Styles\]/);
  assert.match(ass, /\[Events\]/);
  assert.match(ass, /Dialogue: 0,0:00:00\./);
  assert.match(ass, /\{\\k\d+\}Das/);
  assert.match(buildKaraokeAss([{ start: 0, end: 2, text: 'Style Test' }], 0, 2, null, 'clean'), /Style: Default,Arial,56/);
  assert.match(buildKaraokeAss([{ start: 0, end: 2, text: 'Style Test' }], 0, 2, null, 'boxed'), /BorderStyle=3|,3,8,0,2/);
  assert.match(buildSubtitleFilter('captions.ass'), /^ass=filename=/);
});

test('scene change parser extracts and deduplicates ffmpeg showinfo timestamps', () => {
  assert.deepEqual(parseSceneChanges(
    '[Parsed_showinfo] n:1 pts_time:0.500000\\n[Parsed_showinfo] n:2 pts_time:0.520000\\n[Parsed_showinfo] n:3 pts_time:3.125000',
    10
  ), [0.5, 3.125]);
  assert.deepEqual(parseSceneChanges('pts_time:99.0', 10), []);
});


test('visual cover timestamps are remapped to the post-jump-cut timeline', () => {
  const ranges = [{ start: 0, end: 2.14 }, { start: 5.86, end: 10 }];
  assert.equal(mapOriginalTimeToEditedTime(1.5, 0, ranges), 1.5);
  assert.ok(Math.abs(mapOriginalTimeToEditedTime(6.5, 0, ranges) - 2.78) < 1e-9);
  assert.equal(mapOriginalTimeToEditedTime(4, 0, ranges), null, 'a removed source moment has no edited timestamp');
});
