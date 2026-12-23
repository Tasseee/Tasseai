'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  decodeVoiceAudioInput,
  normalizeVoiceTranscript,
} = require('../electron/clip-studio.cjs');

test('accepts bounded local WebM and OGG recordings and normalizes MIME parameters', () => {
  const audio = Buffer.alloc(1024, 7);
  const base64 = audio.toString('base64');
  const webm = decodeVoiceAudioInput({ mimeType: 'audio/webm;codecs=opus', base64 });
  const ogg = decodeVoiceAudioInput({ mimeType: 'audio/ogg', base64 });
  assert.equal(webm.extension, '.webm');
  assert.equal(webm.mimeType, 'audio/webm');
  assert.deepEqual(webm.buffer, audio);
  assert.equal(ogg.extension, '.ogg');
});

test('rejects unknown audio MIME types, data URLs and malformed base64', () => {
  const base64 = Buffer.alloc(1024, 7).toString('base64');
  assert.throws(() => decodeVoiceAudioInput({ mimeType: 'audio/mpeg', base64 }), /Audioformat/);
  assert.throws(() => decodeVoiceAudioInput({ mimeType: 'audio/webm', base64: 'data:audio/webm;base64,' + base64 }), /ungültig/);
  assert.throws(() => decodeVoiceAudioInput({ mimeType: 'audio/webm', base64: '%%%not-base64%%%' }), /ungültig/);
});

test('rejects empty and oversized audio input before any external process is started', () => {
  assert.throws(() => decodeVoiceAudioInput({ mimeType: 'audio/webm', base64: '' }), /leer/);
  const tooLarge = Buffer.alloc(8 * 1024 * 1024 + 1, 1).toString('base64');
  assert.throws(() => decodeVoiceAudioInput({ mimeType: 'audio/webm', base64: tooLarge }), /ungültig/);
});

test('normalizes Whisper output and enforces a transcript size limit', () => {
  const messy = '  Hallo' + String.fromCharCode(0) + '   Tasse' + String.fromCharCode(1) + ' AI  ';
  assert.equal(normalizeVoiceTranscript(messy), 'Hallo Tasse AI');
  assert.equal(normalizeVoiceTranscript('x'.repeat(7000)).length, 6000);
  assert.equal(normalizeVoiceTranscript('   '), '');
});
