const test = require('node:test');
const assert = require('node:assert/strict');
const { findPauses, findFillers, joinCuts, threshold } = require('./clip-pauses.cjs');

// One level per hundredth of a second: speech at -20 dB, quiet at -70 dB.
const sound = (...parts) => parts.flatMap(([seconds, loud]) => Array(Math.round(seconds * 100)).fill(loud ? -20 : -70));

test('cuts a long pause and leaves room around the words', () => {
  const levels = sound([1, true], [1, false], [1, true]);
  const [cut, ...rest] = findPauses(levels, threshold(levels));
  assert.equal(rest.length, 0);
  assert.ok(cut.start >= 1.1 && cut.end <= 1.95, JSON.stringify(cut));
});

test('leaves a short breath alone', () => {
  assert.deepEqual(findPauses(sound([1, true], [.3, false], [1, true]), -45), []);
});

test('finds nothing to go by under steady sound', () => {
  assert.equal(threshold(Array(500).fill(-22)), undefined);
});

test('cuts an um that stands alone, never one that runs into a word', () => {
  const alone = sound([1, true], [.2, false], [.4, true], [.2, false], [1, true]);
  const words = [{ start: 0, end: 1, text: 'so' }, { start: 1.1, end: 1.7, text: 'um,' }, { start: 1.8, end: 2.8, text: 'then' }];
  const [cut] = findFillers(words, alone, -45);
  assert.ok(cut.start >= 1.1 && cut.start < 1.2 && cut.end > 1.6 && cut.end <= 1.7, JSON.stringify(cut));
  const joined = sound([1, true], [.2, false], [1.6, true]);
  assert.deepEqual(findFillers(words, joined, -45), []);
});

test('never cuts a normal word', () => {
  const levels = sound([1, true], [.2, false], [.4, true], [.2, false], [1, true]);
  assert.deepEqual(findFillers([{ start: 1.2, end: 1.6, text: 'umbrella' }, { start: 1.2, end: 1.6, text: 'her' }], levels, -45), []);
});

test('joins cuts that touch', () => {
  const joined = joinCuts([{ start: 2, end: 3, kind: 'filler' }, { start: 1, end: 2.02, kind: 'pause' }]);
  assert.equal(joined.length, 1);
  assert.deepEqual([joined[0].start, joined[0].end], [1, 3]);
});
