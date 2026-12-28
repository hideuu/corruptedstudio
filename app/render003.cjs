const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createCanvas, Path2D, DOMMatrix } = require('@napi-rs/canvas');

const workspace = path.resolve(__dirname, '..', '..');
const width = 270;
const height = 480;
const fps = 30;
const duration = 20;
const loopStart = 19.55;
const loopEnd = (duration * fps - 1) / fps;
const sceneSeconds = 4;
const labels = ['VOICE CHECK', 'PLAYBACK', 'AIR PATH', 'BONE PATH', 'EXTRA BASS', 'MIC INPUT'];
const accents = ['Wait.', 'THAT', 'voice note', 'stranger', 'speak', 'air',
  'vibrations', 'bones', 'extra route', 'bass', 'mic', 'bass boost'];
const lineBreaks = [0, 3, 0, 3, 0, 3, 2, 3, 0, 3, 3, 2];

function seconds(timestamp) {
  const [hours, minutes, seconds, millis] = timestamp.split(/[:,]/u).map(Number);
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

function readCaptions(source) {
  const captions = source.trim().split(/\r?\n\s*\r?\n/u).map((block, index) => {
    const [, timing, ...spoken] = block.split(/\r?\n/u);
    const [from, to] = timing.split(' --> ').map(seconds);
    const line = spoken.join(' ');
    const words = line.split(' ');
    const split = lineBreaks[index];
    const rows = split ? [words.slice(0, split).join(' '), words.slice(split).join(' ')] : [line];
    return { from, to, line, rows, accent: accents[index] };
  });
  if (captions.length !== labels.length * 2
    || captions.some(({ from, to, line, accent }) =>
      !Number.isFinite(from) || !Number.isFinite(to) || from >= to || !line.includes(accent))) {
    throw new Error('The synchronized Episode 003 cues do not match the caption layout.');
  }
  return captions;
}

function loadArt() {
  const scope = vm.createContext({
    Path2D,
    DOMMatrix,
    document: { createElement: () => createCanvas(1, 1) },
  });
  scope.window = scope;
  for (const filename of ['viral.js', 'art.js', 'art003.js']) {
    const script = new vm.Script(fs.readFileSync(path.join(__dirname, filename), 'utf8'), { filename });
    script.runInContext(scope);
  }
  if (typeof scope.paint003 !== 'function') throw new Error('art003.js must define window.paint003.');
  return scope.paint003;
}

function watermark(ctx, scene, handle) {
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = 'bold 10px monospace';
  const labelWidth = Math.ceil(ctx.measureText(scene.label).width) + 12;
  ctx.fillStyle = '#24192e';
  ctx.beginPath();
  ctx.roundRect(10, 24, labelWidth, 17, 5);
  ctx.fill();
  ctx.fillStyle = '#e7e0ff';
  ctx.fillText(scene.label, 16, 33, labelWidth - 12);

  ctx.font = 'bold 9px monospace';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f7eafb';
  ctx.shadowColor = '#25182f';
  ctx.shadowBlur = 3;
  ctx.fillText(handle, width - 10, 13, width - 20);
  ctx.shadowBlur = 0;
}

function pixel(ctx, x, y, color) {
  ctx.fillStyle = '#24192e';
  ctx.fillRect(x - 1, y - 1, 5, 5);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 3, 3);
}

function paintCaption(ctx, caption, time) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.font = '900 19px Arial, sans-serif';

  const widths = caption.rows.map((row) => ctx.measureText(row).width);
  const blockWidth = Math.max(...widths);
  const fit = Math.min(1, 218 / blockWidth);
  const progress = Math.min(1, (time - caption.from) / .13);
  const pop = 1 - (1 - progress) ** 2 * .11;
  ctx.translate(135, 380 + 2 * (1 - progress));
  ctx.scale(fit * pop, pop);
  const edge = Math.ceil(blockWidth / 2);
  pixel(ctx, -edge - 10, 1, '#83f1d0');
  pixel(ctx, -edge - 14, 7, '#ffcb71');
  pixel(ctx, edge + 7, -3, '#ffcb71');
  pixel(ctx, edge + 12, -9, '#83f1d0');

  let offset = 0;
  const first = caption.line.indexOf(caption.accent);
  for (const [index, row] of caption.rows.entries()) {
    const x = -widths[index] / 2;
    const y = (index - (caption.rows.length - 1) / 2) * 22;
    ctx.strokeStyle = '#24192e';
    ctx.lineWidth = 5;
    for (const [dx, dy] of [[2, 4], [1, 2], [0, 0]]) {
      ctx.strokeText(row, x + dx, y + dy);
    }
    ctx.fillStyle = '#fff9ff';
    ctx.fillText(row, x, y);

    const low = Math.max(0, first - offset);
    const high = Math.min(row.length, first + caption.accent.length - offset);
    if (high > low) {
      ctx.save();
      const left = ctx.measureText(row.slice(0, low)).width;
      const right = ctx.measureText(row.slice(0, high)).width;
      ctx.beginPath();
      ctx.rect(x + left - (low === 0 ? 2 : 0), y - 12,
        right - left + (low === 0 ? 2 : 0) + (high === row.length ? 2 : 0), 24);
      ctx.clip();
      ctx.fillStyle = '#ffd477';
      ctx.fillText(row, x, y);
      ctx.restore();
    }
    offset += row.length + 1;
  }
  ctx.restore();
}

function renderer(canvas, paint, captions) {
  const ctx = canvas.getContext('2d');
  const scenes = labels.map((label, index) => ({
    label,
    from: captions[index * 2].from,
    to: captions[index * 2 + 1].to,
    line: captions.slice(index * 2, index * 2 + 2).map(({ line }) => line).join(' '),
  }));
  const ep = { theme: 'voice', handle: '@corruptedbit', scenes };
  const goodbye = captions.at(-1).from;
  return (time) => {
    const index = scenes.findLastIndex(({ from }) => from <= time);
    const scene = scenes[index];
    const phase = Math.min(.999999, (time - scene.from) / (scene.to - scene.from));
    const artTime = (index + phase) * sceneSeconds;
    const caption = captions.find(({ from, to }) => time >= from && time < to);
    const loop = Math.max(0, Math.min(1, (time - loopStart) / (loopEnd - loopStart)));

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    try {
      paint(ctx, ep, artTime, { switchedOff: time >= goodbye, loop });
    } finally {
      ctx.restore();
    }
    watermark(ctx, loop >= .75 ? scenes[0] : scene, ep.handle);
    if (caption && time < loopStart) paintCaption(ctx, caption, time);
  };
}

async function encode(output, audio, canvas, draw) {
  const ctx = canvas.getContext('2d');
  const file = path.join(output, 'short.mp4');
  const temporary = path.join(output, 'short.rendering.mp4');
  const instrumental = path.join(workspace, 'ep003', 'bgm.wav');
  // The final fraction of bar eight leads directly into the opening downbeat.
  const pickup = duration - loopStart;
  const pickupStart = 16 - pickup;
  const mix = '[2:a]atrim=start=' + pickupStart + ':end=16,asetpts=PTS-STARTPTS,'
    + 'afade=t=in:d=0.055,afade=t=out:st=' + (pickup - .025) + ':d=0.025,volume=0.12,'
    + 'adelay=' + Math.round(loopStart * 1000) + '|' + Math.round(loopStart * 1000) + '[pickup];'
    + '[1:a][pickup]amix=inputs=2:duration=first:dropout_transition=0,volume=2[audio]';
  const child = spawn(path.join(__dirname, 'ffmpeg.exe'), [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba',
    '-video_size', width + 'x' + height, '-framerate', String(fps), '-i', 'pipe:0',
    '-i', audio, '-i', instrumental, '-filter_complex', mix,
    '-map', '0:v:0', '-map', '[audio]', '-t', String(duration),
    '-vf', 'scale=1080:1920:flags=neighbor', '-c:v', 'libx264', '-preset', 'veryfast',
    '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', temporary,
  ], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (data) => { errors += data; });

  function* frames() {
    for (let frame = 0; frame < duration * fps; frame++) {
      draw(frame / fps);
      const pixels = ctx.getImageData(0, 0, width, height).data;
      yield Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength);
      if ((frame + 1) % (5 * fps) === 0) {
        console.log('Rendered through ' + (frame + 1) / fps + 's of ' + duration + 's.');
      }
    }
  }

  const exited = once(child, 'close');
  try {
    const [stream, exit] = await Promise.allSettled([pipeline(Readable.from(frames()), child.stdin), exited]);
    if (exit.status === 'rejected') throw exit.reason;
    if (errors.trim()) throw new Error(errors.trim());
    if (stream.status === 'rejected') throw stream.reason;
    if (exit.value[0] !== 0) throw new Error('FFmpeg exited with code ' + exit.value[0] + '.');
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

async function main() {
  const output = path.resolve(process.argv[2] || path.join(workspace, 'brand003'));
  const audio = path.join(workspace, 'synced003.mp4');
  const srt = fs.readFileSync(path.join(workspace, 'synced003.srt'), 'utf8');
  const captions = readCaptions(srt);
  const canvas = createCanvas(width, height);
  const draw = renderer(canvas, loadArt(), captions);

  fs.mkdirSync(output, { recursive: true });
  await encode(output, audio, canvas, draw);

  draw(1.1);
  const cover = createCanvas(1080, 1920);
  const coverCtx = cover.getContext('2d');
  coverCtx.imageSmoothingEnabled = false;
  coverCtx.drawImage(canvas, 0, 0, cover.width, cover.height);
  fs.writeFileSync(path.join(output, 'cover.png'), cover.toBuffer('image/png'));
  const captionEnd = new Date(loopStart * 1000).toISOString().slice(11, 23).replace('.', ',');
  const loopCaptions = srt.replace(/( --> )\d{2}:\d{2}:\d{2},\d{3}(?=\r?\n[^\r\n]+\s*$)/u,
    '$1' + captionEnd);
  fs.writeFileSync(path.join(output, 'captions.srt'), loopCaptions);
  console.log('Wrote Episode 003 to ' + output);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
