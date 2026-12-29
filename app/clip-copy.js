'use strict';

// Copy a style from a finished video, adjust it, and keep it as your own style next to the built-in four.
// The reading happens in clip-style-copy.cjs on this computer. This file is the window and the style cards.
const styleDialog = el('style-dialog');
const styleField = (name) => el('style-' + name);
let styleDraft;
let styleDraftId;
let stylePicture;

function registerStyle(id, style) {
  const known = Object.hasOwn(clipStyles.styles, id);
  clipStyles.styles[id] = style;
  houseFinishKey = undefined;
  for (const select of [el('house-style'), el('caption-style')]) {
    let option = [...select.options].find((item) => item.value === id);
    if (!option) select.append(option = new Option('', id));
    option.textContent = style.label;
    option.hidden = Boolean(style.hidden);
  }
  const old = [...styleCards.children].find((card) => card.dataset.style === id);
  if (style.hidden) old?.remove();
  else if (old) old.replaceWith(styleCard(id, style));
  else styleCards.append(styleCard(id, style));
  return known;
}

function chooseStyle(id) {
  el('house-style').value = id;
  el('house-style').dispatchEvent(new Event('change'));
}

function showOwnStyle() {
  const id = el('house-style').value;
  el('own-style').hidden = !clipStyles.styles[id]?.custom;
  for (const button of ['copy-style', 'empty-copy-style', 'change-style', 'delete-style']) el(button).disabled = busy;
}

stylesReady = request('style/list', {}).then(({styles, links}) => {
  el('style-link-part').hidden = !links;
  for (const {id, style} of styles) registerStyle(id, style);
  showStyleCards();
}).catch(() => message('clip-error', 'Your own styles could not be loaded. Close Studio and open it again.'));

// What the copy will look like, drawn with the same title code as the real clip.
function drawStylePreview() {
  const canvas = styleField('preview');
  const ctx = canvas.getContext('2d');
  const {width, height} = canvas;
  const unit = width / 1080;
  const {caption, title, framing} = styleDraft;
  const scene = ctx.createLinearGradient(0, 0, width, height);
  scene.addColorStop(0, '#5d6b7c');
  scene.addColorStop(1, '#8a7468');
  ctx.fillStyle = framing === 'stage' ? '#000000' : scene;
  ctx.fillRect(0, 0, width, height);
  if (framing === 'stage') {
    ctx.fillStyle = scene;
    ctx.fillRect(0, (height - width) / 2, width, width);
  }
  const text = title.look === 'box' || title.key.every((color) => color === '#ffffff') ? 'Your title\ngoes here' : 'Your *title*\ngoes *here*';
  const layer = titleLayer(text, title, 0, 1, 'copy');
  // drawTitle follows the shape of the open video, so give it the shape of this picture.
  const drawn = drawTitle(layer, document.createElement('canvas'), 9 / 16);
  ctx.drawImage(drawn, 0, layer.y * height, width, layer.height * height);
  const words = ['*this*', 'is', 'how', 'words', 'look', 'now'].slice(0, caption.words).join(' ');
  const shown = caption.upper ? words.toUpperCase() : words;
  ctx.font = caption.size * unit + 'px "' + caption.font + '"';
  const full = ctx.measureText(clipStyles.plain(shown)).width;
  const fit = Math.min(1, width * .94 / full);
  ctx.font = caption.size * unit * fit + 'px "' + caption.font + '"';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = caption.outline * 2 * unit;
  ctx.strokeStyle = '#000000';
  let x = (width - full * fit) / 2;
  for (const piece of clipStyles.parts(shown)) {
    if (caption.outline) ctx.strokeText(piece.text, x, caption.y * height);
    ctx.fillStyle = piece.key ? caption.key[0] : caption.color;
    ctx.fillText(piece.text, x, caption.y * height);
    x += ctx.measureText(piece.text).width;
  }
}

function showStyleKeys() {
  styleField('keys').replaceChildren(...styleDraft.caption.key.map((color, index) => {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = color;
    input.setAttribute('aria-label', 'Highlight color ' + (index + 1));
    input.addEventListener('input', () => { styleDraft.caption.key[index] = input.value; drawStylePreview(); });
    return input;
  }));
  styleField('add-key').hidden = styleDraft.caption.key.length > 3;
  styleField('less-key').hidden = styleDraft.caption.key.length < 2;
}

function showStyleForm() {
  const {caption, title} = styleDraft;
  styleField('name').value = styleDraft.label;
  styleField('font').value = caption.font;
  styleField('size').value = caption.size;
  styleField('height').value = Math.round(caption.y * 100);
  styleField('outline').value = caption.outline;
  styleField('color').value = caption.color;
  styleField('words').value = caption.words;
  styleField('upper').checked = caption.upper;
  styleField('pop').checked = caption.pop;
  styleField('title-look').value = title.look;
  styleField('title-size').value = title.size;
  styleField('title-height').value = Math.round(title.y * 100);
  styleField('title-time').value = title.seconds ? 'start' : 'all';
  styleField('framing').value = styleDraft.framing;
  styleField('zooms').checked = styleDraft.punch > 1 || styleDraft.push > 0;
  styleField('flash').checked = Boolean(styleDraft.flash);
  styleField('flash-color').value = styleDraft.flash || '#ffffff';
  styleField('strong').checked = styleDraft.strong === true;
  styleField('sounds').value = styleDraft.sounds;
  showStyleKeys();
  drawStylePreview();
}

function readStyleForm() {
  const number = (name) => styleField(name).valueAsNumber;
  const {caption, title} = styleDraft;
  const words = number('words');
  if (words !== caption.words) caption.letters = words === 1 ? 14 : Math.min(30, 5 + words * 4);
  Object.assign(caption, {font: styleField('font').value, size: number('size'), y: number('height') / 100, outline: number('outline'),
    color: styleField('color').value, words, upper: styleField('upper').checked, pop: styleField('pop').checked});
  const look = styleField('title-look').value;
  Object.assign(title, {look, size: number('title-size'), y: number('title-height') / 100, outline: look === 'box' ? undefined : 'all',
    seconds: styleField('title-time').value === 'start' ? title.seconds || 3 : undefined});
  if (!styleField('zooms').checked) styleDraft.punch = styleDraft.push = undefined;
  else if (!(styleDraft.punch > 1) && !(styleDraft.push > 0)) styleDraft.punch = 1.12;
  Object.assign(styleDraft, {label: styleField('name').value.trim() || 'My style', framing: styleField('framing').value,
    flash: styleField('flash').checked ? styleField('flash-color').value : undefined,
    strong: styleField('strong').checked, sounds: styleField('sounds').value});
}

function showStylePicture(base64) {
  if (stylePicture) URL.revokeObjectURL(stylePicture);
  stylePicture = undefined;
  if (base64) {
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    stylePicture = URL.createObjectURL(new Blob([bytes], {type: 'image/jpeg'}));
    styleField('source').src = stylePicture;
  } else styleField('source').removeAttribute('src');
  styleField('source-box').hidden = !base64;
}

function openStyle(id, style, found, picture) {
  styleDraftId = id;
  styleDraft = structuredClone(style);
  el('style-title').textContent = id ? 'Change your style' : 'Check the copied style';
  el('style-save').textContent = id ? 'Save changes' : 'Save style';
  const missing = found && [!found.captions && 'captions', !found.title && 'a title'].filter(Boolean);
  styleField('found').textContent = !found ? 'Changes show in the picture right away.' :
    (missing.length ? 'Studio could not find ' + missing.join(' or ') + ' in this video, so that part is a guess. Set it yourself below. ' :
      'Studio found the captions and the title. Compare the two pictures and fix what looks off. ') +
    (found.shot ? 'The video has a new shot about every ' + found.shot + ' seconds, so cut yours at a similar pace. ' : '') +
    'Sounds are not copied. Pick a set below if you want them.';
  showStylePicture(picture);
  showStyleForm();
  message('style-error');
  styleDialog.showModal();
}

function copyStyleFrom(file) {
  if (!file || busy) return;
  void task('Reading the style of ' + file.name + '…', async () => {
    if (!file.size || file.size > 2 * 1024 ** 3) throw new Error('Choose a video up to 2 GB.');
    const {style, found, picture} = await request('style/copy', file, {
      'Content-Type': file.type || 'application/octet-stream', 'X-Clip-Name': encodeURIComponent(file.name)});
    message('notice');
    openStyle(undefined, {...style, label: file.name.replace(/\.[^.]+$/u, '').slice(0, 40)}, found, picture);
  });
}

const styleSource = el('style-source-dialog');
for (const id of ['copy-style', 'empty-copy-style']) el(id).addEventListener('click', () => {
  // Without links there is only one way, so skip the question.
  if (el('style-link-part').hidden) return el('style-file').click();
  message('style-link-error');
  styleSource.showModal();
});
el('style-from-file').addEventListener('click', () => { styleSource.close(); el('style-file').click(); });
el('style-source-cancel').addEventListener('click', () => styleSource.close());
el('style-source-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const link = el('style-link').value.trim();
  if (!/^https:\/\/\S+$/iu.test(link)) return message('style-link-error', 'Paste the full link. It starts with https://');
  styleSource.close();
  if (busy) return;
  void task('Opening the link and reading its style. This can take a minute…', async () => {
    const {style, found, picture} = await request('style/link', {link});
    el('style-link').value = '';
    message('notice');
    openStyle(undefined, {...style, label: 'Style from ' + new URL(link).hostname.replace(/^(?:www|vm|vt|m)\./u, '')}, found, picture);
  });
});
el('style-file').addEventListener('change', (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  copyStyleFrom(file);
});
el('style-form').addEventListener('input', (event) => {
  if (event.target.closest('#style-keys')) return;
  readStyleForm();
  drawStylePreview();
});
styleField('add-key').addEventListener('click', () => {
  styleDraft.caption.key.push('#ffe600');
  showStyleKeys();
});
styleField('less-key').addEventListener('click', () => {
  styleDraft.caption.key.pop();
  showStyleKeys();
  drawStylePreview();
});
el('style-cancel').addEventListener('click', () => styleDialog.close());
styleDialog.addEventListener('close', () => showStylePicture());
el('style-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  readStyleForm();
  el('style-save').disabled = true;
  message('style-error');
  try {
    const {id, style} = await request('style/save', {id: styleDraftId, style: styleDraft});
    const known = registerStyle(id, style);
    chooseStyle(id);
    styleDialog.close();
    refreshPreview();
    message('notice', !source ? 'Style saved. Import a video to use it.' : known && house.style === id ?
      'Style saved. Click Update my clip to use the changes.' : 'Style saved and picked. Write a title, then click ' + el('house-apply').textContent + '.');
  } catch (error) {
    message('style-error', error.message);
  } finally {
    el('style-save').disabled = false;
  }
});
el('change-style').addEventListener('click', () => {
  const id = el('house-style').value;
  openStyle(id, clipStyles.styles[id]);
});
el('delete-style').addEventListener('click', () => {
  const id = el('house-style').value;
  if (!confirm('Remove your style ' + clipStyles.styles[id].label + '? Clips that already use it keep their look.')) return;
  void task('Removing the style…', async () => {
    registerStyle(...Object.values(await request('style/delete', {id})));
    chooseStyle('football');
    message('notice', 'Style removed.');
  });
});
showOwnStyle();
