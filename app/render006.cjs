const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { createCanvas, Path2D, DOMMatrix } = require('@napi-rs/canvas');

const workspace = path.resolve(__dirname, '..', '..');
const width = 270;
const height = 480;
const fps = 30;
const ffmpeg = path.join(__dirname, 'ffmpeg.exe');
const labels = ['PEPPER + SOAP','SURFACE TENSION','SOAP TOUCHES','UNEQUAL TENSION','OUTWARD FLOW','PEPPER RIDES'];
const accents = ['run away','with soap','pull','surface tension','lowers','touches','higher tension','outward','carries the pepper','clear spot','pepper','catching a ride'];
const lineBreaks = [3,4,3,2,3,0,3,4,3,0,0,0];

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
  if (captions.length !== accents.length
    || captions.some(({ from, to, line, accent }) =>
      !Number.isFinite(from) || !Number.isFinite(to) || from >= to || !line.includes(accent))) {
    throw new Error('The synchronized Episode 006 cues do not match the caption layout.');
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
  for (const filename of ['viral.js', 'art.js', 'art006.js']) {
    const script = new vm.Script(fs.readFileSync(path.join(__dirname, filename), 'utf8'), { filename });
    script.runInContext(scope);
  }
  if (typeof scope.drawArt006 !== 'function') throw new Error('art006.js must define window.drawArt006.');
  return scope.drawArt006;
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

function renderer(canvas, paint, captions, timing) {
  const ctx = canvas.getContext('2d');
  const scenes = labels.map((label, index) => ({
    label,
    from: index === 0 ? 0 : captions[index * 2].from,
    to: index === labels.length - 1 ? timing.loopStart : captions[(index + 1) * 2].from,
  }));
  const handle = '@corruptedbit';
  let openingFrame;
  return (time) => {
    if (time >= timing.loopEnd && openingFrame) { ctx.putImageData(openingFrame, 0, 0); return; }
    const scene = scenes.findLastIndex(({ from }) => from <= time);
    const caption = captions.find(({ from, to }) => time >= from && time < to);
    const loop = Math.max(0, Math.min(1, (time - timing.loopStart) / (timing.loopEnd - timing.loopStart)));

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    try {
      paint(ctx, {
        scene,
        t: time,
        local: time - scenes[scene].from,
        duration: scenes[scene].to - scenes[scene].from,
        width,
        height,
        loop,
        reaction: Math.max(0, time - captions[10].from),
      });
    } finally {
      ctx.restore();
    }
    watermark(ctx, loop >= .75 ? scenes[0] : scenes[scene], handle);
    if (caption && time > 0 && time < timing.loopStart) paintCaption(ctx, caption, time);
    if (time === 0) openingFrame = ctx.getImageData(0, 0, width, height);
  };
}

function voiceDuration(audio) {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-i', audio, '-f', 'null', '-'], {
    timeout: 15000, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'],
  });
  if (result.error) throw result.error;
  const match = result.stderr?.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/u);
  if (result.status !== 0 || !match) throw new Error('Could not determine narration duration.');
  const [, hours, minutes, seconds] = match.map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

async function encode(output, audio, canvas, draw, { duration, frames: totalFrames }) {
  const ctx = canvas.getContext('2d');
  const file = path.join(output, 'short.mp4');
  const temporary = path.join(output, 'short.rendering.mp4');
  const instrumental = path.join(workspace, 'ep003', 'bgm.wav');
  // Keep the eight-bar phrase intact so its final beat leads into the opening downbeat.
  const musicTempo = 16 / duration;
  const mix = '[1:a]aformat=sample_rates=48000,pan=stereo|c0=c0|c1=c0,apad,volume=0.85[voice];'
    + '[2:a]atrim=end=16,atempo=' + Math.max(.5,musicTempo) + ',apad,volume=0.41,'
    + 'afade=t=in:d=0.015,afade=t=out:st=' + (duration - .045) + ':d=0.045[bed];'
    + '[voice][bed]amix=inputs=2:duration=longest,volume=2[audio]';
  const child = spawn(ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pixel_format', 'rgba',
    '-video_size', width + 'x' + height, '-framerate', String(fps), '-i', 'pipe:0',
    '-i', audio, '-i', instrumental, '-filter_complex_threads', '2', '-filter_complex', mix,
    '-map', '0:v:0', '-map', '[audio]', '-t', String(duration),
    '-vf', 'scale=1080:1920:flags=neighbor', '-c:v', 'libx264', '-preset', 'veryfast',
    '-threads', '4', '-crf', '17', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', temporary,
  ], { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (data) => { errors += data; });

  function* frames() {
    for (let frame = 0; frame < totalFrames; frame++) {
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
  const output = path.resolve(process.argv[2] || path.join(workspace, 'loop006'));
  const audio = path.join(workspace, 'ep006', 'user-voice.wav');
  const captions = readCaptions(fs.readFileSync(path.join(output, 'captions.srt'), 'utf8'));
  const loopStart = Math.max(captions.at(-1).to, voiceDuration(audio));
  const frames = Math.ceil((loopStart + .48) * fps);
  const timing = { loopStart, frames, duration: frames / fps, loopEnd: (frames - 1) / fps };
  const canvas = createCanvas(width, height);
  const draw = renderer(canvas, loadArt(), captions, timing);

  fs.mkdirSync(output, { recursive: true });
  const ctx = canvas.getContext('2d');
  draw(0);
  const opening = Buffer.from(ctx.getImageData(0, 0, width, height).data);
  draw(timing.loopEnd);
  const closing = Buffer.from(ctx.getImageData(0, 0, width, height).data);
  if (!opening.equals(closing)) throw new Error('Opening and closing artwork differ.');
  await encode(output, audio, canvas, draw, timing);

  draw(1.6);
  const cover = createCanvas(1080, 1920);
  const coverCtx = cover.getContext('2d');
  coverCtx.imageSmoothingEnabled = false;
  coverCtx.drawImage(canvas, 0, 0, cover.width, cover.height);
  fs.writeFileSync(path.join(output, 'cover.png'), cover.toBuffer('image/png'));
  const sheet = createCanvas(810,960);
  const sheetCtx = sheet.getContext('2d');
  sheetCtx.imageSmoothingEnabled = false;
  for (let i=0;i<6;i++) {
    draw(captions[2*i].from + .75);
    sheetCtx.drawImage(canvas, (i%3)*270, Math.floor(i/3)*480,270,480);
  }
  fs.writeFileSync(path.join(output,'sample-sheet.png'),sheet.toBuffer('image/png'));
  console.log('Wrote Episode 006 to ' + output);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});





