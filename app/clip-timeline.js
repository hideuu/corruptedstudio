'use strict';

// The timeline at the bottom of the clipping page. It shows the edit that clips.js holds and changes it by dragging.
// Times here count from the start of the clip.
const dockScroll = el('dock-scroll');
const dockLanes = el('dock-lanes');
const soundLengths = {pop: .2, whoosh: .48, ding: .46, impact: .35, boom: 1.58, swoosh: .52, bell: 1.28, vineboom: 1.8, cash: 1.01, buy: 1.16, riser: 1.85};
const dockLabel = 84;
const snapDistance = 7;
let dockSelection;
let dockScale = 40;
let dockItems = [];
let dockDrag;
let dockQueued = false;
let dockTyping;
let lastOverlay;
let inspectorFor;

const clipLength = () => round(Math.max(0, end - start));
const trackSnapshot = () => ({...timelineSnapshot(), withTracks: true});

function queueDock() {
  if (dockQueued) return;
  dockQueued = true;
  requestAnimationFrame(() => {
    dockQueued = false;
    if (!dockDrag) drawDock();
  });
}

function commitDock(edit, before = trackSnapshot()) {
  message('clip-error');
  commitComposition(edit, before);
  showTracks();
  refreshPreview();
}

// Zooms and flashes follow the captions until you change one. From then on they stay where you put them.
function ownLooks() {
  const finish = currentFinish();
  house = {...house, zooms: house.zooms || structuredClone(finish?.zooms || []), flashes: house.flashes || structuredClone(finish?.flashes || [])};
}

function dockModel() {
  const length = clipLength();
  const finish = currentFinish();
  const seconds = (item) => ({...item, to: Math.min(length, item.to)});
  const segments = timeline.length ? timeline.map((segment, index) => ({kind: 'segment', index, ref: segment, from: timelineOffset(index),
    to: timelineOffset(index + 1), text: segment.media.name || 'Video', trim: true})) :
    [{kind: 'segment', index: 0, ref: originalSource, from: 0, to: length, text: originalSource?.name || 'Video', trim: true}];
  const layers = overlays.map((layer, index) => ({kind: 'layer', index, ref: layer, from: layer.start, to: layer.end, trim: true,
    text: layer.kind === 'graphic' && !layer.text ? clipGraphics.kinds[layer.graphic].label : layer.kind === 'image' ? layer.media.name : layer.kind === 'sticker' ? stickers[layer.sticker] : clipStyles.plain(layer.text).replace(/\s+/gu, ' ') || 'Text'}));
  const cues = intersectingCaptions().map((cue, index) => ({kind: 'caption', index, ref: cue, from: round(Math.max(0, cue.start - start)),
    to: round(cue.end - start), text: clipStyles.plain(cue.text) || 'Empty', key: cue.text.includes('*'), trim: true}));
  const zooms = (house.zooms || finish?.zooms || []).map((zoom, index) => ({kind: 'zoom', index, ref: zoom, from: zoom.start, to: zoom.end, trim: true,
    text: zoomText(zoom)}));
  const flashes = (house.flashes || finish?.flashes || []).map((flash, index) => ({kind: 'flash', index, ref: flash, from: flash.time, to: flash.time + .43,
    text: 'Flash', color: flash.color}));
  const sounds = selectedEffects().map((effect, index) => ({kind: 'sound', index, ref: effect, from: round(effect.time - start),
    to: round(effect.time - start + soundLengths[effect.type]), text: effects[effect.type]}));
  const music = audioTracks.map((track, index) => ({kind: 'music', index, ref: track, from: track.start, to: track.end, text: track.media.name, trim: true}));
  return [
    {name: 'Notes', kind: 'note', items: notes.map((note, index) => ({kind: 'note', index, ref: note, from: note.start, to: note.end, trim: true, text: note.text.trim() || 'New note'}))},
    {name: 'Video', kind: 'segment', items: segments},
    {name: 'Title, text', kind: 'layer', items: layers},
    {name: 'Captions', kind: 'caption', items: cues, single: true},
    {name: 'Zooms', kind: 'zoom', items: zooms, single: true},
    {name: 'Flashes', kind: 'flash', items: flashes, single: true},
    {name: 'Sounds', kind: 'sound', items: sounds},
    {name: 'Music', kind: 'music', items: music},
  ].filter((lane) => lane.items.length || ['segment', 'caption'].includes(lane.kind))
    .map((lane) => ({...lane, items: lane.items.map(seconds).filter((item) => item.from < length && item.to > item.from)}));
}

function zoomText({from, to}) {
  const percent = (value) => Math.round(value * 100) + '%';
  return from === to ? percent(from) : percent(from) + ' to ' + percent(to);
}

// Things that overlap in time go on separate rows.
function packRows(items, single) {
  const ends = [];
  for (const item of [...items].sort((a, b) => a.from - b.from)) {
    let row = single ? 0 : ends.findIndex((time) => time <= item.from + .001);
    if (row < 0) row = ends.length;
    ends[row] = item.to;
    item.row = row;
  }
  return Math.max(1, ends.length);
}

const isSelected = (item) => Boolean(dockSelection && dockSelection.kind === item.kind && dockSelection.ref === item.ref);
const selectedItem = () => dockItems.find(isSelected);

function fitScale() {
  return Math.max(4, (dockScroll.clientWidth - dockLabel - 24) / Math.max(.1, clipLength()));
}

function setScale() {
  const fit = fitScale();
  dockScale = fit * (Math.max(fit, 240) / fit) ** (el('dock-scale').valueAsNumber / 100);
}

function drawDock() {
  const dock = el('dock');
  dock.hidden = !source;
  document.body.classList.toggle('editing', Boolean(source));
  if (source) {
    recentShown = false;
    el('recent').hidden = true;
  }
  el('moments-cut').hidden = !timeline.length;
  if (!source) {
    dockSelection = undefined;
    dockItems = [];
    openExport(false);
    if (!recentShown) void showRecent();
    return;
  }
  if (selectedOverlay !== lastOverlay) {
    // A layer picked in the preview or the Text tab is the selected block here too.
    lastOverlay = selectedOverlay;
    const layer = overlays.find((item) => item.key === selectedOverlay);
    if (layer) dockSelection = {kind: 'layer', ref: layer};
  }
  const lanes = dockModel();
  dockItems = lanes.flatMap((lane) => lane.items);
  if (dockSelection && !selectedItem()) {
    // Edits copy captions and layers, so find the same thing again by its key, or let go of it.
    const same = dockItems.find((item) => item.kind === dockSelection.kind && item.ref.key && item.ref.key === dockSelection.ref.key);
    dockSelection = same && {kind: same.kind, ref: same.ref};
  }
  setScale();
  const focused = dockLanes.contains(document.activeElement);
  el('dock-canvas').style.width = dockLabel + clipLength() * dockScale + 24 + 'px';
  dockLanes.replaceChildren(...lanes.map((lane) => {
    const rows = packRows(lane.items, lane.single);
    const track = document.createElement('div');
    track.className = 'dock-lane dock-lane-' + lane.kind;
    track.style.setProperty('--rows', rows);
    const name = document.createElement('span');
    name.className = 'dock-name';
    name.textContent = lane.name;
    const area = document.createElement('div');
    area.className = 'dock-area';
    area.append(...lane.items.map(dockBlock));
    track.append(name, area);
    return track;
  }));
  drawRuler();
  drawDockInspector();
  showDockPlayhead();
  if (focused && !dockTyping) dockLanes.querySelector('.selected')?.focus({preventScroll: true});
  const selected = selectedItem();
  el('dock-split').disabled = busy;
  el('dock-delete').disabled = busy || !selected || (selected.kind === 'segment' && timeline.length < 2);
  for (const id of ['dock-text', 'dock-graphic', 'dock-caption', 'dock-zoom', 'dock-flash', 'dock-sound', 'dock-music']) el(id).disabled = busy;
  el('dock-text').disabled ||= overlays.length >= 16;
  for (const button of el('graphic-list').children) button.disabled = busy || overlays.length >= 16;
  el('dock-music').disabled ||= audioTracks.length >= 8;
  el('dock-play').disabled = el('play-clip').disabled;
  showStyleCards();
  if (typeof showNotes === 'function') showNotes();
}

function dockBlock(item) {
  const block = document.createElement('div');
  block.className = 'dock-block dock-' + item.kind + (isSelected(item) ? ' selected' : '') + (item.key ? ' keyed' : '');
  block.tabIndex = 0;
  block.setAttribute('role', 'button');
  block.setAttribute('aria-pressed', String(isSelected(item)));
  block.setAttribute('aria-label', item.text + ', ' + clock(item.from) + ' to ' + clock(item.to));
  block.title = item.text;
  if (item.color) block.style.setProperty('--flash', item.color);
  placeBlock(block, item);
  if (item.kind === 'segment') block.append(filmstrip(item));
  const text = document.createElement('span');
  text.className = 'dock-text';
  text.textContent = item.text;
  block.append(text);
  if (item.trim) for (const edge of ['from', 'to']) {
    const handle = document.createElement('i');
    handle.className = 'dock-edge dock-edge-' + edge;
    handle.dataset.edge = edge;
    block.append(handle);
  }
  item.block = block;
  block.addEventListener('pointerdown', (event) => startDockDrag(event, item));
  block.addEventListener('keydown', (event) => {
    if (event.target !== block) return;
    if (event.key === 'Enter') { event.preventDefault(); selectDock(item); }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      nudge(item, (event.key === 'ArrowLeft' ? -1 : 1) * (event.shiftKey ? 1 : .1));
    }
  });
  return block;
}

function placeBlock(block, {from, to, row}) {
  block.style.left = from * dockScale + 'px';
  block.style.width = Math.max(3, (to - from) * dockScale - 1) + 'px';
  block.style.setProperty('--row', row || 0);
}

function drawRuler() {
  const step = [.1, .2, .5, 1, 2, 5, 10, 15, 30, 60].find((size) => size * dockScale >= 56) || 60;
  const marks = [];
  for (let index = 0; index * step <= clipLength() + .001; index++) {
    const mark = document.createElement('span');
    mark.style.left = dockLabel + index * step * dockScale + 'px';
    mark.textContent = step < 1 ? round(index * step).toFixed(1) + 's' : clock(index * step).slice(0, 5);
    marks.push(mark);
  }
  el('dock-ruler').replaceChildren(...marks);
}

function showDockPlayhead() {
  const time = clamp(playhead - start, 0, clipLength());
  const x = dockLabel + time * dockScale;
  el('dock-head').style.transform = 'translateX(' + x + 'px)';
  el('dock-clock').value = clock(time) + ' / ' + clock(clipLength());
  el('dock-play').classList.toggle('playing', !video.paused);
  el('dock-play').setAttribute('aria-label', video.paused ? 'Play' : 'Pause');
  if (video.paused || dockDrag) return;
  // Keep the playhead in view while playing.
  const left = dockScroll.scrollLeft;
  if (x > left + dockScroll.clientWidth - 30 || x < left + dockLabel) dockScroll.scrollLeft = x - dockLabel - 30;
}

// Small pictures on the video clips. They are taken from the video once and kept.
const thumbnails = new Map();
const thumbVideo = document.createElement('video');
thumbVideo.muted = true;
thumbVideo.preload = 'auto';
let thumbQueue = [];
let thumbWorking = false;

function filmstrip({ref, from, to}) {
  const segment = timeline.length ? ref : {media: originalSource, start, end, speed: 1};
  const media = segment.replacement || segment.media;
  const strip = document.createElement('div');
  strip.className = 'dock-film';
  if (media.kind === 'image' || !media.width) return strip;
  const wide = clamp(48 * media.width / media.height, 20, 90);
  const count = Math.min(240, Math.ceil((to - from) * dockScale / wide));
  const first = segment.replacement ? segment.replacementStart || 0 : segment.start;
  for (let index = 0; index < count; index++) {
    const time = Math.round((first + Math.min(to - from - .05, index * wide / dockScale) * (segment.speed || 1)) * 2) / 2;
    const slot = document.createElement('span');
    slot.style.width = wide + 'px';
    showThumbnail(media, time, slot);
    strip.append(slot);
  }
  return strip;
}

function showThumbnail(media, time, slot) {
  const key = media.id + ' ' + time;
  const image = thumbnails.get(key);
  if (image) {
    slot.style.backgroundImage = 'url(' + image + ')';
    return;
  }
  let job = thumbQueue.find((item) => item.key === key);
  if (!job) thumbQueue.push(job = {key, time, media, slots: []});
  job.slots.push(slot);
  void takeThumbnails();
}

function once(target, good, bad) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No picture')), 5000);
    target.addEventListener(good, () => { clearTimeout(timer); resolve(); }, {once: true});
    target.addEventListener(bad, () => { clearTimeout(timer); reject(new Error('No picture')); }, {once: true});
  });
}

async function takeThumbnails() {
  if (thumbWorking) return;
  thumbWorking = true;
  const broken = new Set();
  while (thumbQueue.length) {
    const job = thumbQueue[0];
    try {
      if (broken.has(job.media.id)) throw new Error('No picture');
      const address = new URL(job.media.source, location.href).href;
      if (thumbVideo.src !== address) {
        thumbVideo.src = address;
        await once(thumbVideo, 'loadeddata', 'error');
      }
      const time = clamp(job.time, 0, Math.max(0, thumbVideo.duration - .05));
      if (Math.abs(thumbVideo.currentTime - time) > .01) {
        const seeked = once(thumbVideo, 'seeked', 'error');
        thumbVideo.currentTime = time;
        await seeked;
      }
      const canvas = document.createElement('canvas');
      canvas.height = 60;
      canvas.width = Math.round(60 * thumbVideo.videoWidth / thumbVideo.videoHeight);
      canvas.getContext('2d').drawImage(thumbVideo, 0, 0, canvas.width, canvas.height);
      const image = URL.createObjectURL(await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .6)));
      thumbnails.set(job.key, image);
      for (const slot of job.slots) slot.style.backgroundImage = 'url(' + image + ')';
    } catch { broken.add(job.media.id); }
    thumbQueue = thumbQueue.filter((item) => item !== job);
  }
  thumbWorking = false;
}

function selectDock(item, jump = true) {
  dockSelection = {kind: item.kind, ref: item.ref};
  if (item.kind === 'segment' && timeline.length) selectedSegment = item.index;
  selectedOverlay = item.kind === 'layer' ? item.ref.key : undefined;
  const time = playhead - start;
  if (jump && item.kind !== 'segment' && (time < item.from || time >= item.to)) seek(start + item.from + .001);
  if (item.kind === 'segment') { showTimeline(); updateAssistant(); }
  showComposition();
  queueDock();
}

// Moves or trims a caption or zoom. A neighbor that is in the way gets shorter, but never disappears.
function rollEdges(list, item, mode, change, offset, least) {
  const at = list.indexOf(item);
  const origin = structuredClone(list);
  const [before, self, after] = [origin[at - 1], origin[at], origin[at + 1]];
  const lowest = before ? Math.min(self.start, before.start + least) : offset;
  const highest = after ? Math.max(self.end, after.end - least) : offset + clipLength();
  return (delta) => {
    let from = self.start;
    let to = self.end;
    if (mode === 'move') {
      const by = clamp(delta, Math.min(0, lowest - from), Math.max(0, highest - to));
      from += by;
      to += by;
    } else if (mode === 'from') from = clamp(from + delta, Math.min(from, lowest), to - Math.min(least, to - from));
    else to = clamp(to + delta, from + Math.min(least, to - from), Math.max(to, highest));
    change(item, round(from), round(to));
    // Edges that touch stay together when you trim. Moving only pushes.
    if (before) change(list[at - 1], before.start, mode === 'from' && Math.abs(before.end - self.start) < .002 ? round(from) : round(Math.min(before.end, Math.max(before.start, from))));
    if (after) change(list[at + 1], mode === 'to' && Math.abs(after.start - self.end) < .002 ? round(to) : round(Math.max(after.start, Math.min(after.end, to))), after.end);
  };
}

// Returns a function that applies a drag of so many seconds, always measured from where the drag began.
function dragEdit(item, mode) {
  const {kind, ref, index} = item;
  const length = clipLength();
  const setTimes = (target, from, to) => { target.start = from; target.end = to; };
  if (kind === 'caption') return rollEdges(intersectingCaptions(), ref, mode, setTimes, start, .08);
  if (kind === 'zoom') {
    ownLooks();
    dockSelection = {kind, ref: house.zooms[index]};
    return rollEdges(house.zooms, house.zooms[index], mode, setTimes, 0, .1);
  }
  if (kind === 'flash') {
    ownLooks();
    const flash = house.flashes[index];
    const {time} = flash;
    dockSelection = {kind, ref: flash};
    return (delta) => { flash.time = round(clamp(time + delta, 0, length - .1)); };
  }
  if (kind === 'sound') {
    const {time} = ref;
    return (delta) => { ref.time = round(clamp(time + delta, start, end - .06)); };
  }
  if (kind === 'layer' || kind === 'note') {
    const from = ref.start;
    const to = Math.min(length, ref.end);
    return (delta) => {
      if (mode === 'from') ref.start = round(clamp(from + delta, 0, to - minLength));
      else if (mode === 'to') ref.end = round(clamp(to + delta, from + minLength, length));
      else {
        const by = clamp(delta, -from, length - to);
        setTimes(ref, round(from + by), round(to + by));
      }
    };
  }
  if (kind === 'music') {
    const {start: from, end: fullEnd, sourceStart} = ref;
    const to = Math.min(length, fullEnd);
    const last = ref.replaceSource ? length : Math.min(length, from + ref.media.duration - sourceStart);
    return (delta) => {
      if (mode === 'from') {
        ref.start = round(clamp(from + delta, Math.max(0, from - sourceStart), to - minLength));
        ref.sourceStart = round(Math.max(0, sourceStart + ref.start - from));
      } else if (mode === 'to') ref.end = round(clamp(to + delta, from + minLength, Math.max(to, last)));
      else {
        ref.start = round(clamp(from + delta, 0, length - minLength));
        ref.end = round(Math.min(length, ref.start + fullEnd - from));
      }
    };
  }
  return undefined;
}

function nudge(item, delta) {
  if (busy) return;
  if (item.kind === 'segment') {
    if (!timeline.length) return;
    const to = clamp(item.index + Math.sign(delta), 0, timeline.length - 1);
    moveSegment(item.index, to);
    dockSelection = {kind: 'segment', ref: timeline[to]};
    queueDock();
    return;
  }
  const before = trackSnapshot();
  dockSelection = {kind: item.kind, ref: item.ref};
  dragEdit(item, 'move')(delta);
  commitDock(() => {}, before);
}

function snapTimes(item) {
  const others = dockItems.filter((other) => other !== item && other.kind !== 'sound').flatMap((other) => [other.from, other.to]);
  const sounds = dockItems.filter((other) => other !== item && other.kind === 'sound').map((other) => other.from);
  return [0, clipLength(), round(playhead - start), ...others, ...sounds];
}

function snapDelta(times, edges, delta, free) {
  let best;
  if (!free) for (const edge of edges) for (const time of times) {
    const distance = time - (edge + delta);
    if (Math.abs(distance) * dockScale <= snapDistance && (!best || Math.abs(distance) < Math.abs(best.distance))) best = {distance, time};
  }
  el('dock-guide').hidden = !best;
  if (!best) return delta;
  el('dock-guide').style.transform = 'translateX(' + (dockLabel + best.time * dockScale) + 'px)';
  return delta + best.distance;
}

function startDockDrag(event, item) {
  if (busy || event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const {block} = item;
  block.focus({preventScroll: true});
  const mode = event.target.dataset.edge || 'move';
  const origin = {x: event.clientX, scroll: dockScroll.scrollLeft};
  const before = trackSnapshot();
  const selectedBefore = dockSelection;
  const times = snapTimes(item);
  const edges = mode === 'move' ? (['sound', 'flash'].includes(item.kind) ? [item.from] : [item.from, item.to]) : [item[mode]];
  let apply;
  let moved = false;
  let result;
  let lastX = event.clientX;
  let scroller;
  block.setPointerCapture(event.pointerId);

  function update(free) {
    const raw = (lastX - origin.x + dockScroll.scrollLeft - origin.scroll) / dockScale;
    if (item.kind === 'segment') result = dragSegment(item, mode, mode === 'move' ? raw : snapDelta(times, edges, raw, free));
    else {
      apply(snapDelta(times, edges, raw, free));
      redrawLane(item.kind);
      refreshPreview();
    }
  }
  function move(next) {
    lastX = next.clientX;
    if (!moved) {
      if (Math.abs(lastX - origin.x) < 4) return;
      moved = true;
      video.pause();
      dockDrag = item;
      dockSelection = {kind: item.kind, ref: item.ref};
      block.classList.add('dragging');
      apply = dragEdit(item, mode);
      scroller = setInterval(() => {
        const box = dockScroll.getBoundingClientRect();
        const push = lastX > box.right - 24 ? 12 : lastX < box.left + dockLabel + 10 && dockScroll.scrollLeft > 0 ? -12 : 0;
        if (!push) return;
        dockScroll.scrollLeft += push;
        update(true);
      }, 30);
    }
    update(next.altKey);
  }
  function finish(next) {
    clearInterval(scroller);
    block.removeEventListener('pointermove', move);
    block.removeEventListener('pointerup', finish);
    block.removeEventListener('pointercancel', finish);
    window.removeEventListener('keydown', cancel, true);
    dockDrag = undefined;
    el('dock-guide').hidden = true;
    if (!moved) return selectDock(item);
    if (next.type === 'pointercancel') return undo();
    if (item.kind === 'segment') finishSegment(item, mode, result);
    else {
      if (item.kind === 'layer') selectedOverlay = item.ref.key;
      commitDock(() => {}, before);
    }
    queueDock();
  }
  function undo() {
    ({captions, sfx, overlays, audioTracks, house, notes} = before);
    dockSelection = selectedBefore;
    showTracks();
    showComposition();
    seek(playhead);
  }
  function cancel(key) {
    if (key.key !== 'Escape') return;
    key.preventDefault();
    if (moved) finish({type: 'pointercancel'});
  }
  block.addEventListener('pointermove', move);
  block.addEventListener('pointerup', finish);
  block.addEventListener('pointercancel', finish);
  window.addEventListener('keydown', cancel, true);
}

// During a drag the block keeps its element, so the pointer stays attached to it.
function redrawLane(kind) {
  const lane = dockModel().find((entry) => entry.kind === kind);
  const drawn = dockItems.filter((item) => item.kind === kind);
  for (const item of drawn) {
    const now = lane.items.find((entry) => entry.index === item.index);
    if (now) placeBlock(item.block, {...now, row: item.row});
  }
}

function dragSegment(item, mode, delta) {
  const segment = timeline.length ? item.ref : {media: {...originalSource}, start, end, speed: 1};
  const speed = segment.speed || 1;
  const {block} = item;
  if (mode === 'move') {
    if (timeline.length < 2) return undefined;
    const middle = clamp((item.from + item.to) / 2 + delta, 0, clipLength());
    let to = 0;
    for (const other of dockItems.filter((entry) => entry.kind === 'segment' && entry !== item)) if (middle > (other.from + other.to) / 2) to++;
    block.style.left = (item.from + delta) * dockScale + 'px';
    const others = dockItems.filter((entry) => entry.kind === 'segment' && entry !== item);
    const edge = others[to]?.from ?? clipLength();
    el('dock-guide').hidden = false;
    el('dock-guide').style.transform = 'translateX(' + (dockLabel + (to === item.index ? item.from : edge) * dockScale) + 'px)';
    return {to};
  }
  const room = maxLength - clipLength();
  let from = item.from;
  let to = item.to;
  let time;
  if (mode === 'from') {
    time = clamp(segment.start + delta * speed, Math.max(0, segment.start - room * speed), segment.end - minLength * Math.max(1, speed));
    from = item.from + (time - segment.start) / speed;
  } else {
    time = clamp(segment.end + delta * speed, segment.start + minLength * Math.max(1, speed), Math.min(segment.media.duration, segment.end + room * speed));
    to = item.to + (time - segment.end) / speed;
  }
  time = round(time);
  placeBlock(block, {from, to});
  block.querySelector('.dock-text').textContent = (to - from).toFixed(1) + ' s';
  // Show the frame you are trimming to, when the preview has that video open.
  const open = timeline.length ? live && timeline[liveIndex]?.media.id === segment.media.id : true;
  if (open && !video.seeking && video.readyState >= 1) video.currentTime = Math.max(0, mode === 'to' ? time - .04 : time);
  return {time};
}

function finishSegment(item, mode, result) {
  if (!result) return seek(playhead);
  if (mode === 'move') {
    moveSegment(item.index, result.to);
    dockSelection = {kind: 'segment', ref: timeline[result.to]};
    return;
  }
  const edge = mode === 'from' ? 'start' : 'end';
  if (timeline.length) {
    trimSegment(item.index, edge, result.time);
    dockSelection = {kind: 'segment', ref: timeline[item.index]};
    return;
  }
  const length = clipLength();
  const from = edge === 'start' ? result.time : start;
  const to = edge === 'end' ? result.time : end;
  const before = {...trackSnapshot(), withRange: true};
  commitComposition(() => {
    const titles = overlays;
    const shift = round(from - start);
    if (shift) moveLooks((time) => round(Math.max(0, time - shift)), undefined, (time) => time >= shift);
    [start, end] = [from, to];
    pinTitles(titles, length, clipLength());
  }, before);
  updateRange(from, to);
  if (edge === 'end') seek(Math.max(start, end - .05));
}

function drawDockInspector() {
  const box = el('dock-inspector');
  // Leave the fields alone while someone is typing in them.
  const item = selectedItem();
  const typing = box.contains(document.activeElement) && document.activeElement.matches('input[type=text], textarea');
  if (typing && (dockTyping || inspectorFor === item?.ref)) return;
  inspectorFor = item?.ref;
  document.querySelector('.settings').dataset.kind = item?.kind || '';
  el('dock-title').textContent = {segment: 'Video clip', layer: item?.ref.kind === 'title' ? 'Title' : item?.ref.kind === 'graphic' ? clipGraphics.kinds[item.ref.graphic].label : 'Layer', caption: 'Caption', zoom: 'Zoom',
    flash: 'Flash', sound: 'Sound', music: 'Music', note: 'Note'}[item?.kind] || 'Nothing selected';
  const hint = (text) => {
    const line = document.createElement('p');
    line.className = 'dock-hint';
    line.textContent = text;
    return line;
  };
  if (!item) return box.replaceChildren(hint('Click the words on the video, or any block on the timeline, to change it here.'));
  const {ref, kind, index} = item;
  const length = clipLength();
  const field = (label, options, apply, choices) => dockField(label, options, apply, choices);
  const time = (label, mode, value) => field(label, {type: 'number', min: 0, max: length, step: 'any', value: round(value)},
    (next) => dragEdit(item, mode)(next - value));
  const parts = [];
  if (kind === 'segment') {
    const speed = timeline.length ? ref.speed || 1 : 1;
    parts.push(hint((timeline.length > 1 ? 'Drag to change the order, or drag the edges to trim.' : 'Drag the edges to trim. Split it to cut it into parts you can move or delete.') +
      ' ' + (item.to - item.from).toFixed(1) + ' s' + (speed === 1 ? '' : ' at ' + speed + '×')));
  } else if (kind === 'caption') {
    parts.push(field('Words', {type: 'text', value: ref.text, maxLength: 360, wide: true, live: true}, (value) => { ref.text = value; }),
      time('Start', 'from', item.from), time('End', 'to', item.to));
  } else if (kind === 'layer') {
    if (ref.kind === 'graphic') parts.push(hint(clipGraphics.kinds[ref.graphic].help + '. The movement shows when you press play.'));
    if (['title', 'text'].includes(ref.kind) || (ref.kind === 'graphic' && clipGraphics.kinds[ref.graphic].text)) parts.push(field(ref.kind === 'title' ? 'Title' : 'Text',
      {tag: 'textarea', rows: ref.graphic === 'list' ? 4 : 2, value: ref.text, maxLength: ref.kind === 'title' ? 160 : 300, wide: true, live: true}, (value) => { ref.text = value; }));
  } else if (kind === 'note') {
    parts.push(field('What should change here?', {tag: 'textarea', rows: 3, value: ref.text, maxLength: 500, wide: true, live: true}, (value) => { ref.text = value; }),
      time('Start', 'from', item.from), time('End', 'to', item.to),
      hint(!ref.text.trim() ? 'For example: zoom in slowly and add a whoosh. Or: rewrite this caption so it is funnier.' :
        clipNoteRules.simple(ref.text) ? 'Studio can do this one by itself.' : 'This one needs an AI. Copy the request in the Notes tab.'));
    if (clipNoteRules.simple(ref.text)) parts.push(makeButton('Do it now', () => doSimpleNotes([ref])));
  } else if (kind === 'zoom') {
    const amount = (label, property) => field(label, {type: 'number', min: 100, max: 200, step: 1, value: Math.round(ref[property] * 100)}, (value) => {
      ownLooks();
      const zoom = house.zooms[index];
      // A zoom that holds still keeps holding still.
      if (zoom.from === zoom.to && property === 'from') zoom.to = value / 100;
      zoom[property] = value / 100;
      dockSelection = {kind, ref: zoom};
    });
    parts.push(amount('Zoom at start (%)', 'from'), amount('Zoom at end (%)', 'to'), time('Start', 'from', item.from), time('End', 'to', item.to));
  } else if (kind === 'flash') {
    parts.push(field('Color', {type: 'color', value: ref.color}, (value) => {
      ownLooks();
      house.flashes[index].color = value;
      dockSelection = {kind, ref: house.flashes[index]};
    }), time('Time', 'move', item.from));
  } else if (kind === 'sound') {
    parts.push(field('Sound', {tag: 'select', value: ref.type}, (value) => { ref.type = value; playEffect(ref); }, effects),
      field('Volume', {type: 'range', min: 0, max: 1, step: .05, value: ref.volume}, (value) => { ref.volume = value; playEffect(ref); }),
      time('Time', 'move', item.from), makeButton('Listen', () => playEffect(ref)));
  } else if (kind === 'music') {
    parts.push(field('Volume', {type: 'range', min: 0, max: 1, step: .01, value: ref.volume}, (value) => { ref.volume = value; }),
      time('Start', 'from', item.from), time('End', 'to', item.to), makeButton('Fades', () => openTool('audio')));
  }
  box.replaceChildren(...parts);
}

function dockField(labelText, {tag = 'input', wide, live: instant, ...options}, apply, choices) {
  const label = document.createElement('label');
  if (wide) label.className = 'dock-wide';
  label.textContent = labelText;
  const input = document.createElement(tag);
  const {value, ...rest} = options;
  Object.assign(input, rest);
  if (choices) input.replaceChildren(...Object.entries(choices).map(([id, name]) => new Option(name, id)));
  input.value = value;
  input.disabled = busy;
  let before;
  if (instant) {
    input.addEventListener('input', () => {
      before ??= trackSnapshot();
      dockTyping = true;
      apply(input.value);
      showComposition();
      refreshPreview();
    });
    input.addEventListener('blur', () => { dockTyping = false; });
  }
  input.addEventListener('change', () => {
    const next = ['number', 'range'].includes(input.type) ? input.valueAsNumber : input.value;
    if (typeof next === 'number' && !Number.isFinite(next)) { input.value = value; return; }
    if (typeof next === 'number' && !input.checkValidity()) { input.reportValidity(); return; }
    const snapshot = before || trackSnapshot();
    before = undefined;
    dockTyping = false;
    if (!instant) apply(next);
    commitDock(() => {}, snapshot);
  });
  label.append(input);
  return label;
}

function deleteSelected() {
  const item = selectedItem();
  if (!item || busy) return;
  if (item.kind === 'segment') {
    if (timeline.length < 2) return message('clip-error', 'This is the only video clip. Split it first, then delete the part you do not want.');
    selectedSegment = item.index;
    dockSelection = undefined;
    el('timeline-delete').click();
    return;
  }
  commitDock(() => {
    if (item.kind === 'caption') captions = captions.filter((cue) => cue !== item.ref);
    if (item.kind === 'sound') sfx = sfx.filter((effect) => effect !== item.ref);
    if (item.kind === 'layer') overlays = overlays.filter((layer) => layer !== item.ref);
    if (item.kind === 'note') notes = notes.filter((note) => note !== item.ref);
    if (item.kind === 'music') audioTracks = audioTracks.filter((track) => track !== item.ref);
    if (['zoom', 'flash'].includes(item.kind)) {
      ownLooks();
      house[item.kind === 'zoom' ? 'zooms' : 'flashes'].splice(item.index, 1);
    }
    dockSelection = undefined;
  });
}

// With a caption or music selected, Split cuts that. Otherwise it cuts the video.
function splitAtPlayhead() {
  if (busy || !source) return;
  const item = selectedItem();
  const at = round(playhead - start);
  const inside = item && at > item.from + .08 && at < item.to - .08;
  if (item?.kind === 'caption' && inside) {
    const words = clipStyles.splitWords([{start: 0, end: 1, text: item.ref.text}]);
    if (words.length < 2) return message('clip-error', 'This caption is one word, so it cannot be split.');
    const share = (at - item.from) / (item.to - item.from);
    const count = clamp(words.filter((word) => (word.start + word.end) / 2 < share).length, 1, words.length - 1);
    const starred = /^\*[^*]+\*$/u.test(item.ref.text.trim());
    const piece = (list) => starred ? '*' + list.join(' ') + '*' : list.join(' ');
    return commitDock(() => {
      const texts = words.map((word) => word.text);
      const right = {...item.ref, start: round(start + at), text: piece(texts.slice(count))};
      item.ref.text = piece(texts.slice(0, count));
      item.ref.end = right.start;
      captions.push(right);
    });
  }
  if (item?.kind === 'music' && inside) {
    if (audioTracks.length >= 8) return message('clip-error', 'Use at most 8 audio tracks.');
    return commitDock(() => {
      const right = {...item.ref, key: crypto.randomUUID(), start: at, sourceStart: round(item.ref.sourceStart + at - item.from), fadeIn: 0};
      item.ref.end = at;
      item.ref.fadeOut = 0;
      audioTracks.splice(item.index + 1, 0, right);
    });
  }
  splitSegment(at);
  if (timeline.length) dockSelection = {kind: 'segment', ref: timeline[selectedSegment]};
  queueDock();
}

function addToDock(kind) {
  if (!source || busy) return;
  const length = clipLength();
  const at = round(clamp(playhead - start, 0, Math.max(0, length - .1)));
  let ref;
  if (kind === 'caption') {
    const cues = intersectingCaptions();
    if (cues.some((cue) => cue.start < start + at + .05 && cue.end > start + at + .05)) {
      return message('clip-error', 'There is already a caption here. Move the playhead to a gap, or click the caption to change it.');
    }
    const next = cues.find((cue) => cue.start >= start + at);
    commitDock(() => {
      ref = {start: round(start + at), end: round(Math.min(end, start + at + 1.5, next?.start ?? end)), text: 'New caption'};
      captions.push(ref);
    });
  } else if (kind === 'sound') {
    if (selectedEffects().length >= 32) return message('clip-error', 'Use at most 32 sound effects per clip.');
    commitDock(() => {
      ref = {time: round(start + at), type: 'boom', volume: .35};
      sfx.push(ref);
    });
    playEffect(ref);
  } else if (kind === 'flash') {
    if ((currentFinish()?.flashes.length || 0) >= 12) return message('clip-error', 'Use at most 12 flashes per clip.');
    commitDock(() => {
      ownLooks();
      ref = {time: at, color: clipStyles.styles[house.style]?.flash || '#ffffff'};
      house.flashes.push(ref);
    });
  } else {
    const zooms = house.zooms || currentFinish()?.zooms || [];
    if (zooms.some((zoom) => zoom.start < at + .1 && zoom.end > at + .05)) {
      return message('clip-error', 'There is already a zoom here. Move the playhead to a gap, or click the zoom to change it.');
    }
    const next = zooms.find((zoom) => zoom.start > at);
    commitDock(() => {
      ownLooks();
      ref = {start: at, end: round(Math.min(length, at + 1.5, next?.start ?? length)), from: 1.2, to: 1.2};
      house.zooms.push(ref);
      house.zooms.sort((a, b) => a.start - b.start);
    });
  }
  dockSelection = {kind, ref};
  queueDock();
  if (kind === 'caption') requestAnimationFrame(() => requestAnimationFrame(() => {
    el('dock-inspector').querySelector('input')?.select();
  }));
}

for (const kind of ['caption', 'sound', 'flash', 'zoom']) el('dock-' + kind).addEventListener('click', () => addToDock(kind));
el('dock-text').addEventListener('click', () => {
  addOverlay('text');
  dockSelection = {kind: 'layer', ref: overlays.at(-1)};
  queueDock();
});
el('dock-music').addEventListener('click', () => el('audio-file').click());
el('dock-play').addEventListener('click', () => el('play-clip').click());
el('dock-split').addEventListener('click', splitAtPlayhead);
el('dock-delete').addEventListener('click', deleteSelected);
el('dock-scale').addEventListener('input', () => {
  const time = playhead - start;
  drawDock();
  dockScroll.scrollLeft = time * dockScale - (dockScroll.clientWidth - dockLabel) / 2;
});
el('dock-toggle').addEventListener('click', () => {
  const open = el('dock-body').hidden;
  el('dock-body').hidden = !open;
  el('dock').classList.toggle('closed', !open);
  el('dock-toggle').setAttribute('aria-expanded', String(open));
  if (open) drawDock();
});

// Drag the top edge of the timeline to make it taller. The height is kept for next time.
function setDockHeight(height) {
  const size = Math.round(clamp(height, 150, window.innerHeight * .6));
  document.documentElement.style.setProperty('--dock-height', size + 'px');
  localStorage.setItem('clip-dock-height', size);
}
if (Number(localStorage.getItem('clip-dock-height'))) setDockHeight(Number(localStorage.getItem('clip-dock-height')));
el('dock-resize').addEventListener('pointerdown', (event) => {
  event.preventDefault();
  const handle = el('dock-resize');
  const bottom = event.clientY + el('dock').offsetHeight;
  const move = (next) => setDockHeight(bottom - next.clientY);
  handle.setPointerCapture(event.pointerId);
  handle.addEventListener('pointermove', move);
  handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), {once: true});
});
el('dock-resize').addEventListener('keydown', (event) => {
  const step = {ArrowUp: 20, ArrowDown: -20}[event.key];
  if (!step) return;
  event.preventDefault();
  setDockHeight(el('dock').offsetHeight + step);
});

// Motion graphics
el('graphic-list').append(...Object.entries(clipGraphics.kinds).map(([id, kind]) => makeButton(kind.label, () => {
  if (!source || busy || overlays.length >= 16) return;
  let layer;
  commitDock(() => { layer = addGraphic(id); });
  selectedOverlay = layer.key;
  dockSelection = {kind: 'layer', ref: layer};
  showComposition();
  seek(start + layer.start + .001);
})));

el('dock-graphic').addEventListener('click', () => { openTool('text'); el('graphic-list').firstElementChild.focus(); });

// Tools on the left
const toolTabs = [...document.querySelectorAll('.tool-tabs button')];
function openTool(name) {
  for (const tab of toolTabs) {
    const open = tab.id === 'tab-' + name;
    tab.setAttribute('aria-selected', String(open));
    tab.tabIndex = open ? 0 : -1;
    el(tab.getAttribute('aria-controls')).hidden = !open;
  }
  document.querySelector('.tool-panels').scrollTop = 0;
}
for (const [index, tab] of toolTabs.entries()) {
  tab.addEventListener('click', () => openTool(tab.id.slice(4)));
  tab.addEventListener('keydown', (event) => {
    const step = {ArrowDown: 1, ArrowUp: -1}[event.key];
    if (!step) return;
    event.preventDefault();
    const next = toolTabs[(index + step + toolTabs.length) % toolTabs.length];
    next.click();
    next.focus();
  });
}

// Style cards. The select they stand for stays in the page for the rest of the code.
const styleCards = document.createElement('div');
styleCards.className = 'house-cards';
styleCards.setAttribute('role', 'group');
styleCards.setAttribute('aria-label', 'Style');
const sampleLooks = {Anton: 'look-anton', 'Luckiest Guy': 'look-guy', 'Montserrat ExtraBold': 'look-montserrat'};
function styleCard(id, style) {
  const card = makeButton('', () => {
    el('house-style').value = id;
    el('house-style').dispatchEvent(new Event('change'));
  });
  card.dataset.style = id;
  const sample = document.createElement('span');
  sample.className = 'house-sample ' + sampleLooks[style.caption.font];
  sample.setAttribute('aria-hidden', 'true');
  sample.textContent = clipStyles.lookText(id, {football: '80 yards', modo: 'Insane', jordan: '$480K a month', arbiter: 'B tier'}[id] || 'Your style');
  sample.style.color = style.caption.key[0];
  const name = document.createElement('span');
  name.textContent = style.label;
  card.append(sample, name);
  return card;
}
for (const [id, style] of Object.entries(clipStyles.styles)) styleCards.append(styleCard(id, style));
el('own-style').before(styleCards);
el('house-style').tabIndex = -1;
function showStyleCards() {
  for (const card of styleCards.children) {
    card.setAttribute('aria-pressed', String(card.dataset.style === el('house-style').value));
    card.disabled = el('house-style').disabled;
  }
  showTitleIdeas();
  if (typeof showOwnStyle === 'function') showOwnStyle();
}

// Starting points for a title. Capital words like NAME are gaps to fill in.
const titleIdeas = {
  football: ['NAME\nisn\'t A tier?! 😳', 'NAME\nin B TIER?! 😭', 'NAME over\nNAME?! 🤔'],
  modo: ['*One* pull and he did\n*THIS* 😱', 'Wait for the\n*LAST* card 😳', 'He could not\nbelieve *THIS* pull 🔥'],
  jordan: ['FROM *$AMOUNT* TO\n*$AMOUNT* A MONTH', 'The mistake that\ncost him *$AMOUNT*', 'How he made\n*$AMOUNT* online'],
  arbiter: ['*NAME* only got\n*B TIER?!* 😭', '*NAME* over\n*NAME?!* 😳', 'Nobody expected\n*THIS* pick 😱'],
};
let ideasFor;
function showTitleIdeas() {
  const id = el('house-style').value;
  if (ideasFor !== id) {
    ideasFor = id;
    el('title-ideas').replaceChildren(...(titleIdeas[id] || []).map((idea) => makeButton(clipStyles.plain(idea).replace('\n', ' '), () => {
      const field = el('house-text');
      field.value = idea;
      field.focus();
      const gap = /NAME|AMOUNT/u.exec(idea);
      if (gap) field.setSelectionRange(gap.index, gap.index + gap[0].length);
    })));
  }
  for (const button of el('title-ideas').children) button.disabled = el('house-text').disabled;
}

// The guide opens over the right side, so you can follow it while you edit.
function openHelp(open) {
  el('help-panel').hidden = !open;
  el('open-help').setAttribute('aria-expanded', String(open));
  if (!open) return;
  openExport(false);
  el('help-title').focus();
}
el('open-help').addEventListener('click', () => openHelp(el('help-panel').hidden));
el('empty-help').addEventListener('click', () => openHelp(true));
el('close-help').addEventListener('click', () => { openHelp(false); el('open-help').focus(); });
el('help-panel').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') el('close-help').click();
});
window.addEventListener('keydown', (event) => {
  if (event.key !== '?' || projectDialog.open || event.target.matches?.('input:not([type=range],[type=checkbox]), textarea, select')) return;
  event.preventDefault();
  openHelp(el('help-panel').hidden);
});

// Export opens from the top bar
function openExport(open) {
  if (open) openHelp(false);
  el('export-panel').hidden = !open;
  el('open-export').setAttribute('aria-expanded', String(open));
}
let renderedRevision;
el('export-clip').addEventListener('click', () => { renderedRevision = editRevision; });
el('open-export').addEventListener('click', () => {
  openExport(el('export-panel').hidden);
  if (el('export-panel').hidden) return;
  // Start right away, unless this exact edit is already exported.
  if (el('clip-result').hidden || renderedRevision !== editRevision) el('export-clip').click();
});
el('clip-title').addEventListener('input', () => { if (renderedRevision === editRevision - 1) renderedRevision = editRevision; });
el('close-export').addEventListener('click', () => { openExport(false); el('open-export').focus(); });
el('export-panel').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') el('close-export').click();
});

// Recent projects on the start screen
let recentShown = false;
async function showRecent() {
  recentShown = true;
  const {projects = []} = await request('project/list', {}).catch(() => ({}));
  if (source) return;
  const ago = (date) => {
    const minutes = Math.max(0, Math.round((Date.now() - new Date(date)) / 60000));
    if (minutes < 1) return 'just now';
    const [count, unit] = minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [Math.round(minutes / 60), 'hour'] : [Math.round(minutes / 1440), 'day'];
    return count + ' ' + unit + (count === 1 ? '' : 's') + ' ago';
  };
  el('recent').hidden = !projects.length;
  el('recent-list').replaceChildren(...projects.slice(0, 4).map((project) => {
    const button = makeButton('', () => openClippingProject(project.id));
    const name = document.createElement('span');
    name.textContent = project.name;
    const when = document.createElement('small');
    when.textContent = ago(project.updatedAt);
    button.append(name, when);
    return button;
  }));
}

// Click the words on the video to change them.
captionPreview.addEventListener('click', () => {
  const cue = captions.find((item) => item.start <= playhead && item.end > playhead && item.text.trim());
  if (!cue || busy) return;
  video.pause();
  selectDock({kind: 'caption', ref: cue, from: cue.start - start, to: cue.end - start});
  requestAnimationFrame(() => requestAnimationFrame(() => el('dock-inspector').querySelector('input')?.select()));
});

// Drag the video to choose what stays in the picture. A plain click plays or pauses.
frame.addEventListener('pointerdown', (event) => {
  if (busy || !source || event.button !== 0 || event.target.closest('.visual-item, #preview-caption')) return;
  event.preventDefault();
  const slider = el('clip-focus');
  const before = trackSnapshot();
  const from = slider.valueAsNumber;
  const box = video.getBoundingClientRect();
  const extra = box.height * video.videoWidth / video.videoHeight - box.width;
  const canMove = !el('focus-control').hidden && extra > 2;
  let moved = false;
  const move = (next) => {
    const delta = next.clientX - event.clientX;
    if (!moved && Math.abs(delta) < 4) return;
    moved = true;
    if (!canMove) return;
    slider.value = clamp(from - delta / extra * 100, 0, 100);
    el('focus-value').value = slider.value + '%';
    frame.style.setProperty('--clip-focus', slider.value + '%');
  };
  frame.setPointerCapture(event.pointerId);
  frame.addEventListener('pointermove', move);
  frame.addEventListener('lostpointercapture', () => {
    frame.removeEventListener('pointermove', move);
    if (!moved) return el('play-clip').click();
    if (canMove && slider.valueAsNumber !== from) commitComposition(updateFrame, before);
  }, {once: true});
});

// Messages float over the preview. Finished ones leave by themselves, and a click closes any of them.
let noticeTimer;
new MutationObserver(() => {
  const notice = el('notice');
  const working = notice.textContent.endsWith('…');
  notice.classList.toggle('working', working);
  clearTimeout(noticeTimer);
  if (!working && notice.textContent) noticeTimer = setTimeout(() => { notice.hidden = true; }, 6000);
}).observe(el('notice'), {childList: true});
for (const id of ['notice', 'clip-error']) el(id).addEventListener('click', () => { el(id).hidden = true; });

// Click or drag on the ruler, or on an empty part of a lane, to move the playhead.
el('dock-canvas').addEventListener('pointerdown', (event) => {
  if (!source || busy || event.button !== 0 || event.target.closest('.dock-block')) return;
  event.preventDefault();
  if (document.activeElement !== document.body) document.activeElement.blur();
  const canvas = el('dock-canvas');
  const wasPlaying = !video.paused;
  if (wasPlaying) video.pause();
  const scrub = (next) => seek(start + clamp((next.clientX - canvas.getBoundingClientRect().left - dockLabel) / dockScale, 0, clipLength() - .001));
  const done = () => {
    canvas.removeEventListener('pointermove', scrub);
    canvas.removeEventListener('pointerup', done);
    canvas.removeEventListener('pointercancel', done);
    if (wasPlaying) void video.play().catch(() => {});
  };
  canvas.setPointerCapture(event.pointerId);
  canvas.addEventListener('pointermove', scrub);
  canvas.addEventListener('pointerup', done);
  canvas.addEventListener('pointercancel', done);
  if (event.target.closest('.dock-area')) { dockSelection = undefined; queueDock(); }
  scrub(event);
});

window.addEventListener('keydown', (event) => {
  if (!source || busy || projectDialog.open || event.defaultPrevented) return;
  const target = event.target;
  if (target.matches?.('input:not([type=range],[type=checkbox]), textarea, select')) return;
  const key = event.key.toLowerCase();
  const held = event.ctrlKey || event.metaKey;
  const press = (id) => { event.preventDefault(); if (!el(id).disabled) el(id).click(); };
  if (held && key === 'z') press(event.shiftKey ? 'timeline-redo' : 'timeline-undo');
  else if (held && key === 'y') press('timeline-redo');
  else if (held || event.altKey) return;
  else if (key === ' ' && !target.closest?.('button, a, summary, input')) press('play-clip');
  else if (key === 's') press('dock-split');
  else if (key === 'n') press('dock-note');
  else if (['delete', 'backspace'].includes(key)) press('dock-delete');
});

for (const type of ['play', 'pause']) video.addEventListener(type, showDockPlayhead);
new ResizeObserver(queueDock).observe(dockScroll);

// Changes made in the caption and sound lists can be undone too.
for (const id of ['caption-list', 'effect-list']) {
  let before;
  const keep = () => { before = trackSnapshot(); };
  const store = () => {
    if (!before) return;
    if (JSON.stringify([before.captions, before.sfx]) === JSON.stringify([captions, sfx])) return;
    undoStack.push(before);
    redoStack = [];
    before = undefined;
    status();
  };
  el(id).addEventListener('focusin', keep);
  el(id).addEventListener('pointerdown', keep, true);
  el(id).addEventListener('change', store);
  el(id).addEventListener('click', store);
}
queueDock();
