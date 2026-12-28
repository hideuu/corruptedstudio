const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { encode, startApi, pixels, audio } = require('./clip-test-helpers.cjs');

test('overlays and independent audio survive project reload and render across cuts', { timeout: 180_000 }, async () => {
  const temporary = await fs.mkdtempDisposable(path.join(os.tmpdir(), 'studio-phase2-test-'));
  const file = (name) => path.join(temporary.path, name);
  const exportsRoot = file('Exports');
  let api;
  try {
    await Promise.all([
      encode('-f', 'lavfi', '-i', 'color=black:s=160x90:r=30:d=2', '-f', 'lavfi', '-i',
        'aevalsrc=0.2*sin(2*PI*440*t):s=44100:d=2', '-c:v', 'libx264', '-c:a', 'aac', file('base.mp4')),
      encode('-f', 'lavfi', '-i', 'color=red@0.8:s=64x32,format=rgba', '-frames:v', '1', '-threads', '1', file('red.png')),
      encode('-f', 'lavfi', '-i', 'color=lime@1:s=64x32,format=rgba', '-frames:v', '1', '-threads', '1', file('green.png')),
      encode('-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*if(lt(t\\,0.5)\\,880\\,660)*t):s=44100:d=2', file('track.wav')),
    ]);
    api = await startApi(exportsRoot);
    const base = await api.upload(file('base.mp4'), 'video/mp4');
    const red = await api.upload(file('red.png'), 'image/png');
    const green = await api.upload(file('green.png'), 'image/png');
    const track = await api.upload(file('track.wav'), 'audio/wav');
    assert.equal(track.kind, 'audio');
    assert.ok(Math.abs(track.duration - 2) < 0.08);

    const project = {
      segments: [{ id: base.id, start: 0, end: 0.8 }, { id: base.id, start: 1.1, end: 1.9 }],
      framing: 'original',
      overlays: [
        { id: red.id, start: 0.2, end: 1.2, x: 0.1, y: 0.2, width: 0.55, height: 0.45, opacity: 0.5 },
        { id: green.id, start: 0.65, end: 1.35, x: 0.4, y: 0.25, width: 0.4, height: 0.4 },
      ],
      audioTracks: [{ id: track.id, start: 0.4, end: 1.1, sourceStart: 0.55, volume: 0.5 }],
      sourceVolume: 0.25,
    };
    const { id } = await api.request('project/save', { project }, 200);
    await api.close();
    api = undefined;
    api = await startApi(exportsRoot);
    const { project: restored } = await api.request('project/load', { id }, 200);
    assert.deepEqual(restored, project);

    const preview = await api.request('compose', restored, 201);
    const previewFile = file('preview.mp4');
    await fs.writeFile(previewFile, await api.request(preview.source.slice('/api/clips/'.length), undefined, 200));
    const result = await api.request('export', restored, 200);
    const output = file(result.video.slice(1));
    for (const render of [previewFile, output]) {
      const [before, active, acrossCut, after, amplitude] = await Promise.all([
        pixels(render, 0.1), pixels(render, 0.45), pixels(render, 0.9), pixels(render, 1.45), audio(render),
      ]);
      assert.ok(before(0.25, 0.4).every((value) => value < 20), 'Overlay has a timed start');
      const [r, g, b] = active(0.25, 0.4);
      assert.ok(r > 75 && r < 130 && g < 25 && b < 25, `PNG alpha and timeline opacity blend over black: ${r},${g},${b}`);
      assert.ok(active(0.05, 0.4).every((value) => value < 20), 'Overlay is positioned horizontally');
      assert.ok(active(0.25, 0.1).every((value) => value < 20), 'Overlay is positioned vertically');
      assert.ok(acrossCut(0.25, 0.4)[0] > 75, 'First overlay continues across the cut');
      const [overlapRed, overlapGreen] = acrossCut(0.5, 0.4);
      assert.ok(overlapRed < 30 && overlapGreen > 170, 'The later layer covers the earlier one');
      assert.ok(after(0.5, 0.4).every((value) => value < 20), 'Both overlays have ended');
      const original = amplitude(440, 0.2);
      const added = amplitude(660, 0.85);
      assert.ok(original > 0.025 && original < 0.065, `Original audio gain: ${original}`);
      assert.ok(added > 0.06 && added < 0.11, `Added track gain: ${added}`);
      assert.ok(amplitude(660, 0.15) < 0.01 && amplitude(660, 1.3) < 0.01, 'Track has a timed start and end');
      assert.ok(amplitude(660, 0.44) > 0.06 && amplitude(880, 0.44) < 0.01, 'Track starts at its source offset');
    }

    const { segments, ...layers } = restored;
    const single = await api.request('export', { ...layers, id: base.id, start: 0.2, end: 1.8, sourceVolume: 0 }, 200);
    const singleFile = file(single.video.slice(1));
    assert.ok((await pixels(singleFile, 0.45))(0.25, 0.4)[0] > 75, 'Single-clip export includes overlays');
    const singleAudio = await audio(singleFile);
    assert.ok(singleAudio(440, 0.85) < 0.01 && singleAudio(660, 0.85) > 0.06, 'Single-clip export can mute its source');
  } finally {
    try {
      if (api) await api.close();
    } finally {
      await temporary.remove();
    }
  }
});
