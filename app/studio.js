'use strict';

const byId = (id) => document.getElementById(id);
const canvas = byId('preview');
const ctx = canvas.getContext('2d');
const visuals = {
  icecream: 'Ice cream', palate: 'Palate', vessels: 'Blood vessels', nerve: 'Nerve signal',
  warm: 'Warm up', bite: 'Another bite', door: 'Doorknob', walk: 'Walk on carpet',
  electrons: 'Electrons', charge: 'Static charge', spark: 'Spark', retry: 'Try again',
  storm: 'Storm', light: 'Lightning', sound: 'Sound waves', race: 'Light vs. sound',
  bath: 'Bathtub', nerveskin: 'Fingertip nerve signal', constrict: 'Vessels narrow',
  wrinkles: 'Skin wrinkles', wetgrip: 'Underwater grip', rainmode: 'Rain mode',
  distance: 'Distance', thunder: 'Thunder', host: 'Cat host', question: 'Question', reveal: 'Reveal',
  generated: 'Generated art',
};
const fields = ['title', 'theme', 'voice', 'handle', 'description', 'tags'];
const presets = [];
const presetProjects = new Map();
let projects = [];
let current = 0;
let time = 0;
let playStarted;
let animation;
let playing = false;
let busy = false;
let results = [];
let projectHistory = [];
const classicLooks = { classic: 'Classic Pixel', amber: 'Amber Night', neon: 'Neon Lab' };
const viralLooks = window.viralLooks ?? {};
const looks = { ...classicLooks, ...Object.fromEntries(Object.entries(viralLooks).map(([id, look]) => [id, look.name])) };
const lookDescriptions = {
  xray: 'Glowing bones', sketch: 'Hand-drawn doodles', blocks: 'Chunky voxel shapes',
  comic: 'Halftones and speed lines', noir: 'Eerie lighting and VHS grain', clay: 'Rounded stop-motion forms',
};
const styleByteLimit = 48 * 1024;
let savedStyles = [];
let styleTarget = 'generator';
let styleSourceVersion = 0;
let styleAnimation;

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(`cb-studio-${key}`)) ?? fallback; }
  catch { return fallback; }
}

function save(key, value) {
  try {
    localStorage.setItem(`cb-studio-${key}`, JSON.stringify(value));
    return true;
  } catch { return false; }
}

function saveProjects() {
  const stored = save('projects', { projects, current, projectHistory, presetProjects: Object.fromEntries(presetProjects) });
  byId('save-status').textContent = stored ? 'Saved on this computer' : 'Local storage unavailable. Save your project as JSON.';
}

function restoreProjects(local) {
  const stored = Array.isArray(local.projects) && local.projects.every(episodeShape);
  projects = stored ? [...local.projects] : [];
  projectHistory = stored && Array.isArray(local.projectHistory) ? local.projectHistory : [];
  // The original release seeded these three slots, even if users later edited their themes.
  const legacy = projects.length >= 3 ? { freeze: 0, lightning: 1, static: 2 } : {};
  const positions = stored ? local.presetProjects ?? legacy : {};
  for (const preset of presets) {
    const savedIndex = positions[preset.theme];
    if (Number.isInteger(savedIndex) && projects[savedIndex]) {
      presetProjects.set(preset.theme, savedIndex);
    } else {
      presetProjects.set(preset.theme, projects.length);
      projects.push(structuredClone(preset));
    }
  }
  current = stored && Number.isInteger(local.current) && projects[local.current]
    ? local.current : presetProjects.get('raisins') ?? 0;
}

function isPreset(index) {
  return [...presetProjects.values()].includes(index);
}

function episodeShape(value) {
  return value && fields.every((key) => typeof value[key] === 'string')
    && ['David', 'Zira', 'None', 'Episode002'].includes(value.voice)
    && Array.isArray(value.scenes) && value.scenes.length === 6
    && value.scenes.every((scene) => scene && typeof scene.line === 'string' && typeof scene.label === 'string' && Object.hasOwn(visuals, scene.visual)
      && (scene.visual !== 'generated' || (scene.art && Array.isArray(scene.art.objects))));
}

function episode() { return projects[current]; }

function setStage(stage, complete = false) {
  [...byId('pipeline').children].forEach((item, index) => {
    item.classList.toggle('passed', index < stage || complete);
    if (index === stage && !complete) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
}

function projectChanged() {
  const record = projectHistory[current] ?? {};
  projectHistory[current] = { ...record, revision: (record.revision ?? 0) + 1 };
  const button = byId('project-gallery').querySelector(`[data-project="${current}"]`);
  if (button) describeProject(button, current);
  if (!busy) setStage(1);
  saveProjects();
}

function exportedProject(index) {
  const record = projectHistory[index];
  return record?.exportedRevision !== undefined && record.exportedRevision === (record.revision ?? 0);
}

function describeProject(button, index) {
  const project = projects[index];
  button.querySelector('strong').textContent = project.title || 'Untitled episode';
  const status = exportedProject(index) ? 'Exported' : projectHistory[index]?.exportedRevision !== undefined ? 'Edited' : isPreset(index) ? 'Preset' : 'Draft';
  const name = project.look === 'custom' ? project.style?.name : looks[project.look];
  button.querySelector('small').textContent = `${name || looks.classic} · ${status}`;
}

function showGallery() {
  const gallery = byId('project-gallery');
  const cards = projects.map((project, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'project-card';
    button.dataset.project = index;
    if (index === current) button.setAttribute('aria-current', 'true');
    const poster = document.createElement('canvas');
    poster.width = 270;
    poster.height = 480;
    poster.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('span');
    copy.append(document.createElement('strong'), document.createElement('small'));
    button.append(poster, copy);
    describeProject(button, index);
    window.paint(poster.getContext('2d'), project, 0.75);
    button.addEventListener('click', () => {
      current = index;
      showProject();
      gallery.querySelector(`[data-project="${index}"]`).focus({ preventScroll: true });
    });
    return button;
  }).reverse();
  gallery.replaceChildren(...cards);
}

function setError(message = '') {
  byId('error').hidden = !message;
  byId('error').textContent = message;
}

function option(value, label) { return new Option(label, value); }

function isStyle(style) {
  return typeof style?.name === 'string' && style.name.trim().length > 0 && style.name.length <= 60
    && typeof style.direction === 'string' && style.direction.length <= 600
    && Array.isArray(style.colors) && style.colors.length === 4
    && style.colors.every((color) => typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color))
    && ['still', 'gentle', 'dynamic'].includes(style.motion)
    && typeof style.scanlines === 'boolean' && typeof style.grain === 'boolean';
}

function styleWithId(id) {
  return savedStyles.find((entry) => entry.id === id)?.style;
}

function normalizeStyle(style) {
  const luminance = (hex) => {
    const rgb = Number.parseInt(hex.slice(1), 16);
    return (rgb >>> 16) * .2126 + ((rgb >>> 8) & 255) * .7152 + (rgb & 255) * .0722;
  };
  return {
    name: style.name.trim(),
    direction: style.direction.replace(/\s+/g, ' ').trim(),
    colors: style.colors.map((color) => color.toUpperCase()).sort((a, b) => luminance(a) - luminance(b)),
    motion: style.motion,
    scanlines: style.scanlines,
    grain: style.grain,
  };
}

function showViralLookCards() {
  const grid = byId('viral-looks');
  const entries = Object.entries(viralLooks);
  if (!grid || entries.length === 0) return;
  const scene = { visual: 'host', label: '', line: '' };
  const sample = { title: '', theme: 'custom', scenes: [scene] };
  for (const [id, look] of entries) {
    const card = document.createElement('label');
    card.className = 'viral-look-card';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'look';
    radio.value = id;
    radio.setAttribute('aria-label', look.name);
    const thumbnail = document.createElement('canvas');
    thumbnail.width = 270;
    thumbnail.height = 480;
    thumbnail.setAttribute('aria-hidden', 'true');
    window.paint(thumbnail.getContext('2d'), { ...sample, look: id }, 1.65);
    const caption = document.createElement('span');
    caption.className = 'viral-look-caption';
    const name = document.createElement('strong');
    name.textContent = look.name;
    const description = document.createElement('small');
    description.textContent = lookDescriptions[id] ?? '';
    caption.append(name, description);
    card.append(radio, thumbnail, caption);
    grid.append(card);
  }
  byId('viral-looks-section').hidden = false;
}

function lookGroup(label, items) {
  const group = document.createElement('optgroup');
  group.label = label;
  group.append(...items);
  return group;
}

function showLookOptions(preferred) {
  const selection = preferred ?? document.querySelector('[name="look"]:checked')?.value ?? 'classic';
  const customLooks = byId('custom-looks');
  customLooks.replaceChildren();
  for (const { id, style } of savedStyles) {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'look';
    radio.value = id;
    const chip = document.createElement('canvas');
    chip.width = 24;
    chip.height = 18;
    chip.className = 'style-chip';
    chip.setAttribute('aria-hidden', 'true');
    const chipContext = chip.getContext('2d');
    style.colors.forEach((color, index) => {
      chipContext.fillStyle = color;
      chipContext.fillRect(index * 6, 0, 6, 18);
    });
    const name = document.createElement('span');
    name.textContent = style.name;
    label.append(radio, chip, name);
    customLooks.append(label);
  }
  const radios = [...document.querySelectorAll('[name="look"]')];
  (radios.find((radio) => radio.value === selection) ?? radios[0]).checked = true;
  const project = episode();
  const editorLook = byId('project-look');
  editorLook.replaceChildren(...Object.entries(classicLooks).map(([id, name]) => option(id, name)));
  if (Object.keys(viralLooks).length) {
    editorLook.append(lookGroup('Styles inspired by Shorts', Object.entries(viralLooks).map(([id, look]) => option(id, look.name))));
  }
  if (savedStyles.length) {
    editorLook.append(lookGroup('Saved styles', savedStyles.map(({ id, style }) => option(id, style.name))));
  }
  if (project.look === 'custom' && isStyle(project.style)) {
    const snapshot = JSON.stringify(normalizeStyle(project.style));
    const match = savedStyles.find(({ style }) => JSON.stringify(style) === snapshot);
    if (!match) editorLook.append(option('project-custom', `${project.style.name} (this project)`));
    editorLook.value = match?.id ?? 'project-custom';
  } else {
    editorLook.value = Object.hasOwn(looks, project.look) ? project.look : 'classic';
  }
}

function setProjectLook(value) {
  const project = episode();
  const style = styleWithId(value);
  if (value === 'project-custom') return;
  if (style) {
    project.look = 'custom';
    project.style = structuredClone(style);
  } else if (Object.hasOwn(looks, value)) {
    project.look = value;
    delete project.style;
  } else return;
  projectChanged();
  showGallery();
  preview();
}

function showStyleLibrary(selected = '') {
  const select = byId('style-library');
  select.replaceChildren(option('', 'Choose a saved style'), ...savedStyles.map(({ id, style }) => option(id, style.name)));
  select.value = styleWithId(selected) ? selected : '';
  byId('style-library-row').hidden = !savedStyles.length;
  byId('remove-style').disabled = !select.value;
}

function styleError(message = '') {
  byId('style-error').hidden = !message;
  byId('style-error').textContent = message;
}

function openStyle(target) {
  styleTarget = target;
  styleSourceVersion++;
  stopStyleSample();
  byId('style-text').value = '';
  byId('style-file').value = '';
  byId('style-review').hidden = true;
  byId('style-status').textContent = '';
  setStyleReading(false);
  styleError();
  showStyleLibrary();
  byId('style-dialog').showModal();
}

function setStyleReading(reading) {
  for (const id of ['analyze-style', 'gemini-style', 'style-text', 'style-file', 'style-library']) byId(id).disabled = reading;
  byId('remove-style').disabled = reading || !byId('style-library').value;
  byId('style-review').inert = reading;
}

function styleFields() {
  return normalizeStyle({
    name: byId('style-name').value,
    direction: byId('style-direction').value,
    colors: Array.from({ length: 4 }, (_, index) => byId(`style-color-${index}`).value),
    motion: byId('style-motion').value,
    scanlines: byId('style-scanlines').checked,
    grain: byId('style-grain').checked,
  });
}

function previewStyle(frame = 1.3) {
  if (byId('style-review').hidden) return;
  const sample = presets.find((project) => project.scenes[0].visual === 'door') ?? presets[0] ?? episode();
  const context = byId('style-preview').getContext('2d');
  window.paint(context, { ...sample, look: 'custom', style: styleFields() }, frame);
}

function stopStyleSample() {
  cancelAnimationFrame(styleAnimation);
  styleAnimation = undefined;
  byId('play-style').textContent = 'Play sample';
}

function playStyleSample() {
  if (styleAnimation !== undefined) {
    stopStyleSample();
    return;
  }
  const started = performance.now();
  byId('play-style').textContent = 'Stop sample';
  const tick = (now) => {
    const elapsed = Math.max(0, (now - started) / 1000);
    previewStyle(Math.min(4.99, elapsed));
    if (elapsed < 5) styleAnimation = requestAnimationFrame(tick);
    else stopStyleSample();
  };
  styleAnimation = requestAnimationFrame(tick);
}

function editStyle(style) {
  if (!isStyle(style)) throw new Error('Studio could not read the style settings.');
  byId('style-name').value = style.name;
  byId('style-direction').value = style.direction;
  style.colors.forEach((color, index) => { byId(`style-color-${index}`).value = color; });
  byId('style-motion').value = style.motion;
  byId('style-scanlines').checked = style.scanlines;
  byId('style-grain').checked = style.grain;
  stopStyleSample();
  byId('style-review').hidden = false;
  previewStyle();
}

async function analyzeStyle(ai) {
  styleError();
  const version = ++styleSourceVersion;
  try {
    const source = byId('style-text').value.trim();
    if (!source) throw new Error('Choose a style file or paste its instructions.');
    if (new TextEncoder().encode(source).length > styleByteLimit) throw new Error('Use a style file or instructions under 48 KB.');
    const credential = ai ? credentials() : {};
    stopStyleSample();
    setStyleReading(true);
    byId('style-status').textContent = ai ? 'Gemini is interpreting the style…' : 'Reading style…';
    const { style } = await post('/api/style', { text: source, ai, ...credential });
    if (version !== styleSourceVersion || !byId('style-dialog').open) return;
    editStyle(style);
    showStyleLibrary();
    byId('style-status').textContent = 'Adjust the settings, then save the style.';
    setStyleReading(false);
    byId('style-name').focus();
  } catch (error) {
    if (version === styleSourceVersion) {
      byId('style-status').textContent = '';
      styleError(error.message);
    }
  } finally {
    if (version === styleSourceVersion) setStyleReading(false);
  }
}

function storeStyleLibrary(entries) {
  if (!save('styles', entries)) throw new Error('Studio could not save styles in this browser.');
  savedStyles = entries;
}

function saveStyle(event) {
  event.preventDefault();
  styleError();
  try {
    const style = styleFields();
    if (!isStyle(style)) throw new Error('Enter a style name and choose valid settings.');
    const existing = byId('style-library').value;
    const id = existing || `style-${crypto.randomUUID()}`;
    const entries = existing
      ? savedStyles.map((entry) => entry.id === id ? { id, style } : entry)
      : [...savedStyles, { id, style }];
    storeStyleLibrary(entries);
    if (styleTarget === 'project') setProjectLook(id);
    showLookOptions(styleTarget === 'generator' ? id : undefined);
    if (styleTarget === 'generator') byId('generate-status').textContent = `${style.name} selected.`;
    byId('style-dialog').close();
  } catch (error) { styleError(error.message); }
}

function bindStyleControls() {
  byId('import-style').addEventListener('click', () => openStyle('generator'));
  byId('project-import-style').addEventListener('click', () => openStyle('project'));
  byId('style-dialog').addEventListener('close', () => {
    styleSourceVersion++;
    stopStyleSample();
    byId('style-text').value = '';
    byId('style-file').value = '';
  });
  byId('style-file').addEventListener('change', async ({ target }) => {
    styleError();
    const version = styleSourceVersion;
    try {
      const file = target.files[0];
      if (!file) return;
      if (!/\.(md|txt|json)$/i.test(file.name)) throw new Error('Choose a Markdown, text, or JSON file.');
      if (file.size > styleByteLimit) throw new Error('Choose a style file under 48 KB.');
      const source = await file.text();
      if (version === styleSourceVersion && byId('style-dialog').open) byId('style-text').value = source;
    } catch (error) {
      if (version === styleSourceVersion) styleError(error.message);
    }
  });
  byId('analyze-style').addEventListener('click', () => void analyzeStyle(false));
  byId('gemini-style').addEventListener('click', () => void analyzeStyle(true));
  byId('style-form').addEventListener('submit', saveStyle);
  byId('style-form').addEventListener('input', () => previewStyle());
  byId('play-style').addEventListener('click', playStyleSample);
  byId('style-library').addEventListener('change', ({ target }) => {
    const style = styleWithId(target.value);
    byId('remove-style').disabled = !style;
    byId('style-status').textContent = '';
    if (style) editStyle(style);
    else byId('style-review').hidden = true;
  });
  byId('remove-style').addEventListener('click', () => {
    styleError();
    try {
      const selected = byId('style-library').value;
      if (!selected) return;
      storeStyleLibrary(savedStyles.filter(({ id }) => id !== selected));
      stopStyleSample();
      byId('style-review').hidden = true;
      byId('style-status').textContent = 'Style removed from your library. Existing episodes retain their look.';
      showStyleLibrary();
      showLookOptions();
    } catch (error) { styleError(error.message); }
  });
}

function box(x, y, width, height, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x + 2, y, width - 4, height);
  ctx.fillRect(x, y + 2, width, height - 4);
}

function preview() {
  if (!episode()) return;
  const beatIndex = Math.min(5, Math.floor(time / 5));
  const beat = episode().scenes[beatIndex];
  const frame = Math.min(time, 29.99);
  ctx.save();
  ctx.resetTransform();
  ctx.clearRect(0, 0, 270, 480);
  if (typeof window.paint === 'function') window.paint(ctx, episode(), frame);
  ctx.restore();
  ctx.save();
  ctx.resetTransform();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = 'bold 10px monospace';
  const label = beat.label.trim().toUpperCase();
  if (label) {
    const width = Math.min(246, Math.ceil(ctx.measureText(label).width) + 12);
    box(10, 24, width, 17, '#24192e');
    ctx.fillStyle = '#e7e0ff';
    ctx.fillText(label, 16, 33, width - 12);
  }
  if (episode().handle.trim()) {
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f7eafb';
    ctx.shadowColor = '#25182f';
    ctx.shadowBlur = 3;
    ctx.fillText(episode().handle.trim(), 260, 13, 250);
    ctx.shadowBlur = 0;
  }
  const words = beat.line.trim().split(/\s+/);
  const chunks = [];
  ctx.font = 'bold 16px Arial, sans-serif';
  for (const word of words) {
    if (!word) continue;
    const last = chunks.at(-1);
    if (!last || ctx.measureText(`${last} ${word}`).width > 226) chunks.push(word);
    else chunks[chunks.length - 1] = `${last} ${word}`;
  }
  const chunk = chunks[Math.min(chunks.length - 1, Math.floor((frame - beatIndex * 5) * chunks.length / 5))];
  if (chunk) {
    const width = Math.min(246, Math.ceil(ctx.measureText(chunk).width) + 20);
    box((270 - width) / 2, 411, width, 30, '#271c32');
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff9ff';
    ctx.fillText(chunk, 135, 426, width - 20);
  }
  ctx.restore();
  byId('clock').value = `${time.toFixed(1)} / 30.0 s`;
  byId('timeline').value = time;
  [...byId('segments').children].forEach((button, index) => button.setAttribute('aria-current', String(index === beatIndex)));
  [...byId('beats').children].forEach((row, index) => row.classList.toggle('active', index === beatIndex));
}

function setPlaying(value) {
  cancelAnimationFrame(animation);
  playing = value;
  const button = byId('play');
  button.textContent = value ? 'Ⅱ' : '▶';
  button.setAttribute('aria-label', value ? 'Pause preview' : 'Play preview');
  if (value) {
    if (time >= 30) time = 0;
    playStarted = performance.now() - time * 1000;
    animation = requestAnimationFrame(tick);
  }
}

function tick(now) {
  if (!playing) return;
  time = Math.min(30, (now - playStarted) / 1000);
  preview();
  if (time >= 30) setPlaying(false);
  else animation = requestAnimationFrame(tick);
}

function seek(newTime) {
  time = newTime;
  if (playing) playStarted = performance.now() - time * 1000;
  preview();
}

function control(labelText, field, index, value) {
  const label = document.createElement('label');
  label.append(labelText);
  let input;
  if (field === 'visual') {
    input = document.createElement('select');
    input.append(...Object.entries(visuals).filter(([key]) => key !== 'generated' || episode().scenes[index].art).map(([key, name]) => option(key, name)));
  } else {
    input = document.createElement(field === 'line' ? 'textarea' : 'input');
    input.maxLength = field === 'line' ? 240 : 50;
    if (field === 'line') {
      label.className = 'beat-line';
      input.rows = 3;
    }
  }
  input.value = value;
  input.addEventListener('input', () => {
    episode().scenes[index][field] = field === 'line' ? input.value.replace(/[\r\n\t]/g, ' ') : input.value;
    projectChanged();
    if (field === 'visual') {
      setPlaying(false);
      seek(index * 5 + 0.75);
    } else {
      preview();
    }
  });
  label.append(input);
  return label;
}

function showProject() {
  setPlaying(false);
  setError();
  time = 0;
  byId('narration').value = '';
  byId('project').replaceChildren(...projects.map((project, index) => option(index, project.title || 'Untitled episode')));
  byId('project').value = current;
  for (const field of fields) byId(field).value = episode()[field];
  updateVoiceNote();
  showLookOptions();
  byId('beats').replaceChildren();
  byId('segments').replaceChildren();
  episode().scenes.forEach((scene, index) => {
    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'jump';
    jump.append(`Beat ${index + 1}`);
    const beatTime = document.createElement('span');
    beatTime.className = 'beat-time';
    beatTime.textContent = `${index * 5}–${(index + 1) * 5}s`;
    jump.append(beatTime);
    jump.addEventListener('click', () => seek(index * 5));
    const row = document.createElement('section');
    row.className = 'beat';
    row.setAttribute('aria-label', `Beat ${index + 1}`);
    row.append(jump, control('Narration', 'line', index, scene.line), control('Visual', 'visual', index, scene.visual), control('On-screen label', 'label', index, scene.label));
    byId('beats').append(row);
    const segment = document.createElement('button');
    segment.type = 'button';
    segment.textContent = index + 1;
    segment.setAttribute('aria-label', `Preview beat ${index + 1}`);
    segment.addEventListener('click', () => seek(index * 5));
    byId('segments').append(segment);
  });
  saveProjects();
  showGallery();
  if (!busy) {
    const complete = exportedProject(current);
    setStage(complete ? 3 : 1, complete);
  }
  preview();
}

async function api(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error ?? 'Studio could not complete the request.');
  return data;
}

function post(url, value) {
  return api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) });
}

function addProject(project) {
  projects.push(project);
  current = projects.length - 1;
  showProject();
}

async function importProject(source) {
  if (source.length > 100000) throw new Error('Choose an episode JSON under 100 KB.');
  const clean = source.replace(/^\uFEFF/, '').trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```\s*$/i, '$1');
  let input;
  try { input = JSON.parse(clean); }
  catch { throw new Error('Paste one complete episode JSON object.'); }
  const { episode: project } = await post('/api/validate', input);
  addProject(project);
}

function updateResults() {
  byId('results').replaceChildren();
  for (const result of results) {
    const row = document.createElement('article');
    row.className = 'result';
    const title = document.createElement('h3');
    title.textContent = result.title;
    row.append(title);
    for (const [key, label] of [['video', 'MP4'], ['cover', 'Cover'], ['captions', 'Captions'], ['upload', 'Upload notes']]) {
      const url = result.files?.[key];
      if (typeof url !== 'string' || !/^\/Exports\/[\w-]+\/[^/]+$/.test(url)) continue;
      const link = document.createElement('a');
      link.href = url;
      link.download = '';
      link.textContent = label;
      row.append(link);
      if (key === 'video') {
        const edit = document.createElement('a');
        edit.href = `/clips.html?video=${encodeURIComponent(url)}`;
        edit.textContent = 'Edit video';
        row.append(edit);
      }
    }
    byId('results').append(row);
  }
}

function updateBusy(value) {
  busy = value;
  byId('render').disabled = value;
  byId('batch').disabled = value;
  byId('run-batch').disabled = value;
  byId('generate').disabled = value;
  byId('render-gemini').disabled = value;
  byId('copy-prompt').disabled = value;
  byId('generate-from-project').disabled = value;
}

async function followJob(id, mirror = false, targets = []) {
  byId('job').hidden = false;
  byId('progress').value = 0;
  byId('job-status').textContent = 'Waiting to render…';
  for (;;) {
    const job = await api(`/api/jobs/${id}`);
    byId('progress').value = job.percent;
    byId('job-status').textContent = `${job.message} · ${job.percent}%`;
    setStage(job.status === 'queued' || /narrat/.test(job.message.toLowerCase()) ? 2 : 3, job.status === 'done');
    if (mirror) byId('generate-status').textContent = byId('job-status').textContent;
    if (job.results.length) {
      const newResults = new Map([...job.results].reverse().concat(results).map((item) => [item.files.video, item]));
      results = [...newResults.values()].slice(0, 30);
      save('results', results);
      updateResults();
      for (const [ordinal] of job.results.entries()) {
        const target = targets[ordinal];
        if (!target || !projects[target.index]) continue;
        const record = projectHistory[target.index] ?? {};
        projectHistory[target.index] = { ...record, exportedRevision: target.revision };
        const button = byId('project-gallery').querySelector(`[data-project="${target.index}"]`);
        if (button) describeProject(button, target.index);
      }
      saveProjects();
    }
    if (job.status === 'error') throw new Error(job.error);
    if (job.status === 'done') return;
    await new Promise((resolve) => setTimeout(resolve, 900));
  }
}

function encodeAudio(file) {
  if (!file) return Promise.resolve(undefined);
  if (file.size > 12 * 1024 * 1024) return Promise.reject(new Error('Choose an audio file under 12 MB.'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Studio could not read that narration file.'));
    reader.onload = () => resolve({ type: file.type || 'application/octet-stream', data: String(reader.result).split(',')[1] });
    reader.readAsDataURL(file);
  });
}

async function renderEpisodes(episodes, file, gemini, mirror = false) {
  if (busy) return;
  setError();
  updateBusy(true);
  setStage(2);
  const targets = episodes.map((project) => {
    const index = projects.indexOf(project);
    return { index, revision: projectHistory[index]?.revision ?? 0 };
  });
  try {
    const narration = await encodeAudio(file);
    const job = await post('/api/jobs', { episodes, narration, gemini });
    save('job', { id: job.id, targets });
    await followJob(job.id, mirror, targets);
  } catch (error) {
    setError(error.message);
    setStage(1);
    if (mirror) {
      byId('generate-status').textContent = 'Episode saved';
      generatorError(error.message);
    }
  }
  finally {
    save('job', null);
    updateBusy(false);
  }
}

function generatorError(message = '') {
  byId('generate-error').hidden = !message;
  byId('generate-error').textContent = message;
}

function credentials() {
  if (!byId('gemini-consent').checked) throw new Error('Acknowledge Gemini API usage first.');
  return { key: byId('gemini-key').value.trim() || undefined, consent: true };
}

function sourceScript() {
  const input = byId('source-script').value.trim();
  let lines = input.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length !== 6) {
    const words = input.split(/\s+/).filter(Boolean);
    if (words.length < 6) throw new Error('Enter at least six words to create six narration beats.');
    lines = Array.from({ length: 6 }, (_, index) => {
      const start = Math.round(index * words.length / 6);
      const end = Math.round((index + 1) * words.length / 6);
      return words.slice(start, end).join(' ');
    });
  }
  if (lines.some((line) => line.length > 240)) throw new Error('Keep each of the six script lines under 240 characters.');
  return lines;
}

function requestSettings() {
  const topic = byId('topic').value.trim();
  const useScript = document.querySelector('[name="input-mode"]:checked').value === 'script';
  if (!topic && !useScript) throw new Error('Enter a topic first.');
  const selectedLook = document.querySelector('[name="look"]:checked').value;
  const style = styleWithId(selectedLook);
  return {
    topic,
    handle: episode().handle,
    language: byId('language').value,
    look: style ? 'custom' : selectedLook,
    ...(style ? { style } : {}),
    script: useScript ? sourceScript() : [],
    draftOnly: byId('draft-only').checked,
  };
}

function syncGeneratorFields() {
  const useScript = document.querySelector('[name="input-mode"]:checked').value === 'script';
  byId('script-field').hidden = !useScript;
  byId('source-script').required = useScript;
  byId('topic').required = !useScript;
  byId('topic-label').textContent = useScript ? 'Topic (optional)' : 'Topic';
  byId('generate').textContent = byId('draft-only').checked ? 'Generate draft' : 'Generate and render';
  byId('narrator-note').hidden = byId('gemini-voice').value !== 'Windows' || byId('language').value !== 'Tagalog';
}

async function generateEpisode(event) {
  event.preventDefault();
  if (busy) return;
  generatorError();
  byId('generate-status').textContent = '';
  let credential, settings;
  try {
    settings = requestSettings();
    credential = credentials();
  }
  catch (error) { return generatorError(error.message); }
  const narrator = byId('gemini-voice').value;
  byId('job').hidden = true;
  updateBusy(true);
  setStage(1);
  byId('generate-status').textContent = 'Generating a script and scene art…';
  let generated;
  try {
    const { episode: result } = await post('/api/generate', { ...settings, ...credential });
    generated = result;
    addProject(generated);
  } catch (error) {
    setStage(0);
    byId('generate-status').textContent = '';
    generatorError(error.message);
  } finally { updateBusy(false); }
  if (!generated) return;
  if (settings.draftOnly) {
    const action = narrator === 'Windows' ? 'Render episode' : 'Render with Gemini voice';
    byId('generate-status').textContent = `Draft saved. Review the six scenes, then select ${action} under Export.`;
    byId('title').focus();
    return;
  }
  const gemini = narrator === 'Windows' ? undefined : { ...credential, voice: narrator };
  byId('generate-status').textContent = 'Episode saved. Starting export…';
  await renderEpisodes([generated], undefined, gemini, true);
}

async function copyPrompt() {
  generatorError();
  try {
    const { prompt: text } = await post('/api/prompt', requestSettings());
    try {
      await navigator.clipboard.writeText(text);
      byId('generate-status').textContent = 'Prompt copied. Paste the reply into Studio using Paste JSON.';
    } catch {
      byId('prompt-value').value = text;
      byId('prompt-dialog').showModal();
      byId('prompt-value').select();
    }
  } catch (error) { generatorError(error.message); }
}

function generateFromProject() {
  const project = episode();
  const narration = project.scenes.map(({ line }) => line.trim());
  if (narration.some((line) => !line)) {
    setError('Add narration to each beat before generating new visuals.');
    return;
  }
  setError();
  generatorError();
  document.querySelector('[name="input-mode"][value="script"]').checked = true;
  byId('topic').value = project.title === 'Untitled episode' ? '' : project.title;
  byId('source-script').value = narration.join('\n');
  byId('language').value = project.language ?? 'English';
  byId('draft-only').checked = true;
  syncGeneratorFields();
  byId('generate-status').textContent = 'Generate a new draft using this narration.';
  byId('source-script').focus();
}

function updateVoiceNote() {
  const project = episode();
  byId('voice').querySelector('[value="Episode002"]').hidden = project.theme !== 'raisins' && project.voice !== 'Episode002';
  const notes = {
    David: 'David may use the default Windows voice when unavailable.',
    Episode002: 'The recorded narration uses the original six Episode 002 lines. The paced export is about 22 seconds. The editor preview uses five-second beats.',
  };
  const note = byId('voice-note');
  note.textContent = notes[project.voice] ?? '';
  note.hidden = !note.textContent;
}

function openBatch() {
  const list = byId('batch-list');
  list.replaceChildren();
  for (const [index, project] of projects.entries()) {
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = index;
    check.checked = isPreset(index);
    label.append(check, project.title || 'Untitled episode');
    list.append(label);
  }
  byId('batch-dialog').showModal();
}

function bind() {
  bindStyleControls();
  for (const control of document.querySelectorAll('[name="input-mode"], #draft-only, #gemini-voice, #language')) {
    control.addEventListener('change', syncGeneratorFields);
  }
  syncGeneratorFields();
  byId('generator-form').addEventListener('submit', generateEpisode);
  byId('copy-prompt').addEventListener('click', copyPrompt);
  byId('generate-from-project').addEventListener('click', generateFromProject);
  byId('render-gemini').addEventListener('click', () => {
    if (busy || !byId('editor-form').reportValidity()) return;
    try {
      const voice = byId('gemini-voice').value;
      if (voice === 'Windows') throw new Error('Choose Gemini Puck or Gemini Kore under Make a Short.');
      void renderEpisodes([episode()], undefined, { ...credentials(), voice });
    } catch (error) { setError(error.message); }
  });
  for (const field of fields) byId(field).addEventListener('input', () => {
    episode()[field] = byId(field).value;
    if (field === 'title') byId('project').options[current].textContent = episode().title || 'Untitled episode';
    if (field === 'voice' || field === 'theme') updateVoiceNote();
    projectChanged();
    preview();
  });
  byId('editor-form').addEventListener('submit', (event) => event.preventDefault());
  byId('project-look').addEventListener('change', (event) => setProjectLook(event.target.value));
  byId('project').addEventListener('change', (event) => { current = Number(event.target.value); showProject(); });
  byId('timeline').addEventListener('input', (event) => seek(Number(event.target.value)));
  byId('play').addEventListener('click', () => setPlaying(!playing));
  byId('new').addEventListener('click', () => {
    projects.push({ title: 'Untitled episode', theme: 'custom', voice: 'Zira', handle: episode().handle, description: '', tags: '', scenes: Array.from({ length: 6 }, () => ({ visual: 'host', label: '', line: '' })) });
    current = projects.length - 1;
    showProject();
    byId('title').focus();
    byId('title').select();
  });
  byId('download').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(episode(), null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${episode().title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60) || 'episode'}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  byId('import').addEventListener('click', () => byId('import-file').click());
  byId('paste').addEventListener('click', () => {
    byId('paste-error').hidden = true;
    byId('paste-dialog').showModal();
    byId('paste-value').focus();
  });
  byId('paste-submit').addEventListener('click', async () => {
    const button = byId('paste-submit');
    button.disabled = true;
    byId('paste-error').hidden = true;
    try {
      await importProject(byId('paste-value').value);
      byId('paste-value').value = '';
      byId('paste-dialog').close();
    } catch (error) {
      byId('paste-error').textContent = error.message;
      byId('paste-error').hidden = false;
    } finally { button.disabled = false; }
  });
  byId('import-file').addEventListener('change', async ({ target }) => {
    try {
      const file = target.files[0];
      if (!file) return;
      if (file.size > 100000) throw new Error('Select a project JSON under 100 KB.');
      await importProject(await file.text());
    } catch (error) { setError(error.message); }
    finally { target.value = ''; }
  });
  byId('render').addEventListener('click', () => {
    if (byId('editor-form').reportValidity()) void renderEpisodes([episode()], byId('narration').files[0]);
  });
  byId('batch').addEventListener('click', openBatch);
  byId('all-presets').addEventListener('click', () => {
    for (const check of byId('batch-list').querySelectorAll('input')) check.checked = isPreset(Number(check.value));
  });
  byId('run-batch').addEventListener('click', () => {
    const selected = [...byId('batch-list').querySelectorAll('input:checked')].map((check) => projects[Number(check.value)]);
    byId('batch-dialog').close();
    if (selected.length > 0) void renderEpisodes(selected);
    else setError('Choose at least one episode to batch render.');
  });
}

async function init() {
  try {
    const [loadedPresets, config] = await Promise.all([api('/api/presets'), api('/api/config')]);
    presets.push(...loadedPresets);
    if (config.geminiKeyConfigured) byId('gemini-key').placeholder = 'Optional · server key configured';
    if (!presets.length || typeof window.paint !== 'function') throw new Error('Studio could not load its presets or preview art.');
    restoreProjects(read('projects', {}));
    const library = read('styles', []);
    savedStyles = Array.isArray(library) ? library
      .filter((entry) => typeof entry?.id === 'string' && /^style-[a-f\d-]{36}$/i.test(entry.id) && isStyle(entry.style))
      .map(({ id, style }) => ({ id, style: normalizeStyle(style) })) : [];
    byId('themes').append(...[...new Set(presets.map((entry) => entry.theme).concat('custom'))].map((theme) => option(theme, theme)));
    results = read('results', []);
    if (!Array.isArray(results)) results = [];
    showViralLookCards();
    bind();
    showProject();
    updateResults();
    const savedJob = read('job', null);
    const jobId = typeof savedJob === 'string' ? savedJob : savedJob?.id;
    if (typeof jobId === 'string' && /^[\da-f-]+$/.test(jobId)) {
      updateBusy(true);
      try { await followJob(jobId, false, Array.isArray(savedJob?.targets) ? savedJob.targets : []); }
      catch (error) { setError(error.message); }
      finally { save('job', null); updateBusy(false); }
    }
  } catch (error) {
    byId('save-status').textContent = error.message;
    setError(error.message);
  }
}

void init();
