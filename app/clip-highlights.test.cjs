const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCaptions, highlightTitle, generateHighlights } = require('./clip-highlights.cjs');

test('local Whisper timestamps are relative, bounded and ordered', () => {
  const captions = parseCaptions({ transcription: [
    { offsets: { from: 2000, to: 3800 }, text: '  It worked!  ' },
    { offsets: { from: 200, to: 2000 }, text: 'I built the\n prototype.' },
    { offsets: { from: 7000, to: 9000 }, text: 'Out of range' },
    { offsets: { from: 0, to: 200 }, text: '  ' },
  ] }, 3);
  assert.deepEqual(captions, [
    { start: .2, end: 2, text: 'I built the prototype.' },
    { start: 2, end: 3, text: 'It worked!' },
  ]);
});

test('highlight titles select a coherent excerpt and handle silent footage', () => {
  assert.equal(highlightTitle([{ text: 'Um, I built a house from scratch.' }, { text: 'Wow!' }], {}, 0),
    'I built a house from scratch');
  assert.equal(highlightTitle([{ text: '[Music]' }], { reason: 'Fast scene changes' }, 0), 'Fast scene changes');
  assert.equal(highlightTitle([
    { text: 'Next up, Chetna McCann, great British bake-off contestant, has then gone on to write ten cookbooks.' },
    { text: 'She specializes in cakes and bakes.' },
  ], {}, 0), 'Chetna McCann, great British bake-off contestant');
});

test('highlight generation transcribes up to four ranked moments in order', async () => {
  const moments = Array.from({ length: 6 }, (_, i) => ({
    start: i * 6, end: i * 6 + 5, score: 100 - i, reason: 'Strong highlight',
  }));
  const source = { file: 'example.mp4', media: { hasAudio: true, duration: 36, moments } };
  const seen = [];
  const highlights = await generateHighlights(source, async (file, moment) => {
    assert.equal(file, 'example.mp4');
    seen.push(moment);
    return [{ start: 1, end: 2, text: 'The incredible moment begins here!' }];
  });
  assert.deepEqual(seen, moments.slice(0, 4));
  assert.equal(highlights.length, 4);
  assert.equal(highlights[2].title, 'The incredible moment begins here');
  assert.deepEqual(highlights[2].captions, [{ start: 1, end: 2, text: 'The incredible moment begins here!' }]);
  source.media.hasAudio = false;
  const silent = await generateHighlights(source, () => assert.fail('Silent footage needs no transcription'));
  assert.equal(silent[0].title, 'Strong highlight');
  assert.deepEqual(silent[0].captions, []);
});
