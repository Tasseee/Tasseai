'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildAgentTimeline } = require('../src/utils/agent-timeline.mjs');

test('agent timeline is driven by actual read, plan, proposal, review and terminal events', () => {
  const events = [
    { type: 'step', label: 'Projektstruktur analysieren', status: 'started' },
    { type: 'file_read', relativePath: 'src/App.jsx' },
    { type: 'plan', steps: ['Analysieren', 'Ändern', 'Testen'] },
    { type: 'proposal', proposal: { relativePath: 'src/App.jsx' } },
    { type: 'self_review', status: 'pass' },
    { type: 'terminal_proposal', proposal: { command: 'npm test' } },
  ];
  const timeline = buildAgentTimeline(events, [], true);
  assert.equal(timeline.find(item => item.id === 'context').status, 'done');
  assert.equal(timeline.find(item => item.id === 'plan').status, 'done');
  assert.equal(timeline.find(item => item.id === 'changes').status, 'waiting');
  assert.equal(timeline.find(item => item.id === 'review').status, 'done');
  assert.equal(timeline.find(item => item.id === 'tests').status, 'waiting');
  assert.equal(timeline.find(item => item.id === 'finish').status, 'running');
});

test('agent timeline reports test outcomes only after an actual result is available', () => {
  const events = [{ type: 'plan', steps: ['a', 'b', 'c'] }];
  const pending = buildAgentTimeline(events, [], false);
  const success = buildAgentTimeline(events, [{ command: 'npm test', exitCode: 0 }], false);
  const failure = buildAgentTimeline(events, [{ command: 'npm test', exitCode: 1 }], false);
  assert.equal(pending.find(item => item.id === 'tests').status, 'pending');
  assert.equal(success.find(item => item.id === 'tests').status, 'done');
  assert.equal(failure.find(item => item.id === 'tests').status, 'error');
});

test('agent timeline ignores unrelated commands and explicitly reports cancellation', () => {
  const unrelated = buildAgentTimeline([], [{ command: 'python script.py', exitCode: 0 }], false);
  assert.equal(unrelated.find(item => item.id === 'tests').status, 'pending');
  const cancelled = buildAgentTimeline([{ type: 'cancelled' }], [], false);
  assert.equal(cancelled.find(item => item.id === 'finish').status, 'cancelled');
  assert.match(cancelled.find(item => item.id === 'finish').detail, /abgebrochen/i);
});

test('active file proposals without a test command do not claim that tests are waiting', () => {
  const events = [
    { type: 'plan', steps: ['a', 'b', 'c'] },
    { type: 'proposal', proposal: { relativePath: 'src/App.jsx' } },
  ];
  const timeline = buildAgentTimeline(events, [], true);
  assert.equal(timeline.find(item => item.id === 'tests').status, 'pending');
});
