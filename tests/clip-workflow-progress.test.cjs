'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('Clip Studio and chat expose live clipping status and four visible work stages', () => {
  const clipStudio = fs.readFileSync(require.resolve('../src/views/ClipStudioView.jsx'), 'utf8');
  const chat = fs.readFileSync(require.resolve('../src/views/ChatView.jsx'), 'utf8');
  const css = fs.readFileSync(require.resolve('../src/styles.css'), 'utf8');

  for (const stage of [
    'Link & Video laden',
    'KI-Analyse & Highlights',
    'TikTok-Schnitt, Kamera & Effekte',
    'Untertitel, Caption & Cover',
  ]) {
    assert.ok(clipStudio.includes(stage), 'Clip Studio should include stage: ' + stage);
  }
  assert.match(clipStudio, /Was Tasse AI gerade macht/);
  assert.match(clipStudio, /aria-live="polite"/);
  assert.match(chat, /Was Tasse AI gerade macht/);
  assert.match(chat, /chat-clip-workflow-steps/);
  assert.match(clipStudio, /clip-transcription-progress/);
  assert.match(clipStudio, /clipCount: resolveClipCount\(clipCount, automatic\)/);
  assert.match(clipStudio, /nextCandidates\.slice\(0, AUTO_TIKTOK_CLIP_COUNT\)/);
  assert.match(clipStudio, /clipIds: autoCandidates\.map\(item => item\.id\)/);
  assert.match(clipStudio, /AUTO_TIKTOK_CLIP_COUNT/);
  assert.match(clipStudio, /clip-score-breakdown/);
  assert.match(clipStudio, /candidateStats\.reranked/);
  assert.match(chat, /stats\.reranked/);
  assert.match(clipStudio, /clip-candidate-score/);
  assert.match(clipStudio, /candidateStats/);
  assert.match(clipStudio, /mindestens 60\/100/);
  assert.match(chat, /candidateStats/);
  assert.match(chat, /mögliche Momente bewertet/);
  assert.match(chat, /chat-clip-count/);
  assert.match(chat, /ANTWORTQUALITÄT/);
  assert.match(css, /\.clip-pipeline-progress/);
  assert.match(css, /\.chat-clip-workflow/);
});

test('export reports when subtitles, cover and post metadata are generated', () => {
  const service = fs.readFileSync(require.resolve('../electron/clip-studio.cjs'), 'utf8');
  assert.match(service, /Untertitel, Cover, Caption und Hashtags für Clip/);
  assert.match(service, /refineCandidateRanking/);
  assert.match(service, /RANKING_SCHEMA/);
  assert.match(service, /type: 'export-progress'/);
});
