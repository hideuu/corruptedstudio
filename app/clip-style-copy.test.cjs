const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { cleanStyle, copyStyle } = require('./clip-style-copy.cjs');
const house = require('./clip-styles.js');
const engine = require('./clip-engine.cjs');

const exec = promisify(execFile);
const words = 'We went from seven dollars to a very big number and nobody at the company believed it was real until they saw the account'
  .split(' ').map((text, index) => ({ start: index * .3, end: index * .3 + .28, text }));

// Export a clip in a known style, then read the style back from the finished video.
async function roundTrip(style, framing, flash) {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'style-copy-test-'));
  try {
    const raw = path.join(dir, 'raw.mp4');
    await exec(path.join(__dirname, 'ffmpeg.exe'), ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=30:d=7',
      '-vf', 'boxblur=12,eq=brightness=0.08:saturation=.5', '-pix_fmt', 'yuv420p', raw]);
    house.styles.test = cleanStyle(style);
    await engine.render(raw, dir, { start: 0, end: 7, framing, captions: house.chunkCaptions('test', words, 'big number', 7), captionStyle: 'test',
      sfx: [], finish: { style: 'test', zooms: [], flashes: flash ? [{ time: 3, color: flash }] : [] } });
    const file = path.join(dir, 'short.mp4');
    return (await copyStyle(file, await engine.probe(file)));
  } finally {
    delete house.styles.test;
    await fs.rm(dir, { recursive: true, force: true });
  }
}

const near = (value, wanted, slack, label) => assert.ok(Math.abs(value - wanted) <= slack, `${label}: ${value}, wanted about ${wanted}`);

test('reads a tall caption style back', async () => {
  const { style, found, picture } = await roundTrip({ caption: { font: 'Anton', size: 96, color: '#ffffff', key: ['#39ff5c'], outline: 6, y: .64, upper: true, words: 3 } }, 'crop', '#ffffff');
  assert.equal(found.captions, true);
  assert.equal(style.caption.font, 'Anton');
  near(style.caption.size, 96, 6, 'size');
  near(style.caption.y, .64, .012, 'position');
  assert.equal(style.caption.upper, true);
  assert.equal(style.caption.color, '#ffffff');
  assert.match(style.flash, /^#f/u);
  assert.ok(picture.length > 1000);
});

test('reads small letters and square framing back', async () => {
  const { style } = await roundTrip({ caption: { font: 'Montserrat ExtraBold', size: 66, color: '#ffffff', key: ['#2ba6ff'], outline: 5, y: .56, upper: false, words: 4 } }, 'stage');
  assert.equal(style.caption.font, 'Montserrat ExtraBold');
  near(style.caption.size, 66, 6, 'size');
  assert.equal(style.caption.upper, false);
  assert.equal(style.framing, 'stage');
  assert.equal(style.flash, undefined);
});

test('a saved style keeps only safe numbers and choices', () => {
  const style = cleanStyle({ label: ' A\u0000 b ', grade: 'movie=x', sounds: 'modo', framing: '../x', punch: 99, flash: 'red;',
    caption: { font: 'x', file: '../../secret', size: 9999, y: -4, key: ['blue', '#ABCDEF'] }, title: { look: 'zzz' } });
  assert.equal(style.label, 'A b');
  assert.equal(style.grade, undefined);
  assert.equal(style.sounds, 'none');
  assert.equal(style.framing, 'crop');
  assert.equal(style.punch, 1.4);
  assert.equal(style.flash, undefined);
  assert.equal(style.caption.file, 'Montserrat.ttf');
  assert.equal(style.caption.size, 170);
  assert.equal(style.caption.y, .08);
  assert.deepEqual(style.caption.key, ['#abcdef']);
  assert.equal(style.title.look, 'words');
});
