'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  createPacingEditList,
  buildPacingFilterComplex,
  buildCanvasFilter,
  buildBrollOverlayFilter,
  buildMusicMixFilter,
  buildPacingAudioNormalizeFilter,
  buildSubtitleFilter,
  buildKaraokeAssFromWords,
  analyseBeatGridFromWave,
  snapToBeatGrid,
} = require('../electron/clip-studio.cjs');

function executable(name) {
  const override = name === 'ffmpeg' ? process.env.FFMPEG_PATH : process.env.FFPROBE_PATH;
  const candidates = [override, name].filter(Boolean);
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['-version'], { encoding: 'utf8', windowsHide: true });
    if (!probe.error && probe.status === 0) return candidate;
  }
  throw new Error(name + ' executable is not available on PATH.');
}
function run(exe, args, cwd) {
  const result = spawnSync(exe, args, {
    cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error([
      'Command failed: ' + exe + ' ' + args.join(' '),
      result.error?.message || '',
      result.stderr || '',
      result.stdout || '',
    ].join('\n'));
  }
  return result.stdout || '';
}
function writePulseWav(file, seconds = 8, bpm = 120) {
  const sampleRate = 16000;
  const pcm = Buffer.alloc(sampleRate * seconds * 2);
  const interval = 60 / bpm;
  for (let pulse = 0.5; pulse < seconds; pulse += interval) {
    const first = Math.round(pulse * sampleRate);
    const last = Math.min(sampleRate * seconds, first + Math.round(sampleRate * 0.055));
    for (let index = first; index < last; index += 1) {
      const sample = Math.round(Math.sin(2 * Math.PI * 110 * (index - first) / sampleRate) * 0.65 * 32767);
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
  return fs.writeFile(file, Buffer.concat([header, pcm]));
}
async function probe(ffprobe, file) {
  const output = run(ffprobe, [
    '-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height',
    '-of', 'json', file,
  ]);
  return JSON.parse(output);
}
async function main() {
  if (process.platform !== 'win32') {
    throw new Error('This smoke test must run on a Windows runner.');
  }
  const ffmpeg = executable('ffmpeg');
  const ffprobe = executable('ffprobe');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tasseai-windows-long-clip-'));
  const longSource = path.join(root, 'long-source-180s.mp4');
  const music = path.join(root, 'beat-music.wav');
  const broll = path.join(root, 'licensed-broll-fixture.mp4');
  const assFile = path.join(root, 'captions.ass');
  const output = path.join(root, 'tasseai-smoke-output.mp4');
  const noMusicNormalizedOutput = path.join(root, 'tasseai-no-music-normalized.mp4');
  try {
    console.log('[windows-clip-smoke] generating a 180-second 720p source video');
    run(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=180',
      '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=180',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-shortest', longSource,
    ], root);
    const sourceInfo = await probe(ffprobe, longSource);
    const sourceDuration = Number(sourceInfo.format?.duration);
    assert.ok(sourceDuration >= 179 && sourceDuration <= 181, 'the source fixture must be a real 3-minute video');
    assert.equal(sourceInfo.streams.some(stream => stream.codec_type === 'audio'), true);

    console.log('[windows-clip-smoke] creating deterministic music and B-roll fixtures');
    await writePulseWav(music, 8, 120);
    run(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=5',
      '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p',
      broll,
    ], root);
    const beatGrid = await analyseBeatGridFromWave(music);
    assert.ok(beatGrid.bpm && Math.abs(beatGrid.bpm - 120) <= 6, 'the music beat grid should detect ~120 BPM');

    const clipStart = 30, clipEnd = 60;
    const transcript = [
      { start: 30, end: 35, text: 'Das ist der Anfang.' },
      { start: 38, end: 43, text: 'Jetzt kommt der nächste Teil.' },
      { start: 47, end: 52, text: 'So funktioniert der Schnitt.' },
      { start: 56, end: 60, text: 'Das ist das Ergebnis.' },
    ];
    const pacing = createPacingEditList(transcript, clipStart, clipEnd);
    assert.ok(pacing.cutCount >= 1, 'long transcript pauses should produce real edit ranges');
    const expectedDuration = clipEnd - clipStart - pacing.removedSeconds;
    assert.ok(expectedDuration > 15 && expectedDuration < 30);

    const words = [
      { start: 30.1, end: 30.32, text: 'Das' },
      { start: 30.34, end: 30.55, text: 'ist' },
      { start: 30.56, end: 30.94, text: 'fertig.' },
    ];
    await fs.writeFile(assFile, buildKaraokeAssFromWords(words, clipStart, clipEnd, pacing.ranges), 'utf8');
    const subtitle = buildSubtitleFilter(path.basename(assFile));
    const localBeats = beatGrid.beats.filter(time => time >= 0 && time <= expectedDuration);
    const brollAt = snapToBeatGrid(4.5, { beats: localBeats }, 0.18);

    const graph = [
      buildPacingFilterComplex(pacing.ranges),
      buildCanvasFilter(1080, 1920, 'crop', '', '', 'none', 30, '[vbase]', { x: 0.5, y: 0.5 }),
      buildBrollOverlayFilter(2, 1080, 1920, brollAt, 2.8, '[v]', '[vbroll]'),
      '[vbroll]' + subtitle + '[vfinal]',
      buildMusicMixFilter(expectedDuration, 0.14, true, 1, '[abase]'),
    ].join(';');

    console.log('[windows-clip-smoke] rendering 9:16 video with jump cuts, karaoke captions, B-roll and music');
    run(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', String(clipStart), '-i', longSource,
      '-stream_loop', '-1', '-i', music,
      '-stream_loop', '-1', '-i', broll,
      '-t', expectedDuration.toFixed(3),
      '-filter_complex', graph,
      '-map', '[vfinal]', '-map', '[aout]',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', output,
    ], root);

    const outputInfo = await probe(ffprobe, output);
    const videoStream = outputInfo.streams.find(stream => stream.codec_type === 'video');
    const audioStream = outputInfo.streams.find(stream => stream.codec_type === 'audio');
    assert.ok(videoStream && audioStream, 'the output must have both video and mixed audio');
    assert.equal(Number(videoStream.width), 1080);
    assert.equal(Number(videoStream.height), 1920);
    const outputDuration = Number(outputInfo.format?.duration);
    assert.ok(Math.abs(outputDuration - expectedDuration) < 1.3,
      'rendered duration should match the synchronised jump-cut timeline');

    console.log('[windows-clip-smoke] checking jump-cut export with normalized original audio and no music');
    const noMusicGraph = [
      buildPacingFilterComplex(pacing.ranges),
      buildPacingAudioNormalizeFilter(true, false),
    ].filter(Boolean).join(';');
    run(ffmpeg, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-ss', String(clipStart), '-i', longSource,
      '-t', expectedDuration.toFixed(3),
      '-filter_complex', noMusicGraph,
      '-map', '[vbase]', '-map', '[aout]',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '96k', noMusicNormalizedOutput,
    ], root);
    const noMusicInfo = await probe(ffprobe, noMusicNormalizedOutput);
    assert.ok(noMusicInfo.streams.some(stream => stream.codec_type === 'audio'),
      'the no-music jump-cut export must keep its normalized original audio');
    assert.ok(Math.abs(Number(noMusicInfo.format?.duration) - expectedDuration) < 1.3,
      'the no-music normalized export should preserve the jump-cut duration');

    const report = {
      platform: process.platform,
      sourceDurationSeconds: sourceDuration,
      outputDurationSeconds: outputDuration,
      outputWidth: Number(videoStream.width),
      outputHeight: Number(videoStream.height),
      pauseCuts: pacing.cutCount,
      removedPauseSeconds: pacing.removedSeconds,
      detectedMusicBpm: beatGrid.bpm,
      beatConfidence: beatGrid.confidence,
      brollStartSeconds: brollAt,
      karaokeAss: true,
      musicMix: true,
      noMusicAudioNormalization: true,
    };
    console.log(JSON.stringify(report, null, 2));
    await fs.writeFile(path.join(root, 'windows-clip-smoke-report.json'), JSON.stringify(report, null, 2), 'utf8');
  } finally {
    await fs.rm(root, { recursive: true, force: true }).catch(() => undefined);
  }
}
main().catch(error => {
  console.error(error?.stack || error);
  process.exitCode = 1;
});
