'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSupportedVideoUrl } = require('../electron/video-url.cjs');
const { ClipStudioService } = require('../electron/clip-studio.cjs');

test('YouTube watch links and www hosts are normalized as single videos', () => {
  const result = validateSupportedVideoUrl('https://www.youtube.com/watch?v=AbC123_defG&list=PLabc', true);
  assert.equal(result.provider, 'youtube');
  assert.equal(result.kind, 'youtube-video');
  assert.equal(result.videoId, 'AbC123_defG');
  assert.equal(new URL(result.url).searchParams.get('list'), null);
  assert.equal(new URL(result.url).searchParams.get('v'), 'AbC123_defG');
});

test('YouTube Shorts, youtu.be and Twitch VOD links are supported', () => {
  assert.equal(validateSupportedVideoUrl('https://youtube.com/shorts/AbC123_defG', true).videoId, 'AbC123_defG');
  assert.equal(validateSupportedVideoUrl('https://youtu.be/AbC123_defG?t=15', true).url, 'https://www.youtube.com/watch?v=AbC123_defG');
  const twitch = validateSupportedVideoUrl('https://www.twitch.tv/videos/1234567890', true);
  assert.equal(twitch.provider, 'twitch');
  assert.equal(twitch.kind, 'twitch-vod');
  assert.equal(twitch.videoId, '1234567890');
});

test('Vimeo video links are supported while non-video Vimeo pages are rejected', () => {
  const normal = validateSupportedVideoUrl('https://vimeo.com/123456789?share=copy', true);
  assert.equal(normal.provider, 'vimeo');
  assert.equal(normal.kind, 'vimeo-video');
  assert.equal(normal.videoId, '123456789');
  assert.equal(normal.url, 'https://vimeo.com/123456789?share=copy');
  const player = validateSupportedVideoUrl('https://player.vimeo.com/video/123456789', true);
  assert.equal(player.url, 'https://vimeo.com/123456789');
  assert.throws(() => validateSupportedVideoUrl('https://vimeo.com/categories/animation', true), /einzelnes Video/);
});

test('Twitch clips are supported but channels and live streams are rejected', () => {
  assert.equal(validateSupportedVideoUrl('https://clips.twitch.tv/SomeClipSlug_123', true).kind, 'twitch-clip');
  assert.equal(validateSupportedVideoUrl('https://www.twitch.tv/channelname/clip/SomeClipSlug_123', true).kind, 'twitch-clip');
  assert.throws(() => validateSupportedVideoUrl('https://www.twitch.tv/somechannel', true), /gespeichertes Video/);
});

test('link import requires rights confirmation and rejects unsafe or unrelated hosts', () => {
  assert.throws(() => validateSupportedVideoUrl('https://youtu.be/AbC123_defG'), /Nutzungsrechte/);
  assert.throws(() => validateSupportedVideoUrl('http://youtu.be/AbC123_defG', true), /HTTPS/);
  assert.throws(() => validateSupportedVideoUrl('https://youtube.com/playlist?list=PLabc', true), /ein einzelnes Video/);
  assert.throws(() => validateSupportedVideoUrl('https://example.com/watch?v=AbC123_defG', true), /Unterstützt werden/);
  assert.throws(() => validateSupportedVideoUrl('https://user:pass@youtube.com/watch?v=AbC123_defG', true), /HTTPS/);
});

test('source links route YouTube to Yout and Twitch to the matching Clipsey page', () => {
  const service = new ClipStudioService('/tmp/tasse-video-link-test', null);
  const youtube = service.prepareSourceLink({ url: 'https://youtu.be/AbC123_defG', rightsConfirmed: true });
  assert.equal(youtube.provider, 'youtube');
  assert.equal(youtube.kind, 'youtube-video');
  assert.equal(youtube.officialPage, 'https://yout.com/https://www.youtube.com/watch?v=AbC123_defG');
  assert.equal(youtube.sourceUrl, 'https://www.youtube.com/watch?v=AbC123_defG');
  assert.match(youtube.message, /Yout\.com/);

  const vod = service.prepareSourceLink({ url: 'https://www.twitch.tv/videos/1234567890', rightsConfirmed: true });
  assert.equal(vod.kind, 'twitch-vod');
  assert.equal(vod.officialPage, 'https://clipsey.com/twitch-vod-downloader');
  assert.equal(vod.sourceUrl, 'https://www.twitch.tv/videos/1234567890');
  assert.match(vod.message, /Zwischenablage/);

  const clip = service.prepareSourceLink({ url: 'https://clips.twitch.tv/SomeClipSlug_123', rightsConfirmed: true });
  assert.equal(clip.kind, 'twitch-clip');
  assert.equal(clip.officialPage, 'https://clipsey.com/');
  assert.equal(clip.sourceUrl, 'https://clips.twitch.tv/SomeClipSlug_123');

  const vimeo = service.prepareSourceLink({ url: 'https://vimeo.com/123456789', rightsConfirmed: true });
  assert.equal(vimeo.provider, 'vimeo');
  assert.equal(vimeo.kind, 'vimeo-video');
  assert.equal(vimeo.officialPage, 'https://vimeo.com/123456789');
  assert.match(vimeo.message, /Eigentümer den Download freigegeben hat/);
});

test('official download guidance rejects missing rights confirmation and unsupported links', () => {
  const service = new ClipStudioService('/tmp/tasse-video-link-test', null);
  assert.throws(() => service.prepareSourceLink({ url: 'https://youtu.be/AbC123_defG' }), /Nutzungsrechte/);
  assert.throws(() => service.prepareSourceLink({ url: 'https://example.com/video', rightsConfirmed: true }), /Unterstützt werden/);
});
