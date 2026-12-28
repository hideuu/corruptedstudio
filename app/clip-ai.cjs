const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const path = require('node:path');
const gemini = require('./gemini.cjs');

function promptText(input, max = 1600) {
  if (typeof input !== 'string' || !input.trim() || input.trim().length > max) {
    throw new Error(`Enter text between 1 and ${max} characters.`);
  }
  return input.trim();
}

function contextSegments(segments) {
  if (!Array.isArray(segments)) return [];
  return segments.slice(0, 32).map((item) => ({
    name: typeof item?.name === 'string' ? item.name.slice(0, 100) : '',
    caption: typeof item?.caption === 'string' ? item.caption.slice(0, 360) : '',
    ...Object.fromEntries(['start', 'end', 'speed'].filter((field) => Number.isFinite(item?.[field]))
      .map((field) => [field, item[field]])),
  }));
}

const validNumber = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const validIndex = (index, size) => Number.isInteger(index) && index >= 0 && index < size;
const shortText = (value, max) => typeof value === 'string' && Boolean(value.trim()) && value.length <= max;

function normalizeAction(action, size) {
  const { type, index, value } = action ?? {};
  if (type === 'sourceVolume' && validNumber(value, 0, 1)) return { type, value };
  if (!validIndex(index, size)) return;
  if (type === 'speed' && validNumber(value, .5, 2)) return { type, index, value };
  if (type === 'brollPrompt' && shortText(value, 800)) return { type, index, value };
  if (type === 'transition' && ['black', 'white'].includes(value?.type) && validNumber(value.duration, .05, 2)) {
    return { type, index, value: { type: value.type, duration: value.duration } };
  }
  if (type === 'color' && value && typeof value === 'object') {
    const bounds = { brightness: [-.5, .5], contrast: [.5, 2], saturation: [0, 2] };
    const color = Object.entries(bounds).filter(([field, range]) => validNumber(value[field], ...range))
      .map(([field]) => [field, value[field]]);
    if (color.length) return { type, index, value: Object.fromEntries(color) };
  }
}

function localChat(prompt, size) {
  const action = [];
  const index = Number(/\bclip\s+(\d+)/iu.exec(prompt)?.[1] || 1) - 1;
  const speed = /\b(\d+(?:\.\d+)?|\.\d+)\s*[x×]/iu.exec(prompt);
  const transition = /\b(?:fade|transition)\b.*\b(black|white)\b/iu.exec(prompt);
  if (speed) action.push({ type: 'speed', index, value: Number(speed[1]) });
  if (transition) action.push({ type: 'transition', index, value: { type: transition[1].toLowerCase(), duration: .5 } });
  if (/\bbrighten\b|\bbrighter\b/iu.test(prompt)) action.push({ type: 'color', index, value: { brightness: .15 } });
  if (/\bdarken\b|\bdarker\b/iu.test(prompt)) action.push({ type: 'color', index, value: { brightness: -.15 } });
  if (/\bblack and white\b|\bgrayscale\b/iu.test(prompt)) action.push({ type: 'color', index, value: { saturation: 0 } });
  if (/\bmute\b.*\b(audio|sound|source|voice)\b/iu.test(prompt)) action.push({ type: 'sourceVolume', value: 0 });
  const actions = action.map((item) => normalizeAction(item, size)).filter(Boolean);
  return { message: actions.length ? 'Review the proposed edits before applying them.' :
    'Try specifying a clip number and playback speed, a fade through black or white, or a brightness adjustment.', actions };
}

async function suggest(action, input, key) {
  const segments = contextSegments(input.segments);
  const prompt = action === 'broll' && segments.length && typeof (input.prompt ?? '') === 'string' && !input.prompt?.trim() ?
    '' : promptText(input.prompt);
  const size = Math.max(1, segments.length);
  if (action === 'chat') {
    if (!key) return localChat(prompt, size);
    const response = await gemini.proposeClipEdits(
      'Return {message,actions:[{type,index,value}]}. Index is zero-based. Supported types: speed (0.5–2), ' +
      'color ({brightness:-0.5–0.5,contrast:0.5–2,saturation:0–2}), transition ({type:"black"|"white",duration:0.05–2}), ' +
      'sourceVolume (0–1, no index), brollPrompt (string). Propose at most 8 actions.', { prompt, segments }, key);
    const actions = Array.isArray(response?.actions) ? response.actions.slice(0, 8)
      .map((item) => normalizeAction(item, size)).filter(Boolean) : [];
    return { message: shortText(response?.message, 800) ? response.message : 'Review the proposed edits.', actions };
  }
  if (!key) {
    const shots = [
      ['Wide establishing shot', 'Set the location and atmosphere before the next cut.'],
      ['Close detail shot with a shallow depth of field', 'Direct attention to the subject mentioned in the clip.'],
      ['Medium shot with movement across the frame', 'Add visual momentum while the narration continues.'],
      ['Overhead shot with clear foreground shapes', 'Give the sequence a distinct angle and readable composition.'],
      ['Low-angle shot with foreground depth', 'Emphasize scale and provide contrast between shots.'],
      ['Quiet cutaway with a simple silhouette', 'Give the final moment room to breathe.'],
    ];
    return { suggestions: Array.from({ length: Math.min(size, 6) }, (_, index) => ({
      index,
      prompt: [shots[index][0], prompt.slice(0, 340), segments[index]?.caption || segments[index]?.name]
        .filter(Boolean).join('. '),
      reason: shots[index][1],
    })) };
  }
  const response = await gemini.proposeClipEdits(
    'Return {suggestions:[{index,prompt,reason}]}. Suggest up to 6 visual B-roll prompts, each with a zero-based clip index. ' +
    'Keep each prompt under 800 characters and each reason under 300 characters.', { prompt, segments }, key);
  const suggestions = Array.isArray(response?.suggestions) ? response.suggestions.slice(0, 6)
    .filter((item) => validIndex(item?.index, size) && shortText(item.prompt, 800) && shortText(item.reason, 300))
    .map(({ index, prompt, reason }) => ({ index, prompt, reason })) : [];
  return { suggestions };
}

async function voice(input, key, dir) {
  const line = promptText(input.text, 1200);
  if (key) {
    const name = input.voice || 'Kore';
    if (!['Kore', 'Puck'].includes(name)) throw new Error('Choose Gemini Puck or Gemini Kore.');
    await gemini.speak({ scenes: [{ line }], language: input.language === 'Tagalog' ? 'Tagalog' : 'English' }, key, name, dir);
    return path.join(dir, 'gemini-0.wav');
  }
  const file = path.join(dir, 'source.wav');
  const manifest = path.join(dir, 'speech.json');
  const name = typeof input.voice === 'string' ? input.voice.slice(0, 60) : '';
  await fs.writeFile(manifest, JSON.stringify({ voice: name || 'Zira', lines: [{ file, text: line }] }));
  try {
    await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(__dirname, 'speech.ps1'), '-Manifest', manifest], { timeout: 60000, windowsHide: true });
  } catch {
    throw new Error('Windows could not create narration. Check that a desktop speech voice is installed.');
  } finally {
    await fs.unlink(manifest).catch(() => {});
  }
  return file;
}

module.exports = { suggest, voice, promptText };
