const path = require('node:path');
const { copyFile, mkdir, readFile, rename, rm, writeFile, unlink } = require('node:fs/promises');
const { spawn } = require('node:child_process');
const { frameAnalyzer, rankScenes } = require('./clip-scene-ranking.cjs');
const house = require('./clip-styles.js');

const ffmpeg = path.join(__dirname, 'ffmpeg.exe');
const inputs = [
  '-protocol_whitelist', 'file,pipe',
  '-format_whitelist', 'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,flv',
];
const clipLimit = 180;
const clipSampleRate = 44100;
const effectNames = new Set(['pop', 'whoosh', 'ding', 'impact', ...Object.keys(house.sounds)]);
const captionLimit = 1200;
const captionStyles = {
  bold: { size: 70, color: '&H00FAFAFF', bold: -1, border: 1, outline: 5 },
  clean: { size: 57, color: '&H00FFFFFF', bold: 0, border: 3, outline: 4 },
  yellow: { size: 70, color: '&H0044E8FF', bold: -1, border: 1, outline: 5 },
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = (time) => Math.round(time * 100) / 100;

function run(args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-nostdin', ...args], {
      cwd: options.cwd,
      stdio: ['ignore', options.onData ? 'pipe' : 'ignore', 'pipe'],
      windowsHide: true,
    });
    let log = '';
    let timeout = false;
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { log = (log + chunk).slice(-48000); });
    if (options.onData) child.stdout.on('data', options.onData);
    const timer = setTimeout(() => { timeout = true; child.kill(); }, options.timeout ?? 240000);
    child.once('error', () => {
      clearTimeout(timer);
      reject(new Error('Could not start the bundled video encoder.'));
    });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (timeout) return reject(new Error('Video processing timed out.'));
      if (code !== 0) {
        const error = new Error(options.error ?? 'FFmpeg could not process this video.');
        error.encoderLog = log;
        return reject(error);
      }
      resolve(log);
    });
  });
}

async function probe(file) {
  const log = await run([
    '-v', 'info', ...inputs, '-i', path.resolve(file), '-map', '0:v:0',
    '-frames:v', '1', '-an', '-sn', '-dn', '-f', 'null', '-',
  ], { timeout: 30000, error: 'Could not open a video track. Try an MP4 with H.264 video.' });
  const info = log.split('Stream mapping:')[0];
  const durationMatch = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/u.exec(info);
  if (!durationMatch) throw new Error('This file has no readable duration.');
  const duration = +durationMatch[1] * 3600 + +durationMatch[2] * 60 + +durationMatch[3];
  if (!Number.isFinite(duration) || duration < 0.1) throw new Error('This video is too short to clip.');
  const videoLine = info.split(/\r?\n/u).find((line) => /Stream #\d+:\d+.*Video:/u.test(line)) || '';
  const dims = /(?:,|\s)\s*(\d{2,5})x(\d{2,5})(?:[,\s]|$)/u.exec(videoLine);
  let width = dims ? +dims[1] : 1080;
  let height = dims ? +dims[2] : 1920;
  const rotation = /rotation of (-?[\d.]+) degrees/u.exec(info);
  if (rotation && Math.abs(Math.round(+rotation[1] / 90)) % 2) [width, height] = [height, width];
  return { duration, hasAudio: /Stream #\d+:\d+.*Audio:/u.test(info), width, height };
}

async function measureSpeech(file, duration) {
  // Collect one RMS reading per quarter second, keeping memory independent of the PCM size.
  const rate = 8000;
  const bucket = rate / 4;
  const energy = [];
  let count = 0;
  let sum = 0;
  let carriedByte;
  function add(sample) {
    const normalized = sample / 32768;
    sum += normalized * normalized;
    if (++count === bucket) {
      energy.push(Math.sqrt(sum / count));
      sum = 0;
      count = 0;
    }
  }
  await run([
    '-v', 'error', ...inputs, '-i', path.resolve(file), '-map', '0:a:0',
    '-t', String(duration), '-vn', '-sn', '-dn', '-ac', '1', '-ar', String(rate), '-f', 's16le', 'pipe:1',
  ], {
    onData(chunk) {
      let offset = 0;
      if (carriedByte !== undefined) {
        const sample = carriedByte | (chunk[0] << 8);
        add(sample >= 32768 ? sample - 65536 : sample);
        carriedByte = undefined;
        offset = 1;
      }
      for (; offset + 1 < chunk.length; offset += 2) add(chunk.readInt16LE(offset));
      if (offset < chunk.length) carriedByte = chunk[offset];
    },
    error: 'The audio track could not be analyzed.',
  });
  if (count) energy.push(Math.sqrt(sum / count));
  return energy;
}

function backupMoments(duration, reason) {
  if (duration <= 34) return [{ start: 0, end: round(duration), reason, score: null, visual: false }];
  const length = Math.min(32, duration / 2);
  const count = Math.min(5, Math.max(2, Math.floor(duration / length)));
  return Array.from({ length: count }, (_value, index) => {
    const start = (duration - length) * index / (count - 1);
    return { start: round(start), end: round(start + length), reason, score: null, visual: false };
  });
}

function waveformBins(values, reference) {
  if (!values.length || !reference) return [];
  const length = Math.min(320, values.length);
  return Array.from({ length }, (_value, index) => {
    const start = Math.floor(index * values.length / length);
    const end = Math.floor((index + 1) * values.length / length);
    let max = 0;
    for (let j = start; j < end; j++) max = Math.max(max, values[j]);
    return round(clamp(max / reference, 0, 1));
  });
}

async function measureScenes(file, duration) {
  const analyzer = frameAnalyzer();
  await run([
    '-v', 'error', ...inputs, '-i', path.resolve(file), '-map', '0:v:0',
    '-t', String(duration), '-an', '-sn', '-dn', '-vf', 'fps=2,scale=48:28,format=rgb24',
    '-threads', '1', '-f', 'rawvideo', 'pipe:1',
  ], { onData: analyzer.add, error: 'The video track could not be analyzed.' });
  return analyzer.samples;
}

async function analyze(file) {
  const media = await probe(file);
  const { duration, hasAudio } = media;
  const [energy, scenes] = await Promise.all([
    hasAudio ? measureSpeech(file, duration).catch(() => []) : [],
    measureScenes(file, duration).catch(() => []),
  ]);
  const sorted = [...energy].sort((a, b) => a - b);
  const maxLevel = Math.max(sorted[Math.floor(sorted.length * .94)] ?? 0, (sorted.at(-1) ?? 0) * .25);
  const moments = rankScenes(duration, energy, maxLevel, scenes);
  const waveform = waveformBins(energy, maxLevel);
  if (!moments.length) return { ...media, waveform, moments: backupMoments(duration,
    'Limited audio or visual activity. Review this section for potential highlights') };
  return { ...media, moments, waveform };
}

function number(value, min, max, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} is out of range.`);
  }
  return value;
}

function clipBounds(start, end, maxLength, mediaDuration = 21600) {
  number(start, 0, mediaDuration, 'Clip start');
  number(end, start + 0.1 - 1e-5, mediaDuration + .07, 'Clip end');
  const selectedEnd = Math.min(mediaDuration, end);
  number(selectedEnd - start, 0.1 - 1e-5, maxLength + 1e-5, 'Clip duration');
  return [start, selectedEnd];
}

function validate(settings, media) {
  if (!settings || typeof settings !== 'object') throw new Error('Choose a clip to export.');
  const {
    framing = 'fit', focus = 50, captions = [], captionStyle = 'bold', sfx = [],
  } = settings;
  const [start, end] = clipBounds(settings.start, settings.end, clipLimit, media.duration);
  if (!['fit', 'crop', 'square', 'original', 'stage'].includes(framing)) throw new Error('Unknown clip framing.');
  if (!Object.hasOwn(captionStyles, captionStyle) && !Object.hasOwn(house.styles, captionStyle)) throw new Error('Unknown caption style.');
  number(focus, 0, 100, 'Horizontal focus');
  if (!Array.isArray(captions) || captions.length > captionLimit) throw new Error(`Use at most ${captionLimit} captions in each clip.`);
  if (!Array.isArray(sfx) || sfx.length > 32) throw new Error('Use at most 32 sound effects in each clip.');
  const length = end - start;
  const dialogue = captions.map((line) => {
    if (!line || typeof line.text !== 'string' || line.text.length > 360) throw new Error('Keep each caption within 360 characters.');
    const captionStart = number(line.start, 0, length, 'Caption start');
    const captionEnd = number(line.end, captionStart + .01 - 1e-5, length + .05, 'Caption end');
    const captionText = line.text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/gu, '').replace(/\r\n?/gu, '\n')
      .split('\n').map((part) => part.trim()).filter(Boolean).join('\n');
    return { start: captionStart, end: Math.min(length, captionEnd), text: captionText };
  }).filter((line) => line.text).sort((a, b) => a.start - b.start);
  const effects = sfx.map((effect) => {
    if (!effect || !effectNames.has(effect.type)) throw new Error('Unknown sound effect.');
    const time = number(effect.time, 0, length, 'Sound effect time');
    const volume = number(effect.volume ?? .55, 0, 1, 'Sound effect volume');
    return { time, volume, type: effect.type };
  }).filter((effect) => effect.volume && effect.time < length);
  return { start, end, framing, focus, dialogue, captionStyle, effects, length, finish: validFinish(settings.finish, length) };
}

function validFinish(input, length) {
  if (input === undefined || input === null) return undefined;
  if (input.style && !Object.hasOwn(house.styles, input.style)) throw new Error('Unknown editing style.');
  const { zooms = [], flashes = [] } = input;
  if (!Array.isArray(zooms) || zooms.length > 160 || !Array.isArray(flashes) || flashes.length > 12) {
    throw new Error('This editing style has too many zooms or flashes.');
  }
  return {
    entrance: input.entrance === true,
    styled: Boolean(input.style),
    grade: house.styles[input.style]?.grade,
    zooms: zooms.map((zoom) => {
      const start = number(zoom?.start, 0, length, 'Zoom start');
      return { start, end: number(zoom.end, start, length + .05, 'Zoom end'),
        from: number(zoom.from, 1, 2, 'Zoom'), to: number(zoom.to, 1, 2, 'Zoom') };
    }).filter((zoom) => zoom.end - zoom.start >= .01),
    flashes: flashes.map((flash) => {
      if (!/^#[0-9a-f]{6}$/iu.test(flash?.color)) throw new Error('Choose a valid flash color.');
      return { time: number(flash.time, 0, length, 'Flash time'), color: flash.color };
    }),
  };
}

function stamp(time, scale, separator) {
  const total = Math.round(time * scale);
  const seconds = Math.floor(total / scale);
  const pad = (value, digits = 2) => String(value).padStart(digits, '0');
  return `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds % 3600 / 60))}:${pad(seconds % 60)}${separator}${pad(total % scale, scale === 100 ? 2 : 3)}`;
}

function subtitleFile(dialogue) {
  return dialogue.map(({ start, end, text }, index) =>
    `${index + 1}\n${stamp(start, 1000, ',')} --> ${stamp(end, 1000, ',')}\n${text}\n`).join('\n');
}

// ASS font sizes count the whole line box, so each font needs its own factor to match a size in pixels.
const fontBox = { Anton: 1.7334, 'Luckiest Guy': 1.2256, 'Montserrat ExtraBold': 1.562 };
const letterWidth = { Anton: .45, 'Luckiest Guy': .66, 'Montserrat ExtraBold': .68 };

function houseCaptionTrack(dialogue, styleId, width, height) {
  const look = house.styles[styleId].caption;
  const unit = Math.min(width / 1080, height / 1080);
  const color = (hex) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`.toUpperCase();
  const safe = (text) => text.replaceAll('\\', '＼').replaceAll('{', '｛').replaceAll('}', '｝').replaceAll('\n', '\\N');
  let keyCount = -1;
  let wasKey = false;
  const events = dialogue.flatMap(({ start, end, text }) => {
    const shown = house.lookText(styleId, text);
    const pieces = house.parts(shown);
    if (!pieces.length) return [];
    const hasKey = pieces.some((piece) => piece.key);
    if (hasKey && !wasKey) keyCount++;
    wasKey = hasKey;
    const longest = Math.max(...house.plain(shown).split('\n').map((line) => line.length));
    const fit = Math.min(1, 980 / (longest * look.size * letterWidth[look.font]));
    const scale = (factor) => `\\fscx${Math.round(100 * fit * factor)}\\fscy${Math.round(100 * fit * factor)}`;
    // Frame 1 small, frame 2 oversize, settled by frame 4.
    const pop = look.pop ? `${scale(.5)}\\t(0,34,${scale(1.18)})\\t(34,110,${scale(1)})` : scale(1);
    const key = color(look.key[Math.max(0, keyCount) % look.key.length]);
    const body = pieces.map((piece) => `{\\1c${piece.key ? key : color(look.color)}&}${safe(piece.text)}`).join('');
    return `Dialogue: 0,${stamp(start, 100, '.')},${stamp(end, 100, '.')},Main,,0,0,0,,` +
      `{\\an5\\pos(${Math.round(width / 2)},${Math.round(height * look.y)})${pop}}${body}`;
  });
  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${width}`, `PlayResY: ${height}`, 'WrapStyle: 2',
    'ScaledBorderAndShadow: yes', '', '[V4+ Styles]',
    'Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
    `Style: Main,${look.font},${(look.size * unit * fontBox[look.font]).toFixed(1)},${color(look.color)},${color(look.color)},&H00000000,&H60000000,0,0,0,0,100,100,0,0,1,${(look.outline * unit).toFixed(1)},${look.pop ? (5 * unit).toFixed(1) : 0},5,20,20,20,1`,
    '', '[Events]', 'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text', ...events, '',
  ].join('\n');
}

function captionTrack(dialogue, styleId, width, height) {
  if (Object.hasOwn(house.styles, styleId)) return houseCaptionTrack(dialogue, styleId, width, height);
  const style = captionStyles[styleId];
  const size = Math.max(14, Math.round(style.size * Math.min(width / 1080, height / 1250)));
  const margin = Math.max(12, Math.round(height * .135));
  const safeText = (text) => text.replaceAll('\\', '＼').replaceAll('{', '｛').replaceAll('}', '｝').replaceAll('\n', '\\N');
  const events = dialogue.map(({ start, end, text }) =>
    `Dialogue: 0,${stamp(start, 100, '.')},${stamp(end, 100, '.')},Main,,0,0,0,,${safeText(text)}`);
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
    `Style: Main,Arial,${size},${style.color},${style.color},&H28101016,&H48101016,${style.bold},0,0,0,100,100,0,0,${style.border},${style.outline},0,2,${Math.round(width * .07)},${Math.round(width * .07)},${margin},1`,
    '',
    '[Events]',
    'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text',
    ...events,
    '',
  ].join('\n');
}

function sampleEffect(type, t, duration, noise) {
  const attack = Math.min(1, t / .006);
  if (type === 'whoosh') {
    const phase = t / duration;
    return .65 * noise * Math.sin(Math.PI * phase) ** 2 + .16 * Math.sin(6.283 * (80 + 340 * phase) * t) * Math.sin(Math.PI * phase);
  }
  if (type === 'ding') {
    return attack * Math.exp(-t * 6) * (.55 * Math.sin(6.283 * 880 * t) + .14 * Math.sin(6.283 * 1320 * t));
  }
  if (type === 'impact') {
    return attack * Math.exp(-t * 10) * (.75 * Math.sin(6.283 * (74 * t - 32 * t * t)) + noise * .2);
  }
  return attack * Math.exp(-t * 24) * (.78 * Math.sin(6.283 * (530 * t - 1570 * t * t)) + noise * .07);
}

// Our own sounds are mono 44.1 kHz 16-bit WAV files in style-sounds.
async function loadSounds(effects) {
  const loaded = {};
  for (const type of new Set(effects.map((effect) => effect.type))) {
    if (!Object.hasOwn(house.sounds, type)) continue;
    const wav = await readFile(path.join(__dirname, 'style-sounds', `${type}.wav`)).catch(() => {
      throw new Error(`The ${house.sounds[type]} sound is missing from the Studio style-sounds folder.`);
    });
    let at = 12;
    while (at + 8 < wav.length && wav.toString('latin1', at, at + 4) !== 'data') at += 8 + wav.readUInt32LE(at + 4) + wav.readUInt32LE(at + 4) % 2;
    const bytes = Math.min(wav.readUInt32LE(at + 4), wav.length - at - 8);
    loaded[type] = Float32Array.from({ length: Math.floor(bytes / 2) }, (_value, index) => wav.readInt16LE(at + 8 + index * 2) / 32768);
  }
  return loaded;
}

function sfxWave(effects, length, loaded = {}) {
  const samples = new Float32Array(Math.ceil(length * clipSampleRate));
  const durations = { pop: .16, whoosh: .48, ding: .76, impact: .55 };
  let seed = 19;
  for (const { type, time, volume } of effects) {
    const offset = Math.round(time * clipSampleRate);
    if (loaded[type]) {
      const sound = loaded[type];
      const size = Math.min(samples.length - offset, sound.length);
      for (let index = 0; index < size; index++) {
        samples[offset + index] += sound[index] * volume * Math.min(1, (size - index) / (clipSampleRate * .016));
      }
      continue;
    }
    const duration = durations[type];
    const count = Math.min(samples.length - offset, Math.ceil(duration * clipSampleRate));
    for (let index = 0; index < count; index++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = seed / 2147483648 - 1;
      const edge = Math.min(1, (count - index) / (clipSampleRate * .016));
      samples[offset + index] += sampleEffect(type, index / clipSampleRate, duration, noise) * volume * edge;
    }
  }
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(clipSampleRate, 24);
  data.writeUInt32LE(clipSampleRate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples.length * 2, 40);
  for (let index = 0; index < samples.length; index++) {
    data.writeInt16LE(Math.round(clamp(samples[index], -.95, .95) * 32767), 44 + index * 2);
  }
  return data;
}

// Crop before scaling so a very wide source never creates a huge intermediate frame.
function cropTo(width, height, focus) {
  const wide = `max(2,trunc(min(iw,ih*${width}/${height})/2)*2)`;
  const tall = `max(2,trunc(min(ih,iw*${height}/${width})/2)*2)`;
  return `crop=w='${wide}':h='${tall}':x='(iw-ow)*${focus / 100}':y='(ih-oh)/2',scale=${width}:${height},setsar=1`;
}

function frameFilters(framing, focus, media) {
  if (framing === 'original') {
    const scale = Math.min(1, 1920 / Math.max(media.width, media.height));
    const width = Math.max(2, Math.floor(media.width * scale / 2) * 2);
    const height = Math.max(2, Math.floor(media.height * scale / 2) * 2);
    return { width, height, graph: `[0:v:0]scale=${width}:${height},setsar=1` };
  }
  if (framing === 'stage') {
    // A square picture in the middle of a black 9:16 frame.
    return { width: 1080, height: 1920, graph: `[0:v:0]${cropTo(1080, 1080, focus)}`, picture: { width: 1080, height: 1080 },
      pad: ',pad=1080:1920:0:420:black' };
  }
  if (framing === 'square') return { width: 1080, height: 1080, graph: `[0:v:0]${cropTo(1080, 1080, focus)}` };
  if (framing === 'crop') return { width: 1080, height: 1920, graph: `[0:v:0]${cropTo(1080, 1920, focus)}` };
  return {
    width: 1080, height: 1920,
    graph: [
      '[0:v:0]split[backsrc][frontsrc]',
      `[backsrc]${cropTo(270, 480, focus)},boxblur=12:2,scale=1080:1920,eq=brightness=-0.14[back]`,
      "[frontsrc]scale=w='max(2,trunc(min(1080,1920*iw/ih)/2)*2)':h='max(2,trunc(min(1920,1080*ih/iw)/2)*2)',setsar=1[front]",
      '[back][front]overlay=(W-w)/2:(H-h)/2',
    ].join(';'),
  };
}

// Zooms, grade, blurred entrance and flashes for our editing styles. Captions and titles go on top of these.
function finishGraph(frame, finish) {
  const { width, height } = frame.picture ?? frame;
  const steps = [frame.graph];
  if (finish.zooms.length) {
    const terms = finish.zooms.map(({ start, end, from, to }) =>
      `gte(on/30,${start})*lt(on/30,${end})*(${(from - 1).toFixed(4)}+${(to - from).toFixed(4)}*(on/30-${start})/${(end - start).toFixed(4)})`);
    const moving = finish.zooms.some((zoom) => zoom.from !== zoom.to);
    // zoompan moves in whole pixels, so slow pushes are drawn at double size to stay smooth.
    if (moving) steps.push(`scale=${width * 2}:${height * 2}`);
    steps.push('fps=30', `zoompan=z='1+${terms.join('+')}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)*0.4':d=1:s=${width}x${height}:fps=30`, 'setsar=1');
  }
  if (finish.grade) steps.push(finish.grade);
  if (finish.entrance) {
    for (const [from, to, blur, light] of [[0, .066, 34, .3], [.066, .133, 16, .16], [.133, .2, 6, .06]]) {
      const enable = `enable='gte(t,${from})*lt(t,${to})'`;
      steps.push(`gblur=sigma=${blur}:${enable}`, `eq=brightness=${light}:${enable}`);
    }
  }
  let graph = steps.join(',');
  finish.flashes.forEach(({ time, color }, index) => {
    graph += `[look${index}];color=c=0x${color.slice(1)}:s=${width}x${height}:r=30:d=0.45,format=yuva420p,colorchannelmixer=aa=0.95,` +
      `fade=t=out:st=0.13:d=0.3:alpha=1,setpts=PTS+${time}/TB[flash${index}];` +
      `[look${index}][flash${index}]overlay=eof_action=pass:enable='between(t,${time},${time + .43})'`;
  });
  return graph;
}

function audioFades(fadeIn, fadeOut, duration) {
  let filters = '';
  if (fadeIn) filters += `,afade=t=in:st=0:d=${fadeIn.toFixed(6)}`;
  if (fadeOut) filters += `,afade=t=out:st=${Math.max(0, duration - fadeOut).toFixed(6)}:d=${fadeOut.toFixed(6)}`;
  return filters;
}

// Our styles all go out at the same loudness, -14 LUFS. The picture is copied, not encoded again.
async function levelLoudness(dir) {
  const input = ['-protocol_whitelist', 'file', '-i', 'short.mp4'];
  const measured = async (filter) => {
    const log = await run(['-nostats', ...input, '-map', '0:a:0', '-vn', '-af', `${filter}ebur128`, '-f', 'null', '-'], { cwd: dir });
    return Number(/I:\s*(-?[\d.]+) LUFS(?![\s\S]*I:\s*-?[\d.]+ LUFS)/u.exec(log)?.[1]);
  };
  const level = await measured('');
  // Near-silent audio stays as it is, so noise is not turned up.
  if (!Number.isFinite(level) || level < -45) return;
  const filter = (gain) => `volume=${gain.toFixed(2)}dB,alimiter=limit=0.84:level=false:attack=3:release=60,`;
  let gain = -14 - level;
  // The limiter takes a little off, so check once and make up the difference.
  const after = await measured(filter(gain));
  if (Number.isFinite(after)) gain += clamp(-14 - after, -3, 3);
  await run(['-y', '-v', 'error', ...input, '-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy', '-af', `${filter(gain)}aresample=48000`,
    '-c:a', 'aac', '-b:a', '192k', '-map_metadata', '-1', '-movflags', '+faststart', 'level.mp4'], { cwd: dir });
  await rename(path.join(dir, 'level.mp4'), path.join(dir, 'short.mp4'));
}

async function render(file, dir, settings) {
  const media = await probe(file);
  const clip = validate(settings, media);
  const frame = frameFilters(clip.framing, clip.focus, media);
  const assPath = path.join(dir, 'clip-captions.ass');
  const sfxPath = path.join(dir, 'clip-sfx.wav');
  const hasCaptions = clip.dialogue.length > 0;
  const hasSfx = clip.effects.length > 0;
  const seek = ['-ss', clip.start.toFixed(4), ...inputs, '-i', path.resolve(file)];
  const { overlays = [], audioTracks = [], sourceVolume = 1, sourceFadeIn = 0, sourceFadeOut = 0 } = settings;
  const { finish } = clip;
  const houseLook = hasCaptions ? house.styles[clip.captionStyle]?.caption : undefined;
  const fontDir = path.join(dir, 'style-fonts');
  const graph = [(finish ? finishGraph(frame, finish) : frame.graph) + (frame.pad ?? '') +
    (hasCaptions ? `,ass=clip-captions.ass${houseLook ? ':fontsdir=style-fonts' : ''}` : '') + '[base]'];
  const layerInputs = [];
  let nextInput = hasSfx ? 2 : 1;
  let video = '[base]';
  for (const layer of overlays) {
    const index = nextInput++;
    layerInputs.push(...imageInputs(layer.file), '-i', path.resolve(layer.file));
    const width = Math.max(1, Math.round(frame.width * layer.width));
    const height = Math.max(1, Math.round(frame.height * layer.height));
    const x = Math.round(frame.width * layer.x);
    const y = Math.round(frame.height * layer.y);
    graph.push(`[${index}:v:0]${layer.motion ? playSheet(layer) : ''}scale=${width}:${height},setsar=1,format=rgba,colorchannelmixer=aa=${layer.opacity}[layer${index}]`);
    graph.push(`${video}[layer${index}]overlay=x=${x}:y=${y}:format=auto:enable='gte(t,${layer.start})*lt(t,${layer.end})'[with${index}]`);
    video = `[with${index}]`;
  }
  graph.push(`${video}format=yuv420p[video]`);
  const filters = graph;
  const audioMap = media.hasAudio ? ['-map', '0:a:0'] : [];
  if (audioTracks.length || sourceVolume !== 1 || sourceFadeIn || sourceFadeOut || (finish?.styled && (media.hasAudio || hasSfx))) {
    const audio = [];
    if (media.hasAudio) {
      const replacements = audioTracks.filter((track) => track.replaceSource)
        .map((track) => `gte(t,${track.start})*lt(t,${track.end})`);
      const gate = `not(gt(${replacements.join('+')},0))`;
      const mute = replacements.length ?
        `,aformat=channel_layouts=stereo,aeval='val(0)*${gate}|val(1)*${gate}':c=stereo` : '';
      filters.push(`[0:a:0]asetpts=PTS-STARTPTS,volume=${sourceVolume}${mute},apad,atrim=duration=${clip.length}` +
        `${audioFades(sourceFadeIn, sourceFadeOut, clip.length)}[voice]`);
      audio.push('[voice]');
    }
    if (hasSfx) audio.push('[1:a:0]');
    for (const track of audioTracks) {
      const index = nextInput++;
      layerInputs.push('-ss', String(track.sourceStart), ...audioInputs(track.file), '-i', path.resolve(track.file));
      const delay = Math.round(track.start * 48000);
      const duration = track.duration ?? track.end - track.start;
      filters.push(`[${index}:a:0]aformat=sample_rates=48000:channel_layouts=stereo,asetpts=PTS-STARTPTS,` +
        `atrim=duration=${duration.toFixed(6)},volume=${track.volume}` +
        `${audioFades(track.fadeIn, track.fadeOut, duration)},adelay=${delay}S|${delay}S,` +
        `apad,atrim=duration=${clip.length}[track${index}]`);
      audio.push(`[track${index}]`);
    }
    if (audio.length) {
      filters.push(`${audio.join('')}amix=inputs=${audio.length}:dropout_transition=0,volume=${audio.length},` +
        'alimiter=limit=0.95:level=false:attack=0.1[audio]');
      audioMap.splice(0, audioMap.length, '-map', '[audio]');
    }
  } else if (hasSfx && media.hasAudio) {
    filters.push('[0:a:0]volume=0.9,apad[voice]',
      '[voice][1:a:0]amix=inputs=2:duration=longest:dropout_transition=0,volume=2,alimiter=limit=0.95:level=false[audio]');
    audioMap.splice(0, audioMap.length, '-map', '[audio]');
  } else if (hasSfx) audioMap.push('-map', '1:a:0');
  const args = [
    '-y', '-v', 'error', ...seek,
    ...(hasSfx ? ['-protocol_whitelist', 'file', '-f', 'wav', '-i', 'clip-sfx.wav'] : []),
    ...layerInputs,
    '-filter_complex_threads', '2', '-filter_complex', filters.join(';'),
    '-map', '[video]', ...audioMap, '-sn', '-dn',
    '-map_metadata', '-1', '-map_chapters', '-1',
    '-t', clip.length.toFixed(4), '-r', '30', '-c:v', 'libx264',
    '-preset', 'veryfast', '-crf', '20', '-threads', '4',
    ...(audioMap.length ? ['-c:a', 'aac', '-b:a', finish?.styled ? '256k' : '160k'] : []),
    ...(audioTracks.some((track) => track.replaceSource) ? ['-ac', '2'] : []),
    '-movflags', '+faststart', 'short.mp4',
  ];
  try {
    if (hasCaptions) await writeFile(assPath, captionTrack(clip.dialogue, clip.captionStyle, frame.width, frame.height), 'utf8');
    if (houseLook) {
      await mkdir(fontDir, { recursive: true });
      await copyFile(path.join(__dirname, 'style-fonts', houseLook.file), path.join(fontDir, houseLook.file));
    }
    if (hasSfx) await writeFile(sfxPath, sfxWave(clip.effects, clip.length, await loadSounds(clip.effects)));
    await run(args, { cwd: dir, timeout: 900000, error: 'The clip could not be rendered. Check the video and try a shorter section.' });
    if (finish?.styled && audioMap.length) await levelLoudness(dir);
    const spoken = house.styles[clip.captionStyle] ? clip.dialogue.map((line) => ({ ...line, text: house.plain(line.text) })) : clip.dialogue;
    await writeFile(path.join(dir, 'captions.srt'), subtitleFile(spoken), 'utf8');
  } finally {
    if (hasCaptions) await unlink(assPath).catch(() => {});
    if (hasSfx) await unlink(sfxPath).catch(() => {});
    if (houseLook) await rm(fontDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function extractSpeechAudio(file, dir, start, end) {
  const bounds = clipBounds(start, end, 3600);
  const output = path.join(dir, 'speech.mp3');
  await run([
    '-y', '-v', 'error', '-ss', bounds[0].toFixed(4), ...inputs, '-i', path.resolve(file),
    '-map', '0:a:0', '-vn', '-sn', '-dn', '-t', (bounds[1] - bounds[0]).toFixed(4),
    '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '48k', path.resolve(output),
  ], { error: 'Could not extract speech. Confirm the source has a readable audio track.' });
  return { path: output, mimeType: 'audio/mpeg' };
}

const imageDemuxers = new Map([
  ['.png', 'png_pipe'], ['.jpg', 'jpeg_pipe'], ['.jpeg', 'jpeg_pipe'],
  ['.webp', 'webp_pipe'], ['.bmp', 'bmp_pipe'], ['.gif', 'gif'],
]);

function imageInputs(file) {
  const format = imageDemuxers.get(path.extname(file).toLowerCase());
  if (!format) throw new Error('Unsupported picture format.');
  return ['-protocol_whitelist', 'file,pipe', '-f', format];
}

const audioDemuxers = new Map([
  ['.mp3', 'mp3'], ['.wav', 'wav'], ['.m4a', 'mov'], ['.aac', 'aac'],
  ['.ogg', 'ogg'], ['.opus', 'ogg'], ['.flac', 'flac'],
]);

function audioInputs(file) {
  const format = audioDemuxers.get(path.extname(file).toLowerCase());
  if (!format) throw new Error('Unsupported audio format.');
  return ['-protocol_whitelist', 'file,pipe', '-f', format, ...(format === 'mov' ? ['-enable_drefs', '0'] : [])];
}

async function analyzeAudio(file) {
  const log = await run(['-v', 'info', ...audioInputs(file), '-i', path.resolve(file), '-map', '0:a:0',
    '-frames:a', '1', '-vn', '-sn', '-dn', '-f', 'null', '-'], { timeout: 30000 });
  const match = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/u.exec(log);
  const duration = match && +match[1] * 3600 + +match[2] * 60 + +match[3];
  if (!duration) throw new Error('This file has no readable audio duration.');
  return { duration };
}

async function checkImage(file) {
  await run(['-v', 'error', ...imageInputs(file), '-i', path.resolve(file), '-map', '0:v:0',
    '-frames:v', '1', '-an', '-f', 'null', '-'], { timeout: 30000 });
}

// A motion graphic is one picture with all its frames. Keep the picture in memory and show one frame of it at a time.
function playSheet({ motion, start, end }) {
  const hold = 'loop=loop=-1:size=1:start=0,settb=1/30,setpts=N,';
  if (motion.slide) {
    const share = `clip((t-${start})/${end - start},0,1)`;
    return `${hold}crop=w=iw/2:h=ih:x='iw/2*(1-${share})':y=0,`;
  }
  const { fps, enter, leave, columns, rows } = motion;
  const goes = `floor((t-${end - leave / fps})*${fps}+0.01)`;
  const frame = `if(gte(t,${end - leave / fps}),min(${enter + leave},${enter + 1}+${goes}),clip(floor((t-${start})*${fps}+0.01),0,${enter}))`;
  return `${hold}crop=w=iw/${columns}:h=ih/${rows}:x='iw/${columns}*mod(${frame},${columns})':y='ih/${rows}*floor((${frame})/${columns})':exact=1,`;
}

function motionExpression(keys, property) {
  let expression = String(keys.at(-1)[property]);
  for (let index = keys.length - 2; index >= 0; index--) {
    const first = keys[index];
    const next = keys[index + 1];
    const progress = `clip((on/30-${first.time})/${next.time - first.time},0,1)`;
    expression = `if(lt(on/30,${next.time}),${first[property]}+(${next[property] - first[property]})*${progress},${expression})`;
  }
  return expression;
}

async function compose(segments, output) {
  const { width, height } = frameFilters('original', 50, segments[0].source.media);
  const args = ['-y', '-v', 'error'];
  const filters = [];
  let inputIndex = 0;
  let timelineTime = 0;
  let timelineFrames = 0;
  const hasAudio = segments.some(({ source }) => source.media.hasAudio);
  for (const [index, segment] of segments.entries()) {
    const { source, start, end, replacement, replacementStart = 0, speed = 1, color, keyframes, transition } = segment;
    const sourceIndex = inputIndex++;
    const sourceDuration = (end - start).toFixed(6);
    const length = (end - start) / speed;
    // Round each cumulative cut so fractional frames never build up across the timeline.
    timelineTime += length;
    const nextFrame = Math.round(timelineTime * 30);
    const frameCount = nextFrame - timelineFrames;
    timelineFrames = nextFrame;
    const duration = (frameCount / 30).toFixed(6);
    args.push('-ss', start.toFixed(6), ...inputs, '-i', path.resolve(source.file));
    let videoIndex = sourceIndex;
    if (replacement) {
      videoIndex = inputIndex++;
      if (replacement.kind !== 'image') args.push('-ss', replacementStart.toFixed(6));
      args.push(...(replacement.kind === 'image' ? imageInputs(replacement.file) : inputs),
        '-i', path.resolve(replacement.file));
    }
    const visual = [`[${videoIndex}:v:0]trim=duration=${sourceDuration}`, `setpts=(PTS-STARTPTS)/${speed}`,
      cropTo(width, height, 50), 'fps=30', 'format=yuv420p',
      `tpad=stop_mode=clone:stop=${frameCount}`, `trim=end_frame=${frameCount}`];
    if (color) visual.push(`eq=brightness=${color.brightness}:contrast=${color.contrast}:saturation=${color.saturation}`);
    if (keyframes?.length) {
      const zoom = motionExpression(keyframes, 'scale');
      const x = motionExpression(keyframes, 'x');
      const y = motionExpression(keyframes, 'y');
      visual.push(`zoompan=z='${zoom}':x='(iw-iw/zoom)*(${x})':y='(ih-ih/zoom)*(${y})':d=1:s=${width}x${height}:fps=30`);
    }
    if (transition) {
      const fade = Math.min(length / 2, transition.duration / 2).toFixed(6);
      visual.push(`fade=t=in:st=0:d=${fade}:c=${transition.type}`);
    }
    const outgoing = segments[index + 1]?.transition;
    if (outgoing) {
      const fade = Math.min(length / 2, outgoing.duration / 2);
      const fadeStart = Math.max(0, length - fade - 1 / 30);
      visual.push(`fade=t=out:st=${fadeStart.toFixed(6)}:d=${fade.toFixed(6)}:c=${outgoing.type}`);
    }
    filters.push(`${visual.join(',')},setpts=PTS-STARTPTS[v${index}]`);
    if (hasAudio) {
      const audio = source.media.hasAudio ?
        `[${sourceIndex}:a:0]aresample=48000,atrim=duration=${sourceDuration}` +
          (speed === 1 ? ',apad' : `,atempo=${speed},apad`) :
        'anullsrc=r=48000:cl=stereo';
      filters.push(`${audio},aformat=sample_rates=48000:channel_layouts=stereo,` +
        `atrim=duration=${duration},asetpts=PTS-STARTPTS[a${index}]`);
    }
  }
  const tracks = segments.map((_, index) => `[v${index}]` + (hasAudio ? `[a${index}]` : '')).join('');
  filters.push(`${tracks}concat=n=${segments.length}:v=1:a=${Number(hasAudio)}[video]` + (hasAudio ? '[audio]' : ''));
  await run([...args, '-filter_complex_threads', '2', '-filter_complex', filters.join(';'),
    '-map', '[video]', ...(hasAudio ? ['-map', '[audio]', '-c:a', 'aac', '-b:a', '192k'] : []),
    '-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn', '-c:v', 'libx264',
    '-preset', 'veryfast', '-crf', '16', '-threads', '4', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', path.resolve(output)],
  { timeout: 900000, error: 'The timeline could not be assembled. Check the source videos and replacement pictures.' });
}

module.exports = { probe, analyze, analyzeAudio, compose, checkImage, render, extractSpeechAudio };
