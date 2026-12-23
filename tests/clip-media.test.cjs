'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  buildOpenverseMusicSearchUrl, normaliseOpenverseAudio,
  buildCommonsVideoSearchUrl, normaliseCommonsVideo, allowedCommonsLicense,
  buildWordTokenList, wordTokenMatchRatio, groupWordSegments, buildKaraokeAssFromWords,
  snapToBeatGrid, buildMusicMixFilter, buildBrollOverlayFilter, analyseBeatGridFromWave,
} = require('../electron/clip-studio.cjs');

test('Openverse music query only requests commercially usable CC0, public-domain and CC-BY tracks', () => {
  const url = new URL(buildOpenverseMusicSearchUrl('upbeat instrumental', 12));
  assert.equal(url.hostname, 'api.openverse.org');
  assert.equal(url.pathname, '/v1/audio/');
  assert.equal(url.searchParams.get('license'), 'cc0,pdm,by');
  assert.equal(url.searchParams.get('license_type'), 'commercial');
  assert.equal(url.searchParams.get('page_size'), '12');
});

test('Openverse results accept valid attribution metadata and reject NC and unknown licenses', () => {
  const accepted = normaliseOpenverseAudio({
    id: 'open-123', title: 'Upbeat Music', creator: 'A Composer',
    url: 'https://cdn.example.org/music.mp3',
    foreign_landing_url: 'https://freesound.org/people/composer/sounds/123/',
    license: 'by', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/',
    attribution: 'A Composer — CC BY 4.0', duration: 32, filetype: 'mp3', filesize: 40000,
    provider: 'Freesound',
  });
  assert.ok(accepted);
  assert.equal(accepted.license, 'BY');
  assert.equal(accepted.creator, 'A Composer');
  assert.equal(accepted.allowedHosts.includes('cdn.example.org'), true);
  assert.equal(normaliseOpenverseAudio({ ...{
    id: 'nc', url: 'https://cdn.example.org/a.mp3', foreign_landing_url: 'https://freesound.org/a',
    license: 'nc', duration: 32, filetype: 'mp3',
  } }), null);
  assert.equal(normaliseOpenverseAudio({
    id: 'http', url: 'http://cdn.example.org/a.mp3', foreign_landing_url: 'https://freesound.org/a',
    license: 'cc0', duration: 32, filetype: 'mp3',
  }), null);
});

test('Wikimedia Commons video search and license normalisation reject restrictive licenses', () => {
  const url = new URL(buildCommonsVideoSearchUrl('ocean waves', 10));
  assert.equal(url.hostname, 'commons.wikimedia.org');
  assert.equal(url.searchParams.get('action'), 'query');
  assert.equal(url.searchParams.get('gsrsearch'), 'filetype:video ocean waves');
  assert.equal(allowedCommonsLicense('CC BY 4.0'), true);
  assert.equal(allowedCommonsLicense('Public domain'), true);
  assert.equal(allowedCommonsLicense('CC BY-SA 4.0'), false);
  assert.equal(allowedCommonsLicense('CC BY-NC 4.0'), false);
  const asset = normaliseCommonsVideo({
    pageid: 456, title: 'File:Ocean waves.mp4',
    imageinfo: [{
      url: 'https://upload.wikimedia.org/wikipedia/commons/a/a0/Ocean.mp4',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Ocean_waves.mp4',
      mime: 'video/mp4', size: 80000,
      extmetadata: {
        LicenseShortName: { value: 'CC BY 4.0' },
        LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0/' },
        Artist: { value: 'Ocean Creator' },
      },
    }],
  });
  assert.ok(asset);
  assert.equal(asset.kind, 'broll');
  assert.equal(asset.creator, 'Ocean Creator');
  assert.equal(asset.license, 'CC BY 4.0');
  assert.equal(asset.allowedHosts[0], 'wikimedia.org');
  assert.equal(normaliseCommonsVideo({
    pageid: 457, title: 'File:Restricted.mp4',
    imageinfo: [{
      url: 'https://upload.wikimedia.org/restricted.mp4',
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:Restricted.mp4',
      mime: 'video/mp4', size: 80000,
      extmetadata: { LicenseShortName: { value: 'CC BY-ND 4.0' } },
    }],
  }), null);
});

test('word alignment matches the original transcript and groups word timestamps into caption phrases', () => {
  const words = [
    { start: 0.1, end: 0.3, text: 'Das' },
    { start: 0.31, end: 0.5, text: 'ist' },
    { start: 0.51, end: 0.9, text: 'gut.' },
    { start: 1.8, end: 2.2, text: 'Weiter' },
    { start: 2.21, end: 2.5, text: 'geht' },
  ];
  assert.deepEqual(buildWordTokenList([{ text: 'Das ist wirklich gut.' }]), ['das', 'ist', 'wirklich', 'gut']);
  assert.ok(wordTokenMatchRatio([{ text: 'Das ist gut. Weiter geht es.' }], words) > 0.8);
  const grouped = groupWordSegments(words);
  assert.deepEqual(grouped, [
    { start: 0.1, end: 0.9, text: 'Das ist gut.' },
    { start: 1.8, end: 2.5, text: 'Weiter geht' },
  ]);
  const ass = buildKaraokeAssFromWords(words, 0, 3, [{ start: 0, end: 3 }], 'tiktok');
  assert.match(ass, /\{\\k\d+\}Das/);
  assert.match(ass, /\{\\k\d+\}ist/);
  assert.match(ass, /\{\\k\d+\}gut\./);
  assert.match(ass, /Dialogue: 0,0:00:00\./);
});

test('beat snapping moves only nearby cutaways to the nearest detected beat', () => {
  const grid = { beats: [0.5, 1, 1.5, 2, 2.5] };
  assert.equal(snapToBeatGrid(1.43, grid, 0.1), 1.5);
  assert.equal(snapToBeatGrid(1.2, grid, 0.1), 1.2);
  assert.equal(snapToBeatGrid(1.43, { beats: [] }, 0.1), 1.43);
});

test('music and B-roll FFmpeg graphs use separate inputs and place a cutaway on the requested timeline', () => {
  const music = buildMusicMixFilter(20, 0.16, true, 1, '[abase]');
  assert.match(music, /\[1:a\]atrim=duration=20\.000/);
  assert.match(music, /amix=inputs=2/);
  assert.match(music, /\[aout\]/);
  const broll = buildBrollOverlayFilter(2, 1080, 1920, 4.5, 3, '[v]', '[vbroll]');
  assert.match(broll, /^\[2:v\]trim=start=0:duration=3\.000/);
  assert.match(broll, /between\(t,4\.500,7\.500\)/);
  assert.match(broll, /\[vbroll\]$/);
});

test('local beat analysis detects a synthetic 120 BPM rhythm from PCM without external services', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasse-beat-analysis-'));
  const filename = path.join(root, '120-bpm.wav');
  try {
    const sampleRate = 16000, seconds = 5;
    const pcm = Buffer.alloc(sampleRate * seconds * 2);
    for (let pulse = 0.5; pulse < seconds; pulse += 0.5) {
      const first = Math.round(pulse * sampleRate);
      const last = Math.min(sampleRate * seconds, first + Math.round(sampleRate * 0.045));
      for (let index = first; index < last; index += 1) {
        const sample = Math.round(Math.sin(2 * Math.PI * 880 * (index - first) / sampleRate) * 0.82 * 32767);
        pcm.writeInt16LE(sample, index * 2);
      }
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
    const grid = await analyseBeatGridFromWave(filename);
    assert.ok(grid.bpm, 'a BPM estimate should be returned for a stable pulse train');
    assert.ok(Math.abs(grid.bpm - 120) <= 6, 'detected ' + grid.bpm + ' BPM instead of approximately 120');
    assert.ok(grid.beats.length >= 5);
    assert.ok(grid.confidence >= 0.14);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
