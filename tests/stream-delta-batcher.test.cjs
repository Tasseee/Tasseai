'use strict';
const test = require('node:test'); const assert = require('node:assert/strict');
const { createStreamDeltaBatcher } = require('../electron/stream-delta-batcher.cjs');
test('Streaming-Chunks werden gesammelt und vollständig in Reihenfolge ausgegeben', () => { const chunks=[]; const b=createStreamDeltaBatcher(x=>chunks.push(x),{intervalMs:250,maxChars:384}); b.push('Hallo'); b.push(' '); b.push('Welt'); assert.deepEqual(chunks,[]); b.flush(); assert.deepEqual(chunks,['Hallo Welt']); b.close(); b.push('ignoriert'); assert.deepEqual(chunks,['Hallo Welt']); });
test('Große Chunks werden ohne Warten sofort ausgegeben',()=>{const chunks=[];const b=createStreamDeltaBatcher(x=>chunks.push(x),{intervalMs:250,maxChars:32});b.push('x'.repeat(32));assert.deepEqual(chunks,['x'.repeat(32)]);b.cancel();});
test('Abbruch verwirft gepufferte Chunks',async()=>{const chunks=[];const b=createStreamDeltaBatcher(x=>chunks.push(x),{intervalMs:20,maxChars:384});b.push('Teilantwort');b.cancel();await new Promise(r=>setTimeout(r,40));assert.deepEqual(chunks,[]);});
