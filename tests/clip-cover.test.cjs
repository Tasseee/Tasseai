'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createVisualCandidates, buildTikTokPostGuide } = require('../electron/clip-studio.cjs');

test('visual highlight candidates retain the selected frame timestamp for the cover', () => {
  const candidates = createVisualCandidates([
    {
      frame_index: 17,
      title: 'Unerwarteter Moment',
      reason: 'Ein deutlich erkennbarer visueller Höhepunkt.',
      event_type: 'surprise',
      score: 91,
    },
  ], [{ index: 17, time: 52.75 }], 180, 15, 60, 'gaming');

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].coverTime, 52.75);
  assert.ok(candidates[0].start <= candidates[0].coverTime);
  assert.ok(candidates[0].end >= candidates[0].coverTime);
});

test('export selects the AI-detected frame for a cover and keeps a safe fallback', () => {
  const source = fs.readFileSync(require.resolve('../electron/clip-studio.cjs'), 'utf8');
  assert.match(source, /item\.coverTime - item\.start/);
  assert.match(source, /'-ss', item\.start\.toFixed\(3\), '-i', job\.video\.path/);
  assert.match(source, /buildSubtitleFilter\(path\.basename\(assPath\), subtitleStyle\)/);
  assert.match(source, /clipSrtWithCuts/);
  assert.match(source, /jumpCutsApplied/);
  assert.doesNotMatch(source, /workingPath|working\.mp4/);
  assert.match(source, /fallbackCoverAt/);
  assert.match(source, /in einem Durchgang geschnitten und gestaltet/);
  assert.match(source, /coverSource: typeof item\.coverTime/);
});

test('Clip Studio previews the actual cover image and can copy the post text', () => {
  const view = fs.readFileSync(require.resolve('../src/views/ClipStudioView.jsx'), 'utf8');
  const css = fs.readFileSync(require.resolve('../src/styles.css'), 'utf8');
  assert.match(view, /src=\{item\.coverUrl\}/);
  assert.match(view, /src=\{video\.previewUrl\}/);
  assert.match(view, /clip-edit-workspace/);
  assert.match(view, /Schnittstart feinjustieren/);
  assert.match(view, /previewZoom/);
  assert.match(view, /9:16 · TikTok \/ Reels \/ Shorts/);
  assert.match(view, /Renderqualität/);
  assert.match(view, /Sanfter Zoom-in/);
  assert.match(view, /Cinematic/);
  assert.match(view, /Cover-Bildzeitpunkt/);
  assert.match(view, /Caption \+ Hashtags kopieren/);
  assert.match(view, /Nach der Analyse automatisch TikToks schneiden/);
  assert.match(view, /Lange Pausen automatisch schneiden/);
  assert.match(view, /creator.*Creator \/ Vlog/s);
  assert.ok(view.includes('const prepareTikTokUpload'));
  assert.ok(view.includes('await copyPostDetails(item);'));
  assert.ok(view.includes('await openOutput();'));
  assert.ok(view.includes('await openTikTok();'));
  assert.match(view, /TikTok-Upload vorbereiten/);
  assert.ok(css.includes('.clip-post-actions'));
  assert.match(css, /\.clip-export-cover img/);
  assert.match(css, /\.clip-copy-post/);
});

test('TikTok post package includes the recommended cover frame timestamp', () => {
  const guide = buildTikTokPostGuide([{
    title: 'Unerwarteter Moment',
    caption: 'Das war nicht geplant!',
    hashtags: ['Gaming'],
    fileName: 'clip.mp4',
    coverFileName: 'clip-cover.jpg',
    coverAtSeconds: 12.4,
    burnedInSubtitles: true,
  }]);
  assert.ok(guide.includes('Cover-Frame im fertigen Clip: 12.4 Sekunden'));
});
