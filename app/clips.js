'use strict';

const el = (id) => document.getElementById(id);
const video = el('clip-video');
const frame = el('clip-frame');
const waveform = el('clip-waveform');
const captionPreview = el('preview-caption');
// The styles that you copied from a video load right after the page. See clip-copy.js.
let stylesReady = Promise.resolve();
const effects = {pop: 'Pop', whoosh: 'Whoosh', ding: 'Ding', impact: 'Impact', ...clipStyles.sounds};
const minLength = .1;
const maxLength = 180;
const maxSegments = 32;
const round = (value) => Math.round(value * 1000) / 1000;
const clamp = (value, lower, upper) => Math.min(upper, Math.max(lower, value));
let source;
let objectUrl;
let busy = false;
let start = 0;
let end = 0;
let playhead = 0;
let captions = [];
let sfx = [];
let transcriptMoments = [];
let sourceTranscript = [];
let generatedMoments = [];
let appliedMoments = new Set();
let activeMoment;
let previousPosition = 0;
let audioContext;
let playbackFrame;
let activeNodes = [];
let editRevision = 0;
let savedRevision = 0;
let originalSource;
let timeline = [];
let selectedSegment = 0;
let undoStack = [];
let redoStack = [];
let projectId;
let projectName;
let previewDirty = false;
let previewId;
let overlays = [];
let audioTracks = [];
let sourceVolume = 1;
let sourceFadeIn = 0;
let sourceFadeOut = 0;
let selectedOverlay;
let aiReview;
let house = {};
let notes = [];
// While the timeline has unrendered cuts, the preview jumps between the original videos instead.
let live = false;
let liveIndex = 0;
let liveResume = false;
let liveFailed = false;
const audioPlayers = new Map();
const layerFonts = {sans: 'Arial, sans-serif', serif: 'Georgia, serif', mono: 'Consolas, monospace'};
const stickers = {star: '★', heart: '♥', spark: '✦', arrow: '➜', check: '✓'};

function clock(seconds) {
  const tenths = Math.floor(Math.max(seconds, 0) * 10);
  const padded = (number) => String(number).padStart(2, '0');
  return padded(Math.floor(tenths / 600)) + ':' + padded(Math.floor(tenths / 10) % 60) + '.' + tenths % 10;
}

function message(id, text = '') {
  el(id).textContent = text;
  el(id).hidden = !text;
}

async function request(action, payload, headers = {'Content-Type': 'application/json'}) {
  const body = payload instanceof Blob ? payload : JSON.stringify(payload);
  const response = await fetch('/api/clips/' + action, {method: 'POST', headers, body});
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Studio could not complete this clipping request.');
  return result;
}

function status() {
  for (const id of ['choose-video', 'empty-import', 'remove-video', 'clip-file', 'source-srt', 'export-clip', 'transcribe-button']) {
    el(id).disabled = busy;
  }
  el('remove-pauses').disabled = busy || !source;
  for (const id of ['clip-start', 'clip-end', 'mark-start', 'mark-end', 'clip-seek', 'add-caption', 'add-effect']) {
    el(id).disabled = busy || !source || (timeline.length > 0 && id.startsWith('mark-'));
  }
  el('clip-start').disabled ||= Boolean(timeline.length);
  el('clip-end').disabled ||= Boolean(timeline.length);
  el('play-clip').disabled = busy || !source || (!previewDirty && Boolean(video.error));
  el('loop-clip').disabled = !source || Boolean(video.error);
  el('remove-video').hidden = !source;
  el('clip-details').hidden = !source;
  el('transcript-label').hidden = !source;
  el('transcribe-details').hidden = !source?.hasAudio;
  el('framing-controls').hidden = !source;
  el('moments-section').hidden = Boolean(timeline.length);
  el('highlights-controls').hidden = !source || Boolean(timeline.length);
  el('generate-highlights').disabled = busy || !source || Boolean(timeline.length);
  el('clip-title').disabled = busy || !source;
  el('source-trim-controls').hidden = Boolean(timeline.length);
  el('cut-section').hidden = Boolean(timeline.length);
  el('save-clip-project').disabled = busy || !source;
  el('open-clip-project').disabled = busy;
  el('export-clip').disabled = busy || !source;
  showTimeline();
  showComposition();
  updateAssistant();
  updateTemplateControls();
  showHouse();
}

async function task(label, work) {
  if (busy) return;
  busy = true;
  message('clip-error');
  message('notice', label);
  status();
  try {
    await work();
  } catch (error) {
    message('notice');
    message('clip-error', error.message);
  } finally {
    busy = false;
    status();
  }
}

function showResult(result) {
  el('clip-result').hidden = !result;
  const output = el('exported-video');
  output.pause();
  if (!result) {
    output.removeAttribute('src');
    output.load();
    return;
  }
  output.src = result.video;
  el('download-mp4').href = result.video;
  el('download-srt').href = result.subtitles;
  updateDownloadNames();
}

function updateDownloadNames() {
  const title = el('clip-title').value.trim()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/, '');
  for (const [id, extension] of [['download-mp4', 'mp4'], ['download-srt', 'srt']]) {
    el(id).download = title ? title + '.' + extension : '';
  }
}

function removePreview() {
  live = liveResume = false;
  video.pause();
  video.removeAttribute('src');
  video.load();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
  removeRenderedPreview();
}

function removeRenderedPreview() {
  if (previewId) void request('remove', {id: previewId}).catch(() => {});
  previewId = undefined;
}

// Replacement pictures, keyframes, color and fades still need a rendered preview.
function canPlayLive() {
  return previewDirty && !liveFailed && timeline.every((segment, index) => !segment.replacement && !segment.keyframes?.length &&
    !(index && segment.transition) && Object.entries(segmentColorFields).every(([field, standard]) => (segment.color?.[field] ?? standard) === standard));
}

function segmentAt(time) {
  let index = 0;
  while (index < timeline.length - 1 && timelineOffset(index + 1) <= time + .0005) index++;
  return index;
}

function showLiveSegment(index, time) {
  const segment = timeline[index];
  const speed = segment.speed || 1;
  const address = new URL(objectUrl && segment.media.id === originalSource.id ? objectUrl : segment.media.source, location.href).href;
  const position = clamp(segment.start + (time - timelineOffset(index)) * speed, segment.start, segment.end - .001);
  liveIndex = index;
  if (video.src !== address) {
    // The loadedmetadata listener finishes the seek and resumes playback.
    liveResume ||= !video.paused;
    video.src = address;
    return;
  }
  video.playbackRate = speed;
  if (video.readyState >= 1 && Math.abs(video.currentTime - position) > .001) video.currentTime = position;
}

function advanceLive() {
  const segment = timeline[liveIndex];
  const speed = segment.speed || 1;
  playhead = Math.max(timelineOffset(liveIndex), timelineOffset(liveIndex) + (video.currentTime - segment.start) / speed);
  if (video.currentTime < segment.end - .012) return;
  const next = timeline[liveIndex + 1];
  playhead = timelineOffset(liveIndex + 1);
  if (!next) return;
  if (next.media.id === segment.media.id && Math.abs(next.start - segment.end) < .001 && (next.speed || 1) === speed) liveIndex++;
  else showLiveSegment(liveIndex + 1, playhead);
}

function hasPendingEdits() {
  return source && editRevision !== savedRevision;
}

function beforeLeaving(event) {
  event.preventDefault();
  event.returnValue = '';
}

function markEdit() {
  editRevision++;
  window.addEventListener('beforeunload', beforeLeaving);
  updateAssistant();
}

function markSaved(revision = editRevision) {
  savedRevision = revision;
  if (!hasPendingEdits()) window.removeEventListener('beforeunload', beforeLeaving);
}

async function openFile(file) {
  if (!file || busy) return;
  if (!/\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(file.name) || file.size > 2 * 1024 ** 3 || !file.size) {
    message('clip-error', 'Choose an MP4, MOV, M4V, WebM, MKV or AVI file up to 2 GB.');
    return;
  }
  if (hasPendingEdits() && !confirm('Replace this video and its current editing session?')) return;
  await task('Reading video and finding suggested moments…', async () => {
    const result = await uploadMedia(file);
    removePreview();
    resetTimeline(result);
    source = result;
    captions = [];
    sfx = [];
    transcriptMoments = [];
    markEdit();
    message('transcript-note');
    message('source-name', file.name + ' · ' + clock(result.duration));
    message('preview-unavailable');
    objectUrl = URL.createObjectURL(file);
    video.src = objectUrl;
    el('empty-preview').hidden = true;
    frame.hidden = false;
    frame.style.setProperty('--source-ratio', result.width + '/' + result.height);
    el('clip-seek').max = result.duration;
    for (const id of ['clip-start', 'clip-end']) el(id).max = result.duration;
    showResult(null);
    const first = result.moments[0];
    updateRange(first?.start ?? 0, first?.end ?? Math.min(30, result.duration));
    markSaved();
    message('notice', result.hasAudio ? 'Pick the part you want, then a style and a title.' : 'This video has no sound, so there will be no captions.');
  });
}

function uploadMedia(file, temporary = false) {
  if (!file.size || file.size > 2 * 1024 ** 3) throw new Error('Choose a media file up to 2 GB.');
  return request('upload', file, {
    'Content-Type': file.type || 'application/octet-stream',
    'X-Clip-Name': encodeURIComponent(file.name),
    ...(temporary ? {'X-Clip-Temporary': '1'} : {}),
  });
}

function resetTimeline(media) {
  originalSource = media;
  liveFailed = false;
  timeline = [];
  selectedSegment = 0;
  undoStack = [];
  redoStack = [];
  projectId = undefined;
  projectName = undefined;
  sourceTranscript = [];
  generatedMoments = [];
  appliedMoments = new Set();
  activeMoment = undefined;
  el('clip-title').value = '';
  previewDirty = false;
  overlays = [];
  audioTracks = [];
  sourceVolume = 1;
  sourceFadeIn = sourceFadeOut = 0;
  selectedOverlay = undefined;
  for (const player of audioPlayers.values()) player.pause();
  audioPlayers.clear();
  aiReview = undefined;
  house = {};
  notes = [];
  const reviewAudio = el('ai-review-audio');
  reviewAudio.pause();
  reviewAudio.removeAttribute('src');
  el('ai-review-image').removeAttribute('src');
}

function segmentDuration(segment) {
  return (segment.end - segment.start) / (segment.speed || 1);
}

function timelineOffset(index = timeline.length) {
  return round(timeline.slice(0, index).reduce((total, segment) => total + segmentDuration(segment), 0));
}

function segmentPayload() {
  return timeline.map(({media, start, end, replacement, replacementStart, speed, color, transition, keyframes}, index) => ({
    id: media.id, start, end, replacementId: replacement?.id, replacementStart: replacement ? replacementStart || 0 : undefined,
    speed, color, transition: index ? transition : undefined,
    keyframes: keyframes?.map((key) => ({...key, time: Math.min(key.time, (end - start) / (speed || 1))})),
  }));
}

function showTimeline() {
  const active = Boolean(timeline.length);
  const segment = timeline[selectedSegment];
  el('edit-timeline').hidden = !active;
  if (typeof queueDock === 'function') queueDock();
  el('add-timeline-media').disabled = busy || !source || timeline.length >= maxSegments
    || round(maxLength - (active ? timelineOffset() : end - start)) < minLength;
  el('timeline-undo').disabled = busy || !undoStack.length;
  el('timeline-redo').disabled = busy || !redoStack.length;
  el('edit-duration').value = active ? clock(timelineOffset()) : '';
  el('timeline-inspector').hidden = !segment;
  el('segment-motion').hidden = !segment;
  if (!segment) return;
  for (const [id, value] of [['timeline-in', segment.start], ['timeline-out', segment.end]]) {
    const input = el(id);
    input.value = value;
    input.max = segment.media.duration;
    input.disabled = busy;
  }
  for (const id of ['timeline-split', 'timeline-replace', 'timeline-restore', 'timeline-delete']) el(id).disabled = busy;
  el('timeline-split').disabled ||= timeline.length >= maxSegments;
  el('timeline-delete').disabled ||= timeline.length === 1;
  el('timeline-restore').hidden = !segment.replacement;
  message('timeline-replacement-name', segment.replacement ? 'Visual: ' + (segment.replacement.name || 'Replacement media') + ' · Original audio retained' : '');
  showSegmentEffects(segment);
}

function timelineSnapshot() {
  return structuredClone({timeline, selectedSegment, captions, sfx, start, end, overlays, audioTracks, sourceVolume,
    sourceFadeIn, sourceFadeOut, selectedOverlay, house, notes, framing: el('clip-framing').value,
    focus: el('clip-focus').value, captionStyle: el('caption-style').value});
}

const segmentColorFields = {brightness: 0, contrast: 1, saturation: 1};

function keyframeAt(keyframes = [], time) {
  if (!keyframes.length) return {time, x: .5, y: .5, scale: 1.25};
  const right = keyframes.findIndex((key) => key.time >= time);
  if (right <= 0) return {...keyframes.at(right), time};
  const from = keyframes[right - 1];
  const to = keyframes[right];
  const ratio = (time - from.time) / (to.time - from.time);
  return {time, x: round(from.x + (to.x - from.x) * ratio), y: round(from.y + (to.y - from.y) * ratio),
    scale: round(from.scale + (to.scale - from.scale) * ratio)};
}

function sliceKeyframes(segment, from, to) {
  if (!segment.keyframes?.length) return undefined;
  const keys = segment.keyframes;
  const interior = keys.filter((key) => key.time >= from && key.time <= to);
  if (keys[0].time < from && (!interior.length || interior[0].time - from >= .001)) interior.unshift(keyframeAt(keys, from));
  if (keys.at(-1).time > to && (!interior.length || to - interior.at(-1).time >= .001)) interior.push(keyframeAt(keys, to));
  return distinctKeyframes(interior.map((key) => ({...key, time: key.time - from})));
}

function distinctKeyframes(keys) {
  const distinct = [];
  for (const key of keys) if (!distinct.length || key.time - distinct.at(-1).time >= .001) distinct.push(key);
  return distinct;
}
function editSelectedSegment(edit) {
  const item = timeline[selectedSegment];
  if (!item || busy) return;
  const at = playhead;
  changeTimeline(() => edit(item));
  seek(at);
}

function showSegmentEffects(segment) {
  const duration = round(segmentDuration(segment));
  const transition = segment.transition;
  el('timeline-speed').value = segment.speed || 1;
  el('timeline-transition').value = selectedSegment ? transition?.type || '' : '';
  el('timeline-transition').disabled = busy || selectedSegment === 0;
  el('timeline-transition-duration').value = transition?.duration || .3;
  el('timeline-transition-duration').disabled = busy || !selectedSegment || !transition;
  el('timeline-speed').disabled = busy;
  for (const [field, standard] of Object.entries(segmentColorFields)) {
    const input = el('timeline-' + field);
    input.value = segment.color?.[field] ?? standard;
    input.disabled = busy;
  }
  const keys = segment.keyframes || [];
  el('add-keyframe').disabled = busy || keys.length >= 16;
  el('keyframe-list').replaceChildren(...keys.map((key, index) => {
    const row = document.createElement('div');
    row.className = 'audio-track';
    const heading = document.createElement('strong');
    heading.textContent = clock(key.time) + ' into segment ' + (selectedSegment + 1);
    const field = (label, property, factor, min, max) => {
      const element = compositionNumber(label, key[property] * factor, min, max, (value) => { key[property] = round(value / factor); });
      const input = element.querySelector('input');
      input.addEventListener('change', (event) => {
        event.stopImmediatePropagation();
        const value = round(input.valueAsNumber / factor);
        if (!input.checkValidity() || !Number.isFinite(value) ||
            (property === 'time' && keys.some((point) => point !== key && Math.abs(point.time - value) < .001))) {
          message('clip-error', 'Use a unique keyframe time inside this segment and values within the shown limits.');
          input.value = key[property] * factor;
          return;
        }
        editSelectedSegment(() => {
          key[property] = value;
          keys.sort((a, b) => a.time - b.time);
        });
      }, {capture: true});
      return element;
    };
    const jump = makeButton('Seek to keyframe', () => seek(timelineOffset(selectedSegment) + key.time));
    const remove = makeButton('Remove keyframe', () => editSelectedSegment(() => keys.splice(index, 1)));
    jump.disabled = remove.disabled = busy;
    row.append(heading, field('Time (seconds)', 'time', 1, 0, duration),
      field('Horizontal (%)', 'x', 100, 0, 100), field('Vertical (%)', 'y', 100, 0, 100),
      field('Scale (×)', 'scale', 1, 1, 3), jump, remove);
    return row;
  }));
}

function moveMoment(remap) {
  if (house.moment !== undefined) house = {...house, moment: remap(house.moment)};
}

// Zooms and flashes that were changed by hand. Their times count from the start of the clip.
function moveLooks(remap, remapEnd = remap, keep = () => true) {
  // Notes sit on the same times as zooms.
  notes = notes.map((note) => ({...note, start: remap(note.start), end: remapEnd(note.end)})).filter((note) => note.end - note.start >= .05);
  if (house.zooms) house = {...house, zooms: house.zooms.map((zoom) => ({...zoom, start: remap(zoom.start), end: remapEnd(zoom.end)}))
    .filter((zoom) => zoom.end - zoom.start >= .05)};
  if (house.flashes) house = {...house, flashes: house.flashes.filter((flash) => keep(flash.time)).map((flash) => ({...flash, time: remap(flash.time)}))};
}

// A style's title stays at the start and its last line stays at the end when the length changes.
function pinTitles(before, oldLength, length) {
  const titles = before.filter((layer) => layer.house);
  overlays = overlays.filter((layer) => !titles.some((title) => title.key === layer.key));
  for (const title of titles) {
    const whole = title.end >= oldLength - .01;
    const from = title.start < .01 ? 0 : whole ? round(Math.max(0, length - (title.end - title.start))) : Math.min(title.start, round(length - minLength));
    overlays.push({...title, start: from, end: whole ? length : Math.min(length, Math.max(title.end, round(from + minLength)))});
  }
}

function retimeSegmentContents(from, duration, nextDuration) {
  const previousEnd = from + duration;
  const delta = nextDuration - duration;
  const ratio = nextDuration / duration;
  const remap = (time) => round(time <= from ? time : time >= previousEnd ? time + delta : from + (time - from) * ratio);
  captions = captions.map((cue) => ({...cue, start: remap(cue.start), end: remap(cue.end)}));
  sfx = sfx.map((effect) => ({...effect, time: remap(effect.time)}));
  moveMoment(remap);
  moveLooks(remap);
  overlays = overlays.map((layer) => ({...layer, start: remap(layer.start), end: remap(layer.end)}));
  audioTracks = audioTracks.map((track) => {
    const at = remap(track.start);
    return {...track, start: at, end: Math.min(remap(end), round(at + track.end - track.start))};
  }).filter((track) => track.end - track.start >= .00999);
  return remap;
}

function updateTimelinePreview() {
  const next = timelineOffset();
  previewDirty = Boolean(timeline.length);
  const playable = canPlayLive();
  if (playable) removeRenderedPreview();
  else removePreview();
  live = playable;
  source = previewDirty ? {...originalSource, duration: next, moments: [], waveform: []} : originalSource;
  if (!previewDirty) video.src = originalSource.source;
  else {
    const backdrop = el('clip-backdrop');
    backdrop.getContext('2d').clearRect(0, 0, backdrop.width, backdrop.height);
  }
  const dimensions = timeline[0]?.media || originalSource;
  frame.style.setProperty('--source-ratio', dimensions.width + '/' + dimensions.height);
  el('clip-seek').max = source.duration;
  for (const id of ['clip-start', 'clip-end']) el(id).max = source.duration;
  message('preview-unavailable', previewDirty && !live ? 'Timeline changed. Play to render the updated preview.' : '');
  message('source-name', previewDirty ? 'Timeline · ' + clock(next) : originalSource.name);
  updateRange(previewDirty ? 0 : start, previewDirty ? next : end);
  el('play-clip').textContent = previewDirty ? 'Play timeline' : 'Play selection';
  showResult(null);
  status();
}

function changeTimeline(edit) {
  message('clip-error');
  undoStack.push(timelineSnapshot());
  redoStack = [];
  edit();
  markEdit();
  updateTimelinePreview();
}

function restoreTimeline(from, to) {
  if (!from.length) return;
  const previous = JSON.stringify(segmentPayload());
  const at = playhead;
  const snapshot = from.pop();
  to.push({...timelineSnapshot(), withTracks: snapshot.withTracks, withRange: snapshot.withRange});
  ({timeline, selectedSegment, overlays, audioTracks, sourceVolume, sourceFadeIn, sourceFadeOut, selectedOverlay, house, notes} = snapshot);
  el('clip-framing').value = snapshot.framing;
  el('clip-focus').value = snapshot.focus;
  el('caption-style').value = snapshot.captionStyle;
  updateFrame();
  markEdit();
  if (JSON.stringify(segmentPayload()) !== previous) {
    ({captions, sfx, start, end} = snapshot);
    updateTimelinePreview();
    seek(clamp(at, start, end));
  } else {
    // Applying a style changes captions and sounds in one step, so undo brings those back too.
    if (snapshot.withTracks) ({captions, sfx} = snapshot);
    if (snapshot.withRange) updateRange(snapshot.start, snapshot.end);
    seek(at);
    showTracks();
    status();
    showResult(null);
  }
}

function beginTimeline() {
  const offset = start;
  timeline = [{media: originalSource, start, end}];
  captions = intersectingCaptions().map((cue) => ({
    ...cue, start: round(Math.max(cue.start, start) - offset), end: round(Math.min(cue.end, end) - offset),
  }));
  sfx = selectedEffects().map((effect) => ({...effect, time: round(effect.time - offset)}));
  moveMoment((time) => round(clamp(time, start, end) - offset));
}

function cutTimelineInterval(from, to) {
  const length = round(to - from);
  const shift = (time) => round(time - clamp(time - from, 0, length));
  captions = captions.map((cue) => ({...cue, start: shift(cue.start), end: shift(cue.end)}))
    .filter((cue) => cue.end - cue.start >= .00999);
  sfx = sfx.filter((effect) => effect.time < from || effect.time >= to)
    .map((effect) => ({...effect, time: shift(effect.time)}));
  moveMoment(shift);
  moveLooks(shift, shift, (time) => time < from || time >= to);
  overlays = overlays.map((layer) => ({...layer, start: shift(layer.start), end: shift(layer.end)}))
    .filter((layer) => layer.end - layer.start >= minLength);
  audioTracks = audioTracks.flatMap((track) => {
    if (track.end <= from || track.start >= to) return [{...track, start: shift(track.start), end: shift(track.end)}];
    return [
      ...(from - track.start >= minLength ? [{...track, end: from}] : []),
      ...(track.end - to >= minLength ? [{
        ...track, key: crypto.randomUUID(), start: from, end: shift(track.end),
        sourceStart: round(track.sourceStart + to - track.start),
      }] : []),
    ];
  });
}

// Take pauses and filler words out of the clip. found holds the cuts of each segment, in the time of its own video.
function applyDeadAirCuts(found) {
  const usable = (segment, cut) => {
    const from = cut.start - segment.start < .12 ? segment.start : cut.start;
    const to = segment.end - cut.end < .12 ? segment.end : cut.end;
    return {...cut, start: round(from), end: round(to)};
  };
  let cuts = found.flatMap((list, index) => list.map((cut) => ({...usable(timeline[index] || {start, end}, cut), index})))
    .filter((cut) => cut.end - cut.start >= .12);
  // Each cut can add a piece, and a timeline holds a limited number. Keep the longest cuts.
  const room = maxSegments - Math.max(1, timeline.length);
  const left = Math.max(0, cuts.length - room);
  cuts = cuts.sort((a, b) => (b.end - b.start) - (a.end - a.start)).slice(0, room);
  if (!cuts.length) return {count: 0, left};
  const seconds = (item) => (item.end - item.start) / (timeline[item.index]?.speed || 1);
  const saved = cuts.reduce((sum, item) => sum + seconds(item), 0);
  const fillers = cuts.filter((cut) => cut.kind === 'filler').length;
  changeTimeline(() => {
    if (!timeline.length) beginTimeline();
    const [titles, length] = [overlays, timelineOffset()];
    const offsets = timeline.map((_segment, index) => timelineOffset(index));
    // From the end to the start, so the earlier times stay right.
    for (const cut of [...cuts].sort((a, b) => b.index - a.index || b.start - a.start)) {
      const segment = timeline[cut.index];
      const speed = segment.speed || 1;
      const at = (time) => round(offsets[cut.index] + (time - segment.start) / speed);
      if (cut.kind === 'filler') {
        const spoken = /(^|\s)\*?(?:u+h*m+|u+h+|e+r+m*|h+m+)\*?[.,!?…]*(?=\s|$)/giu;
        captions = captions.map((cue) => cue.start < at(cut.end) && cue.end > at(cut.start) ?
          {...cue, text: cue.text.replace(spoken, '$1').replace(/\s+/gu, ' ').trim()} : cue).filter((cue) => cue.text);
      }
      cutTimelineInterval(at(cut.start), at(cut.end));
    }
    timeline = timeline.flatMap((segment, index) => {
      const speed = segment.speed || 1;
      const pieces = [];
      let from = segment.start;
      const add = (to) => {
        if (to - from < minLength * Math.max(1, speed)) return;
        const offset = from - segment.start;
        pieces.push({...segment, start: round(from), end: round(to), transition: from === segment.start ? segment.transition : undefined,
          keyframes: sliceKeyframes(segment, offset / speed, (to - segment.start) / speed),
          ...(segment.replacement ? {replacementStart: round((segment.replacementStart || 0) + offset)} : {})});
      };
      for (const cut of cuts.filter((item) => item.index === index).sort((a, b) => a.start - b.start)) {
        add(cut.start);
        from = cut.end;
      }
      add(segment.end);
      return pieces;
    });
    selectedSegment = 0;
    pinTitles(titles, length, timelineOffset());
  });
  return {count: cuts.length, saved, fillers, left};
}

el('remove-pauses').addEventListener('click', () => {
  if (!source || busy) return;
  void task('Listening for pauses and ums…', async () => {
    const parts = timeline.length ? timeline : [{media: originalSource, start, end}];
    const found = [];
    let heard = false;
    for (const part of parts) {
      const result = part.media.hasAudio === false ? {cuts: [], steady: true} : await request('pauses', {id: part.media.id, start: part.start, end: part.end});
      heard ||= !result.steady;
      found.push(result.cuts);
    }
    const {count, saved, fillers, left} = applyDeadAirCuts(found);
    if (!count) {
      return message('notice', heard ? 'No dead air found. This part is already tight.' :
        'There is sound under the whole part, such as music or a crowd, so no pauses can be found.');
    }
    message('notice', 'Cut ' + saved.toFixed(1) + ' seconds in ' + count + (count === 1 ? ' place' : ' places') +
      (fillers ? ', including ' + fillers + (fillers === 1 ? ' filler word' : ' filler words') : '') + '. Play it to check, or click undo to bring it back.' +
      (left ? ' ' + left + ' short pauses are still in, because a timeline holds ' + maxSegments + ' pieces.' : '') +
      ((house.style || el('house-style').value) === 'jordan' ? ' Jordan Welch does not want visible jumps, so look at each cut.' : ''));
    seek(0);
  });
});

function insertTimelineSpace(at, length) {
  if (length <= 0) return;
  captions = captions.map((cue) => ({
    ...cue, start: round(cue.start + (cue.start >= at ? length : 0)),
    end: round(cue.end + (cue.end > at ? length : 0)),
  }));
  sfx = sfx.map((effect) => ({...effect, time: round(effect.time + (effect.time >= at ? length : 0))}));
  moveMoment((time) => round(time + (time >= at ? length : 0)));
  moveLooks((time) => round(time + (time >= at ? length : 0)), (time) => round(time + (time > at ? length : 0)));
  overlays = overlays.map((layer) => ({
    ...layer, start: round(layer.start + (layer.start >= at ? length : 0)),
    end: round(layer.end + (layer.end > at ? length : 0)),
  }));
  audioTracks = audioTracks.flatMap((track) => {
    if (track.start >= at) return [{...track, start: round(track.start + length), end: round(track.end + length)}];
    if (track.end <= at) return [track];
    return [
      {...track, end: at},
      {...track, key: crypto.randomUUID(), start: round(at + length), end: round(track.end + length),
        sourceStart: round(track.sourceStart + at - track.start)},
    ].filter((item) => item.end - item.start >= minLength);
  });
}

async function renderTimelinePreview() {
  await task('Rendering the timeline preview…', async () => {
    await assembleTimelinePreview();
    message('notice', 'Timeline preview is ready.');
  });
}

async function assembleTimelinePreview() {
  const result = await request('compose', {segments: segmentPayload()});
  source = {...result, moments: result.moments || []};
  previewId = result.id;
  previewDirty = live = liveResume = false;
  video.src = source.source;
  message('preview-unavailable');
}

function commitComposition(edit, before = timelineSnapshot()) {
  undoStack.push(before);
  redoStack = [];
  edit();
  markEdit();
  showResult(null);
  status();
  syncAudioTracks(true);
}

// Two-line titles in our styles. Sizes are pixels on a 1080 px wide frame.
function drawTitle(layer, canvas, ratio = frame.clientWidth / frame.clientHeight || 9 / 16) {
  const high = 1080 / Math.min(1, ratio);
  canvas.width = Math.max(1, Math.round(high * ratio * layer.width));
  canvas.height = Math.max(1, Math.round(high * layer.height));
  const ctx = canvas.getContext('2d');
  const lines = layer.text.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 3);
  if (!lines.length) return canvas;
  const font = (size) => size + 'px "Montserrat ExtraBold", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  ctx.font = font(layer.size);
  const widest = Math.max(...lines.map((line) => ctx.measureText(clipStyles.plain(line)).width));
  const size = layer.size * Math.min(1, (canvas.width * .926) / (widest + (layer.look === 'box' ? 36 : 0)));
  const lineHeight = size * (layer.look === 'box' ? 1.34 : 1.26);
  ctx.font = font(size);
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (layer.shade) {
    const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
    for (const [at, alpha] of [[0, .84], [.29, .84], [1, 0]]) shade.addColorStop(at, 'rgba(0,0,0,' + alpha + ')');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  if (layer.look === 'box') {
    const width = widest * size / layer.size + 40;
    const height = lines.length * lineHeight + 16;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect((canvas.width - width) / 2, (canvas.height - height) / 2, width, height, 16);
    ctx.fill();
  }
  let keyIndex = 0;
  lines.forEach((line, index) => {
    const y = canvas.height / 2 + (index - (lines.length - 1) / 2) * lineHeight;
    let x = (canvas.width - ctx.measureText(clipStyles.plain(line)).width) / 2;
    for (const piece of clipStyles.parts(line)) {
      const color = layer.look === 'box' ? '#000000' : piece.key ? layer.colors[keyIndex++ % layer.colors.length] : '#ffffff';
      const red = color === '#e8202a';
      if (layer.outline === 'all' || (layer.outline === 'red' && red)) {
        ctx.lineWidth = size / 7;
        ctx.strokeStyle = red ? '#ffffff' : '#000000';
        ctx.strokeText(piece.text, x, y);
      }
      ctx.shadowColor = layer.shadow ? 'rgba(0,0,0,.9)' : 'transparent';
      ctx.shadowBlur = layer.shadow ? size * .28 : 0;
      ctx.fillStyle = color;
      // Twice, because one soft shadow is too faint over a white shirt.
      if (layer.shadow) ctx.fillText(piece.text, x, y);
      ctx.fillText(piece.text, x, y);
      x += ctx.measureText(piece.text).width;
    }
  });
  return canvas;
}

function layerCanvas(layer, canvas = document.createElement('canvas')) {
  if (layer.kind === 'title') return drawTitle(layer, canvas);
  const ratio = frame.clientWidth / frame.clientHeight || 9 / 16;
  if (layer.kind === 'graphic') return clipGraphics.draw(layer, canvas, ratio);
  canvas.width = Math.max(1, Math.round(1080 * layer.width * ratio));
  canvas.height = Math.max(1, Math.round(1080 * layer.height));
  if (layer.kind === 'image') return canvas;
  const ctx = canvas.getContext('2d');
  const content = layer.kind === 'sticker' ? stickers[layer.sticker] : layer.text;
  const lines = content.split('\n').slice(0, 10);
  const size = canvas.height * layer.size;
  ctx.font = '700 ' + size + 'px ' + (layerFonts[layer.font] || layerFonts.sans);
  ctx.fillStyle = layer.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lineHeight = size * 1.12;
  lines.forEach((line, index) => ctx.fillText(line, canvas.width / 2,
    canvas.height / 2 + (index - (lines.length - 1) / 2) * lineHeight, canvas.width * .98));
  return canvas;
}

async function renderOverlayPayload(temporary) {
  const result = [];
  for (const layer of overlays) {
    const to = round(Math.min(end - start, layer.end));
    if (to - layer.start < .00999 || layer.opacity === 0 || (['text', 'title'].includes(layer.kind) && !layer.text.trim())) continue;
    const graphic = layer.kind === 'graphic' ? clipGraphics.sheet(layer, frame.clientWidth / frame.clientHeight || 9 / 16, to - layer.start) : undefined;
    const canvas = graphic?.canvas || layerCanvas(layer);
    if (layer.kind === 'image') {
      const image = new Image();
      image.src = layer.media.source;
      await image.decode();
      const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
      const width = image.naturalWidth * scale;
      const height = image.naturalHeight * scale;
      canvas.getContext('2d').drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    }
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('A visual layer could not be converted to PNG.');
    const media = await uploadMedia(new File([blob], 'visual-layer.png', {type: 'image/png'}), true);
    temporary.push(media.id);
    const {x, y, width, height, opacity} = layer;
    result.push({id: media.id, x, y, width, height, opacity, start: layer.start, end: to, motion: graphic?.motion});
  }
  return result;
}

function addOverlay(kind, media) {
  const duration = round(end - start);
  const key = crypto.randomUUID();
  const from = round(clamp(playhead - start, 0, Math.max(0, duration - minLength)));
  commitComposition(() => {
    overlays.push({key, kind, media, x: .2, y: .2, width: .6, height: .25, opacity: 1,
      start: from, end: Math.min(duration, round(from + 3)), text: 'Text', sticker: 'star',
      font: 'sans', color: kind === 'sticker' ? '#ffdf54' : '#ffffff', size: kind === 'sticker' ? .85 : .4});
    selectedOverlay = key;
  });
  seek(start + from);
}

// Motion graphics start at the playhead, in the color of the picked style.
function addGraphic(graphic, {from = playhead - start, to, text, color, box} = {}) {
  const kind = clipGraphics.kinds[graphic];
  const length = round(end - start);
  const whole = graphic === 'progress' && to === undefined;
  const at = whole ? 0 : round(clamp(from, 0, Math.max(0, length - minLength)));
  const [x, y, width, height] = box || kind.box;
  const key = (clipStyles.styles[house.style || el('house-style').value]?.caption.key || []).find((item) => item !== '#ffffff');
  const layer = {key: crypto.randomUUID(), kind: 'graphic', graphic, text: text ?? kind.text, color: color || key || '#ffdf54', opacity: 1,
    x, y, width, height, start: at, end: whole ? length : round(Math.min(length, Math.max(at + minLength, to ?? at + 3)))};
  overlays.push(layer);
  return layer;
}

function placeLayer(item, layer) {
  for (const [property, value] of [['left', layer.x], ['top', layer.y], ['width', layer.width], ['height', layer.height]]) {
    item.style[property] = (value * 100) + '%';
  }
  item.firstElementChild.style.opacity = layer.opacity;
  if (layer.kind !== 'image') layerCanvas(layer, item.firstElementChild);
}

function dragLayer(event, layer, item) {
  if (busy || event.button !== 0) return;
  event.preventDefault();
  video.pause();
  const resizing = event.target.classList.contains('visual-resize');
  const bounds = el('visual-preview').getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const before = timelineSnapshot();
  const {x, y, width, height} = layer;
  const {clientX, clientY, pointerId} = event;
  item.setPointerCapture(pointerId);
  function move(next) {
    const dx = (next.clientX - clientX) / bounds.width;
    const dy = (next.clientY - clientY) / bounds.height;
    if (resizing) {
      layer.width = clamp(round(width + dx), .05, 1 - x);
      layer.height = clamp(round(height + dy), .05, 1 - y);
    } else {
      layer.x = clamp(round(x + dx), 0, 1 - width);
      layer.y = clamp(round(y + dy), 0, 1 - height);
    }
    placeLayer(item, layer);
  }
  function finish() {
    item.removeEventListener('pointermove', move);
    item.removeEventListener('pointerup', finish);
    item.removeEventListener('pointercancel', finish);
    const select = () => { selectedOverlay = layer.key; };
    if (x !== layer.x || y !== layer.y || width !== layer.width || height !== layer.height) commitComposition(select, before);
    else { select(); showComposition(); }
  }
  item.addEventListener('pointermove', move);
  item.addEventListener('pointerup', finish);
  item.addEventListener('pointercancel', finish);
}

function updateCompositionPreview(time = playhead - start) {
  for (const [index, item] of Array.from(el('visual-preview').children).entries()) {
    const layer = overlays[index];
    if (!layer) continue;
    item.hidden = time < layer.start || time >= layer.end;
    if (layer.kind !== 'graphic' || item.hidden) continue;
    // While paused you see the finished graphic, so there is something to drag.
    const moving = !video.paused || layer.graphic === 'progress';
    if (!moving && item.dataset.still) continue;
    item.dataset.still = moving ? '' : '1';
    clipGraphics.draw(layer, item.firstElementChild, frame.clientWidth / frame.clientHeight || 9 / 16,
      moving ? time - layer.start : Infinity, moving ? Math.min(layer.end, end - start) - time : Infinity);
  }
}

function compositionField(labelText, tag, attributes, update, choices = {}) {
  const label = document.createElement('label');
  label.textContent = labelText;
  const field = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) field[key] = value;
  if (tag === 'select') field.replaceChildren(...Object.entries(choices).map(([value, title]) => new Option(title, value)));
  field.value = attributes.value;
  field.disabled = busy;
  field.addEventListener('change', () => {
    const value = field.type === 'number' ? field.valueAsNumber : field.value;
    if (field.type === 'number' && (!Number.isFinite(value) || !field.checkValidity())) {
      field.reportValidity();
      field.value = attributes.value;
      return;
    }
    commitComposition(() => update(value));
  });
  label.append(field);
  return label;
}

function compositionNumber(label, value, min, max, update) {
  return compositionField(label, 'input', {type: 'number', min, max, step: 'any', value: round(value)}, update);
}

function showComposition() {
  if (typeof queueDock === 'function') queueDock();
  const duration = end - start;
  const selected = overlays.find((layer) => layer.key === selectedOverlay);
  for (const id of ['add-text-layer', 'add-sticker-layer', 'add-image-layer']) el(id).disabled = busy || overlays.length >= 16 || duration < minLength;
  el('add-audio-track').disabled = busy || audioTracks.length >= 8 || duration < minLength;
  el('source-volume').disabled = busy;
  el('source-volume').value = sourceVolume;
  el('source-volume-value').value = Math.round(sourceVolume * 100) + '%';
  for (const [id, value] of [['source-fade-in', sourceFadeIn], ['source-fade-out', sourceFadeOut]]) {
    const field = el(id);
    field.disabled = busy || duration < minLength;
    field.max = round(duration);
    field.value = Math.min(value, round(duration));
  }
  applySourceFade();
  el('visual-empty').hidden = Boolean(overlays.length);
  el('visual-list').replaceChildren(...overlays.map((layer) => {
    const button = makeButton(layer.kind === 'image' ? layer.media.name : layer.kind === 'sticker' ? 'Sticker ' + stickers[layer.sticker] : layer.kind === 'graphic' ? clipGraphics.kinds[layer.graphic].label : layer.kind === 'title' ? clipStyles.plain(layer.text) || 'Title' : layer.text || 'Text', () => {
      selectedOverlay = layer.key;
      seek(start + layer.start);
      showComposition();
    });
    button.disabled = busy;
    button.setAttribute('aria-pressed', String(layer === selected));
    return button;
  }));
  el('visual-preview').replaceChildren(...overlays.map((layer) => {
    const item = document.createElement('div');
    item.className = 'visual-item' + (layer === selected ? ' selected' : '');
    if (layer.kind === 'image') {
      const image = new Image();
      image.alt = '';
      image.src = layer.media.source;
      item.append(image);
    } else item.append(document.createElement('canvas'));
    if (layer === selected) {
      const grip = makeButton('Resize visual layer', () => {});
      grip.className = 'visual-resize';
      grip.textContent = '';
      grip.setAttribute('aria-label', 'Drag to resize visual layer');
      grip.tabIndex = -1;
      item.append(grip);
    }
    item.addEventListener('pointerdown', (event) => dragLayer(event, layer, item));
    placeLayer(item, layer);
    return item;
  }));
  showVisualInspector(selected, duration);
  showAudioInspector(duration);
  updateCompositionPreview();
}

function showVisualInspector(layer, duration) {
  const inspector = el('visual-inspector');
  inspector.hidden = !layer;
  inspector.replaceChildren();
  if (!layer) return;
  const number = (label, field, min, max) => compositionNumber(label, layer[field], min, max, (value) => { layer[field] = value; });
  const percentage = (label, field, min, max) =>
    compositionNumber(label, layer[field] * 100, min, max, (value) => { layer[field] = value / 100; });
  const actions = document.createElement('div');
  actions.className = 'timeline-actions';
  const index = overlays.indexOf(layer);
  for (const [label, direction] of [['Move back', -1], ['Move forward', 1]]) {
    const move = makeButton(label, () => commitComposition(() => {
      [overlays[index], overlays[index + direction]] = [overlays[index + direction], overlays[index]];
    }));
    move.disabled = busy || !overlays[index + direction];
    actions.append(move);
  }
  const remove = makeButton('Delete layer', () => commitComposition(() => {
    overlays.splice(index, 1);
    selectedOverlay = undefined;
  }));
  remove.disabled = busy;
  actions.append(remove);
  const fields = [
    number('Start (seconds)', 'start', 0, round(layer.end - minLength)),
    number('End (seconds)', 'end', round(layer.start + minLength), round(duration)),
    percentage('Horizontal (%)', 'x', 0, round((1 - layer.width) * 100)),
    percentage('Vertical (%)', 'y', 0, round((1 - layer.height) * 100)),
    percentage('Width (%)', 'width', 5, round((1 - layer.x) * 100)),
    percentage('Height (%)', 'height', 5, round((1 - layer.y) * 100)),
    percentage('Opacity (%)', 'opacity', 0, 100),
  ];
  if (layer.kind === 'text') fields.unshift(
    compositionField('Font', 'select', {value: layer.font}, (value) => { layer.font = value; }, {sans: 'Arial', serif: 'Georgia', mono: 'Consolas'}),
  );
  if (layer.kind === 'title') {
    fields.push(number('Text size (px)', 'size', 20, 200));
  }
  if (layer.kind === 'sticker') fields.unshift(compositionField('Sticker', 'select', {value: layer.sticker},
    (value) => { layer.sticker = value; }, stickers));
  if (layer.kind !== 'image' && layer.kind !== 'title') fields.push(
    compositionField('Color', 'input', {type: 'color', value: layer.color}, (value) => { layer.color = value; }),
    ...(layer.kind === 'graphic' ? [] : [percentage('Size (%)', 'size', 5, 100)]),
  );
  inspector.append(...fields, actions);
}

function showAudioInspector(duration) {
  el('audio-list').replaceChildren(...audioTracks.map((track, index) => {
    const row = document.createElement('div');
    row.className = 'audio-track';
    const label = document.createElement('strong');
    label.textContent = track.media.name + (track.replaceSource ? ' · Replaces original audio in range' : '');
    const number = (title, field, min, max) => compositionNumber(title, track[field], min, max, (value) => { track[field] = value; });
    const trackDuration = round(Math.max(0, Math.min(duration, track.end, track.start + track.media.duration - track.sourceStart) - track.start));
    const fade = (title, field) => compositionNumber(title, Math.min(track[field] || 0, trackDuration), 0, trackDuration,
      (value) => { track[field] = value; });
    const remove = makeButton('Remove audio', () => commitComposition(() => audioTracks.splice(index, 1)));
    remove.disabled = busy;
    row.append(label,
      number('Start (seconds)', 'start', track.replaceSource ? 0 : Math.max(0, round(track.end - track.media.duration + track.sourceStart)), round(track.end - minLength)),
      number('End (seconds)', 'end', round(track.start + minLength), round(track.replaceSource ? duration : Math.min(duration, track.start + track.media.duration - track.sourceStart))),
      number('Source offset', 'sourceStart', 0, Math.max(0, round(track.media.duration - (track.replaceSource ? minLength : track.end - track.start)))),
      compositionNumber('Volume (%)', track.volume * 100, 0, 100, (value) => { track.volume = value / 100; }),
      fade('Fade in (seconds)', 'fadeIn'),
      fade('Fade out (seconds)', 'fadeOut'),
      remove);
    return row;
  }));
}

function fadeGain(time, length, fadeIn = 0, fadeOut = 0) {
  const inTime = Math.min(fadeIn, length);
  const outTime = Math.min(fadeOut, length);
  return (inTime ? clamp(time / inTime, 0, 1) : 1) * (outTime ? clamp((length - time) / outTime, 0, 1) : 1);
}

function applySourceFade() {
  const time = playhead - start;
  const replaced = audioTracks.some((track) => track.replaceSource && time >= track.start && time < track.end);
  video.volume = replaced ? 0 : sourceVolume * fadeGain(time, end - start, sourceFadeIn, sourceFadeOut);
}

function syncAudioTracks(seeking = false) {
  const time = playhead - start;
  applySourceFade();
  for (const [key, player] of audioPlayers) {
    if (audioTracks.some((track) => track.key === key)) continue;
    player.pause();
    audioPlayers.delete(key);
  }
  for (const track of audioTracks) {
    let player = audioPlayers.get(track.key);
    const current = track.sourceStart + time - track.start;
    if (video.paused || time < track.start || time >= track.end || current >= track.media.duration) {
      player?.pause();
      continue;
    }
    if (!player) {
      player = new Audio(track.media.source);
      audioPlayers.set(track.key, player);
      player.currentTime = track.sourceStart + time - track.start;
    }
    player.volume = track.volume * fadeGain(time - track.start,
      Math.min(track.end, end - start, track.start + track.media.duration - track.sourceStart) - track.start, track.fadeIn, track.fadeOut);
    if (seeking || Math.abs(player.currentTime - current) > .25) player.currentTime = current;
    if (player.paused) void player.play().catch(() => {});
  }
}

function drawWaveform() {
  const ctx = waveform.getContext('2d');
  const {width, height} = waveform;
  ctx.clearRect(0, 0, width, height);
  if (!source) return;
  const scale = width / source.duration;
  ctx.fillStyle = '#5a3628';
  ctx.fillRect(start * scale, 0, (end - start) * scale, height);
  const values = source.waveform || [];
  ctx.fillStyle = '#a79a96';
  ctx.fillRect(0, height / 2, width, 1);
  values.forEach((level, index) => {
    const step = width / values.length;
    const amplitude = clamp(level, 0, 1) * (height - 10);
    ctx.fillRect(index * step, (height - amplitude) / 2, Math.max(.4, step * .68), amplitude);
  });
  ctx.fillStyle = '#ff8a5c';
  if (timeline.length) {
    ctx.fillStyle = '#a79a96';
    let boundary = 0;
    for (const segment of timeline.slice(0, -1)) {
      boundary += segmentDuration(segment);
      ctx.fillRect(boundary * scale - 1, 0, 2, height);
    }
    ctx.fillStyle = '#ff8a5c';
  }
  ctx.fillRect(playhead * scale - 1, 0, 2, height);
}

function updateFrame() {
  const orientation = el('clip-framing').value;
  frame.className = 'clip-frame framing-' + orientation;
  el('ratio-display').value = {fit: '9:16', crop: '9:16', square: '1:1', stage: '9:16', original: 'Source'}[orientation];
  el('focus-control').hidden = !['crop', 'square', 'stage'].includes(orientation);
  const percent = el('clip-focus').value + '%';
  el('focus-value').value = percent;
  frame.style.setProperty('--clip-focus', percent);
  refreshPreview();
  showComposition();
}

function showPreviewCaption(cue) {
  const id = el('caption-style').value;
  const look = clipStyles.styles[id]?.caption;
  captionPreview.hidden = !cue;
  captionPreview.className = look ? 'house-caption' : 'caption-' + id;
  const css = captionPreview.style;
  if (!look) {
    captionPreview.textContent = cue?.text || '';
    for (const property of ['font', 'top', 'color', 'webkitTextStroke']) css[property] = '';
    return;
  }
  if (!cue) return;
  const unit = Math.min(frame.clientWidth, frame.clientHeight) / 1080;
  const shown = clipStyles.lookText(id, cue.text);
  // Key colors take turns, in the same order as the export.
  let turn = -1;
  let wasKey = false;
  for (const item of intersectingCaptions()) {
    const hasKey = item.text.includes('*');
    if (hasKey && !wasKey) turn++;
    wasKey = hasKey;
    if (item === cue) break;
  }
  captionPreview.replaceChildren(...clipStyles.parts(shown).map((piece) => {
    const span = document.createElement('span');
    span.textContent = piece.text;
    span.style.color = piece.key ? look.key[Math.max(0, turn) % look.key.length] : look.color;
    return span;
  }));
  css.font = '400 ' + look.size * unit + 'px "' + look.font + '", sans-serif';
  css.webkitTextStroke = look.outline * 2 * unit + 'px #000';
  css.top = look.y * 100 + '%';
  const wide = captionPreview.scrollWidth;
  if (wide > captionPreview.clientWidth) css.fontSize = look.size * unit * captionPreview.clientWidth / wide + 'px';
}

let houseFinish;
let houseFinishKey;
function currentFinish() {
  if (!house.style && !house.zooms?.length && !house.flashes?.length) return undefined;
  const cues = relativeCaptions();
  const moment = house.moment >= start && house.moment < end ? round(house.moment - start) : undefined;
  const key = JSON.stringify([house, moment, end - start, cues]);
  if (key !== houseFinishKey) {
    const length = round(end - start);
    houseFinish = house.style ? clipStyles.finish(house.style, cues, length, moment) : {zooms: [], flashes: []};
    if (house.zooms) houseFinish.zooms = house.zooms.map((zoom) => ({...zoom, end: Math.min(length, zoom.end)})).filter((zoom) => zoom.end - zoom.start >= .01);
    if (house.flashes) houseFinish.flashes = house.flashes.filter((flash) => flash.time < length);
  }
  houseFinishKey = key;
  return houseFinish;
}

function relativeCaptions() {
  return intersectingCaptions().map((cue) => ({
    start: round(Math.max(0, cue.start - start)),
    end: round(Math.min(end, cue.end) - start),
    text: cue.text.trim(),
  })).filter((cue) => cue.text && cue.end - cue.start >= .00999);
}

// Zooms and flashes in the preview. The blurred entrance and color grade only show in the export.
function showHousePreview(time) {
  const finish = currentFinish();
  const flash = finish?.flashes.find((item) => time >= item.time && time < item.time + .43);
  el('house-flash').hidden = !flash;
  if (flash) {
    el('house-flash').style.background = flash.color;
    el('house-flash').style.opacity = .95 * clamp((flash.time + .43 - time) / .3, 0, 1);
  }
  const zoom = finish && el('clip-framing').value !== 'stage' ? clipStyles.zoomAt(finish.zooms, time) : 1;
  video.style.transform = zoom === 1 ? '' : 'scale(' + zoom + ')';
  video.style.transformOrigin = '50% 40%';
}

function refreshPreview() {
  const relative = playhead - start;
  const displayed = relative >= 0 && playhead < end ? captions.find((cue) => cue.start <= playhead && cue.end > playhead && cue.text.trim()) : undefined;
  showPreviewCaption(displayed);
  showHousePreview(relative);
  el('play-clock').value = clock(Math.max(relative, 0));
  el('clip-seek').value = playhead;
  el('source-time').value = clock(playhead) + ' / ' + clock(source?.duration || 0);
  drawWaveform();
  updateCompositionPreview(relative);
  if (typeof showDockPlayhead === 'function') showDockPlayhead();
  if (video.readyState >= 2 && el('clip-framing').value === 'fit') {
    const canvas = el('clip-backdrop');
    const factor = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const width = video.videoWidth * factor;
    const height = video.videoHeight * factor;
    canvas.getContext('2d').drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
  }
}

function seek(time) {
  playhead = clamp(time, 0, source?.duration || 0);
  previousPosition = playhead - .005;
  if (live) showLiveSegment(segmentAt(playhead), playhead);
  else if (video.readyState >= 1) video.currentTime = playhead;
  refreshPreview();
  syncAudioTracks(true);
}

function showMoments() {
  const hasGeneratedRange = (moment) => generatedMoments.some((generated) =>
    Math.abs(moment.start - generated.start) < .01 && Math.abs(moment.end - generated.end) < .01);
  const moments = source ? [
    ...generatedMoments, ...[...transcriptMoments, ...source.moments].filter((moment) => !hasGeneratedRange(moment)),
  ] : [];
  el('moments-empty').hidden = Boolean(moments.length);
  const cards = moments.map((moment) => {
    const card = document.createElement('button');
    card.type = 'button';
    card.setAttribute('aria-pressed', String(activeMoment ? activeMoment === moment :
      Math.abs(moment.start - start) < .01 && Math.abs(moment.end - end) < .01));
    const range = document.createElement('span');
    range.className = 'moment-time';
    range.textContent = clock(moment.start) + ' – ' + clock(moment.end);
    const label = document.createElement('span');
    label.className = 'moment-kind';
    const rank = generatedMoments.indexOf(moment);
    label.textContent = (rank >= 0 ? '#' + (rank + 1) + ' · ' : '') + Math.round(moment.end - moment.start) + ' s';
    const picture = document.createElement('span');
    picture.className = 'moment-picture';
    if (typeof showThumbnail === 'function') showThumbnail(source, moment.start + Math.min(2, (moment.end - moment.start) / 2), picture);
    card.append(picture);
    if (moment.title) {
      const title = document.createElement('span');
      title.className = 'moment-title';
      title.textContent = moment.title;
      card.append(title);
    }
    const detail = document.createElement('small');
    detail.textContent = moment.quote ? moment.reason + ' · “' + moment.quote + '”' : moment.reason;
    card.append(range, label, detail);
    card.addEventListener('click', () => {
      if (busy) return;
      selectMoment(moment);
      void video.play().catch(() => {});
      const matching = [...el('moments-list').children].find((item) => item.getAttribute('aria-pressed') === 'true');
      matching?.focus();
    });
    return card;
  });
  el('moments-list').replaceChildren(...cards);
}

function selectMoment(moment, automatic = false) {
  const titleInput = el('clip-title');
  const existingTitle = titleInput.value;
  if (moment !== activeMoment) {
    if ((automatic || !activeMoment) && existingTitle && moment.title && existingTitle !== moment.title &&
        !confirm('Use the suggested title in place of your current clip title?')) {
      moment.title = existingTitle;
    }
    if (moment.title || activeMoment?.title) titleInput.value = moment.title || '';
  }
  activeMoment = moment;
  if (moment.captions?.length && !appliedMoments.has(moment)) {
    const from = moment.start;
    const to = moment.end;
    const overlaps = captions.some((cue) => cue.end > from && cue.start < to);
    if (!overlaps || confirm('Replace existing captions inside this suggested moment?')) {
      replaceCaptions(from, to, moment.captions);
      appliedMoments.add(moment);
    }
  }
  updateRange(moment.start, moment.end);
  updateDownloadNames();
  showResult(null);
  markEdit();
}

function replaceCaptions(from, to, cues) {
  captions = captions.flatMap((cue) => {
    if (cue.end <= from || cue.start >= to) return [cue];
    return [
      ...(cue.start < from ? [{...cue, end: from}] : []),
      ...(cue.end > to ? [{...cue, start: to}] : []),
    ];
  });
  captions.push(...cues.map((cue) => ({
    ...cue, start: round(from + clamp(cue.start, 0, to - from)), end: round(from + clamp(cue.end, 0, to - from)),
  })).filter((cue) => cue.end - cue.start >= .00999));
}

function updateRange(from, to) {
  video.pause();
  const upper = source.duration;
  start = clamp(round(from), 0, Math.max(upper - minLength, 0));
  end = Math.min(clamp(round(to), start + minLength, start + maxLength), upper);
  if (activeMoment && (Math.abs(activeMoment.start - start) >= .01 || Math.abs(activeMoment.end - end) >= .01)) activeMoment = undefined;
  el('clip-start').value = start;
  el('clip-end').value = end;
  el('selection-time').value = (end - start).toFixed(1) + ' s selected';
  seek(start);
  showMoments();
  showTracks();
  showComposition();
}

function changeRange(boundary, value) {
  if (!source || !Number.isFinite(value)) return;
  if (boundary === 'start') updateRange(clamp(value, Math.max(0, end - maxLength), end - minLength), end);
  else updateRange(start, clamp(value, start + minLength, Math.min(source.duration, start + maxLength)));
  markEdit();
}

function makeField(labelText, tag, options, setter) {
  const label = document.createElement('label');
  label.textContent = labelText;
  const field = document.createElement(tag);
  Object.assign(field, options);
  label.append(field);
  field.addEventListener('input', () => setter(field));
  return {label, field};
}

function makeButton(label, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', run);
  return button;
}

function trackTime(label, value, setter) {
  const {label: wrapper, field} = makeField(label, 'input', {
    type: 'number', min: 0, max: round(end - start), step: .001, value: round(value - start),
  }, (input) => {
    if (!Number.isFinite(input.valueAsNumber)) return;
    setter(start + clamp(input.valueAsNumber, 0, end - start));
    markEdit();
    refreshPreview();
  });
  field.addEventListener('change', showTracks);
  return wrapper;
}

function intersectingCaptions() {
  return captions.filter((cue) => cue.end > start && cue.start < end).sort((a, b) => a.start - b.start);
}

function selectedEffects() {
  return sfx.filter((effect) => effect.time >= start && effect.time < end).sort((a, b) => a.time - b.time);
}

function showTracks() {
  if (typeof queueDock === 'function') queueDock();
  const cueRows = intersectingCaptions().map((cue) => {
    const row = document.createElement('div');
    row.className = 'clip-track-row';
    const from = trackTime('Start (s)', Math.max(cue.start, start), (value) => { cue.start = Math.min(value, cue.end - .01); });
    const to = trackTime('End (s)', Math.min(cue.end, end), (value) => { cue.end = Math.max(cue.start + .01, value); });
    const line = makeField('Caption text', 'textarea', {value: cue.text, maxLength: 360}, (input) => {
      cue.text = input.value;
      markEdit();
      refreshPreview();
    });
    row.append(from, to, line.label, makeButton('Seek', () => seek(Math.max(start, cue.start))), makeButton('Remove', () => {
      captions = captions.filter((item) => item !== cue);
      markEdit();
      showTracks();
      refreshPreview();
    }));
    return row;
  });
  el('caption-list').replaceChildren(...cueRows);
  el('captions-empty').hidden = Boolean(cueRows.length);
  const effectRows = selectedEffects().map((effect) => {
    const row = document.createElement('div');
    row.className = 'clip-track-row clip-effect-row';
    const time = trackTime('Time (s)', effect.time, (value) => { effect.time = Math.min(value, end - .01); });
    const kind = makeField('Effect', 'select', {}, (input) => {
      effect.type = input.value;
      markEdit();
    });
    for (const [value, name] of Object.entries(effects)) kind.field.add(new Option(name, value));
    kind.field.value = effect.type;
    const volume = makeField('Volume', 'input', {type: 'range', min: 0, max: 1, step: .05, value: effect.volume}, (input) => {
      effect.volume = input.valueAsNumber;
      markEdit();
      input.title = Math.round(effect.volume * 100) + '%';
    });
    volume.field.title = Math.round(effect.volume * 100) + '%';
    row.append(time, kind.label, volume.label, makeButton('Listen', () => playEffect(effect)), makeButton('Remove', () => {
      sfx = sfx.filter((item) => item !== effect);
      markEdit();
      showTracks();
    }));
    return row;
  });
  el('effect-list').replaceChildren(...effectRows);
  el('effects-empty').hidden = Boolean(effectRows.length);
}

function unlockAudio() {
  try {
    audioContext ??= new AudioContext();
    void audioContext.resume().catch(() => {});
  } catch { /* Video preview still works without Web Audio. */ }
}

const houseSounds = new Map();
function playEffect(effect) {
  if (Object.hasOwn(clipStyles.sounds, effect.type)) {
    if (!houseSounds.has(effect.type)) houseSounds.set(effect.type, new Audio('/style-sounds/' + effect.type + '.wav'));
    const player = houseSounds.get(effect.type);
    player.currentTime = 0;
    player.volume = effect.volume;
    void player.play().catch(() => {});
    return;
  }
  unlockAudio();
  if (!audioContext) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const profiles = {pop: [.13, 530, 145], whoosh: [.48, 105, 500], ding: [.46, 880, 880], impact: [.35, 74, 38]};
  const [length, pitch, finish] = profiles[effect.type];
  const now = audioContext.currentTime;
  oscillator.type = effect.type === 'whoosh' ? 'triangle' : 'sine';
  oscillator.frequency.setValueAtTime(pitch, now);
  oscillator.frequency.exponentialRampToValueAtTime(finish, now + length);
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.linearRampToValueAtTime(Math.max(.0001, effect.volume * .22), now + .012);
  gain.gain.exponentialRampToValueAtTime(.0001, now + length);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start();
  oscillator.stop(now + length);
  activeNodes.push(oscillator);
  oscillator.addEventListener('ended', () => {
    activeNodes = activeNodes.filter((node) => node !== oscillator);
    oscillator.disconnect();
    gain.disconnect();
  }, {once: true});
}

function advance() {
  if (video.paused || !source) return;
  if (video.seeking) {
    playbackFrame = requestAnimationFrame(advance);
    return;
  }
  if (live) advanceLive();
  else playhead = video.currentTime;
  if (playhead >= end) {
    if (el('loop-clip').checked) seek(start);
    else {
      video.pause();
      seek(end);
      return;
    }
  }
  if (playhead >= previousPosition && playhead - previousPosition < .35) {
    for (const effect of sfx) {
      if (effect.time >= start && effect.time < end && effect.time > previousPosition && effect.time <= playhead) playEffect(effect);
    }
  }
  previousPosition = playhead;
  refreshPreview();
  syncAudioTracks();
  playbackFrame = requestAnimationFrame(advance);
}

function parseTime(value) {
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(value.trim());
  return match ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000 : NaN;
}

function parseSrt(sourceText) {
  return sourceText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/).flatMap((block) => {
    const lines = block.split('\n');
    const index = lines.findIndex((line) => line.includes('-->'));
    if (index < 0) return [];
    const [left, right] = lines[index].split('-->');
    const from = parseTime(left);
    const to = parseTime(right.trim().split(/\s+/)[0]);
    const text = lines.slice(index + 1).join('\n').replace(/<\/?(?:b|i|u|font)(?:\s[^>]*)?>/gi, '').trim().slice(0, 360);
    return Number.isFinite(from) && Number.isFinite(to) && to - from >= .01 && text ? [{start: from, end: to, text}] : [];
  }).sort((a, b) => a.start - b.start);
}

function findTranscriptMoments(cues, minimumWeight = 2) {
  const scored = cues.map((cue, index) => {
    const quote = cue.text.replace(/\s+/g, ' ').trim();
    const question = /\?|\b(?:why|how|what if|bakit|paano)\b/i.test(quote);
    const reveal = /\b(?:actually|but|because|turns out|the reason|surpris\w*|secret|pero|kasi)\b/i.test(quote);
    const number = /\b\d[\d,.]*\b/.test(quote);
    const wordCount = quote.split(' ').length;
    const cutoff = cue.start + 38;
    let to = Math.min(source.duration, Math.max(cue.end, cue.start + 23));
    for (let next = index; next < Math.min(index + 100, cues.length) && cues[next].start < cutoff; next++) {
      const line = cues[next];
      if (line.end >= cue.start + 15 && line.end <= cutoff && /[.!?]["']?$/.test(line.text)) {
        to = line.end;
        break;
      }
    }
    return {
      start: cue.start, end: to, quote: quote.slice(0, 125),
      reason: question ? 'Question hook' : reveal ? 'Reveal or explanation' : 'Specific detail',
      weight: Number(question) * 4 + Number(reveal) * 3 + Number(number) * 2 + Number(wordCount >= 5),
    };
  }).filter((entry) => entry.weight >= minimumWeight && entry.end - entry.start >= (minimumWeight ? 4 : minLength))
    .sort((a, b) => b.weight - a.weight);
  const picks = [];
  for (const candidate of scored) {
    if (picks.every((entry) => Math.abs(entry.start - candidate.start) > 10)) picks.push(candidate);
    if (picks.length === 4) break;
  }
  return picks;
}

el('choose-video').addEventListener('click', () => el('clip-file').click());
el('empty-import').addEventListener('click', () => el('clip-file').click());
el('clip-file').addEventListener('change', (event) => {
  void openFile(event.target.files[0]);
  event.target.value = '';
});
const dropZone = el('drop-zone');
for (const type of ['dragenter', 'dragover', 'dragleave', 'drop']) {
  dropZone.addEventListener(type, (event) => {
    event.preventDefault();
    dropZone.classList.toggle('dragging', type === 'dragenter' || type === 'dragover');
    if (type === 'drop') void openFile(event.dataTransfer.files[0]);
  });
}
el('remove-video').addEventListener('click', () => {
  if (hasPendingEdits() && !confirm('Remove this video and close its current editing session?')) return;
  void task('Closing the editing session…', async () => {
    removePreview();
    resetTimeline();
    source = undefined;
    captions = [];
    sfx = [];
    transcriptMoments = [];
    markSaved();
    start = end = playhead = 0;
    el('clip-start').value = el('clip-end').value = 0;
    el('selection-time').value = '0.0 s selected';
    frame.hidden = true;
    el('empty-preview').hidden = false;
    for (const id of ['source-name', 'preview-unavailable', 'transcript-note', 'notice']) message(id);
    showResult(null);
    showMoments();
    showTracks();
    refreshPreview();
  });
});
window.addEventListener('pagehide', (event) => {
  if (!previewId || event.persisted) return;
  const cleanup = {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: previewId}), keepalive: true};
  void fetch('/api/clips/remove', cleanup).catch(() => {});
});
video.addEventListener('loadedmetadata', () => {
  seek(playhead);
  status();
  if (liveResume) void video.play().catch(() => {});
  liveResume = false;
});
video.addEventListener('seeked', refreshPreview);
video.addEventListener('error', () => {
  if (!source || !video.getAttribute('src')) return;
  if (live) {
    // The browser cannot open one of the videos, so go back to rendered previews.
    const at = playhead;
    liveFailed = true;
    updateTimelinePreview();
    seek(at);
    return;
  }
  el('preview-unavailable').hidden = false;
  status();
});
video.addEventListener('play', () => {
  el('play-clip').textContent = 'Pause';
  cancelAnimationFrame(playbackFrame);
  advance();
});
video.addEventListener('pause', () => {
  el('play-clip').textContent = timeline.length ? 'Play timeline' : 'Play selection';
  cancelAnimationFrame(playbackFrame);
  syncAudioTracks();
  for (const player of houseSounds.values()) player.pause();
  for (const node of activeNodes) {
    try { node.stop(); } catch { /* The sound may have already ended. */ }
  }
});
video.addEventListener('ended', () => {
  if (live && liveIndex < timeline.length - 1) {
    playhead = previousPosition = timelineOffset(liveIndex + 1);
    showLiveSegment(liveIndex + 1, playhead);
    if (video.readyState >= 1) void video.play().catch(() => {});
    else liveResume = true;
    return;
  }
  if (el('loop-clip').checked) {
    seek(start);
    void video.play().catch(() => {});
  } else seek(end);
});
el('play-clip').addEventListener('click', async () => {
  if (!video.paused) return video.pause();
  unlockAudio();
  if (previewDirty && !live) await renderTimelinePreview();
  if (previewDirty && !live) return;
  if (playhead < start || playhead >= end - .02) seek(start);
  try { await video.play(); }
  catch { message('clip-error', 'This browser could not play the source. Try encoding it as H.264 MP4.'); }
});
el('clip-seek').addEventListener('input', (event) => seek(event.target.valueAsNumber));
waveform.addEventListener('click', (event) => {
  if (source) seek((event.clientX - waveform.getBoundingClientRect().left) / waveform.clientWidth * source.duration);
});
for (const part of ['start', 'end']) {
  el('clip-' + part).addEventListener('change', (event) => changeRange(part, event.target.valueAsNumber));
  el('mark-' + part).addEventListener('click', () => changeRange(part, playhead));
}
el('clip-framing').addEventListener('change', () => { updateFrame(); markEdit(); });
el('clip-focus').addEventListener('input', () => { updateFrame(); markEdit(); });
el('caption-style').addEventListener('change', (event) => {
  // Stars only mean color in our styles. Take them out for the plain ones.
  if (!clipStyles.styles[event.target.value]) captions = captions.map((cue) => ({...cue, text: clipStyles.plain(cue.text)}));
  showTracks();
  refreshPreview();
  markEdit();
});
el('add-caption').addEventListener('click', () => {
  const time = clamp(playhead, start, Math.max(start, end - .11));
  captions.push({start: time, end: Math.min(time + 2, end), text: ''});
  markEdit();
  showTracks();
  const index = intersectingCaptions().indexOf(captions.at(-1));
  el('caption-list').children[index]?.querySelector('textarea').focus();
});
el('add-effect').addEventListener('click', () => {
  if (selectedEffects().length >= 32) return message('clip-error', 'Use at most 32 sound effects per clip.');
  const time = clamp(playhead, start, Math.max(start, end - .02));
  sfx.push({time, type: 'pop', volume: .45});
  markEdit();
  showTracks();
  const index = selectedEffects().indexOf(sfx.at(-1));
  el('effect-list').children[index]?.querySelector('select').focus();
});

el('source-srt').addEventListener('change', async (event) => {
  const input = event.target;
  const file = input.files[0];
  input.value = '';
  if (!file || !source || busy) return;
  if (file.size > 4 * 1024 ** 2) return message('clip-error', 'Choose an SRT under 4 MB.');
  if (captions.length && !confirm('Replace the current caption track with this source SRT?')) return;
  const current = source;
  try {
    const parsed = parseSrt(await file.text()).filter((cue) => cue.start < current.duration).map((cue) => ({
      ...cue, end: Math.min(cue.end, current.duration),
    }));
    if (source !== current) return;
    if (!parsed.length) throw new Error('No readable SRT cues matched this video.');
    captions = parsed;
    sourceTranscript = structuredClone(parsed);
    generatedMoments = [];
    appliedMoments = new Set();
    activeMoment = undefined;
    transcriptMoments = findTranscriptMoments(parsed);
    markEdit();
    message('clip-error');
    const captionLabel = parsed.length === 1 ? ' source caption' : ' source captions';
    const suggestionLabel = transcriptMoments.length === 1 ? ' transcript suggestion loaded.' : ' transcript suggestions loaded.';
    message('transcript-note', parsed.length + captionLabel + ' and ' + transcriptMoments.length + suggestionLabel);
    showMoments();
    showTracks();
    refreshPreview();
  } catch (error) {
    message('clip-error', error.message);
  }
});

el('generate-highlights').addEventListener('click', () => {
  if (!source || busy || timeline.length) return;
  void task('Generating titles and captions locally…', async () => {
    const fromSrt = sourceTranscript.length > 0;
    const moments = fromSrt ? buildSrtHighlights() : (await request('highlights', {id: source.id})).moments;
    if (!moments?.length) {
      message('notice', 'No local highlights were found for this video.');
      return;
    }
    generatedMoments = moments;
    // Imported subtitles already occupy the source track, including any edits made to them.
    appliedMoments = new Set(fromSrt ? moments : []);
    selectMoment(moments[0], true);
    message('notice', 'Ranked highlights are ready. Select a moment and review its title and captions.');
  });
});

function buildSrtHighlights() {
  const matches = (moment) => sourceTranscript.filter((cue) => cue.end > moment.start && cue.start < moment.end);
  const ranked = source.moments.filter((moment) => matches(moment).length).slice(0, 4);
  const candidates = ranked.length ? ranked : findTranscriptMoments(sourceTranscript, 0);
  return candidates.map((moment) => {
    const cues = matches(moment);
    const hook = cues.find((cue) => /\?|\b(?:why|how|what if|actually|turns out|secret|bakit|paano)\b/i.test(cue.text)) || cues[0];
    return {
      ...moment, title: (moment.quote || hook?.text || moment.reason).replace(/\s+/g, ' ').trim().slice(0, 120),
      captions: cues.map((cue) => ({
        text: cue.text, start: round(Math.max(cue.start, moment.start) - moment.start),
        end: round(Math.min(cue.end, moment.end) - moment.start),
      })),
    };
  });
}

el('transcribe-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!source || busy || !el('transcribe-consent').checked) return;
  if (intersectingCaptions().length && !confirm('Replace captions within the current selection?')) return;
  const from = start;
  const to = Math.min(end, source.duration);
  void task('Creating captions from the selected audio…', async () => {
    if (previewDirty) await assembleTimelinePreview();
    const result = await request('transcribe', {id: source.id, start: from, end: to, key: el('transcribe-key').value.trim(), consent: true});
    if (!result.captions.length) {
      message('notice', 'Gemini returned no captions. Try a selection with clearer speech.');
      return;
    }
    replaceCaptions(from, to, result.captions);
    markEdit();
    showTracks();
    refreshPreview();
    message('notice', 'Captions are ready. Review the wording and timing before exporting.');
  });
});
el('clip-title').addEventListener('input', (event) => {
  if (activeMoment) activeMoment.title = event.target.value;
  updateDownloadNames();
  markEdit();
});
el('clip-title').addEventListener('change', showMoments);
el('export-clip').addEventListener('click', () => {
  if (!source || busy) return;
  const cues = relativeCaptions();
  const payload = {
    ...(timeline.length ? {segments: segmentPayload()} : {id: source.id, start, end}),
    framing: el('clip-framing').value, focus: el('clip-focus').valueAsNumber,
    captionStyle: el('caption-style').value, captions: cues,
    sfx: selectedEffects().map((effect) => ({...effect, time: effect.time - start})),
    finish: currentFinish(),
  };
  const revision = editRevision;
  void task('Rendering the clip with your captions and effects…', async () => {
    video.pause();
    const temporary = [];
    let result;
    try {
      payload.overlays = await renderOverlayPayload(temporary);
      payload.sourceVolume = sourceVolume;
      payload.sourceFadeIn = Math.min(sourceFadeIn, end - start);
      payload.sourceFadeOut = Math.min(sourceFadeOut, end - start);
      payload.audioTracks = audioTracks.map((track) => ({
        id: track.media.id, start: track.start, end: round(Math.min(end - start, track.end)),
        sourceStart: track.replaceSource && track.sourceStart >= track.media.duration ? 0 : track.sourceStart,
        volume: track.sourceStart >= track.media.duration ? 0 : track.volume, fadeIn: track.fadeIn, fadeOut: track.fadeOut,
        replaceSource: track.replaceSource,
      })).filter((track) => track.end - track.start >= .00999 && (track.volume > 0 || track.replaceSource));
      result = await request('export', payload);
    } finally {
      await Promise.allSettled(temporary.map((id) => request('remove', {id})));
    }
    showResult(result);
    const includesWholeTrack = captions.every((cue) => cue.start >= start && cue.end <= end)
      && sfx.every((effect) => effect.time >= start && effect.time < end);
    if (!timeline.length && !overlays.length && !audioTracks.length && sourceVolume === 1 &&
        !sourceFadeIn && !sourceFadeOut && includesWholeTrack) markSaved(revision);
    message('notice', 'Clip exported. Preview it or download the MP4 and SRT below.');
  });
});

el('add-text-layer').addEventListener('click', () => addOverlay('text'));
el('add-sticker-layer').addEventListener('click', () => addOverlay('sticker'));
el('add-image-layer').addEventListener('click', () => el('visual-file').click());
el('add-audio-track').addEventListener('click', () => el('audio-file').click());
el('source-volume').addEventListener('input', (event) => {
  video.volume = event.target.valueAsNumber;
  el('source-volume-value').value = Math.round(video.volume * 100) + '%';
});
el('source-volume').addEventListener('change', (event) => {
  const volume = event.target.valueAsNumber;
  commitComposition(() => { sourceVolume = volume; });
});
for (const [id, incoming] of [['source-fade-in', true], ['source-fade-out', false]]) {
  el(id).addEventListener('change', (event) => {
    const input = event.target;
    const value = input.valueAsNumber;
    if (!input.checkValidity() || !Number.isFinite(value)) return showComposition();
    commitComposition(() => {
      if (incoming) sourceFadeIn = value;
      else sourceFadeOut = value;
    });
  });
}
for (const [id, kind] of [['visual-file', 'image'], ['audio-file', 'audio']]) {
  el(id).addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!source || !file || busy) return;
    void task('Importing ' + kind + '…', async () => {
      const media = await uploadMedia(file);
      if (media.kind !== kind) throw new Error('Choose an ' + kind + ' file.');
      if (kind === 'image') addOverlay(kind, media);
      else {
        if (media.duration < minLength) throw new Error('Choose audio at least 0.1 seconds long.');
        const duration = round(end - start);
        const from = round(clamp(playhead - start, 0, duration - minLength));
        commitComposition(() => audioTracks.push({
          key: crypto.randomUUID(), media, start: from, end: Math.min(duration, round(from + media.duration)), volume: 1, sourceStart: 0,
        }));
      }
      message('notice');
    });
  });
}

el('timeline-undo').addEventListener('click', () => restoreTimeline(undoStack, redoStack));
el('timeline-redo').addEventListener('click', () => restoreTimeline(redoStack, undoStack));
el('add-timeline-media').addEventListener('click', () => el('timeline-media').click());
el('timeline-replace').addEventListener('click', () => el('timeline-replacement').click());
for (const [id, replace] of [['timeline-media', false], ['timeline-replacement', true]]) {
  el(id).addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || !source || busy) return;
    void task(replace ? 'Importing replacement visual…' : 'Importing video clip…', async () => {
      const media = await uploadMedia(file);
      if (!replace && media.kind === 'image') throw new Error('Choose a video to add a segment.');
      const remaining = round(maxLength - (timeline.length ? timelineOffset() : end - start));
      if (!replace && Math.min(media.duration, remaining) < minLength) throw new Error('The new segment needs at least 0.1 seconds of timeline space.');
      changeTimeline(() => {
        if (replace) {
          timeline[selectedSegment].replacement = media;
          timeline[selectedSegment].replacementStart = 0;
          return;
        }
        if (!timeline.length) beginTimeline();
        timeline.push({media, start: 0, end: round(Math.min(media.duration, remaining))});
        selectedSegment = timeline.length - 1;
      });
      seek(timelineOffset(selectedSegment));
      message('notice');
    });
  });
}
el('timeline-restore').addEventListener('click', () => changeTimeline(() => {
  delete timeline[selectedSegment].replacement;
  delete timeline[selectedSegment].replacementStart;
  // The slow move belonged to the picture.
  if (timeline[selectedSegment].cover) delete timeline[selectedSegment].keyframes;
  delete timeline[selectedSegment].cover;
}));
el('timeline-delete').addEventListener('click', () => {
  if (timeline.length < 2) return;
  changeTimeline(() => {
    const [titles, length] = [overlays, timelineOffset()];
    cutTimelineInterval(timelineOffset(selectedSegment), timelineOffset(selectedSegment + 1));
    timeline.splice(selectedSegment, 1);
    selectedSegment = Math.min(selectedSegment, timeline.length - 1);
    pinTitles(titles, length, timelineOffset());
  });
  seek(timelineOffset(selectedSegment));
});
function splitSegment(time) {
  if (!source || busy) return;
  if (timeline.length >= maxSegments) return message('clip-error', 'A timeline can hold ' + maxSegments + ' clips.');
  const index = timeline.length ? segmentAt(time) : 0;
  const speed = timeline[index]?.speed || 1;
  const offset = round(time - (timeline.length ? timelineOffset(index) : 0));
  const duration = timeline.length ? segmentDuration(timeline[index]) : end - start;
  const minimum = Math.max(minLength, minLength / speed);
  if (offset < minimum || offset > round(duration - minimum)) {
    return message('clip-error', 'Move the playhead at least 0.1 seconds away from the edges of the clip, then split.');
  }
  changeTimeline(() => {
    if (!timeline.length) beginTimeline();
    const segment = timeline[index];
    const sourceOffset = round(offset * speed);
    const split = round(segment.start + sourceOffset);
    timeline.splice(index, 1, {...segment, end: split, keyframes: sliceKeyframes(segment, 0, offset)}, {
      ...segment, start: split, replacementStart: round((segment.replacementStart || 0) + sourceOffset),
      keyframes: sliceKeyframes(segment, offset, duration), transition: undefined,
    });
    selectedSegment = index + 1;
  });
  seek(timelineOffset(selectedSegment));
}

// Moves one edge of a clip to another time in its own video. Everything after it follows.
function trimSegment(index, edge, value) {
  const segment = timeline[index];
  if (!segment || busy) return;
  const time = round(value);
  const sourceDuration = edge === 'start' ? segment.end - time : time - segment.start;
  const newDuration = sourceDuration / (segment.speed || 1);
  const delta = round(newDuration - segmentDuration(segment));
  if (!Number.isFinite(time) || time < 0 || time > segment.media.duration || round(sourceDuration) < minLength ||
      round(newDuration) < minLength || timelineOffset() + delta > maxLength) {
    message('clip-error', 'Use an in and out point within the video, with at least 0.1 seconds per segment and at most 180 seconds total.');
    return showTimeline();
  }
  if (!delta) return;
  changeTimeline(() => {
    const [titles, length] = [overlays, timelineOffset()];
    const at = timelineOffset(index);
    const finish = timelineOffset(index + 1);
    if (delta < 0) {
      if (edge === 'start') cutTimelineInterval(at, at - delta);
      else cutTimelineInterval(finish + delta, finish);
    } else {
      insertTimelineSpace(edge === 'start' ? at : finish, delta);
    }
    if (segment.keyframes?.length) {
      const offset = edge === 'start' ? -delta : 0;
      segment.keyframes = sliceKeyframes(segment, offset, offset + newDuration);
    }
    if (edge === 'start' && segment.replacement) segment.replacementStart = Math.max(0, round((segment.replacementStart || 0) + time - segment.start));
    segment[edge] = time;
    pinTitles(titles, length, timelineOffset());
  });
  seek(edge === 'start' ? timelineOffset(index) : Math.max(timelineOffset(index), timelineOffset(index + 1) - .05));
}

// Puts a clip in another place. Captions, sounds, zooms and layers that belong to a clip move with it.
function moveSegment(from, to) {
  if (busy || from === to || !timeline[from] || !timeline[to]) return;
  changeTimeline(() => {
    const total = timelineOffset();
    const old = timeline.map((segment, index) => ({segment, start: timelineOffset(index), end: timelineOffset(index + 1)}));
    timeline.splice(to, 0, ...timeline.splice(from, 1));
    const home = (time) => old.findLast((item) => item.start <= time + .0005) || old[0];
    const shift = (item) => round(timelineOffset(timeline.indexOf(item.segment)) - item.start);
    const place = (range, crossing) => {
      const item = home(range.start);
      if (crossing && range.end > item.end + .05) return range;
      const delta = shift(item);
      return {...range, start: round(range.start + delta), end: round(Math.min(range.end, item.end) + delta)};
    };
    captions = captions.map((cue) => place(cue)).filter((cue) => cue.end - cue.start >= .00999);
    sfx = sfx.map((effect) => ({...effect, time: round(effect.time + shift(home(effect.time)))}));
    if (house.moment !== undefined) house = {...house, moment: round(house.moment + shift(home(house.moment)))};
    if (house.zooms) house = {...house, zooms: house.zooms.map((zoom) => place(zoom)).sort((a, b) => a.start - b.start)};
    if (house.flashes) house = {...house, flashes: house.flashes.map((flash) => ({...flash, time: round(flash.time + shift(home(flash.time)))}))};
    overlays = overlays.map((layer) => layer.house ? layer : place({...layer, end: Math.min(layer.end, total)}, true));
    selectedSegment = to;
  });
  seek(timelineOffset(to));
}

el('timeline-split').addEventListener('click', () => splitSegment(playhead - start));
for (const [id, edge] of [['timeline-in', 'start'], ['timeline-out', 'end']]) {
  el(id).addEventListener('change', (event) => trimSegment(selectedSegment, edge, event.target.valueAsNumber));
}

el('timeline-speed').addEventListener('change', (event) => {
  const input = event.target;
  const speed = input.valueAsNumber;
  const segment = timeline[selectedSegment];
  if (!segment || busy) return;
  const duration = segmentDuration(segment);
  const next = (segment.end - segment.start) / speed;
  if (!input.checkValidity() || !Number.isFinite(speed) || next < minLength ||
      round(timelineOffset() - duration + next) > maxLength) {
    message('clip-error', 'Choose a speed from 0.5× to 2× that keeps the segment at least 0.1 seconds and the timeline at most 180 seconds.');
    showTimeline();
    return;
  }
  const offset = timelineOffset(selectedSegment);
  const position = playhead;
  let at = position;
  changeTimeline(() => {
    at = retimeSegmentContents(offset, duration, next)(position);
    if (segment.keyframes) segment.keyframes = distinctKeyframes(segment.keyframes.map((key) => ({...key, time: key.time * next / duration})));
    segment.speed = speed;
  });
  seek(at);
});
el('timeline-transition').addEventListener('change', (event) => {
  const type = event.target.value;
  editSelectedSegment((segment) => {
    segment.transition = type ? {type, duration: segment.transition?.duration || .3} : undefined;
  });
});
el('timeline-transition-duration').addEventListener('change', (event) => {
  const input = event.target;
  if (!input.checkValidity() || !Number.isFinite(input.valueAsNumber)) return showTimeline();
  editSelectedSegment((segment) => { segment.transition.duration = input.valueAsNumber; });
});
for (const field of Object.keys(segmentColorFields)) {
  el('timeline-' + field).addEventListener('change', (event) => {
    const input = event.target;
    if (!input.checkValidity() || !Number.isFinite(input.valueAsNumber)) return showTimeline();
    editSelectedSegment((segment) => { segment.color = {...segment.color, [field]: input.valueAsNumber}; });
  });
}
el('add-keyframe').addEventListener('click', () => {
  const segment = timeline[selectedSegment];
  const time = round(playhead - timelineOffset(selectedSegment));
  if (!segment || time < 0 || time > round(segmentDuration(segment))) return message('clip-error', 'Place the playhead inside the selected segment.');
  if (segment.keyframes?.some((key) => Math.abs(key.time - time) < .001)) return message('clip-error', 'A keyframe already exists at this time.');
  editSelectedSegment(() => {
    const keys = segment.keyframes || [];
    segment.keyframes = [...keys, keyframeAt(keys, time)].sort((a, b) => a.time - b.time);
  });
});

function assistantTarget(index = selectedSegment) {
  const segment = timeline[index];
  if (segment) return {index, name: segment.media.name || 'Video', start: timelineOffset(index), end: timelineOffset(index + 1)};
  return {index: 0, name: originalSource?.name || 'Video', start: 0, end: round(end - start)};
}

function updateAssistant() {
  const gemini = el('ai-provider').value === 'gemini';
  for (const id of ['ai-key-label', 'ai-consent-label', 'ai-voice-label']) el(id).hidden = !gemini;
  el('ai-local-help').hidden = gemini;
  const ready = !busy && Boolean(source) && (!gemini || el('ai-consent').checked);
  for (const id of ['ai-chat', 'ai-broll', 'ai-voice']) el(id).disabled = !ready;
  el('ai-scene').disabled = !ready || !gemini;
  el('ai-scene').title = gemini ? '' : 'Choose Gemini to generate a new scene.';
  const target = assistantTarget();
  el('ai-target').textContent = source ? (timeline.length ? 'Target: segment ' + (target.index + 1) : 'Target: current selection') +
    ' · ' + clock(target.start) + '–' + clock(target.end) : '';
  el('ai-review').hidden = !aiReview;
  const stale = Boolean(aiReview && aiReview.revision !== editRevision);
  el('apply-ai').hidden = !aiReview || aiReview.kind === 'broll' || !aiReview.canApply;
  el('apply-ai').disabled = busy || stale;
  el('discard-ai').disabled = busy;
  for (const item of el('ai-review-list').querySelectorAll('button')) item.disabled = busy || stale;
  if (aiReview) el('ai-review-message').textContent = stale ? 'The edit changed. Generate a new proposal for the current timeline.' : aiReview.message;
}

function reviewAssistant(proposal) {
  aiReview = proposal;
  const image = el('ai-review-image');
  const audio = el('ai-review-audio');
  audio.pause();
  image.removeAttribute('src');
  audio.removeAttribute('src');
  image.hidden = !proposal || proposal.kind !== 'image';
  audio.hidden = !proposal || proposal.kind !== 'voice';
  if (!image.hidden) image.src = proposal.media.source;
  if (!audio.hidden) audio.src = proposal.media.source;
  el('ai-review-list').replaceChildren(...(proposal?.items || []).map((item) => {
    if (item.prompt) return makeButton('Segment ' + (item.index + 1) + ' · ' + item.prompt + (item.reason ? ' · ' + item.reason : ''), () => {
      selectedSegment = clamp(item.index, 0, Math.max(0, timeline.length - 1));
      seek(timeline.length ? timelineOffset(selectedSegment) : start);
      el('ai-prompt').value = item.prompt;
      showTimeline();
      updateAssistant();
      el('ai-prompt').focus();
    });
    const line = document.createElement('p');
    line.textContent = item.description;
    return line;
  }));
  updateAssistant();
}

function describeAssistantAction(action) {
  const target = 'Segment ' + (action.index + 1);
  switch (action.type) {
    case 'speed': return {description: target + ' · Speed ' + action.value + '×'};
    case 'color': return {description: target + ' · ' + Object.entries(action.value).map(([name, value]) => name + ' ' + value).join(', ')};
    case 'transition': return {description: target + ' · ' + (action.value.type === 'none' ? 'Remove transition' :
      'Fade through ' + action.value.type + ' for ' + action.value.duration + ' seconds')};
    case 'sourceVolume': return {description: 'Original audio · Volume ' + Math.round(action.value * 100) + '%'};
    case 'brollPrompt': return {index: action.index, prompt: action.value};
    default: return null;
  }
}

function assistantContext(includeCaptions) {
  const segments = timeline.length ? timeline.map((segment, index) => ({
    name: segment.media.name || 'Video', start: timelineOffset(index), end: timelineOffset(index + 1), speed: segment.speed || 1,
  })) : [assistantTarget()];
  if (!includeCaptions) return segments;
  const offset = timeline.length ? 0 : start;
  return segments.map((segment) => ({
    ...segment,
    caption: captions.filter((cue) => cue.end > segment.start + offset && cue.start < segment.end + offset)
      .sort((a, b) => a.start - b.start).map((cue) => cue.text.trim()).filter(Boolean).join(' ').slice(0, 360),
  }));
}

function requestAssistant(kind) {
  const provider = el('ai-provider').value;
  const gemini = provider === 'gemini';
  if (!source || busy || (gemini && !el('ai-consent').checked) || (!gemini && kind === 'image')) return;
  const prompt = el('ai-prompt').value.trim();
  if (!prompt && kind !== 'broll') return message('clip-error', kind === 'voice' ? 'Enter a voiceover script.' : 'Enter a prompt.');
  if (kind === 'voice' && prompt.length > 1200) return message('clip-error', 'Limit the script to 1,200 characters.');
  const revision = editRevision;
  const target = assistantTarget();
  const credentials = gemini ? {key: el('ai-key').value.trim(), consent: true} : {};
  void task(kind === 'voice' ? 'Generating voiceover…' : kind === 'image' ? 'Regenerating the scene…' : 'Preparing suggestions…', async () => {
    const options = {prompt, provider, ...credentials};
    if (kind === 'voice') Object.assign(options, {text: prompt, provider: gemini ? 'gemini' : 'windows',
      ...(gemini ? {voice: el('ai-voice-choice').value} : {})});
    if (kind === 'broll' || kind === 'chat') options.segments = assistantContext(kind === 'broll');
    const result = await request('ai/' + kind, options);
    const proposal = {kind, revision, target, canApply: true};
    if (kind === 'image') {
      proposal.media = result;
      proposal.message = 'Replace the visual for segment ' + (target.index + 1) + ' and keep its original audio.';
    } else if (kind === 'voice') {
      proposal.media = result;
      const length = target.end - target.start;
      const difference = result.duration - length;
      proposal.message = 'Voiceover: ' + result.duration.toFixed(1) + ' s. Segment ' + (target.index + 1) + ': ' + length.toFixed(1) + ' s.' +
        (difference > .05 ? ' The take will be trimmed to fit.' : difference < -.05 ? ' The remaining target range will be silent.' : '');
    } else if (kind === 'broll') {
      proposal.items = result.suggestions || [];
      proposal.message = proposal.items.length ? 'Choose a suggestion to load its prompt, then regenerate the scene with Gemini.' : 'No B-roll prompts were suggested.';
      proposal.canApply = false;
    } else {
      proposal.actions = (result.actions || []).filter((action) => action.type !== 'transition' || action.index > 0);
      proposal.items = proposal.actions.map(describeAssistantAction).filter(Boolean);
      proposal.message = result.message;
      proposal.canApply = proposal.actions.some((action) => action.type !== 'brollPrompt');
    }
    reviewAssistant(proposal);
    message('notice');
  });
}

function tracksWithVoiceover(proposal) {
  const {start: from, end: to} = proposal.target;
  const tracks = audioTracks.flatMap((track) => {
    if (!track.replaceSource || track.start >= to || track.end <= from) return [track];
    const left = track.start < from ? [{...track, end: from}] : [];
    const rightOffset = round(track.sourceStart + to - track.start);
    const right = track.end > to ? [{
      ...track, key: crypto.randomUUID(), start: to, sourceStart: rightOffset,
    }] : [];
    return [...left, ...right].filter((item) => item.end - item.start >= .00999);
  });
  tracks.push({key: crypto.randomUUID(), media: proposal.media, start: from, end: to, sourceStart: 0,
    volume: 1, replaceSource: true});
  return tracks;
}

function applyAssistant() {
  const proposal = aiReview;
  if (!proposal?.canApply || proposal.revision !== editRevision || busy) return;
  if (proposal.kind === 'image') {
    changeTimeline(() => {
      if (!timeline.length) beginTimeline();
      const segment = timeline[proposal.target.index];
      segment.replacement = proposal.media;
      segment.replacementStart = 0;
    });
  } else if (proposal.kind === 'voice') {
    const tracks = tracksWithVoiceover(proposal);
    if (tracks.length > 16) return message('clip-error', 'Remove an audio track before applying the voiceover.');
    if (timeline.length) commitComposition(() => { audioTracks = tracks; });
    else changeTimeline(() => {
      beginTimeline();
      audioTracks = tracks;
    });
  } else {
    const actions = proposal.actions.filter((action) => action.type !== 'brollPrompt');
    const speedOverrides = new Map(actions.filter((action) => action.type === 'speed').map((action) => [action.index, action.value]));
    const segments = timeline.length ? timeline : [{start, end}];
    const timelineEdits = actions.some((action) => action.type !== 'sourceVolume');
    if (!timelineEdits) {
      commitComposition(() => { sourceVolume = clamp(actions.at(-1).value, 0, 1); });
    } else {
      const speeds = segments.map((segment, index) => speedOverrides.get(index) ?? (segment.speed || 1));
      const lengths = segments.map((segment, index) => (segment.end - segment.start) / speeds[index]);
      if (lengths.some((length) => !Number.isFinite(length) || length < minLength) ||
          lengths.reduce((total, length) => total + length, 0) > maxLength) {
        return message('clip-error', 'This proposal would put the timeline outside its duration limits.');
      }
      changeTimeline(() => {
        if (!timeline.length) beginTimeline();
        end = timelineOffset();
        for (const [index, segment] of timeline.entries()) {
          if (speedOverrides.has(index)) {
            const previous = segmentDuration(segment);
            retimeSegmentContents(timelineOffset(index), previous, lengths[index]);
            segment.speed = speeds[index];
            if (segment.keyframes) segment.keyframes = distinctKeyframes(segment.keyframes
              .map((key) => ({...key, time: key.time * lengths[index] / previous})));
            end = timelineOffset();
          }
          for (const action of actions.filter((item) => item.index === index)) {
            if (action.type === 'color') segment.color = {...segment.color, ...action.value};
            if (action.type === 'transition' && index) segment.transition = action.value.type === 'none' ? undefined : action.value;
          }
        }
        const volume = actions.findLast((action) => action.type === 'sourceVolume');
        if (volume) sourceVolume = clamp(volume.value, 0, 1);
      });
    }
  }
  reviewAssistant(undefined);
  message('notice', 'Proposal applied.');
}

for (const [id, kind] of [['ai-chat', 'chat'], ['ai-broll', 'broll'], ['ai-scene', 'image'], ['ai-voice', 'voice']]) {
  el(id).addEventListener('click', () => requestAssistant(kind));
}
el('ai-provider').addEventListener('change', () => {
  el('ai-consent').checked = false;
  updateAssistant();
});
el('ai-consent').addEventListener('change', updateAssistant);
el('apply-ai').addEventListener('click', applyAssistant);
el('discard-ai').addEventListener('click', () => reviewAssistant(undefined));

function updateTemplateControls() {
  const id = el('template-select').value;
  el('template-name').disabled = busy;
  el('template-select').disabled = busy;
  el('save-template').disabled = busy || !source || end - start < minLength;
  el('apply-template').disabled = busy || !source || !id || end - start < minLength;
  el('delete-template').disabled = busy || !id;
}

async function loadTemplateList(selected) {
  const {templates} = await request('template/list', {});
  const select = el('template-select');
  select.replaceChildren(new Option(templates.length ? 'Choose a template' : 'No saved templates', ''),
    ...templates.map((item) => new Option(item.name, item.id)));
  if (selected && templates.some((item) => item.id === selected)) select.value = selected;
}

function buildTemplate(name) {
  const length = end - start;
  return {
    name, version: 1, framing: el('clip-framing').value, focus: el('clip-focus').value,
    captionStyle: el('caption-style').value, houseStyle: house.style,
    sourceVolume, sourceFadeIn: sourceFadeIn / length, sourceFadeOut: sourceFadeOut / length,
    segments: timeline.map((segment, index) => ({
      speed: segment.speed || 1, color: segment.color, transition: index ? segment.transition : undefined,
      keyframes: segment.keyframes?.map((key) => ({...key, time: key.time / segmentDuration(segment)})),
    })),
    layers: overlays.filter((layer) => layer.kind !== 'image').map((layer) => {
      const {kind, graphic, x, y, width, height, opacity, start: from, end: to, text, sticker, font, color, size, look, colors, shade, shadow, outline, house: ours} = layer;
      return {kind, graphic, x, y, width, height, opacity, text, sticker, font, color, size, look, colors, shade, shadow, outline, house: ours,
        start: clamp(from / length, 0, 1), end: clamp(to / length, 0, 1)};
    }),
  };
}

function applyEditingTemplate(template) {
  if (template?.version !== 1 || !Array.isArray(template.segments) || !Array.isArray(template.layers)) {
    throw new Error('This editing template uses an unsupported format.');
  }
  if (template.layers.length + overlays.filter((layer) => layer.kind === 'image').length > 24) {
    throw new Error('Remove an image or choose a template with fewer than 24 total visual layers.');
  }
  const originalSegments = timeline.length ? timeline : [{start, end}];
  const styles = originalSegments.map((_, index) => template.segments[Math.floor(index * template.segments.length / originalSegments.length)]);
  const nextDurations = originalSegments.map((segment, index) => (segment.end - segment.start) / (styles[index]?.speed || segment.speed || 1));
  const total = nextDurations.reduce((sum, duration) => sum + duration, 0);
  if (nextDurations.some((duration) => duration < minLength || !Number.isFinite(duration)) || total > maxLength) {
    throw new Error('The template’s speeds fall outside this timeline’s duration limits.');
  }
  const applyStyle = () => {
    const duration = template.segments.length ? timelineOffset() : end - start;
    el('clip-framing').value = template.framing;
    el('clip-focus').value = template.focus;
    el('caption-style').value = template.captionStyle;
    sourceVolume = template.sourceVolume;
    sourceFadeIn = round(clamp(template.sourceFadeIn, 0, 1) * duration);
    sourceFadeOut = round(clamp(template.sourceFadeOut, 0, 1) * duration);
    house = {...house, style: template.houseStyle, zooms: undefined, flashes: undefined};
    overlays = [...overlays.filter((layer) => layer.kind === 'image'), ...template.layers.map((layer) => ({
      ...layer, key: crypto.randomUUID(), start: round(layer.start * duration), end: round(layer.end * duration),
    })).filter((layer) => layer.end - layer.start >= .01)];
    selectedOverlay = undefined;
  };
  if (template.segments.length) {
    changeTimeline(() => {
      if (!timeline.length) beginTimeline();
      end = timelineOffset();
      for (const [index, segment] of timeline.entries()) {
        const settings = styles[index];
        retimeSegmentContents(timelineOffset(index), segmentDuration(segment), nextDurations[index]);
        segment.speed = settings.speed;
        segment.color = settings.color;
        segment.transition = index ? settings.transition : undefined;
        segment.keyframes = settings.keyframes ? distinctKeyframes(settings.keyframes.map((key) => ({
          ...key, time: clamp(key.time, 0, 1) * segmentDuration(segment),
        }))) : undefined;
        end = timelineOffset();
      }
      applyStyle();
    });
  } else commitComposition(applyStyle);
  updateFrame();
}

el('template-select').addEventListener('change', updateTemplateControls);
el('template-panel').addEventListener('toggle', (event) => {
  if (!event.target.open || busy) return;
  void task('Loading templates…', async () => {
    await loadTemplateList(el('template-select').value);
    message('notice');
  });
});
el('save-template').addEventListener('click', () => {
  const name = el('template-name').value.trim();
  if (!name) return message('clip-error', 'Enter a template name.');
  void task('Saving the template…', async () => {
    const {id} = await request('template/save', {template: buildTemplate(name)});
    await loadTemplateList(id);
    message('notice', 'Template saved · ' + name);
  });
});
el('apply-template').addEventListener('click', () => {
  const id = el('template-select').value;
  if (!id || !source) return;
  void task('Applying the template…', async () => {
    const {template} = await request('template/load', {id});
    applyEditingTemplate(template);
    message('notice', 'Template applied · ' + template.name);
  });
});
el('delete-template').addEventListener('click', () => {
  const select = el('template-select');
  if (!select.value || !confirm('Delete the template ' + select.selectedOptions[0].textContent + '?')) return;
  void task('Deleting the template…', async () => {
    await request('template/delete', {id: select.value});
    await loadTemplateList();
    message('notice', 'Template deleted.');
  });
});

// Our styles: one click for the title, captions, zooms and sounds. The recipes are in clip-styles.js.
el('house-style').append(...Object.entries(clipStyles.styles).map(([id, style]) => new Option(style.label, id)));
el('caption-style').append(...Object.entries(clipStyles.styles).map(([id, style]) => new Option(style.label, id)));

function showHouse() {
  const style = clipStyles.styles[el('house-style').value];
  for (const id of ['house-style', 'house-keys', 'house-text', 'house-moment', 'house-clear-moment', 'house-apply']) el(id).disabled = busy || !source;
  el('house-remove').disabled = busy || !house.style;
  el('house-undo').disabled = busy || !undoStack.length;
  el('house-text').placeholder = style.title.sample;
  el('house-moment-step').hidden = !style.flash;
  el('house-moment').textContent = style.needsMoment ? 'Mark the pull here' : 'Put a flash here';
  el('house-moment-help').textContent = style.needsMoment ? 'Pause on the moment the card is pulled, then mark it.' : 'Optional: pause on the biggest moment, then mark it.';
  el('house-clear-moment').hidden = !style.flash || house.moment === undefined;
  el('house-moment-value').value = house.moment === undefined ? '' : 'Marked at ' + clock(house.moment - start);
  el('house-apply').textContent = house.style ? 'Update my clip' : 'Make my clip';
  el('house-rules').replaceChildren(...style.rules.map((rule) => {
    const item = document.createElement('li');
    item.textContent = rule;
    return item;
  }));
}

function titleLayer(text, title, from, to, id) {
  const height = title.shade ? title.y * 2 : (title.size * 1.4 * Math.max(2, text.split('\n').length) + 40) / 1920;
  return {key: crypto.randomUUID(), kind: 'title', house: id, text, look: title.look, colors: title.key, shade: title.shade, shadow: title.shadow, outline: title.outline,
    size: title.size, x: 0, y: round(Math.max(0, title.y - height / 2)), width: 1, height: round(height), opacity: 1, start: from, end: to};
}

function applyHouseStyle(id, cues, keys, text) {
  const style = clipStyles.styles[id];
  const length = round(end - start);
  const before = {...timelineSnapshot(), withTracks: true};
  commitComposition(() => {
    house = {...house, style: id, keys, text, zooms: undefined, flashes: undefined};
    if (house.moment !== undefined && (house.moment < start || house.moment >= end)) delete house.moment;
    const styled = clipStyles.chunkCaptions(id, cues, keys, length);
    replaceCaptions(start, end, styled);
    // Only swap out the sounds and titles that a style added. Your own stay.
    const moment = house.moment === undefined ? undefined : round(house.moment - start);
    sfx = [...sfx.filter((effect) => !effect.house || effect.time < start || effect.time >= end),
      ...clipStyles.placeSounds(id, styled, length, moment).map((effect) => ({...effect, time: round(effect.time + start), house: true}))];
    overlays = overlays.filter((layer) => !layer.house);
    if (text) overlays.push(titleLayer(text, style.title, 0, Math.min(length, style.title.seconds || length), id));
    if (style.endLine && length > style.endLine.seconds * 2) {
      overlays.push(titleLayer(style.endLine.text, {...style.endLine, look: 'words'}, round(length - style.endLine.seconds), length, id));
    }
    selectedOverlay = undefined;
    el('clip-framing').value = style.framing;
    el('caption-style').value = id;
  }, before);
  showTracks();
  updateFrame();
}

el('house-style').addEventListener('change', showHouse);
el('house-moment').addEventListener('click', () => {
  if (!source || busy) return;
  house = {...house, moment: round(clamp(playhead, start, Math.max(start, end - .1)))};
  markEdit();
  showHouse();
  refreshPreview();
  if (house.style) message('notice', 'Marked. Click Update my clip to move the sounds too.');
});
el('house-clear-moment').addEventListener('click', () => {
  const {moment, ...rest} = house;
  house = rest;
  markEdit();
  showHouse();
  refreshPreview();
});
el('house-undo').addEventListener('click', () => restoreTimeline(undoStack, redoStack));
el('house-remove').addEventListener('click', () => {
  const before = {...timelineSnapshot(), withTracks: true};
  commitComposition(() => {
    const {moment} = house;
    house = moment === undefined ? {} : {moment};
    sfx = sfx.filter((effect) => !effect.house);
    overlays = overlays.filter((layer) => !layer.house);
    captions = captions.map((cue) => ({...cue, text: clipStyles.plain(cue.text)}));
    el('caption-style').value = 'bold';
    if (el('clip-framing').value === 'stage') el('clip-framing').value = 'fit';
  }, before);
  showTracks();
  updateFrame();
});
el('house-apply').addEventListener('click', () => {
  if (!source || busy) return;
  const id = el('house-style').value;
  const keys = el('house-keys').value.trim();
  const text = el('house-text').value.trim();
  if (clipStyles.styles[id].needsMoment && !(house.moment >= start && house.moment < end)) {
    return message('clip-error', 'Pause on the pull and click Mark the pull here first. The flash and sounds land there.');
  }
  void task('Making your clip…', async () => {
    let cues = relativeCaptions();
    let heard = true;
    if (!cues.length && source.hasAudio !== false) {
      message('notice', 'Listening and writing the captions. This can take a minute…');
      if (previewDirty) await assembleTimelinePreview();
      if (source.hasAudio) cues = (await request('words', {id: source.id, start, end, names: keys})).captions;
      heard = cues.length > 0;
    }
    applyHouseStyle(id, cues, keys, text);
    message('notice', heard ? 'Your clip is ready. Check the names in the captions, then click Export.' :
      'Your clip is ready. No speech was found, so it has no captions.');
    seek(start);
    if (!previewDirty || live) void video.play().catch(() => {});
  });
});

const projectDialog = el('clip-project-dialog');
let savingProject = false;
function showProjectDialog(save) {
  savingProject = save;
  const label = save ? 'Name project' : 'Open project';
  el('clip-project-title').textContent = label;
  el('clip-project-submit').textContent = label;
  el('clip-project-select-label').hidden = save;
  el('clip-project-name-label').hidden = !save;
  el('clip-project-id').required = !save;
  el('clip-project-name').required = save;
  projectDialog.showModal();
}

el('save-clip-project').addEventListener('click', () => {
  el('clip-project-name').value = projectName || originalSource.name || 'Clipping project';
  showProjectDialog(true);
});

async function storeProject(name) {
  const media = originalSource;
  const revision = editRevision;
  const result = await request('project/save', {id: projectId, project: {
    name, named: Boolean(projectName), originalSource, ...timelineSnapshot(),
    clipTitle: el('clip-title').value,
    framing: el('clip-framing').value, focus: el('clip-focus').value, captionStyle: el('caption-style').value,
  }});
  if (originalSource !== media) return;
  projectId = result.id;
  markSaved(revision);
}

function saveClippingProject(name) {
  void task('Saving the clipping project…', async () => {
    await autosaving;
    projectName = name;
    await storeProject(name);
    showSaveState('Saved');
    message('notice', 'Project saved · ' + name);
  });
}

// Work is saved a few seconds after each change, so nothing is lost when the page closes.
let autosaving;
function showSaveState(text) {
  el('save-state').value = text;
  el('save-state').hidden = !text;
}

function autosave() {
  if (!source) return showSaveState('');
  if (busy || autosaving || !hasPendingEdits()) return;
  const name = projectName || el('clip-title').value.trim() || clipStyles.plain(house.text || '').replace(/\s+/gu, ' ').trim() || originalSource.name || 'Clipping project';
  autosaving = storeProject(name).then(() => showSaveState('Saved'), () => showSaveState('Not saved'))
    .finally(() => { autosaving = undefined; });
}
setInterval(autosave, 2500);
document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });

el('open-clip-project').addEventListener('click', () => {
  void task('Loading saved projects…', async () => {
    const {projects} = await request('project/list', {});
    if (!projects.length) return message('notice', 'No saved clipping projects yet.');
    el('clip-project-id').replaceChildren(...projects.map((project) => new Option(project.name || 'Clipping project', project.id)));
    if (projects.some((project) => project.id === projectId)) el('clip-project-id').value = projectId;
    message('notice');
    showProjectDialog(false);
  });
});
el('close-clip-project').addEventListener('click', () => projectDialog.close());
el('clip-project-form').addEventListener('submit', (event) => {
  event.preventDefault();
  if (savingProject) {
    const name = el('clip-project-name').value.trim();
    if (!name) return;
    projectDialog.close();
    saveClippingProject(name);
    return;
  }
  const id = el('clip-project-id').value.trim();
  if (!id || (hasPendingEdits() && !confirm('Open a project and discard unsaved edits?'))) return;
  projectDialog.close();
  openClippingProject(id);
});

function openClippingProject(id) {
  void task('Opening the clipping project…', async () => {
    await autosaving;
    await stylesReady;
    const result = await request('project/load', {id});
    const project = result.project;
    if (!project?.originalSource?.id || !Array.isArray(project.timeline)) throw new Error('This project does not contain a clipping session.');
    resetTimeline(project.originalSource);
    el('clip-title').value = project.clipTitle || '';
    ({timeline, selectedSegment, captions, sfx, start, end} = project);
    ({overlays = [], audioTracks = [], sourceVolume = 1, sourceFadeIn = 0, sourceFadeOut = 0, selectedOverlay, house = {}, notes = []} = project);
    projectId = result.id;
    projectName = project.named === false ? undefined : project.name || originalSource.name || 'Clipping project';
    transcriptMoments = [];
    message('transcript-note');
    el('clip-framing').value = project.framing;
    el('clip-focus').value = project.focus;
    el('caption-style').value = project.captionStyle;
    el('empty-preview').hidden = true;
    frame.hidden = false;
    frame.style.setProperty('--source-ratio', originalSource.width + '/' + originalSource.height);
    el('house-style').value = house.style || el('house-style').value;
    el('house-keys').value = house.keys || '';
    el('house-text').value = house.text || '';
    updateTimelinePreview();
    updateFrame();
    markSaved();
    showSaveState('Saved');
    message('notice', 'Project opened · ' + (project.name || 'Clipping project'));
  });
}

async function openShortHandoff() {
  const path = new URLSearchParams(location.search).get('video');
  if (!path) return;
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin || !/^\/Exports\/[^/]+\/[^/]+\.mp4$/i.test(url.pathname) || url.search || url.hash) return;
  try {
    message('notice', 'Loading the exported Short…');
    const response = await fetch(url);
    if (!response.ok) throw new Error('The exported Short could not be opened.');
    const media = await response.blob();
    await openFile(new File([media], decodeURIComponent(url.pathname.split('/').at(-1)), {type: 'video/mp4'}));
  } catch (error) {
    message('notice');
    message('clip-error', error.message);
  }
}

status();
refreshPreview();
// Titles are drawn on a canvas, so draw them again once the fonts are in.
void Promise.all(['Anton', 'Luckiest Guy', 'Montserrat ExtraBold'].map((name) => document.fonts.load('60px "' + name + '"')))
  .then(() => { showComposition(); refreshPreview(); }).catch(() => {});
new ResizeObserver(() => {
  refreshPreview();
  Array.from(el('visual-preview').children).forEach((item, index) => placeLayer(item, overlays[index]));
}).observe(frame);
void openShortHandoff();

