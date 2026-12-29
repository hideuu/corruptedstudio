const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { simple, graphics } = require('./clip-note-rules.js');
const { cleanAnswer, requestText, sendAnswer, waitingAnswer, clearAnswer } = require('./clip-notes.cjs');
const { checkLink } = require('./clip-link.cjs');

const id = '01e321dd-d63b-4382-85d3-2584118d4deb';
const project = { start: 4, end: 18, timeline: [], captions: [{ start: 9, end: 10, text: 'hello *there*' }], overlays: [], house: { style: 'modo' },
  originalSource: { id, name: 'a.mp4' }, notes: [{ key: 'k1', number: 1, start: 5, end: 7, text: 'make it funny' }, { key: 'k2', number: 2, start: 8, end: 9, text: ' ' }] };
const answer = (...changes) => cleanAnswer({ changes: changes.map((change) => ({ note: 'note-1', ...change })) }, project).changes;

test('understands simple notes and leaves unclear ones alone', () => {
  assert.deepEqual(simple('Zoom in slowly and add a whoosh.'), [{ do: 'zoom', amount: 1.2, fromAmount: 1 }, { do: 'sound', type: 'whoosh' }]);
  assert.deepEqual(simple('cut this part'), [{ do: 'cut' }]);
  assert.deepEqual(simple('make it 1.5x'), [{ do: 'speed', value: 1.5 }]);
  for (const note of ['cut the boring intro', 'zoom in on the hat', 'cut this and add a boom', 'make it 9x', '']) assert.equal(simple(note), undefined, note);
});

test('a request lists the notes in clip time and skips empty ones', () => {
  const text = requestText('/library', id, project);
  assert.match(text, /note-1, from 5 to 7 seconds: make it funny/u);
  assert.match(text, /\[5-6\] hello \*there\*/u);
  assert.doesNotMatch(text, /note-2, from/u);
  for (const kind of graphics) assert.ok(text.includes(kind));
});

test('times come back counted from the start of the note', () => {
  assert.deepEqual(answer({ do: 'zoom', from: 5.5, to: 6, amount: 1.3 }), [{ note: 'k1', do: 'zoom', from: .5, to: 1, amount: 1.3 }]);
  assert.deepEqual(answer({ do: 'cut' }), [{ note: 'k1', do: 'cut', from: 0, to: 2 }]);
});

test('a change cannot leave its note or use unsafe values', () => {
  for (const change of [{ do: 'cut', from: 0, to: 7 }, { do: 'cut', from: 5, to: 9 }, { note: 'note-2', do: 'cut' }, { do: 'speed', value: 9 }, { do: 'sound', type: 'tick' },
    { do: 'flash', color: 'red;' }, { do: 'broll', file: 'clip.mp4' }, { do: 'broll', file: '//server/share/a.mp4' }, { do: 'broll', file: '\\\\server\\share\\a.mp4' },
    { do: 'broll', file: path.resolve('/etc/passwd') }, { do: 'graphic', graphic: 'constructor' }, { do: 'erase' }]) assert.throws(() => answer(change), /^Error: Change 1/u, JSON.stringify(change));
});

test('an answer from the command waits for the page', async () => {
  const root = await fs.mkdtemp(path.join(tmpdir(), 'notes-test-'));
  try {
    await fs.mkdir(path.join(root, 'projects'));
    await fs.writeFile(path.join(root, 'projects', `${id}.json`), JSON.stringify(project));
    assert.equal(await waitingAnswer(root, id), null);
    await sendAnswer(root, id, 'Here: {"changes":[{"note":"note-1","do":"flash"}],"message":"Done"}');
    assert.equal((await waitingAnswer(root, id)).changes[0].do, 'flash');
    await clearAnswer(root, id);
    assert.equal(await waitingAnswer(root, id), null);
    await assert.rejects(sendAnswer(root, '../x', '{}'), /not found/u);
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

test('only opens links from known video sites', () => {
  assert.equal(checkLink(' https://vm.tiktok.com/abc '), 'https://vm.tiktok.com/abc');
  for (const link of ['http://tiktok.com/a', 'https://tiktok.com.evil.com/a', 'https://127.0.0.1/', 'file:///c:/a', '--exec', 'https://user:pass@tiktok.com/a']) assert.throws(() => checkLink(link), /^Error: Choose/u, link);
});
