const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { encode, startApi, pixels, audio } = require('./clip-test-helpers.cjs');

test('editing templates can be saved, listed, restored after restart, and deleted', async () => {
  const temporary = await fs.mkdtempDisposable(path.join(os.tmpdir(), 'studio-template-test-'));
  const exportsRoot = path.join(temporary.path, 'Exports');
  let api;
  try {
    api = await startApi(exportsRoot);
    assert.deepEqual(await api.request('template/list', {}, 200), { templates: [] });
    const template = { name: 'Intro edit', framing: 'original', sourceFadeIn: 0.2 };
    const { id } = await api.request('template/save', { template }, 200);
    await api.close();
    api = undefined;
    api = await startApi(exportsRoot);
    const { templates } = await api.request('template/list', {}, 200);
    assert.deepEqual(templates.map(({ id, name }) => ({ id, name })), [{ id, name: template.name }]);
    assert.deepEqual(await api.request('template/load', { id }, 200), { id, template });
    await api.request('template/delete', { id }, 200);
    await api.request('template/load', { id }, 404);
    assert.deepEqual(await api.request('template/list', {}, 200), { templates: [] });
  } finally {
    try {
      if (api) await api.close();
    } finally {
      await temporary.remove();
    }
  }
});

test('offline edit suggestions and mocked AI media flow through clipping export', { timeout: 180_000 }, async (t) => {
  const temporary = await fs.mkdtempDisposable(path.join(os.tmpdir(), 'studio-phase4-test-'));
  const file = (name) => path.join(temporary.path, name);
  const key = 'test-gemini-key';
  let api;
  try {
    await Promise.all([
      encode('-f', 'lavfi', '-i', 'color=black:s=160x90:r=30:d=2', '-f', 'lavfi', '-i',
        'aevalsrc=0.2*sin(2*PI*440*t):s=44100:d=2', '-c:v', 'libx264', '-c:a', 'aac', file('base.mp4')),
      encode('-f', 'lavfi', '-i', 'color=red:s=160x90', '-frames:v', '1', '-threads', '1', file('scene.png')),
      encode('-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*660*t):s=24000:d=1', file('voice.wav')),
    ]);
    const [image, wav] = await Promise.all([fs.readFile(file('scene.png')), fs.readFile(file('voice.wav'))]);
    api = await startApi(file('Exports'), {
      geminiCredential(input) {
        if (input.consent !== true) throw new Error('Acknowledge Gemini API usage before sending a request.');
        if (input.key !== key) throw new Error('Enter a Gemini API key first.');
        return input.key;
      },
    });
    const fetchLocal = globalThis.fetch;
    const googleRequests = [];
    const responses = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      const endpoint = new URL(url);
      if (endpoint.hostname === '127.0.0.1') return fetchLocal(url, options);
      assert.equal(endpoint.origin, 'https://generativelanguage.googleapis.com');
      assert.equal(endpoint.pathname, '/v1beta/interactions');
      assert.equal(new Headers(options.headers).get('x-goog-api-key'), key);
      const input = JSON.parse(options.body);
      assert.equal(input.store, false);
      googleRequests.push(input);
      const response = responses.shift();
      assert.ok(response, 'Every external request must have a test response');
      return Response.json(response.data, { status: response.status ?? 200 });
    });

    const source = await api.upload(file('base.mp4'), 'video/mp4');
    const segments = [{ id: source.id, start: 0, end: 1 }, { id: source.id, start: 1, end: 2 }];
    const firstEdit = await api.request('ai/chat', { provider: 'local', prompt: 'Set clip 2 speed to 1.5x', segments }, 200);
    assert.ok(firstEdit.actions.some(({ type, index, value }) => type === 'speed' && index === 1 && value === 1.5));
    const mutedEdit = await api.request('ai/chat', { provider: 'local', prompt: 'Mute source audio', segments }, 200);
    assert.ok(mutedEdit.actions.some(({ type, value }) => type === 'sourceVolume' && value === 0));
    const localBroll = await api.request('ai/broll', { provider: 'local', prompt: 'Red sunset over water', segments }, 200);
    assert.deepEqual(localBroll.suggestions.map(({ index }) => index), [0, 1]);
    assert.ok(localBroll.suggestions.every(({ prompt, reason }) => prompt.trim() && reason.trim()));
    assert.equal(googleRequests.length, 0, 'Offline edits never call Gemini');

    const credential = { key, consent: true };
    const denied = await api.request('ai/image', { key, prompt: 'A red scene' }, 400);
    assert.match(denied.error, /acknowledge/i);
    assert.equal(googleRequests.length, 0, 'Consent is checked before the first outgoing request');

    responses.push({ data: { steps: [{ type: 'model_output', content: [
      { type: 'image', mime_type: 'image/png', data: image.toString('base64') },
    ] }] } });
    const scene = await api.request('ai/image', { ...credential, prompt: 'A red scene' }, 201);
    assert.equal(scene.kind, 'image');
    assert.deepEqual(await api.request(scene.source.slice('/api/clips/'.length), undefined, 200), image);

    responses.push({ data: { steps: [{ type: 'model_output', content: [
      { type: 'audio', mime_type: 'audio/wav', data: wav.toString('base64') },
    ] }] } });
    const voice = await api.request('ai/voice', {
      ...credential, provider: 'gemini', text: 'Read this exact line.', voice: 'Kore',
    }, 201);
    assert.equal(voice.kind, 'audio');
    assert.ok(Math.abs(voice.duration - 1) < 0.08);
    assert.match(JSON.stringify(googleRequests.at(-1)), /Read this exact line\./u);

    responses.push({ data: { output_text: JSON.stringify({ message: 'Slow down the first clip.',
      actions: [{ type: 'speed', index: 0, value: 0.75 }] }) } });
    const modelEdit = await api.request('ai/chat', { ...credential, provider: 'gemini', prompt: 'Slow the first clip.', segments }, 200);
    assert.deepEqual(modelEdit.actions, [{ type: 'speed', index: 0, value: 0.75 }]);

    const storyboard = [{ index: 1, prompt: 'Red clouds reflected in the water', reason: 'Establishes the location.' }];
    responses.push({ data: { output_text: JSON.stringify({ suggestions: storyboard }) } });
    const modelBroll = await api.request('ai/broll', {
      ...credential, provider: 'gemini', prompt: 'Suggest an establishing shot.', segments,
    }, 200);
    assert.deepEqual(modelBroll.suggestions, storyboard);

    responses.push({ status: 429, data: { error: { message: 'Fixture quota error' } } });
    const quota = await api.request('ai/image', { ...credential, prompt: 'Some scene' }, 502);
    assert.match(quota.error, /quota|rate limit/i);
    assert.equal(responses.length, 0);

    const render = await api.request('export', {
      framing: 'original', segments: [segments[0], { ...segments[1], replacementId: scene.id }],
      audioTracks: [{ id: voice.id, start: 0.65, end: 1.45, replaceSource: true }],
    }, 200);
    const output = file(render.video.slice(1));
    const [original, sceneFrame, tone] = await Promise.all([pixels(output, 0.4), pixels(output, 1.25), audio(output)]);
    assert.ok(original(0.5, 0.5).every((value) => value < 25), 'Original picture plays before the generated scene');
    assert.ok(sceneFrame(0.5, 0.5)[0] > 175, 'Generated image replaces the second segment picture');
    assert.ok(tone(440, 0.4) > 0.08, 'Source audio remains before voiceover');
    assert.ok(tone(440, 0.9) < 0.01 && tone(660, 0.9) > 0.08, 'Voiceover replaces audio only within its interval');
    assert.ok(tone(440, 1.6) > 0.08 && tone(660, 1.6) < 0.01, 'Source audio returns after voiceover');
  } finally {
    try {
      if (api) await api.close();
    } finally {
      await temporary.remove();
    }
  }
});
