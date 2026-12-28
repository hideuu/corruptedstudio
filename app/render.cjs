const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createCanvas, Path2D, DOMMatrix } = require('@napi-rs/canvas');

const ffmpeg = path.join(__dirname, 'ffmpeg.exe');
const rate = 44100;
const width = 270;
const height = 480;
const fps = 30;
const sceneSeconds = 5;
const duration = 30;
const loopWipeSeconds = .4;
const loopTileSize = 6;

async function command(file, args) {
  const child = spawn(file, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const data = [];
  const errors = [];
  child.stdout.on('data', (chunk) => data.push(chunk));
  child.stderr.on('data', (chunk) => errors.push(chunk));
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error(Buffer.concat(errors).toString().trim() || `${path.basename(file)} exited with code ${code}.`);
  return Buffer.concat(data);
}

async function pcm(input, options = []) {
  const data = await command(ffmpeg, ['-hide_banner', '-v', 'error', ...options, '-i', input,
    '-map', '0:a:0', '-vn', '-sn', '-dn', '-ac', '1', '-ar', String(rate), '-f', 'f32le', 'pipe:1']);
  return new Float32Array(data.buffer, data.byteOffset, Math.floor(data.length / 4));
}

function trim(samples) {
  const level = 0.0032;
  const first = samples.findIndex((sample) => Math.abs(sample) >= level);
  if (first < 0) return new Float32Array();
  let last = samples.length - 1;
  while (last > first && Math.abs(samples[last]) < level) last--;
  return samples.subarray(Math.max(0, first - Math.round(rate * .045)), Math.min(samples.length, last + Math.round(rate * .075)));
}

function writeWave(file, samples) {
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, bytes);
}

function writeLoopMix(file, mix) {
  const ramp = Math.round(rate * .008);
  for (let i = 0; i < ramp; i++) {
    const gain = .5 - .5 * Math.cos(Math.PI * i / (ramp - 1));
    mix[i] *= gain;
    mix[mix.length - 1 - i] *= gain;
  }
  writeWave(file, mix);
}

async function fitLine(file, dir) {
  let audio = trim(await pcm(file, ['-protocol_whitelist', 'file,pipe', '-f', 'wav']));
  if (audio.length > 4.65 * rate) {
    const trimmedFile = path.join(dir, 'voice-trim.wav');
    writeWave(trimmedFile, audio);
    let factor = audio.length / (4.58 * rate);
    const filters = [];
    while (factor > 2) {
      filters.push('atempo=2');
      factor /= 2;
    }
    filters.push(`atempo=${factor.toFixed(5)}`);
    const fitted = path.join(dir, 'voice-fit.wav');
    await command(ffmpeg, ['-hide_banner', '-v', 'error', '-y', '-i', trimmedFile,
      '-af', filters.join(','), fitted]);
    audio = trim(await pcm(fitted));
  }
  return audio.subarray(0, Math.floor(4.68 * rate));
}

async function narration(ep, dir, report, gemini) {
  const tracks = ep.scenes.map(() => new Float32Array());
  if (gemini) {
    for (const [index, scene] of ep.scenes.entries()) {
      if (!scene.line.trim()) continue;
      const file = path.join(dir, `gemini-${index}.wav`);
      if (!fs.existsSync(file)) throw new Error(`Gemini narration is missing for scene ${index + 1}.`);
      tracks[index] = await fitLine(file, dir);
      if (!tracks[index].length) throw new Error(`Gemini narration is silent for scene ${index + 1}.`);
    }
    return tracks;
  }
  const dialogue = ep.scenes.flatMap(({ line }, i) => line.trim() ? [{
    i, text: line.trim(), file: path.join(dir, `voice-${i}.wav`),
  }] : []);
  if (ep.voice === 'None' || !dialogue.length) return tracks;
  const manifest = path.join(dir, 'speech.json');
  fs.writeFileSync(manifest, JSON.stringify({ voice: ep.voice, lines: dialogue }));
  try {
    const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.join(__dirname, 'speech.ps1'), '-Manifest', manifest];
    let detail;
    try {
      detail = await command('powershell.exe', args);
    } catch (windowsError) {
      try {
        detail = await command('pwsh.exe', args);
      } catch (modernError) {
        throw new Error(`${windowsError.message}\n${modernError.message}`);
      }
    }
    const voice = detail.toString().trim();
    if (voice) report(15, `Narrating with ${voice}`);
    for (const line of dialogue) {
      tracks[line.i] = await fitLine(line.file, dir);
    }
  } catch (error) {
    throw new Error(`Windows narration failed. ${error.message}`, { cause: error });
  }
  return tracks;
}

function addEffect(mix, time, length, volume, sample) {
  const start = Math.round(time * rate);
  const count = Math.min(Math.round(length * rate), mix.length - start);
  let filtered = 0;
  let seed = (start + 8311) >>> 0;
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    filtered += .042 * (noise - filtered);
    const envelope = Math.min(1, t / .009) * (1 - t / length) ** 2;
    mix[start + i] += volume * envelope * sample(t, noise, filtered);
  }
}

function mixAudio(tracks, file, uploaded, scenes) {
  const mix = new Float32Array(duration * rate);
  if (uploaded) {
    const fade = Math.round(rate * .035);
    const count = Math.min(mix.length, uploaded.length);
    for (let i = 0; i < count; i++) {
      mix[i] = uploaded[i] * .9 * Math.min(1, (count - i) / fade);
    }
  }
  for (const [index, track] of tracks.entries()) {
    const position = Math.round((index * sceneSeconds + .16) * rate);
    const fade = Math.round(rate * .02);
    let peak = 0;
    for (const sample of track) peak = Math.max(peak, Math.abs(sample));
    const gain = peak > 0 ? Math.min(2, .78 / peak) : 0;
    for (let i = 0; i < track.length; i++) {
      mix[position + i] += track[i] * gain * Math.min(1, i / fade, (track.length - i) / fade);
    }

    const base = index * sceneSeconds;
    const visual = scenes[index].visual.trim().toLowerCase();
    if (visual === 'thunder' || visual === 'sound') {
      addEffect(mix, base + (visual === 'thunder' ? 2 : 1.75), 1.65, .24, (t, noise, low) =>
        1.1 * low + .17 * noise * Math.exp(-t * 9) + .32 * Math.sin(2 * Math.PI * (48 * t - 7 * t * t)));
    } else if (visual === 'door' || visual === 'spark') {
      addEffect(mix, base + (visual === 'spark' ? 1.78 : 2.9), .45, .2, (t, noise, low) =>
        .55 * noise * Math.exp(-t * 9) + .44 * Math.sin(2 * Math.PI * (915 * t - 610 * t * t)) + .2 * low);
    } else if (visual === 'icecream' || visual === 'bite') {
      const bite = visual === 'bite' ? 3.25 : 2;
      for (const [offset, volume] of [[0, .17], [.08, .11], [.22, .08]]) {
        addEffect(mix, base + bite + offset, .16, volume, (t, noise, low) => .72 * noise + low * .7);
      }
      addEffect(mix, base + bite + .23, .58, .065, (t) =>
        Math.sin(2 * Math.PI * (910 * t + 330 * t * t)) * (1 + .3 * Math.sin(125 * t)));
    } else if (['palate', 'vessels', 'warm'].includes(visual)) {
      addEffect(mix, base + 1.25, .76, .087, (t, noise) =>
        .48 * Math.sin(2 * Math.PI * (680 * t + 230 * t * t))
        + .34 * Math.sin(2 * Math.PI * (1045 * t + 155 * t * t)) + .12 * noise);
    } else {
      const frequencies = [523.25, 659.25, 587.33, 783.99, 698.46, 880];
      addEffect(mix, base + .015, .16, .071, (t) => Math.sin(2 * Math.PI * (frequencies[index] * t - 350 * t * t)));
    }
  }
  writeLoopMix(file, mix);
}

async function recordedScenes(ep, voiceDirectory) {
  const tracks = await Promise.all(ep.scenes.map(async (_, index) => {
    const file = path.join(voiceDirectory, `${index}.wav`);
    if (!fs.existsSync(file)) throw new Error(`Recorded narration is missing for scene ${index + 1}.`);
    const track = trim(await pcm(file, ['-protocol_whitelist', 'file,pipe', '-f', 'wav']));
    if (!track.length) throw new Error(`Recorded narration is silent for scene ${index + 1}.`);
    return track;
  }));
  let cursor = 0;
  return tracks.map((track, index) => {
    const start = cursor;
    const voice = start + (index === 0 ? .04 : .08);
    const spokenEnd = voice + track.length / rate;
    cursor = spokenEnd + (index === tracks.length - 1 ? .42 : .11);
    return { track, start, voice, spokenEnd, end: cursor };
  });
}

function mixRecorded(beats, file, runtime) {
  const mix = new Float32Array(Math.ceil(runtime * rate));
  const fade = Math.round(rate * .016);
  for (const { track, voice } of beats) {
    const position = Math.round(voice * rate);
    let peak = 0;
    for (const sample of track) peak = Math.max(peak, Math.abs(sample));
    const gain = Math.min(1.6, .77 / peak);
    for (let i = 0; i < track.length; i++) {
      mix[position + i] += track[i] * gain * Math.min(1, i / fade, (track.length - i) / fade);
    }
  }
  const timed = (index, phase) => beats[index].start + phase / sceneSeconds * (beats[index].end - beats[index].start);
  const splash = (t, noise, low) =>
    .47 * noise * Math.exp(-8 * t) + .85 * low + .24 * Math.sin(2 * Math.PI * (510 * t - 320 * t * t));
  for (const [phase, length, volume] of [[1.05, .32, .095], [1.5, .2, .054]]) {
    addEffect(mix, timed(0, phase), length, volume, splash);
  }
  for (const [index, phase, pitch] of [[1, .8, 555], [2, 2.1, 730], [3, 2.25, 640], [4, 2.8, 820], [5, 2.1, 784]]) {
    addEffect(mix, timed(index, phase), .23, .055, (t) =>
      .73 * Math.sin(2 * Math.PI * (pitch * t + 215 * t * t)) + .27 * Math.sin(3 * Math.PI * pitch * t));
  }
  addEffect(mix, timed(5, 4.45), .29, .075, splash);
  writeLoopMix(file, mix);
}

function wrap(ctx, text, limit) {
  const lines = [];
  let line = '';
  for (const word of text.replace(/\s+/gu, ' ').trim().split(' ')) {
    if (line && ctx.measureText(`${line} ${word}`).width > limit) {
      lines.push(line);
      line = '';
    }
    if (ctx.measureText(word).width > limit) {
      for (const character of Array.from(word)) {
        if (line && ctx.measureText(line + character).width > limit) {
          lines.push(line);
          line = '';
        }
        line += character;
      }
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function captionLines(ctx, words) {
  const maxWidth = 226;
  const full = words.join(' ');
  if (ctx.measureText(full).width <= maxWidth) return [full];
  let best = null;
  let imbalance = Infinity;
  for (let boundary = 1; boundary < words.length; boundary++) {
    const before = words.slice(0, boundary).join(' ');
    const after = words.slice(boundary).join(' ');
    const a = ctx.measureText(before).width;
    const b = ctx.measureText(after).width;
    const score = Math.abs(a - b) + (boundary === 1 || boundary === words.length - 1 ? 35 : 0);
    if (a <= maxWidth && b <= maxWidth && score < imbalance) {
      best = [before, after];
      imbalance = score;
    }
  }
  if (best) return best;
  const lines = wrap(ctx, full, maxWidth);
  return lines.length <= 2 ? lines : null;
}

function splitCaptions(ctx, words) {
  const choices = new Array(words.length + 1);
  choices[words.length] = { score: 0, phrases: [] };
  for (let start = words.length - 1; start >= 0; start--) {
    for (let end = start + 1; end <= words.length; end++) {
      const phrase = words.slice(start, end);
      const lines = captionLines(ctx, phrase);
      if (!lines) break;
      const rest = choices[end];
      if (!rest) continue;
      const count = phrase.length;
      const boundary = phrase.at(-1);
      const pause = /[.!?…]["”']?$/u.test(boundary) ? 4 : /[,;:]["”']?$/u.test(boundary) ? 1.5 : 0;
      const sizePenalty = count < 4 ? (4 - count) ** 2 * 3 : Math.max(0, count - 7) ** 2 * 2;
      const weakBoundary = /^(?:a|an|the|of|and|to|so|by|your)$/iu.test(boundary) ? 1.8 : 0;
      const countPenalty = end === words.length ? 0 : 1.6 - pause + weakBoundary;
      const score = rest.score + sizePenalty + countPenalty + Math.abs(count - 5.5) * .35;
      if (!choices[start] || score < choices[start].score) {
        choices[start] = { score, phrases: [{ lines, count }, ...rest.phrases] };
      }
    }
  }
  if (choices[0]) return choices[0].phrases;
  const lines = wrap(ctx, words.join(' '), 226);
  const phrases = [];
  for (let i = 0; i < lines.length; i += 2) {
    const chunk = lines.slice(i, i + 2);
    phrases.push({ lines: chunk, count: chunk.join(' ').split(' ').length });
  }
  return phrases;
}

function makeCaptions(ctx, ep, tracks) {
  ctx.font = 'bold 16px Arial, sans-serif';
  return ep.scenes.flatMap((scene, index) => {
    const words = scene.line.trim().split(/\s+/u).filter(Boolean);
    if (!words.length) return [];
    const spoken = tracks[index].length ? tracks[index].length / rate + .14 : 4.65;
    const phrases = splitCaptions(ctx, words);
    const display = Math.min(4.7, Math.max(spoken, phrases.length * 1.05));
    const minimum = Math.min(1, display / phrases.length);
    const available = display - minimum * phrases.length;
    let now = index * sceneSeconds + .16;
    return phrases.map(({ lines: text, count }) => {
      const from = now;
      now += minimum + available * count / words.length;
      return { from, to: now, text };
    });
  });
}

function recordedCaptions(ctx, ep, beats) {
  ctx.font = 'bold 16px Arial, sans-serif';
  return beats.flatMap(({ track, voice, spokenEnd, end }, index) => {
    const words = ep.scenes[index].line.trim().split(/\s+/u).filter(Boolean);
    if (!words.length) return [];
    const phrases = splitCaptions(ctx, words);
    const weights = words.map((word) => {
      const letters = word.toLowerCase().replace(/[^a-z]/gu, '');
      return 1 + (letters.match(/[aeiouy]+/gu)?.length ?? 0) * .65 + letters.length * .08;
    });
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
    const speechLength = spokenEnd - voice;
    const minimum = Math.min(.64, speechLength / phrases.length);
    let used = 0;
    let from = voice;
    return phrases.map(({ lines: text, count }, phraseIndex) => {
      used += count;
      const remaining = phrases.length - phraseIndex - 1;
      let to = Math.min(end, spokenEnd + .095);
      if (remaining) {
        const assigned = weights.slice(0, used).reduce((sum, weight) => sum + weight, 0);
        const expected = voice + speechLength * assigned / totalWeight;
        const earliest = from + minimum;
        const latest = spokenEnd - minimum * remaining;
        const center = Math.max(earliest, Math.min(latest, expected));
        to = center;
        let best = Infinity;
        for (let at = Math.max(center - .11, earliest); at <= Math.min(center + .11, latest); at += .012) {
          const sample = Math.round((at - voice) * rate);
          let energy = 0;
          for (let i = sample - 220; i < sample + 220; i += 4) energy += track[i] ** 2;
          const score = Math.sqrt(energy / 110) + Math.abs(at - center) * .16;
          if (score < best) {
            best = score;
            to = at;
          }
        }
      }
      const cue = { from, to, text };
      from = to;
      return cue;
    });
  });
}

function formatTime(seconds) {
  const milliseconds = Math.round(seconds * 1000);
  const part = (n, digits) => String(n).padStart(digits, '0');
  return `00:00:${part(Math.floor(milliseconds / 1000), 2)},${part(milliseconds % 1000, 3)}`;
}

function srt(captions) {
  return captions.map(({ from, to, text }, i) =>
    `${i + 1}\n${formatTime(from)} --> ${formatTime(to)}\n${text.join('\n')}\n`).join('\n');
}

function box(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 5);
  ctx.fill();
}

function overlays(ctx, ep, time, captions, artTime = time, recorded = false) {
  const scene = ep.scenes[Math.min(ep.scenes.length - 1, Math.floor(artTime / sceneSeconds))];
  const caption = captions.find(({ from, to }) => time >= from && time < to);
  ctx.save();
  ctx.resetTransform();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = 'bold 10px monospace';
  const label = scene.label.trim().toUpperCase();
  if (label) {
    const labelWidth = Math.min(Math.ceil(ctx.measureText(label).width) + 12, width - 24);
    box(ctx, 10, 24, labelWidth, 17, '#24192e');
    ctx.fillStyle = '#e7e0ff';
    ctx.fillText(label, 16, 33, labelWidth - 12);
  }
  if (ep.handle.trim()) {
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f7eafb';
    ctx.shadowColor = '#25182f';
    ctx.shadowBlur = 3;
    ctx.fillText(ep.handle.trim(), width - 10, 13, width - 20);
    ctx.shadowBlur = 0;
  }
  if (caption) {
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.textAlign = 'center';
    const w = Math.ceil(Math.max(...caption.text.map((line) => ctx.measureText(line).width))) + 20;
    const h = caption.text.length * 20 + 10;
    const y = (recorded ? 413 : 441) - h;
    box(ctx, (width - w) / 2, y, w, h, '#271c32');
    ctx.fillStyle = '#fff9ff';
    for (const [i, line] of caption.text.entries()) ctx.fillText(line, width / 2, y + 15 + i * 20);
  }
  ctx.restore();
}

function loopWipe(ctx, opening, progress) {
  const edge = progress * progress * (3 - 2 * progress);
  const pixels = new Path2D();
  for (let y = 0; y < height; y += loopTileSize) {
    for (let x = 0; x < width; x += loopTileSize) {
      const column = x / loopTileSize;
      const row = y / loopTileSize;
      const jitter = (Math.imul(column ^ 71, 1376312589) ^ Math.imul(row ^ 17, 374761393)) >>> 0;
      const threshold = .42 * x / width + .44 * y / height + .14 * jitter / 0xffffffff;
      if (threshold < edge) pixels.rect(x, y, loopTileSize, loopTileSize);
    }
  }
  ctx.save();
  ctx.clip(pixels);
  ctx.drawImage(opening, 0, 0);
  ctx.restore();
}

async function encode(dir, canvas, draw, report, runtime = duration) {
  const file = path.join(dir, 'short.mp4');
  const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y',
    '-thread_queue_size', '24', '-f', 'rawvideo', '-pixel_format', 'rgba', '-video_size', `${width}x${height}`,
    '-framerate', String(fps), '-i', 'pipe:0', '-i', path.join(dir, 'mix.wav'), '-t', String(runtime),
    '-vf', 'scale=1080:1920:flags=neighbor', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', file],
  { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.on('data', (data) => { errors += data.toString(); });
  const done = once(child, 'close');
  child.stdin.on('error', () => {});
  const ctx = canvas.getContext('2d');
  try {
    const frames = Math.round(runtime * fps);
    for (let frame = 0; frame < frames; frame++) {
      draw(frame / fps);
      const pixels = ctx.getImageData(0, 0, width, height).data;
      if (!child.stdin.write(Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength))) {
        await Promise.race([
          once(child.stdin, 'drain'),
          done.then(([code]) => { throw new Error(errors.trim() || `Video encoder stopped early (${code}).`); }),
        ]);
      }
      if (frame % fps === 0) report(23 + Math.floor(72 * frame / frames), `Rendering second ${frame / fps + 1} of ${Math.ceil(runtime)}`);
    }
  } finally {
    child.stdin.end();
  }
  const [code] = await done;
  if (code !== 0) throw new Error(errors.trim() || `Video encoder stopped (${code}).`);
}

module.exports = async function render(ep, dir, progress, { voiceDirectory } = {}) {
  const report = typeof progress === 'function' ? progress : () => {};
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const scope = { Path2D, DOMMatrix, document: { createElement: (tag) => {
    if (tag !== 'canvas') throw new Error(`Unsupported art element ${tag}`);
    return createCanvas(1, 1);
  } } };
  scope.window = scope;
  vm.createContext(scope);
  const viralPath = path.join(__dirname, 'viral.js');
  new vm.Script(fs.readFileSync(viralPath, 'utf8'), { filename: viralPath }).runInContext(scope);
  const artPath = path.join(__dirname, 'art.js');
  new vm.Script(fs.readFileSync(artPath, 'utf8'), { filename: artPath }).runInContext(scope);
  if (typeof scope.paint !== 'function') throw new Error('The art renderer must define window.paint.');
  const uploadPath = path.join(dir, 'narration.bin');
  const gemini = ep.scenes.some((_, index) => fs.existsSync(path.join(dir, `gemini-${index}.wav`)));
  const hasUpload = !gemini && fs.existsSync(uploadPath);
  if (!hasUpload && !gemini && ep.voice === 'Episode002') {
    const preset = require('./episodes.json').find(({ theme }) => theme === 'raisins');
    const matches = preset && preset.theme === ep.theme && preset.scenes.length === ep.scenes.length
      && preset.scenes.every(({ line }, index) => line === ep.scenes[index].line);
    if (!matches) {
      throw new Error('Episode 002 recorded narration requires the original preset dialogue. Choose another voice to render edited narration.');
    }
    voiceDirectory ??= path.join(__dirname, 'episode002');
  }
  const beats = voiceDirectory ? await recordedScenes(ep, voiceDirectory) : null;
  const runtime = beats ? Math.ceil(beats.at(-1).end * fps) / fps : duration;
  const mixPath = path.join(dir, 'mix.wav');
  let captions;
  if (beats) {
    report(17, 'Mixing recorded narration and sound effects');
    mixRecorded(beats, mixPath, runtime);
    captions = recordedCaptions(ctx, ep, beats);
  } else {
    report(gemini ? 17 : 5, gemini ? 'Fitting Gemini narration to scenes' : hasUpload ? 'Preparing uploaded narration' : 'Preparing narration');
    const uploaded = hasUpload ? await pcm(uploadPath, [
      '-protocol_whitelist', 'file,pipe',
      '-format_whitelist', 'aac,aiff,amr,flac,matroska,webm,mov,mp4,m4a,3gp,3g2,mj2,mp3,ogg,wav,w64',
      '-t', String(duration),
    ]) : null;
    if (hasUpload && !uploaded.length) throw new Error('The uploaded narration contains no audio.');
    const tracks = hasUpload ? ep.scenes.map(() => new Float32Array()) : await narration(ep, dir, report, gemini);
    mixAudio(tracks, mixPath, uploaded, ep.scenes);
    captions = makeCaptions(ctx, ep, tracks);
  }
  fs.writeFileSync(path.join(dir, 'captions.srt'), srt(captions), 'utf8');
  const opening = createCanvas(width, height);
  scope.paint(opening.getContext('2d'), ep, 0);
  const lastFrameTime = (Math.round(runtime * fps) - 1) / fps;
  const draw = (time) => {
    let artTime = time;
    if (beats) {
      const index = beats.findLastIndex(({ start }) => start <= time);
      const { start, end } = beats[index];
      artTime = (index + Math.min(.999999, (time - start) / (end - start))) * sceneSeconds;
    }
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);
    const atLoopPoint = time === 0 || time >= lastFrameTime;
    if (atLoopPoint) {
      ctx.drawImage(opening, 0, 0);
    } else {
      scope.paint(ctx, ep, artTime);
      const progress = 1 - (lastFrameTime - time) / loopWipeSeconds;
      if (progress > 0) loopWipe(ctx, opening, progress);
    }
    ctx.restore();
    overlays(ctx, ep, time, captions, atLoopPoint ? 0 : artTime, Boolean(beats));
  };
  draw(.7);
  const cover = createCanvas(1080, 1920);
  const coverCtx = cover.getContext('2d');
  coverCtx.imageSmoothingEnabled = false;
  coverCtx.drawImage(canvas, 0, 0, 1080, 1920);
  fs.writeFileSync(path.join(dir, 'cover.png'), cover.toBuffer('image/png'));
  await encode(dir, canvas, draw, report, runtime);
  report(100, 'Export ready');
  for (const file of fs.readdirSync(dir)) {
    if (/^(voice-(?:\d+|fit|trim)\.wav|gemini-\d+\.wav|mix\.wav|speech\.json)$/u.test(file)) {
      fs.rmSync(path.join(dir, file), { force: true });
    }
  }
};
