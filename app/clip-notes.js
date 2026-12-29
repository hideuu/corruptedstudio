'use strict';

// Notes on the timeline and extra footage. A note marks a few seconds and says what to change there.
// Studio does the simple ones. The rest goes to an AI of your choice as one request. See clip-notes.cjs.

// Runs an edit on the video track. If it cannot finish, nothing changes.
function tryTimeline(edit) {
  const before = timelineSnapshot();
  const redo = redoStack;
  try {
    changeTimeline(edit);
  } catch (error) {
    undoStack.pop();
    redoStack = redo;
    ({timeline, selectedSegment, captions, sfx, start, end, overlays, audioTracks, house, notes, selectedOverlay} = before);
    updateTimelinePreview();
    throw error;
  }
}

// Cuts the video at a time and returns the number of the piece that starts there.
function splitInPlace(time) {
  if (time <= .001) return 0;
  if (time >= timelineOffset() - .001) return timeline.length;
  const index = segmentAt(time);
  const segment = timeline[index];
  const speed = segment.speed || 1;
  const offset = round(time - timelineOffset(index));
  const duration = segmentDuration(segment);
  const least = Math.max(minLength, minLength / speed);
  if (offset < least) return index;
  if (offset > duration - least) return index + 1;
  if (timeline.length >= maxSegments) throw new Error('The timeline is full. It holds ' + maxSegments + ' video pieces. Delete one first.');
  const split = round(segment.start + offset * speed);
  timeline.splice(index, 1, {...segment, end: split, keyframes: sliceKeyframes(segment, 0, offset)}, {
    ...segment, start: split, replacementStart: round((segment.replacementStart || 0) + offset * speed),
    keyframes: sliceKeyframes(segment, offset, duration), transition: undefined,
  });
  return index + 1;
}

function piecesBetween(from, to) {
  const first = splitInPlace(from);
  const last = splitInPlace(to);
  if (last <= first) throw new Error('That part is too short to change.');
  return [first, last];
}

function cutPart(from, to) {
  const [first, last] = piecesBetween(from, to);
  if (last - first === timeline.length) throw new Error('That would cut the whole clip.');
  const titles = overlays;
  const length = timelineOffset();
  cutTimelineInterval(timelineOffset(first), timelineOffset(last));
  timeline.splice(first, last - first);
  end = timelineOffset();
  pinTitles(titles, length, timelineOffset());
}

function speedPart(from, to, speed) {
  const [first, last] = piecesBetween(from, to);
  for (let index = first; index < last; index++) {
    const segment = timeline[index];
    const duration = segmentDuration(segment);
    const next = (segment.end - segment.start) / speed;
    if (next < minLength || timelineOffset() - duration + next > maxLength) throw new Error('That speed makes the clip too short or longer than ' + maxLength + ' seconds.');
    retimeSegmentContents(timelineOffset(index), duration, next);
    if (segment.keyframes) segment.keyframes = distinctKeyframes(segment.keyframes.map((key) => ({...key, time: key.time * next / duration})));
    segment.speed = speed;
    end = timelineOffset();
  }
}

// Shows a picture or another video for a few seconds while the voice keeps playing. Pictures move in slowly.
function coverPart(media, from, to, fileStart = 0) {
  const left = media.kind === 'video' ? media.duration - fileStart : Infinity;
  if (left < minLength) throw new Error('The footage ends before that time.');
  const until = Math.min(to, round(from + left));
  const [first, last] = piecesBetween(from, until);
  const zero = timelineOffset(first);
  const whole = Math.max(.1, timelineOffset(last) - zero);
  let played = fileStart;
  for (let index = first; index < last; index++) {
    const segment = timeline[index];
    const at = timelineOffset(index) - zero;
    const duration = segmentDuration(segment);
    const scale = (time) => round(1 + .12 * time / whole);
    segment.replacement = media;
    segment.replacementStart = round(played);
    segment.cover = true;
    segment.keyframes = media.kind === 'image' ? [{time: 0, x: .5, y: .5, scale: scale(at)}, {time: round(duration), x: .5, y: .5, scale: scale(at + duration)}] : undefined;
    played += segment.end - segment.start;
  }
  selectedSegment = first;
  return [zero, round(zero + whole)];
}

const jordanFootage = () => (house.style || el('house-style').value) === 'jordan' ? ' Jordan Welch does not want unrelated footage, so only show what he talks about.' : '';
el('dock-broll').addEventListener('click', () => el('broll-file').click());
el('broll-file').addEventListener('change', (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file || !source || busy) return;
  const at = round(clamp(playhead - start, 0, Math.max(0, clipLength() - 1)));
  void task('Importing the footage…', async () => {
    const media = await uploadMedia(file);
    if (media.kind === 'audio') throw new Error('Choose a video or a picture.');
    let shown;
    tryTimeline(() => {
      if (!timeline.length) beginTimeline();
      shown = coverPart(media, at, Math.min(timelineOffset(), at + 3));
    });
    dockSelection = {kind: 'segment', ref: timeline[selectedSegment]};
    seek(shown[0]);
    message('notice', 'Your footage covers ' + clock(shown[0]) + ' to ' + clock(shown[1]) + '. The voice keeps playing. Press play to see it.' + jordanFootage());
  });
});

// Notes
function addNote(text = '') {
  if (!source || busy) return undefined;
  if (notes.length >= 24) { message('clip-error', 'Use at most 24 notes at a time.'); return undefined; }
  const length = clipLength();
  const picked = selectedItem();
  const at = picked && picked.kind !== 'note' && picked.kind !== 'segment' ? picked.from : round(clamp(playhead - start, 0, Math.max(0, length - .5)));
  const to = picked && picked.kind !== 'note' && picked.kind !== 'segment' && picked.to - picked.from >= .5 ? picked.to : at + 2;
  const note = {key: crypto.randomUUID(), number: Math.max(0, ...notes.map((item) => item.number)) + 1, start: at, end: round(Math.min(length, to)), text};
  commitDock(() => { notes.push(note); });
  dockSelection = {kind: 'note', ref: note};
  selectedOverlay = undefined;
  openTool('notes');
  queueDock();
  return note;
}

function typeInNote() {
  requestAnimationFrame(() => requestAnimationFrame(() => el('dock-inspector').querySelector('textarea')?.focus()));
}

function showNotes() {
  el('dock-note').disabled = el('add-note').disabled = busy || !source;
  el('speak-note').disabled = !recorder && (busy || !source);
  el('dock-broll').disabled = busy || !source;
  const written = notes.filter((note) => note.text.trim());
  const simple = written.filter((note) => clipNoteRules.simple(note.text));
  el('notes-empty').hidden = Boolean(notes.length);
  el('notes-send').hidden = !notes.length;
  el('do-notes').hidden = !simple.length;
  el('do-notes').textContent = 'Do ' + (simple.length === written.length ? (simple.length === 1 ? 'it' : 'them all') : simple.length === 1 ? 'the simple one' : 'the ' + simple.length + ' simple ones') + ' now, without AI';
  for (const id of ['do-notes', 'copy-notes', 'paste-notes']) el(id).disabled = busy || !written.length;
  el('notes-list').replaceChildren(...[...notes].sort((a, b) => a.start - b.start).map((note) => {
    const button = makeButton('', () => {
      const item = dockItems.find((entry) => entry.ref === note);
      if (item) selectDock(item);
      seek(start + note.start + .001);
      typeInNote();
    });
    const time = document.createElement('b');
    time.textContent = clock(note.start) + ' ';
    button.append(time, note.text.trim() || 'Empty note');
    button.setAttribute('aria-pressed', String(dockSelection?.ref === note));
    return button;
  }));
}

// Puts changes from a note into the edit. Each one stays inside its note. Returns how many were made and what went wrong.
function applyNoteChanges(changes) {
  const problems = [];
  const done = new Set();
  let made = 0;
  const placed = changes.flatMap((change) => {
    const note = notes.find((item) => item.key === change.note);
    if (!note) return [];
    const last = Math.min(note.end, clipLength());
    const from = round(clamp(note.start + change.from, note.start, last));
    return [{...change, from, to: round(clamp(note.start + change.to, from, last))}];
  });
  const structural = placed.filter((change) => ['cut', 'speed'].includes(change.do)).sort((a, b) => b.from - a.from);
  const cover = placed.filter((change) => change.do === 'broll');
  const run = (change, edit) => {
    try { edit(); made++; done.add(change.note); }
    catch (error) { problems.push(error.message); }
  };
  const edit = () => {
    const zero = timeline.length ? 0 : start;
    const overlap = (from, to, change) => from < change.to - .01 && to > change.from + .01;
    for (const change of placed) {
      if (structural.includes(change) || cover.includes(change)) continue;
      run(change, () => {
        const {from, to} = change;
        if (change.do === 'zoom') {
          ownLooks();
          // Older zooms make room for this one.
          house.zooms = house.zooms.flatMap((zoom) => overlap(zoom.start, zoom.end, change) ?
            [{...zoom, end: from}, {...zoom, start: to}].filter((part) => part.end - part.start >= .3) : [zoom]);
          house.zooms.push({start: from, end: to, from: change.fromAmount ?? change.amount, to: change.amount});
          house.zooms.sort((a, b) => a.start - b.start);
        } else if (change.do === 'flash') {
          ownLooks();
          if (house.flashes.length >= 12) throw new Error('Use at most 12 flashes.');
          house.flashes.push({time: Math.min(from, round(clipLength() - .1)), color: change.color || clipStyles.styles[house.style]?.flash || '#ffffff'});
        } else if (change.do === 'sound') {
          if (selectedEffects().length >= 32) throw new Error('Use at most 32 sound effects.');
          sfx.push({time: round(zero + Math.min(from, clipLength() - .06)), type: change.type, volume: change.volume ?? .35});
        } else if (change.do === 'caption') {
          const shared = (cue) => Math.min(cue.end - zero, to) - Math.max(cue.start - zero, from);
          const best = captions.filter((cue) => shared(cue) > .01).sort((a, b) => shared(b) - shared(a))[0];
          if (best) best.text = change.text;
          else captions.push({start: round(zero + from), end: round(zero + Math.max(to, from + .3)), text: change.text});
        } else if (change.do === 'title') {
          const title = overlays.find((layer) => layer.house && overlap(layer.start, layer.end, change)) || overlays.find((layer) => layer.house);
          if (!title) throw new Error('There is no title to change. Make your clip first.');
          title.text = change.text;
          house = {...house, text: change.text};
          el('house-text').value = change.text;
        } else if (change.do === 'text' || change.do === 'graphic') {
          if (overlays.length >= 16) throw new Error('Use at most 16 titles, texts and graphics.');
          if (change.do === 'graphic') addGraphic(change.graphic, change);
          else overlays.push(titleLayer(change.text, {look: 'words', y: change.y ?? .2, size: 84, key: [change.color || '#ffe600'], outline: 'all'}, from, to));
        } else if (change.do === 'remove') {
          if (change.what === 'caption') captions = captions.filter((cue) => !overlap(cue.start - zero, cue.end - zero, change));
          else if (change.what === 'sound') sfx = sfx.filter((effect) => effect.time - zero < from - .01 || effect.time - zero > to);
          else if (change.what === 'text') overlays = overlays.filter((layer) => !overlap(layer.start, layer.end, change));
          else {
            ownLooks();
            if (change.what === 'zoom') house.zooms = house.zooms.filter((zoom) => !overlap(zoom.start, zoom.end, change));
            else house.flashes = house.flashes.filter((flash) => flash.time < from - .01 || flash.time > to);
          }
        }
      });
    }
    if (cover.length || structural.length) {
      if (!timeline.length) beginTimeline();
      for (const change of cover) run(change, () => coverPart(change.media, change.from, change.to, change.fileStart));
      for (const change of structural) run(change, () => change.do === 'cut' ? cutPart(change.from, change.to) : speedPart(change.from, change.to, change.value));
    }
    notes = notes.filter((note) => !done.has(note.key));
    dockSelection = undefined;
    selectedSegment = clamp(selectedSegment, 0, Math.max(0, timeline.length - 1));
  };
  const at = Math.min(...placed.map((change) => change.from));
  if (!placed.length) return {made, problems};
  if (cover.length || structural.length) tryTimeline(edit);
  else commitDock(edit);
  seek(start + clamp(at, 0, Math.max(0, clipLength() - .05)));
  return {made, problems};
}

function tellNoteResult({made, problems}, extra = '') {
  if (!made) message('notice');
  else message('notice', made + (made === 1 ? ' change' : ' changes') + ' made. Play it to check, or click undo to bring it back.' + (extra ? ' ' + extra : ''));
  if (problems.length) message('clip-error', [...new Set(problems)].join(' '));
}

function doSimpleNotes(list) {
  const changes = list.flatMap((note) => (clipNoteRules.simple(note.text) || []).map((change) => ({...change, note: note.key, from: 0, to: round(note.end - note.start)})));
  if (changes.length) tellNoteResult(applyNoteChanges(changes));
}

// The AI reads the saved project, so save first.
async function saveForNotes() {
  await autosaving;
  if (hasPendingEdits() || !projectId) {
    await storeProject(projectName || originalSource.name || 'Clipping project');
    showSaveState('Saved');
  }
}

el('dock-note').addEventListener('click', () => { if (addNote()) typeInNote(); });
el('add-note').addEventListener('click', () => { if (addNote()) typeInNote(); });
el('do-notes').addEventListener('click', () => doSimpleNotes(notes));
el('copy-notes').addEventListener('click', () => {
  if (!source || busy) return;
  // The browser only allows copying right after a click, so give it the text as a promise.
  let ready;
  const text = new Promise((resolve, reject) => { ready = {resolve, reject}; });
  text.catch(() => {});
  const copied = navigator.clipboard.write([new ClipboardItem({'text/plain': text.then((value) => new Blob([value], {type: 'text/plain'}))})]);
  copied.catch(() => {});
  void task('Preparing your notes…', async () => {
    let requested;
    try {
      await saveForNotes();
      requested = (await request('notes/request', {id: projectId})).text;
      ready.resolve(requested);
    } catch (error) { ready.reject(error); throw error; }
    try { await copied; }
    catch {
      el('notes-answer').value = requested;
      el('notes-answer-box').open = true;
      el('notes-answer').select();
      throw new Error('The browser blocked copying. The request is in the box on the left. Press Ctrl+C to copy it.');
    }
    waitingFor = projectId;
    el('notes-waiting').hidden = false;
    message('notice', 'Copied. Paste it into Claude Code, Codex or any AI chat.');
  });
});
el('paste-notes').addEventListener('click', () => {
  const text = el('notes-answer').value;
  if (!text.trim() || !source || busy) return;
  void task('Checking the answer…', async () => {
    await saveForNotes();
    const answer = await request('notes/answer', {id: projectId, text});
    finishAnswer(answer);
    el('notes-answer').value = '';
    el('notes-answer-box').open = false;
  });
});

function finishAnswer(answer) {
  if (!answer.changes.length) return message('notice', answer.message || 'The AI made no changes.');
  tellNoteResult(applyNoteChanges(answer.changes), answer.message);
  el('notes-waiting').hidden = !notes.some((note) => note.text.trim());
}

// Look for an answer that Claude Code or Codex sent, while this project has open notes.
let waitingFor;
let checkingNotes = false;
setInterval(async () => {
  if (busy || dockDrag || dockTyping || checkingNotes || !projectId || !notes.length) return;
  checkingNotes = true;
  const id = projectId;
  try {
    const {answer} = await request('notes/check', {id});
    if (!answer || projectId !== id || busy || dockDrag || dockTyping) return;
    try { finishAnswer(answer); }
    catch (error) { message('clip-error', error.message); }
    finally { await request('notes/done', {id}); }
  } catch { /* Try again in a moment. */ } finally { checkingNotes = false; }
}, 3000);

// Speak a note. The recording is turned into text on this computer and is not kept.
let recorder;
function stopRecording() { if (recorder?.state === 'recording') recorder.stop(); }
el('speak-note').addEventListener('click', async () => {
  if (recorder) return stopRecording();
  if (!source || busy) return;
  video.pause();
  let microphone;
  try { microphone = await navigator.mediaDevices.getUserMedia({audio: true}); }
  catch { return message('clip-error', 'Studio could not use the microphone. Allow it in the browser, next to the page address.'); }
  const selected = selectedItem();
  const target = selected?.kind === 'note' && !selected.ref.text.trim() ? selected.ref : undefined;
  const key = target?.key;
  const chunks = [];
  recorder = new MediaRecorder(microphone);
  recorder.addEventListener('dataavailable', (event) => chunks.push(event.data));
  const limit = setTimeout(stopRecording, 45000);
  recorder.addEventListener('stop', () => {
    clearTimeout(limit);
    for (const track of microphone.getTracks()) track.stop();
    recorder = undefined;
    el('speak-note').textContent = 'Speak a note';
    el('speak-note').classList.remove('recording');
    void task('Writing down your note…', async () => {
      const {text} = await request('notes/voice', new Blob(chunks, {type: 'audio/webm'}), {'Content-Type': 'audio/webm'});
      if (!text) throw new Error('Studio did not hear any words. Try again a little closer to the microphone.');
      busy = false;
      const note = notes.find((item) => item.key === key);
      if (note) commitDock(() => { note.text = text.slice(0, 500); });
      else addNote(text.slice(0, 500));
      message('notice', 'Note written. Check the words.');
    });
  });
  recorder.start();
  el('speak-note').textContent = 'Stop and write it down';
  el('speak-note').classList.add('recording');
});
showNotes();
