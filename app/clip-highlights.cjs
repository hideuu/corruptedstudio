const path = require('node:path');
const fs = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const exec = promisify(execFile);
const ffmpeg = path.join(__dirname, 'ffmpeg.exe');
const whisperDir = path.join(__dirname, 'whisper');
const whisper = path.join(whisperDir, 'whisper-cli.exe');
const model = path.join(whisperDir, 'ggml-base.en.bin');

function parseCaptions(result, duration, limit = 500) {
  if (!Array.isArray(result?.transcription)) throw new Error('The local transcription returned unreadable captions.');
  const captions = [];
  for (const segment of result.transcription) {
    const { from, to } = segment?.offsets ?? {};
    if (!Number.isFinite(from) || !Number.isFinite(to) || typeof segment.text !== 'string') continue;
    const start = Math.min(duration, Math.max(0, from / 1000));
    const end = Math.min(duration, Math.max(0, to / 1000));
    const text = segment.text.replace(/\s+/gu, ' ').replace(/[\u0000-\u001F\u007F]/gu, '').trim().slice(0, 360);
    if (text && end - start >= .01) captions.push({ start, end, text });
  }
  return captions.sort((a, b) => a.start - b.start).slice(0, limit);
}

function highlightTitle(captions, moment, index) {
  const transcript = captions.map(({ text }) => text.replace(/\[[^\]]+\]|\([^)]*\)/gu, '')).join(' ');
  const phrases = transcript.split(/(?<=[.!?])\s+|[;:\n]/u).map((text) => text.trim()
    .replace(/^(?:um|uh|so|well|okay|you know|next up|and finally|and then)[, ]+/iu, '')
    .replace(/^[-–—, ]+|[.!?,; ]+$/gu, ''))
    .filter((text) => /\p{L}{2}/u.test(text));
  const candidates = [];
  function consider(title, complete) {
    const length = title.split(/\s+/u).length;
    if (length > 12 || title.length > 72 || !title) return;
    const namedSubject = /^[A-Z][\p{L}'’-]+\s+[A-Z][\p{L}'’-]+/u.test(title);
    const incomplete = !complete && /^(?:has|have|had|is|are|was|were|and|or|but|because|which|who|that|to|before|after)\b/iu.test(title);
    const score = Math.min(length, 8) - Math.max(0, length - 9) * .5 +
      (complete ? 1 : 0) + (namedSubject ? 3 : 0) - (incomplete ? 4 : 0);
    candidates.push({ title, score });
  }
  for (const phrase of phrases) {
    const clauses = phrase.split(/,\s+/u);
    consider(phrase, true);
    for (const [index, clause] of clauses.entries()) {
      consider(clause, false);
      if (index + 1 < clauses.length) consider(`${clause}, ${clauses[index + 1]}`, false);
    }
    if (clauses.length === 1 && phrase.length > 72) {
      const clipped = phrase.slice(0, 70).replace(/\s+\S*$/u, '').trim();
      consider(`${clipped}…`, false);
    }
  }
  const best = candidates.sort((a, b) => b.score - a.score)[0];
  if (best) return best.title[0].toUpperCase() + best.title.slice(1);
  const reason = typeof moment.reason === 'string' ? moment.reason.split(/[.;]/u)[0].trim() : '';
  return reason ? reason.slice(0, 72) : `Highlight ${index + 1}`;
}

async function transcribeMoment(file, moment, dir, { byWord = false, names = '' } = {}) {
  const wav = path.join(dir, 'local-speech.wav');
  const output = path.join(dir, 'local-speech');
  const duration = moment.end - moment.start;
  try {
    await exec(ffmpeg, [
      '-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-ss', String(moment.start),
      '-protocol_whitelist', 'file,pipe', '-format_whitelist',
      'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,flv', '-enable_drefs', '0',
      '-i', path.resolve(file), '-t', String(duration), '-map', '0:a:0', '-vn', '-sn', '-dn',
      '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav,
    ], { timeout: 120_000, windowsHide: true });
  } catch (error) {
    throw new Error('Could not extract audio for local highlight captions.', { cause: error });
  }
  try {
    await exec(whisper, ['-m', model, '-f', wav, '-oj', '-of', output, '-ml', byWord ? '1' : '42', '-sow', '-l', 'en',
      // Names given up front are spelled the same way in the captions.
      ...(names ? ['--prompt', names] : [])],
      { cwd: whisperDir, timeout: 600_000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
    return parseCaptions(JSON.parse(await fs.readFile(`${output}.json`, 'utf8')), duration, byWord ? 1200 : 500);
  } catch (error) {
    throw new Error('Local caption transcription could not finish. Check the installed Whisper files and try again.', { cause: error });
  }
}

async function generateHighlights(source, transcribe = transcribeMoment) {
  const moments = (source.media.moments ?? []).filter(({ start, end }) =>
    Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start &&
      end <= source.media.duration + .001);
  if (!moments.length) return [];
  const selected = moments.slice(0, 4);
  if (source.media.hasAudio && transcribe === transcribeMoment) {
    try {
      await Promise.all([fs.access(whisper), fs.access(model)]);
    } catch (error) {
      throw new Error('Local captions require whisper-cli.exe and ggml-base.en.bin in the Studio whisper folder.', { cause: error });
    }
  }
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'studio-highlights-'));
  try {
    const results = [];
    for (const [index, moment] of selected.entries()) {
      const captions = source.media.hasAudio ? await transcribe(source.file, moment, dir) : [];
      results.push({ ...moment, captions, title: highlightTitle(captions, moment, index) });
    }
    return results;
  } finally {
    for (const name of await fs.readdir(dir)) await fs.unlink(path.join(dir, name)).catch(() => {});
    await fs.rmdir(dir).catch(() => {});
  }
}

// Time every word in one selection, on this computer.
async function transcribeWords(source, start, end, names = '', transcribe = transcribeMoment) {
  const spelling = String(names).replace(/[\u0000-\u001F\u007F]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 200);
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'studio-words-'));
  try {
    const words = await transcribe(source.file, { start, end }, dir, { byWord: true, names: spelling });
    // Whisper writes sounds as [MUSIC] or (laughs). Those are not captions.
    let inside = false;
    return words.filter(({ text }) => {
      const opens = /^[[(♪]/u.test(text);
      const skip = inside || opens;
      if (opens) inside = true;
      if (/[\])♪]$/u.test(text)) inside = false;
      // It can also time a comma or a dash on its own, which would show as a stray caption.
      return skip === false && /[\p{L}\p{N}\p{S}&%]/u.test(text);
    });
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

module.exports = { parseCaptions, highlightTitle, generateHighlights, transcribeWords };
