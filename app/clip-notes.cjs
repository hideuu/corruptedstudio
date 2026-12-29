// Notes on the timeline, for an AI of your choice. The AI never edits the project file. It sends back a list of
// changes, Studio checks each one, and the page applies them to the noted parts only, as one step you can undo.
//
//   node clip-notes.cjs list                 the request for the newest project with notes
//   node clip-notes.cjs send answer.json     check the answer and hand it to the open Studio page
const fs = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { randomUUID } = require('node:crypto');
const rules = require('./clip-note-rules.js');

const library = path.join(__dirname, '..', '.clip-library');
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const round = (value) => Math.round(value * 1000) / 1000;
const plain = (text) => String(text).replaceAll('*', '');
const projectFile = (root, id) => path.join(root, 'projects', `${id}.json`);
const answerFile = (root, id) => path.join(root, 'answers', `${id}.json`);
const footage = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi', '.png', '.jpg', '.jpeg', '.webp']);

// The project keeps captions in the time of the original video until the first cut.
function view(project) {
  const offset = project.timeline?.length ? 0 : project.start;
  const length = round(project.end - project.start);
  const spoken = (project.captions || []).map((cue) => ({ from: round(Math.max(0, cue.start - offset)), to: round(Math.min(length, cue.end - offset)), text: cue.text }))
    .filter((cue) => cue.to > cue.from);
  const notes = (project.notes || []).filter((note) => note.text?.trim() && note.start < length)
    .map((note) => ({ key: note.key, id: `note-${note.number}`, from: round(note.start), to: round(Math.min(length, note.end)), text: note.text.trim() }));
  return { length, spoken, notes };
}

function mediaFile(root, id) {
  return uuid.test(id) ? path.join(root, 'media', id, 'source.*') : 'not saved';
}

function requestText(root, id, project) {
  const { length, spoken, notes } = view(project);
  const near = (note, list) => list.filter((item) => item.to > note.from - 2 && item.from < note.to + 2);
  const parts = notes.map((note) => {
    const layers = (project.overlays || []).filter((layer) => layer.end > note.from && layer.start < note.to && layer.text)
      .map((layer) => `"${plain(layer.text).replace(/\s+/gu, ' ')}"`);
    return [`${note.id}, from ${note.from} to ${note.to} seconds: ${note.text}`,
      `  Captions around it: ${near(note, spoken).map((cue) => `[${cue.from}-${cue.to}] ${cue.text}`).join(' ') || 'none'}`,
      ...(layers.length ? [`  Text on screen: ${layers.join(', ')}`] : [])].join('\n');
  });
  const pieces = project.timeline?.length ? project.timeline : [{ media: project.originalSource, start: project.start, end: project.end }];
  let at = 0;
  const footageLines = pieces.map(({ media, start, end, speed = 1 }) => {
    const from = at;
    at += (end - start) / speed;
    return `[${round(from)}-${round(at)}] ${media?.name || 'video'}, from ${round(start)} seconds in the file${speed === 1 ? '' : `, at ${speed}x`}: ${mediaFile(root, media?.id)}`;
  });
  return `You are helping with a short vertical video in Corrupted.bit Studio. Do the notes below. Change nothing else.

The clip is ${length} seconds long. Its style is ${project.house?.style || 'not set'}. All times are seconds from the start of the clip.

NOTES
${parts.join('\n')}

VIDEO (only if you can open files on this computer and a note needs you to see the picture)
${footageLines.join('\n')}

YOUR ANSWER
Answer with JSON only, in this form:
{"changes":[{"note":"note-1","do":"zoom","from":1.2,"to":2.5,"amount":1.3}],"message":"One short sentence on what you did"}

"note" is required. "from" and "to" are optional and must stay inside the note. Without them the change covers the whole note. You can use:
- {"do":"cut"} removes that part of the video.
- {"do":"speed","value":1.25} from 0.5 to 2.
- {"do":"zoom","amount":1.3} from 1 to 2. Add "fromAmount":1 for a slow zoom.
- {"do":"flash","color":"#ffffff"} at "from".
- {"do":"sound","type":"whoosh","volume":0.35} at "from". Types: ${rules.sounds.join(', ')}.
- {"do":"caption","text":"new words"} rewrites the caption at that time. Put *stars* around words to color them.
- {"do":"text","text":"WORDS","y":0.2} puts big words on the video. "y" goes from 0 (top) to 1 (bottom).
- {"do":"title","text":"Line one\\nLine two"} rewrites the title.
- {"do":"graphic","graphic":"number","text":"$480K\\na month","color":"#ffe600"} adds a motion graphic. Kinds: name (name, then role), number (counts up), list (one item a line), versus (two lines), circle, arrow, progress. For circle and arrow add "box":[x,y,width,height] from 0 to 1.
- {"do":"broll","file":"C:\\\\full\\\\path\\\\clip.mp4","fileStart":0} shows a picture or video file from this computer over the noted part. The voice keeps playing. Only use a file that exists.
- {"do":"remove","what":"caption"} also: zoom, flash, sound, text.

Keep words true to what is said in the video. If a note cannot be done with these, leave it out and say so in "message".

HOW TO SEND IT
If you can run commands on this computer, save the JSON to a file and run this. It checks the answer and tells you what to fix. Studio then applies it by itself:
node "${path.join(__dirname, 'clip-notes.cjs')}" send "answer.json" ${id}
If you cannot, reply with the JSON and nothing else. The user pastes it into Studio.
`;
}

const isText = (value, most) => typeof value === 'string' && Boolean(value.trim()) && value.length <= most;
const isNumber = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
const isColor = (value) => /^#[0-9a-f]{6}$/iu.test(value);

function answerJson(text) {
  const from = text.indexOf('{');
  const to = text.lastIndexOf('}');
  try { return JSON.parse(text.slice(from, to + 1)); }
  catch { throw new Error('This is not a valid answer. Copy the whole answer, from the first { to the last }.'); }
}

// Checks every change. Times come back counted from the start of the note, so a note can still move before the answer arrives.
function cleanAnswer(input, project) {
  const { notes } = view(project);
  if (!input || !Array.isArray(input.changes)) throw new Error('The answer needs a "changes" list.');
  if (input.changes.length > 40) throw new Error('Use at most 40 changes.');
  const changes = input.changes.map((change, index) => {
    const fail = (text) => { throw new Error(`Change ${index + 1}: ${text}`); };
    const note = notes.find(({ id }) => id === change?.note);
    if (!note) fail(`"note" must be one of ${notes.map(({ id }) => id).join(', ') || 'the open notes, and there are none'}.`);
    const from = change.from ?? note.from;
    const to = change.to ?? note.to;
    if (!isNumber(from, note.from - .1, note.to + .1) || !isNumber(to, note.from - .1, note.to + .1) || to < from) {
      fail(`"from" and "to" must stay between ${note.from} and ${note.to}.`);
    }
    const clean = { note: note.key, do: change.do, from: round(Math.max(note.from, from) - note.from), to: round(Math.min(note.to, to) - note.from) };
    const long = () => { if (clean.to - clean.from < .1) fail('"from" and "to" must be at least 0.1 seconds apart.'); };
    const color = () => { if (change.color !== undefined) { if (!isColor(change.color)) fail('"color" must look like "#ffe600".'); clean.color = change.color.toLowerCase(); } };
    switch (change.do) {
      case 'cut': long(); break;
      case 'speed':
        long();
        if (!isNumber(change.value, .5, 2)) fail('"value" must be from 0.5 to 2.');
        clean.value = change.value;
        break;
      case 'zoom':
        long();
        if (!isNumber(change.amount, 1, 2) || !isNumber(change.fromAmount ?? 1, 1, 2)) fail('"amount" must be from 1 to 2.');
        Object.assign(clean, { amount: change.amount, ...(change.fromAmount === undefined ? {} : { fromAmount: change.fromAmount }) });
        break;
      case 'flash': color(); break;
      case 'sound':
        if (!rules.sounds.includes(change.type)) fail(`"type" must be one of ${rules.sounds.join(', ')}.`);
        if (!isNumber(change.volume ?? .35, 0, 1)) fail('"volume" must be from 0 to 1.');
        Object.assign(clean, { type: change.type, volume: change.volume ?? .35 });
        break;
      case 'caption':
        if (!isText(change.text, 360)) fail('"text" is missing or too long.');
        clean.text = change.text.trim();
        break;
      case 'text':
      case 'title':
        if (change.do === 'text') long();
        if (!isText(change.text, 160)) fail('"text" is missing or longer than 160 letters.');
        if (!isNumber(change.y ?? .2, 0, 1)) fail('"y" must be from 0 to 1.');
        color();
        Object.assign(clean, { text: change.text.trim(), y: change.y ?? .2 });
        break;
      case 'graphic':
        long();
        if (!rules.graphics.includes(change.graphic)) fail(`"graphic" must be one of ${rules.graphics.join(', ')}.`);
        if (change.text !== undefined && !isText(change.text, 300)) fail('"text" is empty or too long.');
        if (change.box !== undefined) {
          const [x, y, width, height] = Array.isArray(change.box) ? change.box : [];
          if (!isNumber(x, 0, .95) || !isNumber(y, 0, .95) || !isNumber(width, .05, 1) || !isNumber(height, .005, 1) || x + width > 1.001 || y + height > 1.001) {
            fail('"box" must be [x, y, width, height] inside the frame, from 0 to 1.');
          }
          clean.box = [x, y, width, height];
        }
        color();
        Object.assign(clean, { graphic: change.graphic, ...(change.text ? { text: change.text.trim() } : {}) });
        break;
      case 'broll':
        long();
        if (typeof change.file !== 'string' || !path.isAbsolute(change.file) || /^[\\/]{2}/u.test(change.file) || !footage.has(path.extname(change.file).toLowerCase())) {
          fail('"file" must be the full path of a picture or video on this computer.');
        }
        if (!isNumber(change.fileStart ?? 0, 0, 86400)) fail('"fileStart" must be 0 or more seconds.');
        Object.assign(clean, { file: change.file, fileStart: change.fileStart ?? 0 });
        break;
      case 'remove':
        if (!rules.removable.includes(change.what)) fail(`"what" must be one of ${rules.removable.join(', ')}.`);
        clean.what = change.what;
        break;
      default: fail('"do" is not something Studio can do.');
    }
    return clean;
  });
  return { changes, message: isText(input.message, 600) ? input.message.trim() : '' };
}

// Copies footage into the library, so the project keeps working if the original file is moved.
async function takeFootage(answer, root) {
  const engine = require('./clip-engine.cjs');
  const taken = new Map();
  for (const change of answer.changes) {
    if (change.do !== 'broll') continue;
    if (!taken.has(change.file)) {
      const stat = await fs.stat(change.file).catch(() => undefined);
      if (!stat?.isFile() || !stat.size || stat.size > 2 * 1024 ** 3) throw new Error(`This file was not found or is over 2 GB: ${change.file}`);
      const extension = path.extname(change.file).toLowerCase();
      const kind = ['.png', '.jpg', '.jpeg', '.webp'].includes(extension) ? 'image' : 'video';
      const id = randomUUID();
      const dir = path.join(root, 'media', id);
      await fs.mkdir(dir, { recursive: true });
      const file = path.join(dir, `source${extension}`);
      try {
        await fs.copyFile(change.file, file);
        let media = {};
        if (kind === 'image') await engine.checkImage(file);
        else media = await engine.analyze(file);
        const name = path.basename(change.file).slice(0, 240);
        await fs.writeFile(path.join(dir, 'media.json'), JSON.stringify({ extension, media, kind, name }));
        taken.set(change.file, { id, ...media, name, kind, source: `/api/clips/source/${id}` });
      } catch {
        for (const name of await fs.readdir(dir).catch(() => [])) await fs.unlink(path.join(dir, name)).catch(() => {});
        await fs.rmdir(dir).catch(() => {});
        throw new Error(`Studio could not read this file: ${change.file}`);
      }
    }
    change.media = taken.get(change.file);
    delete change.file;
  }
  return answer;
}

async function readProject(root, id) {
  if (!uuid.test(id)) throw new Error('This project was not found.');
  try { return JSON.parse(await fs.readFile(projectFile(root, id), 'utf8')); }
  catch { throw new Error('This project was not found. Open it in Studio and wait until it says Saved.'); }
}

async function newestWithNotes(root) {
  const names = (await fs.readdir(path.join(root, 'projects')).catch(() => [])).filter((name) => uuid.test(path.basename(name, '.json')) && name.endsWith('.json'));
  const files = await Promise.all(names.map(async (name) => ({ id: path.basename(name, '.json'), time: (await fs.stat(path.join(root, 'projects', name))).mtimeMs })));
  for (const { id } of files.sort((a, b) => b.time - a.time)) {
    const project = await readProject(root, id).catch(() => undefined);
    if (project && view(project).notes.length) return id;
  }
  throw new Error('No project has open notes. Add one in Studio and wait until it says Saved.');
}

async function takeAnswer(root, id, text) {
  const project = await readProject(root, id);
  return takeFootage(cleanAnswer(answerJson(text), project), root);
}

async function sendAnswer(root, id, text) {
  const answer = await takeAnswer(root, id, text);
  await fs.mkdir(path.join(root, 'answers'), { recursive: true });
  const pending = path.join(root, 'answers', `${randomUUID()}.tmp`);
  await fs.writeFile(pending, JSON.stringify(answer), { flag: 'wx' });
  await fs.rename(pending, answerFile(root, id));
  return answer;
}

async function waitingAnswer(root, id) {
  if (!uuid.test(id)) throw new Error('This project was not found.');
  try { return JSON.parse(await fs.readFile(answerFile(root, id), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

const clearAnswer = (root, id) => uuid.test(id) ? fs.rm(answerFile(root, id), { force: true }) : undefined;

// A spoken note becomes text on this computer. English, like the captions.
async function hearNote(bytes) {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'studio-note-'));
  const file = path.join(dir, 'note.webm');
  try {
    await fs.writeFile(file, bytes);
    const words = await require('./clip-highlights.cjs').transcribeWords({ file }, 0, 60,
      'Zoom in here. Add a whoosh sound. Cut this part. Make the caption bigger. Add a flash.');
    return words.map(({ text }) => text).join(' ').replace(/\s+/gu, ' ').trim();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

module.exports = { requestText, cleanAnswer, takeAnswer, sendAnswer, waitingAnswer, clearAnswer, readProject, hearNote, view };

if (require.main === module) {
  const [action, ...rest] = process.argv.slice(2);
  (async () => {
    if (action === 'list') {
      const id = rest[0] || await newestWithNotes(library);
      console.log(requestText(library, id, await readProject(library, id)));
    } else if (action === 'send' && rest[0]) {
      const id = rest[1] || await newestWithNotes(library);
      const { changes } = await sendAnswer(library, id, await fs.readFile(rest[0], 'utf8'));
      console.log(`Accepted ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}. Studio applies them if this project is open, or the next time it is opened.`);
    } else console.log('Use: node clip-notes.cjs list [project]   or   node clip-notes.cjs send answer.json [project]');
  })().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
