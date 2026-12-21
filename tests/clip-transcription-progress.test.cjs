'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { parseWhisperProgress } = require('../electron/clip-studio.cjs');

test('Whisper progress output is parsed as a bounded percentage', () => {
  assert.equal(parseWhisperProgress('whisper_print_progress_callback: progress = 42%'), 42);
  assert.equal(parseWhisperProgress('  100%  '), 100);
  assert.equal(parseWhisperProgress('progress = 135%'), 100);
  assert.equal(parseWhisperProgress('progress = -2%'), null);
  assert.equal(parseWhisperProgress('loading model'), null);
});

test('analysis uses the model stored on its job, and emits Whisper source position', () => {
  const service = fs.readFileSync(require.resolve('../electron/clip-studio.cjs'), 'utf8');
  assert.ok(service.includes("completeJson(job.model"));
  assert.ok(service.includes("'-pp'"));
  assert.ok(service.includes("type: 'transcription-progress'"));
  assert.ok(service.includes('currentSeconds,'));
  assert.ok(service.includes('const batchSize = 6'));
});


test('analysis transcript segments remain in scope after temporary audio cleanup', () => {
  const service = fs.readFileSync(require.resolve('../electron/clip-studio.cjs'), 'utf8').replace(/\r\n/g, '\n');
  const start = service.indexOf('  async analyse(job, input, tools, emit) {');
  const end = service.indexOf('  async refineCandidateRanking(', start);
  assert.ok(start >= 0 && end > start, 'analysis method should be present');
  const body = service.slice(start, end);
  const declaration = body.indexOf('    let segments = [];');
  const audioTry = body.indexOf("    try {\n      await run(tools.tools.ffmpeg.path");
  const audioCleanup = body.indexOf("    } finally {\n      await fs.rm(audio", audioTry);
  const postCleanupUse = body.indexOf('    if (!segments.length) throw', audioCleanup);
  assert.ok(declaration >= 0 && declaration < audioTry,
    'segments must be declared outside the audio try block');
  assert.ok(audioTry >= 0 && audioCleanup > audioTry && postCleanupUse > audioCleanup,
    'analysis must validate transcript segments after temporary audio cleanup');
});
