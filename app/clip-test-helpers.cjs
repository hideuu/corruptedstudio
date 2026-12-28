const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { promisify } = require('node:util');
const createClipApi = require('./clip-api.cjs');

const exec = promisify(execFile);

async function encode(...args) {
  const { stdout } = await exec(path.join(__dirname, 'ffmpeg.exe'),
    ['-hide_banner', '-loglevel', 'error', '-nostdin', ...args],
    { encoding: 'buffer', windowsHide: true, timeout: 60_000 });
  return stdout;
}

async function startApi(exportsRoot, options = {}) {
  let api;
  const server = http.createServer((req, res) => void api.handle(req, res, req.url));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  api = createClipApi({
    origin,
    exportsRoot,
    json(res, status, data) {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    },
    async body(req) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      return JSON.parse(Buffer.concat(chunks));
    },
    async stream(req, res, filename, mime) {
      res.writeHead(200, { 'content-type': mime });
      res.end(await fs.readFile(filename));
    },
    ...options,
  });
  async function request(route, payload, status, mediaHeaders) {
    const response = await fetch(`${origin}/api/clips/${route}`, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: { origin, 'content-type': 'application/json', ...mediaHeaders },
      body: Buffer.isBuffer(payload) || payload === undefined ? payload : JSON.stringify(payload),
    });
    const isJson = response.headers.get('content-type')?.includes('application/json');
    const result = isJson ? await response.json() : Buffer.from(await response.arrayBuffer());
    assert.equal(response.status, status, `${route}: ${isJson ? JSON.stringify(result) : response.statusText}`);
    return result;
  }
  return {
    request,
    async upload(filename, mime) {
      return request('upload', await fs.readFile(filename), 201, {
        'content-type': mime, 'x-clip-name': path.basename(filename),
      });
    },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      api.close();
    },
  };
}

async function pixels(file, time) {
  const rgb = await encode('-ss', String(time), '-i', file, '-frames:v', '1', '-vf', 'scale=80:46',
    '-pix_fmt', 'rgb24', '-threads', '1', '-f', 'rawvideo', 'pipe:1');
  assert.equal(rgb.length, 80 * 46 * 3);
  return (x, y) => {
    const offset = (Math.floor(y * 46) * 80 + Math.floor(x * 80)) * 3;
    return [...rgb.subarray(offset, offset + 3)];
  };
}

async function audio(file) {
  const pcm = await encode('-i', file, '-map', '0:a:0', '-ar', '8000', '-ac', '1', '-f', 's16le', 'pipe:1');
  return (frequency, time) => {
    const rate = 8000;
    const sampleCount = rate / 10;
    const offset = Math.round(time * rate);
    let sine = 0;
    let cosine = 0;
    for (let sample = 0; sample < sampleCount; sample++) {
      const value = pcm.readInt16LE(2 * (offset + sample)) / 32768;
      const phase = 2 * Math.PI * sample * frequency / rate;
      sine += value * Math.sin(phase);
      cosine += value * Math.cos(phase);
    }
    return 2 * Math.hypot(sine, cosine) / sampleCount;
  };
}

module.exports = { encode, startApi, pixels, audio };
