'use strict';

const frameSize = 48 * 28 * 3;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const round = (time) => Math.round(time * 100) / 100;

// Sampled RGB comparisons detect color changes that a luminance-only difference can miss.
// Keep only two tiny frames and the derived metrics, regardless of video resolution.
function frameAnalyzer() {
  const samples = [];
  let frame = Buffer.alloc(frameSize);
  let previous = Buffer.alloc(frameSize);
  let offset = 0;

  function finishFrame() {
    let difference = 0;
    let changed = 0;
    if (samples.length) {
      for (let index = 0; index < frame.length; index += 3) {
        const delta = (Math.abs(frame[index] - previous[index]) +
          Math.abs(frame[index + 1] - previous[index + 1]) +
          Math.abs(frame[index + 2] - previous[index + 2])) / 765;
        difference += delta;
        changed += Number(delta > .07);
      }
      difference /= frame.length / 3;
      changed /= frame.length / 3;
    }
    const cut = difference > .17 && changed > .55;
    // Cuts are measured separately so a single edit does not masquerade as continuous movement.
    const motion = cut ? 0 : clamp((difference - .003) / .065) * .55 + clamp(changed / .32) * .45;
    samples.push({ motion, cut });
    [frame, previous] = [previous, frame];
    offset = 0;
  }

  function add(chunk) {
    let index = 0;
    while (index < chunk.length) {
      const count = Math.min(frameSize - offset, chunk.length - index);
      chunk.copy(frame, offset, index, index + count);
      index += count;
      offset += count;
      if (offset === frameSize) finishFrame();
    }
  }
  return { add, samples };
}

function prefix(values) {
  const totals = [0];
  for (const value of values) totals.push(totals.at(-1) + value);
  return totals;
}

function rankScenes(duration, energy, maxLevel, scenes) {
  if (duration <= 15) {
    return [{ start: 0, end: round(duration), reason: 'Entire source is short enough for a clip', score: null, visual: false }];
  }
  // A quarter-second timeline aligns the audio bins with the half-second video samples.
  const ticks = Math.ceil(duration * 4);
  const activeFloor = Math.max(.0018, maxLevel * .11);
  const levels = Array.from({ length: ticks }, (_, index) => maxLevel > .001 ? clamp((energy[index] ?? 0) / maxLevel) : 0);
  const active = Array.from({ length: ticks }, (_, index) => Number((energy[index] ?? 0) >= activeFloor));
  const motion = prefix(Array.from({ length: ticks }, (_, index) => scenes[Math.floor(index / 2)]?.motion ?? 0));
  const cuts = prefix(Array.from({ length: ticks }, (_, index) => Number(index % 2 === 0 && scenes[index / 2]?.cut)));
  const audioLevels = prefix(levels);
  const audioActive = prefix(active);
  const average = (values, start, end) => (values[end] - values[start]) / (end - start);

  const standard = Math.min(duration, duration < 45 ? 24 : 32);
  const minimum = Math.min(16, duration * .72);
  const windows = new Set([0, Math.max(0, ticks - Math.round(standard * 4))]);
  for (let start = 0; start + minimum * 4 <= ticks; start += 12) windows.add(start);
  for (const [index, sample] of scenes.entries()) {
    if (sample.cut) windows.add(Math.max(0, index * 2 - 4));
  }

  // Find a nearby scene transition or audio pause for a cleaner trim.
  function boundary(target, isStart) {
    if (target === 0 || target >= ticks) return clamp(target, 0, ticks);
    let best = target;
    let bestCost = Infinity;
    for (let at = Math.max(1, target - 8); at <= Math.min(ticks - 1, target + 8); at++) {
      const cut = at % 2 === 0 && scenes[at / 2]?.cut;
      const pause = maxLevel > .001 && !active[at] && active[at + (isStart ? 1 : -1)];
      if (!cut && !pause) continue;
      const cost = Math.abs(target - at) + (cut ? 0 : 2);
      if (cost < bestCost) { best = at; bestCost = cost; }
    }
    return best;
  }

  const candidates = [];
  for (const target of windows) {
    const start = boundary(target, true);
    const end = boundary(Math.min(ticks, target + Math.round(standard * 4)), false);
    const finish = Math.min(duration, end / 4);
    if (finish - start / 4 < minimum) continue;
    const opening = Math.min(end, start + 12);
    const share = average(audioActive, start, end);
    const strength = average(audioLevels, start, end);
    const audioHook = average(audioLevels, start, opening);
    const movement = average(motion, start, end);
    const sceneChanges = cuts[end] - cuts[start];
    const movementHook = average(motion, start, opening);
    const openingCut = cuts[opening] - cuts[start];
    if (share < .12 && movement < .025 && !sceneChanges) continue;

    const audio = .55 * share + .25 * strength + .20 * audioHook;
    const visual = clamp(.65 * movement + .25 * movementHook + .30 * clamp(sceneChanges / 3) + .10 * Number(openingCut > 0));
    // Any activity can drive a highlight on its own. A second active modality boosts its score.
    const score = Math.round(100 * clamp(Math.max(audio, visual) * .78 + Math.min(audio, visual) * .22));
    const visualSignal = movement >= .025 || sceneChanges > 0;
    const audioSignal = share >= .12;
    let reason;
    if (visualSignal && audioSignal) {
      reason = sceneChanges ? 'Scene changes with active audio' : 'Visible movement with active audio';
    } else if (visualSignal) {
      reason = sceneChanges ? `${sceneChanges === 1 ? 'A scene change' : `${sceneChanges} scene changes`} with visual activity` : 'Visible movement in a quiet section';
    } else {
      reason = audioHook > strength * 1.25 ? 'Strong audio opening' : 'Sustained audio activity';
    }
    candidates.push({ start: round(start / 4), end: round(finish), reason, score, visual: visualSignal });
  }

  const selected = [];
  candidates.sort((a, b) => b.score - a.score || a.start - b.start);
  for (const candidate of candidates) {
    if (selected.some((other) => candidate.start < other.end && other.start < candidate.end)) continue;
    selected.push(candidate);
    if (selected.length === 8) break;
  }
  return selected;
}

module.exports = { frameAnalyzer, rankScenes };
