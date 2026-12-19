'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { applyCandidateEdit } = require('../electron/clip-studio.cjs');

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
