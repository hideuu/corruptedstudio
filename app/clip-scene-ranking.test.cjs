const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { encode } = require('./clip-test-helpers.cjs');
const { analyze } = require('./clip-engine.cjs');
const { frameAnalyzer, rankScenes } = require('./clip-scene-ranking.cjs');

test('frame sampling detects movement and cuts even when raw frames span chunks', () => {
  const analyzer = frameAnalyzer();
  const dark = Buffer.alloc(48 * 28 * 3);
  const moving = Buffer.from(dark);
  moving.fill(255, 0, 300);
  const light = Buffer.alloc(dark.length, 255);
  const input = Buffer.concat([dark, dark, moving, light]);
  for (let start = 0; start < input.length; start += 153) analyzer.add(input.subarray(start, start + 153));
  assert.equal(analyzer.samples.length, 4);
  assert.deepEqual(analyzer.samples[1], { motion: 0, cut: false });
  assert.ok(analyzer.samples[2].motion > .1);
  assert.equal(analyzer.samples[3].cut, true);
});

test('ranking includes a quiet visual highlight and an unrelated audio highlight', () => {
  const scenes = Array.from({ length: 200 }, (_, index) => ({
    motion: index >= 128 && index < 192 ? .55 : 0,
    cut: index === 128 || index === 150 || index === 170,
  }));
  const energy = Array.from({ length: 400 }, (_, index) => index < 128 ? .10 : 0);
  const ranked = rankScenes(100, energy, .10, scenes);
  assert.ok(ranked.some((moment) => /audio/i.test(moment.reason) && moment.start < 10));
  assert.ok(ranked.some((moment) => /scene|movement/i.test(moment.reason) && moment.start >= 45));
  for (const [i, moment] of ranked.entries()) {
    assert.ok(moment.start >= 0 && moment.end <= 100 && moment.score >= 0 && moment.score <= 100);
    assert.ok(ranked.slice(i + 1).every((other) => moment.start >= other.end || moment.end <= other.start));
  }
});

test('silent sources prioritize visible changes and static sources receive review ranges', { timeout: 60_000 }, async () => {
  const temporary = await fs.mkdtempDisposable(path.join(os.tmpdir(), 'studio-scenes-'));
  try {
    const active = path.join(temporary.path, 'active.mp4');
    const still = path.join(temporary.path, 'still.mp4');
    await encode('-f', 'lavfi', '-i', 'color=black:s=160x90:r=10:d=30', '-f', 'lavfi', '-i',
      'testsrc2=s=160x90:r=10:d=28', '-f', 'lavfi', '-i', 'color=black:s=160x90:r=10:d=30',
      '-filter_complex', '[0:v][1:v][2:v]concat=n=3:v=1:a=0', '-c:v', 'libx264', '-threads', '1', active);
    await encode('-f', 'lavfi', '-i', 'color=black:s=160x90:r=10:d=40', '-c:v', 'libx264', '-threads', '1', still);
    const result = await analyze(active);
    assert.equal(result.hasAudio, false);
    assert.deepEqual(result.waveform, []);
    assert.ok(result.moments[0].start >= 20 && result.moments[0].start < 45, JSON.stringify(result.moments));
    assert.match(result.moments[0].reason, /scene|movement/i);
    assert.ok(result.moments[0].score > 0);
    assert.equal(result.moments[0].visual, true);
    const fallback = await analyze(still);
    assert.ok(fallback.moments.length > 0);
    assert.ok(fallback.moments.every((moment) => moment.score === null));
  } finally {
    await temporary.remove();
  }
});
