'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
let extractSupportedClipLink;
let shouldStartClipWorkflow;
let parseRequestedClipCount;
test.before(async () => {
  ({ extractSupportedClipLink, shouldStartClipWorkflow, parseRequestedClipCount } = await import('../src/utils/video-link.mjs'));
});

test('extracts direct YouTube, Shorts, Twitch VOD and Twitch clip links', () => {
  assert.equal(extractSupportedClipLink('https://www.youtube.com/watch?v=AbC123_defG'), 'https://www.youtube.com/watch?v=AbC123_defG');
  assert.equal(extractSupportedClipLink('Mach TikToks aus https://youtu.be/AbC123_defG.'), 'https://youtu.be/AbC123_defG');
  assert.equal(extractSupportedClipLink('https://www.twitch.tv/videos/1234567890'), 'https://www.twitch.tv/videos/1234567890');
  assert.equal(extractSupportedClipLink('https://clips.twitch.tv/SomeClipSlug_123'), 'https://clips.twitch.tv/SomeClipSlug_123');
});

test('rejects unsupported domains, insecure links and plain channel links without a clip intent', () => {
  assert.equal(extractSupportedClipLink('https://example.com/video'), null);
  assert.equal(extractSupportedClipLink('http://youtube.com/watch?v=AbC123_defG'), null);
  assert.equal(shouldStartClipWorkflow('https://www.twitch.tv/streamername', null), false);
});

test('a pasted direct link starts the workflow; a contextual question needs clip intent', () => {
  const link = 'https://www.youtube.com/watch?v=AbC123_defG';
  assert.equal(shouldStartClipWorkflow(link, link), true);
  assert.equal(shouldStartClipWorkflow('Kannst du diesen Link erklären? ' + link, link), false);
  assert.equal(shouldStartClipWorkflow('Mach bitte TikTok-Clips aus ' + link, link), true);
});


test('parses the requested TikTok count from digits and German number words', () => {
  assert.equal(parseRequestedClipCount('Mache 8 TikToks aus diesem Videolink', 5), 8);
  assert.equal(parseRequestedClipCount('Erstelle acht TikToks daraus', 5), 8);
  assert.equal(parseRequestedClipCount('Mach 12 Clips aus dem Video', 5), 12);
  assert.equal(parseRequestedClipCount('Erstelle drei Shorts', 5), 3);
  assert.equal(parseRequestedClipCount('Mach TikTok-Clips daraus', 5), 5);
  assert.equal(parseRequestedClipCount('Erstelle 99 TikToks', 5), 20);
  assert.equal(parseRequestedClipCount('Erstelle eins TikTok', 5), 1);
});
