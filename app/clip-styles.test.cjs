const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const house = require('./clip-styles.js');
const { transcribeWords } = require('./clip-highlights.cjs');
const { encode, startApi, pixels, audio } = require('./clip-test-helpers.cjs');

// One word every 0.3 seconds, as Whisper returns them.
const speak = (text) => text.split(' ').map((word, index) => ({ text: word, start: index * .3, end: index * .3 + .3 }));
const line = 'I would put Derrick Henry above Barry Sanders because he ran 80 yards, honestly.';

test('captions split into short lines and keep names together', () => {
  const cues = house.chunkCaptions('football', speak(line), 'Derrick Henry');
  assert.ok(cues.some((cue) => cue.text === '*Derrick Henry*'));
  assert.ok(cues.some((cue) => cue.text.includes('80 yards')));
  assert.equal(house.plain(cues.map((cue) => cue.text).join(' ')), line);
  for (const [index, cue] of cues.entries()) {
    assert.ok(cue.end > cue.start);
    if (index) assert.ok(cue.start >= cues[index - 1].end - .001);
  }
  assert.equal(house.lookText('football', '*Henry,* honestly.'), '*HENRY* HONESTLY');
  assert.ok(house.chunkCaptions('modo', speak(line), 'Derrick Henry').every((cue) => !cue.text.includes(' ')));
});

test('switching between styles keeps every word', () => {
  const arbiter = house.chunkCaptions('arbiter', house.chunkCaptions('football', speak(line), 'Henry'), 'Henry');
  assert.equal(house.plain(arbiter.map((cue) => cue.text).join(' ')), line);
});

test('each style only uses its own sounds', async () => {
  const money = 'He made $5 on day one and then $480,000 in a single month';
  for (const id of Object.keys(house.styles)) {
    const cues = house.chunkCaptions(id, speak(money), 'day one');
    const list = house.placeSounds(id, cues, 6, 3);
    assert.ok(list.length && list.length <= 32);
    for (const { type, time } of list) {
      assert.ok(time >= 0 && time < 6);
      await fs.access(path.join(__dirname, 'style-sounds', `${type}.wav`));
    }
    assert.ok(house.finish(id, cues, 6, 3).flashes.length <= 2);
  }
  const jordan = house.placeSounds('jordan', house.chunkCaptions('jordan', speak(money)), 6);
  const cash = jordan.filter(({ type }) => type === 'cash');
  assert.equal(cash.length, 1);
  assert.ok(cash[0].time > 1.5, 'the cash register belongs to the biggest number');
  assert.ok(house.placeSounds('modo', [], 9, 5).some(({ type, time }) => type === 'vineboom' && time === 5));
});

test('local word timing leaves out music and noise labels', async () => {
  const heard = [[',', 0], ['[MUSIC', 0], ['PLAYING]', .3], ['Hello', .6], ['(laughs)', .9], ['there', 1.2]]
    .map(([text, start]) => ({ text, start, end: start + .3 }));
  let options;
  const words = await transcribeWords({ file: 'x.mp4' }, 2, 5, 'Derrick\nHenry', async (_file, _moment, _dir, given) => {
    options = given;
    return heard;
  });
  assert.deepEqual(words.map(({ text }) => text), ['Hello', 'there']);
  assert.deepEqual(options, { byWord: true, names: 'Derrick Henry' });
});

test('styles render through the clipping export', { timeout: 180_000 }, async () => {
  const temporary = await fs.mkdtempDisposable(path.join(os.tmpdir(), 'studio-style-test-'));
  const file = (name) => path.join(temporary.path, name);
  let api;
  try {
    await encode('-f', 'lavfi', '-i', 'color=blue:s=640x360:r=30:d=4', '-f', 'lavfi', '-i',
      'aevalsrc=0.05*sin(2*PI*440*t):s=44100:d=4', '-c:v', 'libx264', '-c:a', 'aac', file('base.mp4'));
    api = await startApi(file('Exports'));
    const media = await api.upload(file('base.mp4'), 'video/mp4');
    const words = speak('this one is the best pull ever wow');
    async function exported(id, extra = {}) {
      const { framing } = house.styles[id];
      const cues = house.chunkCaptions(id, words, '', 4);
      const result = await api.request('export', { id: media.id, start: 0, end: 4, framing, focus: 50, captionStyle: id, captions: cues,
        sfx: house.placeSounds(id, cues, 4, 2), finish: house.finish(id, cues, 4, 2), ...extra }, 200);
      const base = path.join(temporary.path, ...result.video.split('/').slice(1));
      assert.deepEqual((await fs.readdir(path.dirname(base))).sort(), ['captions.srt', 'short.mp4']);
      assert.ok(!(await fs.readFile(path.join(path.dirname(base), 'captions.srt'), 'utf8')).includes('*'));
      return base;
    }
    const arbiter = await exported('arbiter');
    const [calm, flash] = await Promise.all([pixels(arbiter, 1.7), pixels(arbiter, 2.05)]);
    assert.ok(calm(.5, .05).every((value) => value < 20), 'black above the square');
    assert.ok(calm(.1, .3)[2] > 150, 'the picture fills the square');
    assert.ok(flash(.1, .3)[1] > 150 && flash(.1, .3)[2] < 110, 'the flash lands on the big moment');
    assert.ok(flash(.5, .05).every((value) => value < 20), 'the flash stays inside the square');
    const football = await exported('football');
    assert.ok((await audio(football))(440, 3.5) > .1, 'quiet speech is brought up to the house loudness');
    const log = spawnSync(path.join(__dirname, 'ffmpeg.exe'), ['-hide_banner', '-i', football, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const loudness = Number(/I:\s*(-?[\d.]+) LUFS(?![\s\S]*I:\s*-?[\d.]+ LUFS)/u.exec(log)[1]);
    assert.ok(Math.abs(loudness + 14) < 1, `loudness was ${loudness}`);
    await exported('modo');
    await exported('jordan');
    await api.request('export', { id: media.id, start: 0, end: 4, finish: { style: 'nope' } }, 422);
    await api.request('export', { id: media.id, start: 0, end: 4, finish: { style: 'modo', flashes: [{ time: 1, color: 'red;x' }] } }, 422);
  } finally {
    try { if (api) await api.close(); } finally { await temporary.remove(); }
  }
});
