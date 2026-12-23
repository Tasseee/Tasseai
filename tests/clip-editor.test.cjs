'use strict';

const fs = require('node:fs');

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyCandidateEdit, aggregateCameraInset, aggregateSubjectCenter, normaliseSubjectObservation, cameraCropPixels, resolveEffectFilter, buildMotionFilter, parseFrameRate, buildStreamerLayoutFilter, buildTikTokPostGuide, buildSubtitleFilter, buildCanvasFilter, resolveOutputProfile, subtitleCuesForRange, buildPacingAudioNormalizeFilter } = require('../electron/clip-studio.cjs');

const candidate = {
  id: 'clip-1', start: 10, end: 35, title: 'Alter Titel',
  caption: 'Eine Beschreibung', hashtags: ['Gaming'],
};

test('clip editor accepts valid timing and metadata overrides', () => {
  const edited = applyCandidateEdit(candidate, {
    start: 12.5, end: 42, title: 'Neuer Titel',
    caption: 'Neue Beschreibung', hashtags: '#Gaming #TasseAI',
  }, 90);
  assert.equal(edited.start, 12.5);
  assert.equal(edited.end, 42);
  assert.equal(edited.title, 'Neuer Titel');
  assert.deepEqual(edited.hashtags, ['Gaming', 'TasseAI']);
});

test('clip editor rejects invalid ranges and clips outside the source video', () => {
  assert.throws(() => applyCandidateEdit(candidate, { start: 40, end: 20 }, 90), /Clip-Zeit/);
  assert.throws(() => applyCandidateEdit(candidate, { start: 0, end: 200 }, 90), /Clip-Zeit/);
  assert.throws(() => applyCandidateEdit(candidate, { start: -1, end: 20 }, 90), /Clip-Zeit/);
});

test('clip editor strips line breaks from text and limits hashtags', () => {
  const edited = applyCandidateEdit(candidate, {
    title: 'Titel\nmit Zeilenumbruch',
    caption: 'Text\nmit Umbruch',
    hashtags: Array.from({ length: 20 }, (_, index) => 'tag' + index),
  }, 90);
  assert.equal(edited.title, 'Titel mit Zeilenumbruch');
  assert.equal(edited.caption, 'Text mit Umbruch');
  assert.equal(edited.hashtags.length, 15);
});

test('clip editor rejects empty titles', () => {
  assert.throws(() => applyCandidateEdit(candidate, { title: '   ' }, 90), /Titel/);
});


test('camera detector keeps a stable, repeated facecam box and reports its position', () => {
  const observations = [
    { x: 0.72, y: 0.68, width: 0.20, height: 0.24, confidence: 0.91, frameIndex: 1 },
    { x: 0.721, y: 0.679, width: 0.201, height: 0.241, confidence: 0.88, frameIndex: 7 },
    { x: 0.719, y: 0.681, width: 0.199, height: 0.239, confidence: 0.86, frameIndex: 13 },
  ];
  const inset = aggregateCameraInset(observations, 20);
  assert.ok(inset);
  assert.equal(inset.location, 'unten rechts');
  assert.equal(inset.detectedInFrames, 3);
  assert.ok(inset.confidence > 0.85);
});

test('camera detector rejects weak, oversized and one-off detections in long videos', () => {
  const observations = [
    { x: 0.1, y: 0.1, width: 0.8, height: 0.8, confidence: 0.99, frameIndex: 1 },
    { x: 0.7, y: 0.7, width: 0.2, height: 0.2, confidence: 0.4, frameIndex: 2 },
    { x: 0.7, y: 0.7, width: 0.2, height: 0.2, confidence: 0.9, frameIndex: 3 },
  ];
  assert.equal(aggregateCameraInset(observations, 100), null);
});

test('camera layout crops the detected source region, hides its original location and adds a vertical panel', () => {
  const video = { width: 1920, height: 1080 };
  const inset = { x: 0.72, y: 0.68, width: 0.20, height: 0.24 };
  const crop = cameraCropPixels(video, inset);
  assert.deepEqual(crop, { x: 1382, y: 734, width: 384, height: 258 });
  const filter = buildStreamerLayoutFilter(video, inset, 'eq=contrast=1.08');
  assert.match(filter, /delogo=x=1382:y=734:w=384:h=258/);
  assert.match(filter, /crop=w=384:h=258:x=1382:y=734/);
  assert.match(filter, /overlay=80:1320/);
  assert.ok(filter.includes('boxblur=luma_radius=20:luma_power=10:chroma_radius=20:chroma_power=10'));
  assert.match(filter, /eq=contrast=1\.08/);
});

test('effect presets are selected from the detected video category', () => {
  assert.match(resolveEffectFilter('auto', 'gaming'), /saturation=1\.16/);
  assert.match(resolveEffectFilter('auto', 'podcast'), /saturation=1\.04/);
  assert.equal(resolveEffectFilter('none', 'gaming'), '');
  assert.match(resolveEffectFilter('cinematic', 'gaming'), /vignette/);
  assert.match(resolveEffectFilter('warm', 'gaming'), /colorbalance/);
  assert.match(resolveEffectFilter('mono', 'gaming'), /hue=s=0/);
  assert.match(resolveEffectFilter('vintage', 'gaming'), /saturation=0\.82/);
  assert.match(resolveEffectFilter('auto', 'unknown'), /contrast=1\.04/);
});


test('camera consensus counts distinct frames only', () => {
  const duplicateFrame = [
    { x: 0.7, y: 0.7, width: 0.2, height: 0.2, confidence: 0.9, frameIndex: 1 },
    { x: 0.701, y: 0.701, width: 0.2, height: 0.2, confidence: 0.92, frameIndex: 1 },
    { x: 0.699, y: 0.699, width: 0.2, height: 0.2, confidence: 0.95, frameIndex: 1 },
  ];
  assert.equal(aggregateCameraInset(duplicateFrame, 50), null);
});

test('TikTok post package contains video context, camera placement and effects', () => {
  const guide = buildTikTokPostGuide([{
    title: 'Runde gewonnen', caption: 'Starker Moment', hashtags: ['Gaming'],
    fileName: 'clip.mp4', coverFileName: 'cover.jpg',
    burnedInSubtitles: true, cameraOverlayApplied: true, effectPreset: 'gaming',
  }], { summary: 'Ein Streamer spielt ein Teamspiel.', category: 'gaming' });
  assert.match(guide, /Video-Thema: Ein Streamer spielt ein Teamspiel\./);
  assert.match(guide, /Erkanntes Profil: gaming/);
  assert.match(guide, /Streamer-Kamera: als separates Kamerafeld eingeblendet/);
  assert.match(guide, /Bild-Effekte: gaming/);
});


test('editor cover frame can be moved but must stay inside the final cut', () => {
  const withCover = { ...candidate, coverTime: 18 };
  const edited = applyCandidateEdit(withCover, { start: 12, end: 30, coverTime: 24.5 }, 90);
  assert.equal(edited.coverTime, 24.5);
  assert.throws(() => applyCandidateEdit(withCover, { start: 12, end: 30, coverTime: 31 }, 90), /Cover-Zeitpunkt/);
});

test('export profiles define real platform dimensions and reject unknown profiles', () => {
  assert.deepEqual(resolveOutputProfile('vertical'), {
    id: 'vertical', label: '9:16 · TikTok / Reels / Shorts', width: 1080, height: 1920,
  });
  assert.equal(resolveOutputProfile('square').width, 1080);
  assert.equal(resolveOutputProfile('square').height, 1080);
  assert.equal(resolveOutputProfile('landscape').width, 1920);
  assert.equal(resolveOutputProfile('landscape').height, 1080);
  assert.equal(resolveOutputProfile('original'), null);
  assert.equal(resolveOutputProfile('unknown'), null);
});

test('motion presets generate real centered FFmpeg zoompan filters with source-aware FPS', () => {
  assert.equal(buildMotionFilter(1080, 1920, 'none', 30), '');
  assert.match(buildMotionFilter(1080, 1920, 'slow-in', 30), /zoompan=z='min\(1\+on\*0\.00004,1\.10\)'/);
  assert.match(buildMotionFilter(1080, 1920, 'slow-out', 60), /fps=60/);
  assert.match(buildMotionFilter(1920, 1080, 'punch-in', 30), /if\(lt\(on,7\),1\+0\.12\*on\/7,1\.12\)/);
  assert.equal(parseFrameRate('60000/1001'), 60);
  assert.equal(parseFrameRate('0/0'), 30);
});

test('canvas layouts render crop, fit and blur modes at the exact requested dimensions', () => {
  const crop = buildCanvasFilter(1080, 1920, 'crop', 'eq=contrast=1.1', 'subtitles=filename=captions.srt');
  assert.match(crop, /scale=1080:1920:force_original_aspect_ratio=increase/);
  assert.match(crop, /crop=1080:1920/);
  assert.ok(crop.includes('eq=contrast=1.1'));
  assert.ok(crop.includes('subtitles=filename=captions.srt'));

  const zoom = buildCanvasFilter(1080, 1920, 'crop', '', '', 'punch-in', 60);
  assert.match(zoom, /zoompan=/);
  assert.match(zoom, /fps=60/);

  const fit = buildCanvasFilter(1080, 1080, 'fit');
  assert.match(fit, /scale=1080:1080:force_original_aspect_ratio=decrease/);
  assert.match(fit, /pad=1080:1080/);

  const blur = buildCanvasFilter(1920, 1080, 'blur');
  assert.ok(blur.includes('boxblur=luma_radius=22:luma_power=12:chroma_radius=22:chroma_power=12'));
  assert.ok(blur.includes('overlay=(W-w)/2:(H-h)/2'));
  assert.match(blur, /setsar=1/);
});

test('subtitle presets are whitelisted and produce distinct mobile caption designs', () => {
  const tiktok = buildSubtitleFilter('captions.srt', 'tiktok');
  const clean = buildSubtitleFilter('captions.srt', 'clean');
  const boxed = buildSubtitleFilter('captions.srt', 'boxed');
  assert.match(tiktok, /FontSize=52/);
  assert.match(clean, /FontSize=46/);
  assert.match(boxed, /BorderStyle=3/);
  assert.notEqual(tiktok, clean);
  assert.notEqual(clean, boxed);
  assert.equal(buildSubtitleFilter('captions.srt', 'invalid'), tiktok);
});


test('editor subtitle cues are cropped to the clip range and keep their original timestamps', () => {
  const cues = subtitleCuesForRange([
    { start: 2, end: 4, text: 'Vorher' },
    { start: 9, end: 11, text: 'Schnittbeginn' },
    { start: 11, end: 13, text: 'Mitten im Clip' },
    { start: 18, end: 21, text: 'Schnittende' },
    { start: 23, end: 25, text: 'Danach' },
  ], 10, 20);
  assert.deepEqual(cues, [
    { start: 10, end: 11, text: 'Schnittbeginn' },
    { start: 11, end: 13, text: 'Mitten im Clip' },
    { start: 18, end: 20, text: 'Schnittende' },
  ]);
  assert.deepEqual(subtitleCuesForRange([], 0, 10), []);
});


test('subject observations produce a confidence-weighted framing center', () => {
  const subject = normaliseSubjectObservation({
    x: 0.62, y: 0.2, width: 0.18, height: 0.4, confidence: 0.9,
  }, 4);
  assert.ok(subject);
  const center = aggregateSubjectCenter([
    { ...subject, time: 12 },
    { x: 0.64, y: 0.22, width: 0.16, height: 0.38, confidence: 0.8, frameIndex: 9, time: 16 },
    { x: 0.1, y: 0.2, width: 0.2, height: 0.3, confidence: 0.2, frameIndex: 10, time: 35 },
  ], 10, 20);
  assert.ok(center);
  assert.ok(center.x > 0.70 && center.x < 0.73);
  assert.ok(center.y > 0.38 && center.y < 0.42);
  assert.equal(center.observations, 2);
});

test('person-focused crop filter centers the detected subject rather than the frame midpoint', () => {
  const filter = buildCanvasFilter(1080, 1920, 'crop', '', '', 'none', 30, '[0:v]', { x: 0.75, y: 0.5 });
  assert.match(filter, /0\.75000\*iw/);
  assert.match(filter, /0\.50000\*ih/);
  assert.match(filter, /crop=1080:1920/);
});


test('clip export keeps camera overlay status in scope for the FFmpeg success path', () => {
  const service = fs.readFileSync(require.resolve('../electron/clip-studio.cjs'), 'utf8').replace(/\r\n/g, '\n');
  const start = service.indexOf('      for (let attempt = 0; attempt < 3 && !rendered; attempt += 1) {');
  const end = service.indexOf('      if (!rendered) throw', start);
  assert.ok(start >= 0 && end > start, 'export retry loop should be present');
  const loop = service.slice(start, end);
  const outputBranch = loop.indexOf('        if (outputProfile) {');
  const successPath = loop.indexOf('          await run(tools.tools.ffmpeg.path, renderArgs');
  assert.ok(outputBranch > 0 && successPath > outputBranch);
  assert.ok(loop.indexOf('        let attemptCameraOverlayApplied = false;') < outputBranch,
    'camera status must be declared in the retry-loop scope');
  assert.ok(loop.includes('attemptCameraOverlayApplied = Boolean(smartCameraFilter);'),
    'the selected render graph should record whether the camera overlay was used');
  assert.ok(loop.includes('cameraOverlayApplied = attemptCameraOverlayApplied;'),
    'successful render should persist the attempt-local camera status');
  assert.doesNotMatch(loop.slice(successPath), /smartCameraFilter/,
    'the FFmpeg success path must not access the block-scoped smartCameraFilter variable');
});


test('jump-cut audio normalization is attached to the complex graph, not a second simple filter', () => {
  assert.equal(buildPacingAudioNormalizeFilter(true, false),
    '[abase]loudnorm=I=-16:TP=-1.5:LRA=11[aout]');
  assert.equal(buildPacingAudioNormalizeFilter(true, true), '',
    'music mixing already normalizes audio inside its complex graph');
  assert.equal(buildPacingAudioNormalizeFilter(false, false), '',
    'normalization stays disabled when requested');
});


test('clip export routes normalized jump-cut audio through the complex graph', () => {
  const service = fs.readFileSync(require.resolve('../electron/clip-studio.cjs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(service, /const pacingAudioNormalizeFilter = pacingFilter[\s\S]*?buildPacingAudioNormalizeFilter\(normalizeAudio, Boolean\(musicDownload\)\)/);
  assert.match(service, /if \(pacingAudioNormalizeFilter\) graphParts\.push\(pacingAudioNormalizeFilter\);/);
  assert.match(service, /if \(normalizeAudio && !musicDownload && !pacingFilter\) encoderArgs\.push/);
  assert.match(service, /pacingFilter \? \(normalizeAudio \? '\[aout\]' : '\[abase\]'\)/);
});
