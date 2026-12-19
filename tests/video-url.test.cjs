'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateSupportedVideoUrl,
  estimateDownloadBytes,
  parseDownloaderProgress,
} = require('../electron/video-url.cjs');

test('YouTube watch links and www hosts are normalized as single videos', () => {
  const result = validateSupportedVideoUrl('https://www.youtube.com/watch?v=AbC123_defG&list=PLabc', true);
  assert.equal(result.provider, 'youtube');
  assert.equal(result.videoId, 'AbC123_defG');
  assert.equal(new URL(result.url).searchParams.get('list'), null);
  assert.equal(new URL(result.url).searchParams.get('v'), 'AbC123_defG');
});

test('YouTube Shorts, youtu.be and Twitch VOD links are supported', () => {
  assert.equal(validateSupportedVideoUrl('https://youtube.com/shorts/AbC123_defG', true).videoId, 'AbC123_defG');
  assert.equal(validateSupportedVideoUrl('https://youtu.be/AbC123_defG?t=15', true).url, 'https://www.youtube.com/watch?v=AbC123_defG');
  const twitch = validateSupportedVideoUrl('https://www.twitch.tv/videos/1234567890', true);
  assert.equal(twitch.provider, 'twitch');
  assert.equal(twitch.videoId, '1234567890');
});

test('Twitch clips are supported but channels and live streams are rejected', () => {
  assert.equal(validateSupportedVideoUrl('https://clips.twitch.tv/SomeClipSlug_123', true).provider, 'twitch');
  assert.throws(() => validateSupportedVideoUrl('https://www.twitch.tv/somechannel', true), /VOD oder einen Clip/);
  assert.throws(() => validateSupportedVideoUrl('https://www.twitch.tv/somechannel', true), /VOD oder einen Clip/);
});

test('link import requires rights confirmation and rejects unsafe or unrelated hosts', () => {
  assert.throws(() => validateSupportedVideoUrl('https://youtu.be/AbC123_defG'), /Nutzungsrechte/);
  assert.throws(() => validateSupportedVideoUrl('http://youtu.be/AbC123_defG', true), /HTTPS/);
  assert.throws(() => validateSupportedVideoUrl('https://youtube.com/playlist?list=PLabc', true), /ein einzelnes Video/);
  assert.throws(() => validateSupportedVideoUrl('https://example.com/watch?v=AbC123_defG', true), /Unterstützt werden/);
  assert.throws(() => validateSupportedVideoUrl('https://user:pass@youtube.com/watch?v=AbC123_defG', true), /HTTPS/);
});

test('download size estimates use known format sizes and a conservative fallback', () => {
  const exact = estimateDownloadBytes({
    duration: 60,
    formats: [
      { vcodec: 'h264', acodec: 'none', filesize: 2000 },
      { vcodec: 'none', acodec: 'aac', filesize: 400 },
    ],
  });
  assert.equal(exact.bytes, 2400);
  assert.equal(exact.exact, true);
  const approximate = estimateDownloadBytes({ duration: 60 });
  assert.equal(approximate.exact, false);
  assert.ok(approximate.bytes >= 60 * 1024 * 1024);
});

test('yt-dlp progress marker is parsed without trusting arbitrary output', () => {
  const progress = parseDownloaderProgress('download: __TASSEAI_PROGRESS__ 42.5%|1.2MiB/s|00:20');
  assert.equal(progress.percent, 42.5);
  assert.equal(progress.speed, '1.2MiB/s');
  assert.equal(progress.eta, '00:20');
  assert.equal(parseDownloaderProgress('some unrelated output'), null);
});
