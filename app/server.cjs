const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { LIMIT_BYTES, parseStyle, styleText, validateStyle } = require('./style.cjs');
const viralLooks = require('./viral.js');

const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 48327);
const origin = `http://${host}:${port}`;
const exportsRoot = path.resolve(__dirname, '../Exports');
const visuals = new Set('icecream palate vessels nerve warm bite door walk electrons charge spark retry storm light sound race distance thunder bath nerveskin constrict wrinkles wetgrip rainmode host question reveal generated'.split(' '));
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/studio.css', ['studio.css', 'text/css; charset=utf-8']],
  ['/studio.js', ['studio.js', 'text/javascript; charset=utf-8']],
  ['/art.js', ['art.js', 'text/javascript; charset=utf-8']],
  ['/viral.js', ['viral.js', 'text/javascript; charset=utf-8']],
  ['/clips.html', ['clips.html', 'text/html; charset=utf-8']],
  ['/clips.css', ['clips.css', 'text/css; charset=utf-8']],
  ['/clips.js', ['clips.js', 'text/javascript; charset=utf-8']],
  ['/clip-timeline.js', ['clip-timeline.js', 'text/javascript; charset=utf-8']],
  ['/clip-copy.js', ['clip-copy.js', 'text/javascript; charset=utf-8']],
  ['/clip-notes.js', ['clip-notes.js', 'text/javascript; charset=utf-8']],
  ['/clip-note-rules.js', ['clip-note-rules.js', 'text/javascript; charset=utf-8']],
  ['/clip-graphics.js', ['clip-graphics.js', 'text/javascript; charset=utf-8']],
  ['/clip-styles.js', ['clip-styles.js', 'text/javascript; charset=utf-8']],
  ...['Anton', 'LuckiestGuy', 'Montserrat'].map((name) => [`/style-fonts/${name}.ttf`, [`style-fonts/${name}.ttf`, 'font/ttf']]),
  ...['boom', 'swoosh', 'bell', 'vineboom', 'cash', 'buy', 'riser']
    .map((name) => [`/style-sounds/${name}.wav`, [`style-sounds/${name}.wav`, 'audio/wav']]),
]);
const downloadable = { '.mp4': 'video/mp4', '.png': 'image/png', '.srt': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };
const jobs = new Map();
const geminiJobs = new Map();
const audioLimit = 12 * 1024 * 1024;
let working = false;
let generating = false;

function projectStyle(input) {
  const { language = 'English', look = 'classic' } = input;
  if (!['English', 'Tagalog'].includes(language)) throw new Error('Choose English or Tagalog.');
  if (typeof look !== 'string' || (!['classic', 'amber', 'neon', 'custom'].includes(look) && !Object.hasOwn(viralLooks, look))) {
    throw new Error('Choose a built-in or imported look.');
  }
  return look === 'custom' ? { language, look, style: validateStyle(input.style) } : { language, look };
}

function generationOptions(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected generation settings.');
  const { topic = '', handle = '@corruptedbit', script = [], draftOnly = false } = input;
  if (typeof topic !== 'string' || topic.length > 280 || /[\u0000-\u001F\u007F]/.test(topic)) throw new Error('Use up to 280 characters on one line for the topic.');
  if (typeof handle !== 'string' || handle.length > 32 || (handle && !/^@?[A-Za-z0-9_.-]+$/.test(handle))) throw new Error('Enter a valid project handle.');
  if (!Array.isArray(script) || ![0, 6].includes(script.length) || script.some((line) =>
    typeof line !== 'string' || !line.trim() || line.length > 240 || /[\u0000-\u001F\u007F]/.test(line))) {
    throw new Error('Use exactly six narration lines, each with 1–240 characters.');
  }
  if (!topic.trim() && !script.length) throw new Error('Enter a topic or provide a six-line script.');
  if (typeof draftOnly !== 'boolean') throw new Error('Choose whether to review the draft before export.');
  return { topic: topic.trim(), handle, script: script.map((line) => line.trim()), draftOnly, ...projectStyle(input) };
}

function validateEpisode(input) {
  const string = (value, name, limit, required = false, multiline = false) => {
    if (typeof value !== 'string' || value.length > limit || (required && !value.trim())
      || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)
      || (!multiline && /[\r\n\t]/.test(value))) {
      throw new Error(`${name} must contain ${required ? '1' : '0'}–${limit} characters${multiline ? '' : ' on one line'}.`);
    }
    return value.trim();
  };
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected an episode.');
  if (!['David', 'Zira', 'None', 'Episode002'].includes(input.voice)) throw new Error('Choose a supported narration voice.');
  if (!Array.isArray(input.scenes) || input.scenes.length !== 6) throw new Error('Each episode needs six beats.');
  const handle = string(input.handle, 'Handle', 32);
  if (handle && !/^@?[A-Za-z0-9_.-]+$/.test(handle)) throw new Error('Use letters, numbers, periods, hyphens, or underscores in the handle.');
  return {
    title: string(input.title, 'Title', 100, true),
    theme: string(input.theme, 'Theme', 40, true),
    ...projectStyle(input),
    voice: input.voice,
    handle,
    description: string(input.description, 'Description', 5000, false, true),
    tags: string(input.tags, 'Tags', 500),
    scenes: input.scenes.map((scene, index) => {
      if (!scene || !visuals.has(scene.visual)) throw new Error(`Choose a visual for beat ${index + 1}.`);
      const clean = { visual: scene.visual, line: string(scene.line, `Narration for beat ${index + 1}`, 240), label: string(scene.label, `Label for beat ${index + 1}`, 50) };
      if (scene.art !== undefined || scene.visual === 'generated') clean.art = require('./scene.cjs').validateArt(scene.art);
      return clean;
    }),
  };
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function body(req, limit = 4 * Math.ceil(audioLimit / 3) + 100000, tooLarge = 'Choose a narration file under 12 MB.') {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw new Error('Send JSON.');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw new Error(tooLarge);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('Send valid JSON.'); }
}

function validateAudio(value) {
  if (!value || typeof value.data !== 'string' || typeof value.type !== 'string'
    || !/^(audio\/[\w.+-]+|video\/(mp4|webm)|application\/octet-stream)$/i.test(value.type)
    || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.data) || value.data.length % 4 !== 0) {
    throw new Error('Choose a WAV, MP3, M4A, Ogg, FLAC, or WebM narration file.');
  }
  const audio = Buffer.from(value.data, 'base64');
  if (audio.length > audioLimit || audio.length < 12) throw new Error('Choose a valid audio file under 12 MB.');
  const header = audio.toString('latin1', 0, 12);
  if (!/^(?:RIFF....WAVE|FORM....AIFF|ID3|OggS|fLaC|RF64....WAVE|....ftyp)/s.test(header)
    && audio.readUInt32BE(0) !== 0x1a45dfa3
    && !(audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0)) {
    throw new Error('Choose a WAV, MP3, M4A, Ogg, FLAC, or WebM narration file.');
  }
  return audio;
}

function geminiCredential(input) {
  if (input?.consent !== true) throw new Error('Acknowledge Gemini API usage before sending a request.');
  if (input.key !== undefined && typeof input.key !== 'string') throw new Error('Enter a valid Gemini API key.');
  const key = input.key?.trim() || process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error('Enter a Gemini API key or set GEMINI_API_KEY before starting Studio.');
  if (!/^[\x21-\x7E]{8,256}$/.test(key)) throw new Error('Enter a valid Gemini API key.');
  return key;
}

function geminiFailure(error, speech = false) {
  const retry = speech ? ' Your episode is saved. Choose Windows narration or upload audio to render locally.' : ' Try again or use Copy Gemini prompt to create the episode manually.';
  const status = Number(error.status ?? error.statusCode);
  const message = String(error.message ?? '');
  if (status === 429 || /\b429\b|quota|RESOURCE_EXHAUSTED/i.test(message)) return [429, `Gemini API quota or rate limit reached.${retry}`];
  if (status === 401 || status === 403 || /api.?key|unauthenticated|permission.denied|API_KEY_INVALID/i.test(message)) return [403, `Gemini rejected the API key or project permissions.${retry}`];
  if (!speech && /^Gemini returned unsupported artwork for scene [1-6]\.$/.test(message)) return [502, message + retry];
  return [502, `Gemini could not ${speech ? 'create the narration' : 'return a valid episode'}.${retry}`];
}

async function runQueue() {
  if (working) return;
  working = true;
  try {
    for (const job of jobs.values()) {
      if (job.status !== 'queued') continue;
      job.status = 'running';
      const gemini = geminiJobs.get(job.id);
      geminiJobs.delete(job.id);
      try {
        const render = require('./render.cjs');
        await fsp.mkdir(exportsRoot, { recursive: true });
        for (const [index, episode] of job.episodes.entries()) {
          const slug = episode.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 54) || 'episode';
          const dir = await fsp.mkdtemp(path.join(exportsRoot, `${slug}-`));
          job.message = `Rendering ${index + 1} of ${job.episodes.length} · ${episode.title}`;
          const narrationFile = path.join(dir, 'narration.bin');
          if (job.narration) await fsp.writeFile(narrationFile, job.narration);
          try {
            if (gemini) {
              job.message = 'Generating Gemini narration';
              try {
                await require('./gemini.cjs').speak(episode, gemini.key, gemini.voice, dir, (percent, message) => {
                  if (Number.isFinite(percent)) job.percent = Math.max(job.percent, Math.min(30, Math.floor(percent / 16 * 30)));
                  if (message) job.message = message;
                });
              } catch (error) {
                throw new Error(geminiFailure(error, true)[1]);
              }
            }
            await render(episode, dir, (percent, message) => {
              const reported = gemini ? 30 + percent * .7 : percent;
              if (Number.isFinite(reported)) job.percent = Math.max(job.percent, Math.floor((index + Math.min(100, Math.max(0, reported)) / 100) * 100 / job.episodes.length));
              if (message) job.message = `${index + 1} of ${job.episodes.length} · ${message}`;
            });
          } finally {
            if (job.narration) await fsp.rm(narrationFile, { force: true });
          }
          await fsp.writeFile(path.join(dir, 'upload.txt'), [episode.title, '', episode.description, '', 'Tags', episode.tags, '', 'Handle', episode.handle, ''].join('\r\n'));
          const filenames = await fsp.readdir(dir);
          const selected = { video: filenames.find((name) => /\.mp4$/i.test(name)), cover: 'cover.png', captions: 'captions.srt', upload: 'upload.txt' };
          if (!filenames.includes(selected.cover)) selected.cover = filenames.find((name) => /\.png$/i.test(name));
          if (!filenames.includes(selected.captions)) selected.captions = filenames.find((name) => /\.srt$/i.test(name));
          if (Object.values(selected).some((name) => !name)) throw new Error(`Export for “${episode.title}” is missing a video, cover, or caption file.`);
          const link = (name) => `/Exports/${encodeURIComponent(path.basename(dir))}/${encodeURIComponent(name)}`;
          job.results.push({ title: episode.title, files: Object.fromEntries(Object.entries(selected).map(([kind, name]) => [kind, link(name)])) });
        }
        job.percent = 100;
        job.message = 'Export complete';
        job.status = 'done';
      } catch (error) {
        job.error = error.message;
        job.message = 'Export failed';
        job.status = 'error';
        console.error(error);
      } finally {
        job.narration = undefined;
      }
    }
  } finally {
    working = false;
  }
}

async function stream(req, res, filename, mime, allowRange = false) {
  const stat = await fsp.stat(filename).catch(() => null);
  if (!stat?.isFile()) return json(res, 404, { error: 'File not found.' });
  const headers = { 'Content-Type': mime, 'Cache-Control': 'no-store', 'Content-Length': stat.size };
  let range;
  if (allowRange) {
    headers['Accept-Ranges'] = 'bytes';
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      const start = match?.[1] ? Number(match[1]) : Math.max(0, stat.size - Number(match?.[2]));
      const end = match?.[1] && match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
      if (!match || !Number.isSafeInteger(start) || start > end || start < 0) {
        res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
        return res.end();
      }
      range = { start, end };
      headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
      headers['Content-Length'] = end - start + 1;
    }
  }
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD') return res.end();
  const read = fs.createReadStream(filename, range);
  read.on('error', () => res.destroy());
  res.on('close', () => read.destroy());
  read.pipe(res);
}

const clips = require('./clip-api.cjs')({ origin, exportsRoot, json, stream, body, geminiCredential });

const server = http.createServer({ requestTimeout: 30 * 60_000 }, async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  if (req.headers.host !== `${host}:${port}` || (req.headers.origin && req.headers.origin !== origin)
    || req.headers['sec-fetch-site'] === 'cross-site') return json(res, 403, { error: 'Open Studio through its local launcher.' });

  try {
    const pathname = new URL(req.url, origin).pathname;
    if (pathname.startsWith('/api/clips/')) return await clips.handle(req, res, pathname);
    if (req.method === 'POST' && pathname === '/api/style') {
      if (req.headers.origin !== origin) return json(res, 403, { error: 'Import styles from the Studio page.' });
      let text;
      let key;
      try {
        const input = await body(req, LIMIT_BYTES * 6 + 1024, 'Choose a style file up to 48 KB.');
        text = styleText(input?.text);
        if (input.ai === true) key = geminiCredential(input);
        else return json(res, 200, { style: parseStyle(text) });
      } catch (error) {
        return json(res, 400, { error: error.message });
      }
      if (generating) return json(res, 429, { error: 'Wait for the running Gemini request to finish.' });
      generating = true;
      try {
        const style = await require('./gemini.cjs').interpretStyle(text, key);
        return json(res, 200, { style });
      } catch (error) {
        const [status] = geminiFailure(error);
        return json(res, status, { error: error.message + ' Try the local style importer or try again.' });
      } finally {
        generating = false;
      }
    }
    if (req.method === 'POST' && pathname === '/api/validate') {
      if (req.headers.origin !== origin) return json(res, 403, { error: 'Import projects from the Studio page.' });
      try { return json(res, 200, { episode: validateEpisode(await body(req)) }); }
      catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (req.method === 'POST' && pathname === '/api/generate') {
      if (req.headers.origin !== origin) return json(res, 403, { error: 'Start generation from the Studio page.' });
      if (generating) return json(res, 429, { error: 'Wait for the current episode generation to finish.' });
      let options;
      let key;
      try {
        const input = await body(req);
        options = generationOptions(input);
        key = geminiCredential(input);
      } catch (error) {
        return json(res, 400, { error: error.message });
      }
      if (generating) return json(res, 429, { error: 'Wait for the current episode generation to finish.' });
      generating = true;
      try {
        const episode = validateEpisode(await require('./gemini.cjs').generate(options.topic, key, options.handle, options));
        if (episode.scenes.some((scene) => scene.visual !== 'generated')) throw new Error('Incomplete generated art.');
        return json(res, 200, { episode, draftOnly: options.draftOnly });
      } catch (error) {
        const [status, message] = geminiFailure(error);
        return json(res, status, { error: message });
      } finally {
        generating = false;
      }
    }
    if (req.method === 'POST' && pathname === '/api/prompt') {
      if (req.headers.origin !== origin) return json(res, 403, { error: 'Create prompts from the Studio page.' });
      try {
        const options = generationOptions(await body(req));
        const prompt = require('./gemini.cjs').episodePrompt(options.topic, options.handle, options);
        return json(res, 200, { prompt });
      } catch (error) {
        return json(res, 400, { error: error.message });
      }
    }
    if (req.method === 'POST' && pathname === '/api/jobs') {
      if (req.headers.origin !== origin) return json(res, 403, { error: 'Start exports from the Studio page.' });
      let episodes;
      let narration;
      let gemini;
      try {
        const input = await body(req);
        if (!Array.isArray(input?.episodes) || input.episodes.length < 1 || input.episodes.length > 12) throw new Error('Choose 1–12 episodes.');
        episodes = input.episodes.map(validateEpisode);
        if (input.narration !== undefined) {
          if (episodes.length !== 1) throw new Error('Upload narration for one episode at a time.');
          narration = validateAudio(input.narration);
        }
        if (input.gemini !== undefined) {
          if (episodes.length !== 1 || narration) throw new Error('Gemini narration is available for one episode without an uploaded narration file.');
          if (!['Puck', 'Kore'].includes(input.gemini?.voice)) throw new Error('Choose Gemini Puck or Gemini Kore.');
          gemini = { key: geminiCredential(input.gemini), voice: input.gemini.voice };
        }
      } catch (error) {
        return json(res, 400, { error: error.message });
      }
      if ([...jobs.values()].filter((job) => ['queued', 'running'].includes(job.status)).length >= 4) return json(res, 429, { error: 'Wait for your current exports to finish.' });
      for (const [id, job] of jobs) {
        if (jobs.size < 60) break;
        if (['done', 'error'].includes(job.status)) jobs.delete(id);
      }
      const id = randomUUID();
      jobs.set(id, { id, status: 'queued', percent: 0, message: 'Waiting to render', results: [], episodes, narration });
      if (gemini) geminiJobs.set(id, gemini);
      json(res, 202, { id });
      void runQueue();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed.' });
    if (pathname === '/api/config') return json(res, 200, { geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()) });
    if (pathname === '/api/prompt') {
      const artPrompt = require('./scene.cjs').prompt;
      return json(res, 200, { prompt: `Write a 30-second vertical science short for Corrupted.bit. Topic: {{TOPIC}}\n\nReturn one valid JSON object, with no markdown or commentary, using these fields: title (100 characters maximum), description (upload copy), tags (comma-separated string), theme ("custom"), handle ("{{HANDLE}}"), voice ("David"), scenes (exactly six objects with keys visual, label, line, and art). Each beat is five seconds. Keep labels under 50 characters and narration around 8–12 spoken words per scene. Open with a specific visual hook, explain the idea accurately in plain language, and end with a playful reaction from the mascot.\n\n${artPrompt}` });
    }
    if (pathname === '/api/presets') {
      const presets = JSON.parse((await fsp.readFile(path.join(__dirname, 'episodes.json'), 'utf8')).replace(/^\uFEFF/, ''));
      return json(res, 200, presets.map(validateEpisode));
    }
    const jobRoute = /^\/api\/jobs\/([\da-f-]+)$/.exec(pathname);
    if (jobRoute) {
      const job = jobs.get(jobRoute[1]);
      if (!job) return json(res, 404, { error: 'This export job is no longer in the queue.' });
      const { episodes, narration, ...snapshot } = job;
      return json(res, 200, snapshot);
    }
    if (files.has(pathname)) {
      const [name, mime] = files.get(pathname);
      return await stream(req, res, path.join(__dirname, name), mime);
    }
    const exportRoute = /^\/Exports\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (exportRoute) {
      const [, rawDir, rawFilename] = exportRoute;
      const [dir, name] = [rawDir, rawFilename].map(decodeURIComponent);
      const mime = downloadable[path.extname(name).toLowerCase()];
      if (/^[a-z0-9-]{1,70}$/i.test(dir) && /^[a-z0-9][a-z0-9 ._-]{0,99}$/i.test(name) && mime) {
        return await stream(req, res, path.join(exportsRoot, dir, name), mime, true);
      }
    }
    json(res, 404, { error: 'Page not found.' });
  } catch (error) {
    console.error(error);
    if (res.headersSent) return res.destroy();
    json(res, 500, { error: 'Studio could not complete that request. Check the launcher window for details.' });
  }
});

function openBrowser() {
  if (process.argv.includes('--no-open')) return;
  const opener = spawn('explorer.exe', [origin + (process.argv.includes('--clips') ? '/clips.html' : '')], { detached: true, stdio: 'ignore', windowsHide: true });
  opener.on('error', () => console.log(`Open ${origin} in your browser.`));
  opener.unref();
}

server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    try {
      const existing = await fetch(`${origin}/api/presets`, { signal: AbortSignal.timeout(2000) });
      if (existing.ok && existing.headers.get('x-studio') === 'CorruptedBit') return openBrowser();
    } catch { /* Report the original bind error below. */ }
  }
  console.error(error.message);
  process.exitCode = 1;
});
server.on('close', clips.close);
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(signal, () => {
    clips.close();
    process.exit(code);
  });
}
server.prependListener('request', (_req, res) => res.setHeader('X-Studio', 'CorruptedBit'));
server.listen(port, host, () => {
  console.log(`Corrupted.bit Studio is running at ${origin}. Keep this window open while rendering.`);
  openBrowser();
});
