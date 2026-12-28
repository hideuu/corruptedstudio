const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const createClipApi = require('./clip-api.cjs');

const ffmpeg = path.join(__dirname, 'ffmpeg.exe');
const exec = promisify(execFile);

async function encode(...args) {
  const { stdout } = await exec(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args], {
    encoding: 'buffer', maxBuffer: 4 * 1024 ** 2, timeout: 60_000, windowsHide: true,
  });
  return stdout;
}

function json(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(data));
}

async function body(req, limit) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('Request body exceeds the limit.');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts));
}

async function stream(req, res, filename, mime) {
  const bytes = await fs.readFile(filename);
  res.writeHead(200, { 'content-type': mime, 'content-length': bytes.length });
  res.end(req.method === 'HEAD' ? undefined : bytes);
}

async function openServer(options) {
  let api;
  const server = http.createServer((req, res) => {
    void api.handle(req, res, new URL(req.url, origin).pathname);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  api = createClipApi({ origin, json, body, stream, ...options });
  return {
    origin,
    async request(route, { status = 200, payload, bytes, filename, mime } = {}) {
      const post = payload !== undefined || bytes !== undefined;
      const response = await fetch(origin + route, {
        method: post ? 'POST' : 'GET',
        headers: {
          origin,
          ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
          ...(bytes !== undefined ? { 'content-type': mime, 'x-clip-name': filename } : {}),
        },
        body: bytes ?? (payload !== undefined ? JSON.stringify(payload) : undefined),
      });
      const type = response.headers.get('content-type') || '';
      const result = type.includes('application/json') ? await response.json() : Buffer.from(await response.arrayBuffer());
      if (response.status !== status) {
        const details = Buffer.isBuffer(result) ? result.subarray(0, 500).toString() : JSON.stringify(result).slice(0, 500);
        assert.equal(response.status, status, `${route}: ${details}`);
      }
      return result;
    },
    async close() {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
      api.close();
    },
  };
}

async function centerPixel(file, at) {
  return encode('-ss', String(at), '-i', file, '-frames:v', '1', '-vf', 'crop=2:2',
    '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1');
}

async function audioSamples(file) {
  const pcm = await encode('-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1');
  return Array.from({ length: pcm.length / 2 }, (_, index) => pcm.readInt16LE(2 * index) / 32768);
}

function toneAmplitude(samples, time, duration, frequency) {
  const window = samples.slice(Math.round(time * 8000), Math.round((time + duration) * 8000));
  let sine = 0;
  let cosine = 0;
  for (const [index, sample] of window.entries()) {
    const phase = 2 * Math.PI * frequency * index / 8000;
    sine += sample * Math.sin(phase);
    cosine += sample * Math.cos(phase);
  }
  return 2 * Math.hypot(sine, cosine) / window.length;
}

test('persisted clipping project composes and exports video, captions, and effects', { timeout: 180_000 }, async () => {
  const temporary = await fs.mkdtempDisposable(path.join(os.tmpdir(), 'studio-phase1-test-'));
  const root = temporary.path;
  const exportsRoot = path.join(root, 'Exports');
  let server;
  try {
    const sourceFile = path.join(root, 'input.mp4');
    const imageFile = path.join(root, 'replacement.png');
    await Promise.all([
      encode('-f', 'lavfi', '-i', 'color=c=red:s=160x90:r=30:d=2', '-f', 'lavfi', '-i',
        'aevalsrc=0.14*sin(2*PI*if(lt(t\\,1)\\,440\\,660)*t):s=44100:d=2', '-c:v', 'libx264',
        '-c:a', 'aac', '-shortest', sourceFile),
      encode('-f', 'lavfi', '-i', 'color=c=blue:s=160x90', '-frames:v', '1', '-threads', '1', imageFile),
    ]);
    server = await openServer({ exportsRoot });
    const source = await server.request('/api/clips/upload', {
      status: 201, bytes: await fs.readFile(sourceFile), filename: 'input.mp4', mime: 'video/mp4',
    });
    const replacement = await server.request('/api/clips/upload', {
      status: 201, bytes: await fs.readFile(imageFile), filename: 'replacement.png', mime: 'image/png',
    });
    assert.equal(source.kind, 'video');
    assert.equal(source.hasAudio, true);
    assert.equal(replacement.kind, 'image');

    const project = {
      segments: [
        { id: source.id, start: 1.1, end: 1.9 },
        { id: source.id, start: 0.1, end: 0.9, replacementId: replacement.id },
      ],
      captions: [{ start: 0.15, end: 0.55, text: 'Phase one' }],
      sfx: [{ type: 'ding', time: 1.1, volume: 0.85 }],
    };
    const saved = await server.request('/api/clips/project/save', { payload: { project } });
    assert.ok(saved.id);
    await server.close();
    server = undefined;
    server = await openServer({ exportsRoot });
    const restored = await server.request('/api/clips/project/load', { payload: { id: saved.id } });
    assert.deepEqual(restored, { id: saved.id, project });
    assert.deepEqual(await server.request(replacement.source), await fs.readFile(imageFile));

    const composed = await server.request('/api/clips/compose', {
      status: 201, payload: { segments: restored.project.segments },
    });
    assert.ok(Math.abs(composed.duration - 1.6) < 0.08, `Preview duration was ${composed.duration}`);
    const preview = path.join(root, 'preview.mp4');
    await fs.writeFile(preview, await server.request(composed.source));
    const [red, blue, previewAudio] = await Promise.all([
      centerPixel(preview, 0.3), centerPixel(preview, 1.25), audioSamples(preview),
    ]);
    assert.ok(red[0] > 180 && red[2] < 60, 'The first segment retains the original picture');
    assert.ok(blue[2] > 180 && blue[0] < 60, 'The second segment shows the replacement picture');
    assert.ok(toneAmplitude(previewAudio, 0.3, 0.15, 660) > 0.04, 'The later source range plays first');
    assert.ok(toneAmplitude(previewAudio, 1.2, 0.15, 440) > 0.04, 'The replacement image retains original audio');

    const output = await server.request('/api/clips/export', { payload: restored.project });
    assert.match(output.video, /^\/Exports\/clip-[\w-]+\/short\.mp4$/u);
    assert.match(output.subtitles, /^\/Exports\/clip-[\w-]+\/captions\.srt$/u);
    const video = path.join(root, output.video.slice(1));
    const subtitles = await fs.readFile(path.join(root, output.subtitles.slice(1)), 'utf8');
    assert.match(subtitles, /00:00:00,150 --> 00:00:00,550\r?\nPhase one/u);
    const [exportedAudio, frame] = await Promise.all([
      audioSamples(video),
      encode('-ss', '0.3', '-i', video, '-frames:v', '1', '-vf', 'scale=270:480',
        '-threads', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'),
    ]);
    let lightPixels = 0;
    for (let index = 0; index < frame.length; index += 3) {
      if (frame[index] > 200 && frame[index + 1] > 200 && frame[index + 2] > 200) lightPixels++;
    }
    assert.ok(lightPixels > 20, 'The caption is visible in the exported video');
    assert.ok(toneAmplitude(exportedAudio, 1.2, 0.15, 440) > 0.025, 'Export retains source audio');
    assert.ok(toneAmplitude(exportedAudio, 1.13, 0.1, 880) > 0.035, 'Export mixes the selected sound effect');
  } finally {
    try {
      if (server) await server.close();
    } finally {
      await temporary.remove();
    }
  }
});
