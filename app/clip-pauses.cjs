'use strict';

// Finds dead air and filler words (um, uh) in a talking video, on this computer and without AI.
// Pauses come from the sound itself. Whisper only points at filler words, because its word times are rough.
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ffmpeg = path.join(__dirname, 'ffmpeg.exe');
const step = .01;
const shortest = .45;
const keepAfter = .14;
const keepBefore = .1;
const round = (value) => Math.round(value * 1000) / 1000;
const filler = /^(?:u+h*m+|u+h+|e+r+m*|h+m+|m{2,}|a+h+m+)$/iu;

// One loudness reading in decibels for every hundredth of a second.
function readLevels(file, start, duration) {
  return new Promise((resolve, reject) => {
    const size = 160;
    const child = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-ss', String(start),
      '-protocol_whitelist', 'file,pipe', '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,flv',
      '-i', path.resolve(file), '-t', String(duration), '-map', '0:a:0', '-vn', '-sn', '-dn',
      // Rumble from a fan or a table is not speech.
      '-af', 'highpass=f=120', '-ac', '1', '-ar', '16000', '-f', 's16le', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const timer = setTimeout(() => child.kill(), 120_000);
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error('The sound of this video could not be read.'));
      const data = Buffer.concat(chunks);
      const levels = [];
      for (let at = 0; at + size * 2 <= data.length; at += size * 2) {
        let sum = 0;
        for (let index = 0; index < size; index++) sum += data.readInt16LE(at + index * 2) ** 2;
        levels.push(Math.max(-80, 10 * Math.log10(sum / size / 32768 ** 2 + 1e-9)));
      }
      resolve(levels);
    });
  });
}

function threshold(levels) {
  const sorted = [...levels].sort((a, b) => a - b);
  const noise = sorted[Math.floor(sorted.length * .08)];
  const speech = sorted[Math.floor(sorted.length * .85)];
  // With music or a crowd under the whole clip there is no silence to find.
  return speech - noise < 14 ? undefined : Math.min(noise + (speech - noise) * .4, speech - 14);
}

function findPauses(levels, limit) {
  const loud = levels.map((level) => level > limit);
  // A click of the tongue inside a pause does not end it.
  for (let at = 0; at < loud.length;) {
    let to = at;
    while (to < loud.length && loud[to] === loud[at]) to++;
    if (loud[at] && to - at <= 6 && at > 0 && to < loud.length && Math.max(...levels.slice(at, to)) < limit + 9) loud.fill(false, at, to);
    at = to;
  }
  const pauses = [];
  for (let at = 0; at < loud.length;) {
    let to = at;
    while (to < loud.length && loud[to] === loud[at]) to++;
    if (!loud[at]) {
      const from = at === 0 ? 0 : at * step + keepAfter;
      const until = to === loud.length ? to * step : to * step - keepBefore;
      if ((to - at) * step >= shortest && until - from >= .15) pauses.push({ start: from, end: until, kind: 'pause' });
    }
    at = to;
  }
  return pauses;
}

// Only cut a filler word that stands alone, with real quiet on both sides. Many run straight into the next word,
// and cutting those would bite a piece off it.
function findFillers(words, levels, limit) {
  const islands = [];
  let quiet = 0;
  let island;
  for (let at = 0; at <= levels.length; at++) {
    if (at < levels.length && levels[at] > limit) {
      if (!island) island = { from: at, before: quiet };
      island.to = at + 1;
      quiet = 0;
    } else {
      quiet++;
      // Seven hundredths of quiet is more than the short stop inside a word.
      if (island && (quiet >= 7 || at === levels.length)) { islands.push(island); island = undefined; }
    }
  }
  return words.filter(({ text }) => filler.test(text.replace(/[^\p{L}]/gu, ''))).flatMap((word) => {
    const middle = (word.start + word.end) / 2;
    const found = islands.find(({ from, to }) => middle > from * step - .08 && middle < to * step + .08);
    if (!found) return [];
    const length = (found.to - found.from) * step;
    // Another word in the same stretch of sound means it is not alone.
    const shared = words.some((other) => other !== word && !filler.test(other.text.replace(/[^\p{L}]/gu, '')) &&
      Math.min(other.end, found.to * step) - Math.max(other.start, found.from * step) > Math.min(.12, (other.end - other.start) * .5));
    if (shared || length < .12 || length > .9 || (found.from > 0 && found.before < 7)) return [];
    return [{ start: Math.max(0, found.from * step - .04), end: Math.min(levels.length * step, found.to * step + .04), kind: 'filler' }];
  });
}

function joinCuts(cuts) {
  const joined = [];
  for (const cut of cuts.sort((a, b) => a.start - b.start)) {
    const last = joined.at(-1);
    // Never leave a scrap of sound between two cuts.
    if (last && cut.start - last.end < .25) {
      last.end = Math.max(last.end, cut.end);
      if (cut.kind === 'filler') last.kind = 'filler';
    } else joined.push({ ...cut });
  }
  return joined.map((cut) => ({ ...cut, start: round(cut.start), end: round(cut.end) }));
}

async function findDeadAir(source, start, end) {
  const levels = await readLevels(source.file, start, end - start);
  const limit = levels.length ? threshold(levels) : undefined;
  if (limit === undefined) return { cuts: [], steady: true };
  const highlights = require('./clip-highlights.cjs');
  // Without the caption tool the pauses still work.
  const words = await fs.access(path.join(__dirname, 'whisper', 'whisper-cli.exe'))
    .then(() => highlights.transcribeWords(source, start, end, 'Umm, let me think, uh, hmm... Okay, so, um, here is what, uh, I was thinking.')).catch(() => []);
  const cuts = joinCuts([...findPauses(levels, limit), ...findFillers(words, levels, limit)]);
  return { cuts: cuts.map((cut) => ({ ...cut, start: round(start + cut.start), end: round(Math.min(end, start + cut.end)) })), steady: false };
}

module.exports = { findDeadAir, findPauses, findFillers, joinCuts, readLevels, threshold };
