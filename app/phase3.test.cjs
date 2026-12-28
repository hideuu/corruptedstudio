const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { encode, startApi, pixels, audio } = require('./clip-test-helpers.cjs');

test('speed, transitions, color, keyframes and audio fades render in preview and export', { timeout: 180_000 }, async () => {
  const temporary = await fs.mkdtempDisposable(path.join(os.tmpdir(), 'studio-phase3-test-'));
  const file = (name) => path.join(temporary.path, name);
  let api;
  try {
    await Promise.all([
      encode('-f', 'lavfi', '-i', 'color=c=lime:s=160x90:r=30:d=2', '-f', 'lavfi', '-i',
        'aevalsrc=0.2*sin(2*PI*440*t):s=44100:d=2', '-vf', 'drawbox=x=80:y=0:w=80:h=90:color=blue:t=fill',
        '-c:v', 'libx264', '-c:a', 'aac', file('input.mp4')),
      encode('-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*660*t):s=44100:d=3', file('track.wav')),
    ]);
    api = await startApi(file('Exports'));
    const source = await api.upload(file('input.mp4'), 'video/mp4');
    const track = await api.upload(file('track.wav'), 'audio/wav');
    const project = {
      framing: 'original',
      segments: [
        { id: source.id, start: 0, end: 1.6, speed: 2, color: { brightness: 0.12, contrast: 1, saturation: 0 } },
        {
          id: source.id, start: 0, end: 1.1, speed: 0.5,
          transition: { type: 'black', duration: 0.4 },
          keyframes: [{ time: 0, x: 0, y: 0.5, scale: 2 }, { time: 2.2, x: 1, y: 0.5, scale: 2 }],
        },
      ],
      sourceFadeIn: 0.4,
      sourceFadeOut: 0.4,
      audioTracks: [{ id: track.id, start: 0.4, end: 2.8, fadeIn: 0.4, fadeOut: 0.4, volume: 0.8 }],
      captions: [{ start: 2.1, end: 2.4, text: 'Playback time' }],
    };
    const preview = await api.request('compose', project, 201);
    assert.ok(Math.abs(preview.duration - 3) < 0.1, `Playback duration was ${preview.duration}`);
    const previewFile = file('preview.mp4');
    await fs.writeFile(previewFile, await api.request(preview.source.slice('/api/clips/'.length), undefined, 200));
    const exported = await api.request('export', project, 200);
    const subtitles = await fs.readFile(file(exported.subtitles.slice(1)), 'utf8');
    assert.match(subtitles, /00:00:02,100 --> 00:00:02,400\r?\nPlayback time/u);

    for (const output of [previewFile, file(exported.video.slice(1))]) {
      const [graded, transition, left, middle, right, tone] = await Promise.all([
        pixels(output, 0.3), pixels(output, 0.79), pixels(output, 1.03), pixels(output, 1.9),
        pixels(output, 2.8), audio(output),
      ]);
      const gray = graded(0.25, 0.5);
      const brightenedBlue = graded(0.75, 0.5);
      assert.ok(gray[0] > 120 && Math.max(...gray) - Math.min(...gray) < 15, `Color grade gives bright grayscale: ${gray}`);
      assert.ok(brightenedBlue[0] > 45 && Math.max(...brightenedBlue) - Math.min(...brightenedBlue) < 15,
        `Brightness lifts the originally dark blue: ${brightenedBlue}`);
      assert.ok(transition(0.45, 0.5).every((value) => value < 50), 'The transition reaches black at the cut');
      assert.ok(left(0.75, 0.5)[1] > 150, 'The first keyframe zooms toward green');
      assert.ok(middle(0.25, 0.5)[1] > 150 && middle(0.75, 0.5)[2] > 150, 'Camera interpolates between keyframes');
      assert.ok(right(0.25, 0.5)[2] > 150, 'The last keyframe moves the crop to blue');

      const fast = tone(440, 0.5);
      const slow = tone(440, 1.4);
      assert.ok(fast > 0.06 && slow > 0.06, `Speed changes preserve the source pitch: ${fast}, ${slow}`);
      assert.ok(tone(440, 0.01) < fast * 0.35, 'Source audio fades in');
      assert.ok(tone(440, 2.88) < slow * 0.35, 'Source audio fades out');
      const added = tone(660, 1.4);
      assert.ok(added > 0.06, 'Independent track retains its pitch across the cut');
      assert.ok(tone(660, 0.41) < added * 0.35, 'Independent track fades in');
      assert.ok(tone(660, 2.68) < added * 0.35, 'Independent track fades out');
    }
  } finally {
    try {
      if (api) await api.close();
    } finally {
      await temporary.remove();
    }
  }
});
