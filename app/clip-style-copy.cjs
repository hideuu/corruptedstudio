'use strict';

// Reads the look of a finished video, on this computer and without AI: where the captions sit, their size,
// colors and rhythm, the title, the layout, zooms, flashes and pace. The result is a style like the ones
// in clip-styles.js. It copies the look only. No picture, sound or text from the video is kept.
const path = require('node:path');
const { spawn } = require('node:child_process');

const ffmpeg = path.join(__dirname, 'ffmpeg.exe');
const readable = ['-protocol_whitelist', 'file,pipe', '-format_whitelist',
  'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,mpeg,mpegts,flv'];
const longest = 60;
const round = (value, digits = 3) => Number(value.toFixed(digits));

function median(values, part = .5) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))];
}

// Decode small raw frames and hand them over one at a time.
function eachFrame(file, { width, height, fps, start, duration }, onFrame) {
  return new Promise((resolve, reject) => {
    const size = width * height * 3;
    const child = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-ss', String(start), ...readable,
      '-i', path.resolve(file), '-t', String(duration), '-map', '0:v:0', '-an', '-sn', '-dn',
      '-vf', `fps=${fps},scale=${width}:${height}:flags=area,format=rgb24`, '-f', 'rawvideo', 'pipe:1'],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const timer = setTimeout(() => child.kill(), 240_000);
    let frame = Buffer.allocUnsafe(size);
    let filled = 0;
    let index = 0;
    let log = '';
    let failure;
    child.stderr.on('data', (chunk) => { log = (log + chunk).slice(-2000); });
    child.stdout.on('data', (chunk) => {
      if (failure) return;
      try {
        for (let at = 0; at < chunk.length;) {
          const count = Math.min(size - filled, chunk.length - at);
          chunk.copy(frame, filled, at, at + count);
          filled += count;
          at += count;
          if (filled === size) { onFrame(frame, index++); filled = 0; }
        }
      } catch (error) { failure = error; child.kill(); }
    });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (failure) reject(failure);
      else if (code !== 0 || !index) reject(new Error('Studio could not read the frames of this video.', { cause: new Error(log) }));
      else resolve(index);
    });
  });
}

// Mark flat bright letters that have a dark edge on both sides, or dark letters on white.
function letterMask(frame, width, height, inverse) {
  const mask = new Uint8Array(width * height);
  const widest = Math.round(Math.min(width, height) * .13);
  for (let y = 0; y < height; y++) {
    let lastEdge = -99;
    let lastWhite = -99;
    let runKind = 0;
    let runStart = -1;
    let opened = false;
    let gap = 0;
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 3;
      const r = frame[at], g = frame[at + 1], b = frame[at + 2];
      const high = r > g ? (r > b ? r : b) : g > b ? g : b;
      const low = r < g ? (r < b ? r : b) : g < b ? g : b;
      const dark = high < (inverse ? 90 : 118);
      const white = low > 188;
      const vivid = !inverse && !white && high > 165 && high - low > 105;
      const kind = inverse ? (dark ? 1 : 0) : white ? 1 : vivid ? 2 : 0;
      // A red word with a white outline counts too, so the other bright kind is an edge as well.
      const edge = inverse ? white : dark || (runKind === 2 && white);
      const fill = kind && (runStart < 0 || kind === runKind);
      if (fill) {
        if (runStart < 0) { runStart = x; runKind = kind; opened = x - (kind === 2 ? Math.max(lastEdge, lastWhite) : lastEdge) <= 4; }
        gap = 0;
      } else if (runStart >= 0) {
        gap++;
        if (edge || gap > 3) {
          const runEnd = x - gap;
          if (edge && opened && runEnd - runStart + 1 <= widest) mask.fill(1, y * width + runStart, y * width + runEnd + 1);
          runStart = -1;
          gap = 0;
        }
      }
      if (inverse ? white : dark) lastEdge = x;
      if (white) lastWhite = x;
    }
  }
  return mask;
}

function letters(mask, frame, width, height) {
  const found = [];
  const stack = [];
  const unit = Math.min(width, height);
  for (let first = 0; first < mask.length; first++) {
    if (mask[first] !== 1) continue;
    let x0 = width, x1 = 0, y0 = height, y1 = 0, area = 0;
    const pixels = [];
    mask[first] = 2;
    stack.push(first);
    while (stack.length) {
      const at = stack.pop();
      const x = at % width;
      const y = (at - x) / width;
      area++;
      pixels.push(at);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x && mask[at - 1] === 1) { mask[at - 1] = 2; stack.push(at - 1); }
      if (x < width - 1 && mask[at + 1] === 1) { mask[at + 1] = 2; stack.push(at + 1); }
      if (y && mask[at - width] === 1) { mask[at - width] = 2; stack.push(at - width); }
      if (y < height - 1 && mask[at + width] === 1) { mask[at + width] = 2; stack.push(at + width); }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (h < unit * .018 || h > unit * .2 || w > h * 1.9 || area < w * h * .22) continue;
    let r = 0, g = 0, b = 0;
    for (const at of pixels) { r += frame[at * 3]; g += frame[at * 3 + 1]; b += frame[at * 3 + 2]; }
    found.push({ x0, x1, y0, y1, w, h, area, color: [r / area, g / area, b / area] });
  }
  return found;
}

// Put letters that sit side by side on one line.
function textLines(found, width) {
  const lines = [];
  for (const letter of found.sort((a, b) => a.x0 - b.x0)) {
    const line = lines.filter((item) => {
      const last = item.at(-1);
      const tall = Math.max(last.h, letter.h);
      const shared = Math.min(last.y1, letter.y1) - Math.max(last.y0, letter.y0);
      return shared > Math.min(last.h, letter.h) * .6 && Math.min(last.h, letter.h) > tall * .5 &&
        letter.x0 - last.x1 < tall * .9 && letter.x0 >= last.x0;
    }).sort((a, b) => b.at(-1).x1 - a.at(-1).x1)[0];
    if (line) line.push(letter); else lines.push([letter]);
  }
  // A busy background can swallow a letter, so join pieces of one line across a small hole.
  const joined = [];
  for (const line of lines.filter((item) => item.length > 1).sort((a, b) => a[0].x0 - b[0].x0)) {
    const high = median(line.map((item) => item.h), .8);
    const before = joined.find((item) => {
      const last = item.at(-1);
      const other = median(item.map((letter) => letter.h), .8);
      return line[0].x0 > last.x1 && line[0].x0 - last.x1 < Math.max(high, other) * 2.6 && Math.min(high, other) > Math.max(high, other) * .7 &&
        Math.abs(median(item.map((letter) => letter.y1)) - median(line.map((letter) => letter.y1))) < high * .16;
    });
    if (before) before.push(...line); else joined.push([...line]);
  }
  return joined.map((line) => {
    const x0 = Math.min(...line.map((item) => item.x0));
    const x1 = Math.max(...line.map((item) => item.x1));
    // A comma or a scrap of background must not stretch the line.
    const y0 = median(line.map((item) => item.y0), .2);
    const y1 = median(line.map((item) => item.y1), .7);
    return { letters: line, x0, x1, y0, y1, h: y1 - y0 + 1, center: (x0 + x1) / 2 / width };
  });
}

function hue([r, g, b]) {
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  if (high - low < 70) return -1;
  const step = high === r ? (g - b) / (high - low) : high === g ? 2 + (b - r) / (high - low) : 4 + (r - g) / (high - low);
  return (step * 60 + 360) % 360;
}

const hex = (color) => '#' + color.map((value) => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0')).join('');


const fonts = {
  Anton: { file: 'Anton.ttf', cap: .86, wide: .45 },
  'Luckiest Guy': { file: 'LuckiestGuy.ttf', cap: .714, wide: .66 },
  'Montserrat ExtraBold': { file: 'Montserrat.ttf', cap: .7, wide: .68 },
};

function wordCount(line, space) {
  let count = 1;
  for (let index = 1; index < line.letters.length; index++) {
    if (line.letters[index].x0 - line.letters[index - 1].x1 > line.h * space) count++;
  }
  return count;
}

// Lines at the same height in the picture belong together.
function rows(lines) {
  const groups = [];
  for (const line of [...lines].sort((a, b) => a.y - b.y)) {
    const group = groups.at(-1);
    if (group && line.y - group.y / group.lines.length < .014) { group.lines.push(line); group.y += line.y; }
    else groups.push({ y: line.y, lines: [line] });
  }
  return groups.map((group) => {
    const list = group.lines.sort((a, b) => a.time - b.time);
    const spells = [];
    for (const line of list) {
      const last = spells.at(-1);
      const same = last && line.time - last.end < .35 && Math.abs(line.x0 - last.line.x0) < 6 && Math.abs(line.x1 - last.line.x1) < 6;
      if (same) { last.end = line.time; last.count++; }
      else spells.push({ start: line.time, end: line.time, line, count: 1 });
    }
    return { y: median(list.map((line) => line.y)), h: median(list.map((line) => line.h)), lines: list, spells };
  });
}

// Small letters come in two heights. Return the height of a capital, and whether everything is in capitals.
function capitals(lines) {
  const tops = [];
  const ratios = [];
  for (const line of lines) {
    const tall = median(line.letters.map((letter) => letter.h), .9);
    tops.push(tall);
    ratios.push(...line.letters.map((letter) => letter.h / tall).filter((value) => value > .6));
  }
  return { upper: ratios.filter((value) => value < .85).length < ratios.length * .28, h: median(tops) };
}

function colorsOf(lines) {
  const names = new Map();
  for (const line of lines) {
    const hues = line.letters.map((letter) => hue(letter.color));
    const seen = new Set();
    line.letters.forEach((letter, index) => {
      const name = hues[index] < 0 ? 'white' : String(Math.round(hues[index] / 24) % 15);
      if (seen.has(name)) return;
      const members = line.letters.filter((_item, at) => (hues[at] < 0 ? 'white' : String(Math.round(hues[at] / 24) % 15)) === name);
      seen.add(name);
      if (members.length < Math.min(2, line.letters.length)) return;
      const entry = names.get(name) || { colors: [], share: 0 };
      entry.share += members.length / line.letters.length;
      entry.colors.push(...members.map((item) => item.color));
      names.set(name, entry);
    });
  }
  return [...names].map(([name, { colors, share }]) => ({
    name, share: share / lines.length,
    color: hex([0, 1, 2].map((channel) => {
      const values = colors.map((color) => color[channel]);
      const middle = median(values);
      // Edges and compression pull a pure color toward the middle, so push it back out.
      return middle > 238 ? 255 : middle;
    })),
  })).sort((a, b) => b.share - a.share);
}

function readCaptions(groups, seconds) {
  const scored = groups.map((group) => {
    const centered = group.lines.filter((line) => Math.abs(line.center - .5) < .045);
    return centered.length < 6 ? undefined : rows(centered)[0];
  }).filter(Boolean).filter((group) => group.spells.length >= 3 && group.lines.length >= 6).map((group) => {
    const middles = group.spells.map(({ line }) => (line.x0 + line.x1) / 2);
    const middle = median(middles);
    const steady = middles.filter((value) => Math.abs(value - middle) < 5).length / middles.length;
    const widths = new Set(group.spells.map(({ line }) => Math.round((line.x1 - line.x0) / 8)));
    const letters = median(group.lines.map((line) => line.letters.length));
    return { group, score: steady * widths.size * Math.min(1, letters / 3) * Math.min(1, group.h / 16) };
  }).sort((a, b) => b.score - a.score);
  if (!scored.length || scored[0].score < 2.5) return undefined;
  return { ...scored[0].group, sure: scored[0].score / Math.max(3, seconds / 4) };
}

function captionLook(row, height, unit) {
  const typical = row.lines.filter((line) => Math.abs(line.h - row.h) <= row.h * .12);
  const { upper, h } = capitals(typical);
  const full = typical.flatMap((line) => line.letters).filter((letter) => letter.h > row.h * .6);
  const shape = median(full.map((letter) => letter.w / letter.h));
  // Narrow letters mean Anton, wide and heavy ones Luckiest Guy, wide and lighter ones Montserrat.
  const heavy = median(full.map((letter) => letter.area / (letter.w * letter.h)));
  const font = upper && shape < .62 ? 'Anton' : upper && heavy > .665 ? 'Luckiest Guy' : 'Montserrat ExtraBold';
  const spells = row.spells.filter((spell) => spell.count > 1 || row.spells.length < 6).map((spell) => spell.line);
  const colors = colorsOf(spells.length ? spells : typical);
  // White with colored words is the usual look, so white wins unless one color clearly leads.
  const hues = colors.filter((item) => item.name !== 'white' && item.share >= .1);
  const white = colors.find((item) => item.name === 'white');
  const main = colors[0].name !== 'white' && colors[0].share < .6 && (white?.share > .08 || hues.length > 1) ?
    white || { name: 'white', color: '#ffffff' } : colors[0];
  const keys = colors.filter((item) => item.share >= .035 && item !== main).slice(0, 4).map((item) => item.color);
  const counts = (spells.length ? spells : typical).map((line) => wordCount(line, font === 'Montserrat ExtraBold' ? .4 : .3));
  const single = counts.filter((count) => count === 1).length / counts.length > .45;
  const words = single ? 1 : Math.max(2, Math.min(6, median(counts, .8)));
  const size = Math.round(h * unit / fonts[font].cap);
  const odd = row.lines.filter((line) => Math.abs(line.h - row.h) > row.h * .08 && Math.abs(line.y - row.y) < .006).length / row.lines.length;
  return {
    font, file: fonts[font].file, size,
    color: main.color, key: keys.length ? keys : [main.color], // Over a dark background the edge cannot be told apart, so keep it in proportion.
    outline: Math.max(3, Math.round(Math.min(median(typical.map((line) => line.edge), .3) * unit, size * .1))),
    y: round(row.y), upper, words, letters: words === 1 ? 14 : Math.max(8, Math.min(30, Math.round(median(typical.map((line) => line.x1 - line.x0), .95) * unit / (size * fonts[font].wide)))),
    pop: words <= 2 && odd > .1,
  };
}

function readTitle(groups, caption, seconds, unit, height) {
  const lasting = groups.flatMap((group) => {
    if (caption && Math.abs(group.y - caption.y) < .02) return [];
    if (group.h < 17) return [];
    // Join the readings of one title even when a busy background hides it now and then.
    const first = group.lines[0].time;
    const early = group.lines.filter((line) => Math.abs(line.x1 - line.x0 - (group.spells[0].line.x1 - group.spells[0].line.x0)) < 14);
    const last = early.at(-1).time;
    const seen = early.length / Math.max(1, (last - first) * 10 + 1);
    if (first > .8 || last - first < 1.2 || seen < .35) return [];
    return [{ ...group, last, lines: early }];
  }).sort((a, b) => b.h * b.lines.length - a.h * a.lines.length);
  if (!lasting.length) return undefined;
  const best = lasting[0];
  const lines = lasting.filter((group) => group.box === best.box && Math.abs(group.last - best.last) < 1 &&
    Math.abs(group.y - best.y) * height < best.h * 5 && group.h > best.h * .55);
  const colors = colorsOf(lines.flatMap((group) => group.lines));
  const keys = best.box ? [] : colors.filter((item) => item.name !== 'white' && item.share > .08).slice(0, 3).map((item) => item.color);
  const y = (Math.min(...lines.map((group) => group.y)) + Math.max(...lines.map((group) => group.y))) / 2;
  return {
    look: best.box ? 'box' : 'words', y: round(y), size: Math.max(30, Math.min(110, Math.round(capitals(best.lines).h * unit / .7))),
    ...(best.box ? {} : { outline: 'all', key: keys.length ? keys : ['#ffffff'] }),
    ...(best.last > seconds - .7 ? {} : { seconds: round(Math.max(1.5, best.last), 1) }),
  };
}

// Compare two small gray pictures while one is enlarged around the point that Studio zooms on.
function likeness(before, after, width, height, scale) {
  let sumA = 0, sumB = 0, sumAA = 0, sumBB = 0, sumAB = 0, count = 0;
  const middleX = width / 2;
  const middleY = height * .4;
  for (let y = Math.round(height * .06); y < height * .54; y += 2) {
    for (let x = 4; x < width - 4; x += 2) {
      const fromX = middleX + (x - middleX) / scale;
      const fromY = middleY + (y - middleY) / scale;
      const left = Math.floor(fromX), top = Math.floor(fromY);
      const dx = fromX - left, dy = fromY - top;
      const at = top * width + left;
      const a = (before[at] * (1 - dx) + before[at + 1] * dx) * (1 - dy) + (before[at + width] * (1 - dx) + before[at + width + 1] * dx) * dy;
      const b = after[y * width + x];
      sumA += a; sumB += b; sumAA += a * a; sumBB += b * b; sumAB += a * b; count++;
    }
  }
  const spread = Math.sqrt((sumAA - sumA * sumA / count) * (sumBB - sumB * sumB / count));
  return spread ? (sumAB - sumA * sumB / count) / spread : 0;
}

function bestZoom(before, after, width, height, scales) {
  let best = { scale: 1, match: likeness(before, after, width, height, 1) };
  const still = best.match;
  for (const scale of scales) {
    const out = likeness(before, after, width, height, scale);
    if (out > best.match) best = { scale, match: out };
    const back = likeness(after, before, width, height, scale);
    if (back > best.match) best = { scale: 1 / scale, match: back };
  }
  return { ...best, gain: best.match - still };
}

async function readMotion(file, { width, height, start, duration }) {
  const fps = 30;
  const grays = [];
  const stats = [];
  let chroma = 0;
  await eachFrame(file, { width, height, fps, start, duration }, (frame) => {
    const gray = new Uint8Array(width * height);
    let colorful = 0;
    const bins = new Map();
    for (let at = 0, from = 0; at < gray.length; at++, from += 3) {
      const red = frame[from], green = frame[from + 1], blue = frame[from + 2];
      const value = (red * 77 + green * 150 + blue * 29) >> 8;
      gray[at] = value;
      colorful += Math.max(red, green, blue) - Math.min(red, green, blue);
      if (at >= gray.length * .24 && at < gray.length * .76 && at % 3 === 0) {
        const bin = (red >> 5) << 6 | (green >> 5) << 3 | blue >> 5;
        const entry = bins.get(bin) || [0, 0, 0, 0];
        entry[0]++; entry[1] += red; entry[2] += green; entry[3] += blue;
        bins.set(bin, entry);
      }
    }
    const count = gray.length;
    const flat = [...bins.values()].sort((one, other) => other[0] - one[0])[0];
    // How dark and how sharp the top and bottom edges are, which gives the layout away.
    const bands = [[.02, .2], [.4, .6], [.82, .98]].map(([from, to]) => {
      let dark = 0, detail = 0, total = 0;
      for (let y = Math.floor(height * from); y < height * to; y++) {
        for (let x = 1; x < width; x++) {
          const at = y * width + x;
          if (gray[at] < 20) dark++;
          detail += Math.abs(gray[at] - gray[at - 1]);
          total++;
        }
      }
      return { dark: dark / total, detail: detail / total };
    });
    chroma += colorful / count;
    grays.push(gray);
    stats.push({ color: flat.slice(1).map((value) => value / flat[0]), flat: flat[0] / (count * .52 / 3), bands });
  });
  const differences = grays.map((gray, index) => {
    if (!index) return 0;
    let sum = 0;
    for (let at = 0; at < gray.length; at += 3) sum += Math.abs(gray[at] - grays[index - 1][at]);
    return sum / (gray.length / 3);
  });
  const flashes = [];
  // One color covers most of the picture for a moment, and did not just before or after.
  for (let index = 4; index < stats.length - 2; index++) {
    const { color, flat } = stats[index];
    const [before, after] = [stats[index - 4], stats[Math.min(stats.length - 1, index + 18)]];
    const vivid = Math.max(...color) > 150 && (Math.max(...color) - Math.min(...color) > 90 || Math.min(...color) > 215);
    const other = (item) => item.flat < .4 || Math.max(...color.map((value, channel) => Math.abs(value - item.color[channel]))) > 80;
    if (flat > .5 && vivid && other(before) && other(after) && !(flashes.length && index / fps - flashes.at(-1).time < .8)) {
      const peak = stats.slice(index, index + 4).sort((one, other) => other.flat - one.flat)[0];
      flashes.push({ time: index / fps, color: peak.color });
    }
  }
  const cuts = [];
  for (let index = 2; index < differences.length - 2; index++) {
    const around = Math.max(1.2, median(differences.slice(Math.max(1, index - 8), index + 9)));
    if (differences[index] < 9 || differences[index] < around * 3.2) continue;
    if (cuts.length && index - cuts.at(-1).index < 6) continue;
    if (flashes.some((flash) => Math.abs(flash.time - index / fps) < .5)) { cuts.push({ index, shot: true }); continue; }
    const zoom = bestZoom(grays[index - 1], grays[index], width, height, [1.04, 1.07, 1.1, 1.12, 1.15, 1.2, 1.25, 1.3, 1.4]);
    cuts.push({ index, zoom, shot: !(zoom.match > .8 && zoom.gain > .06) });
  }
  const jumps = cuts.filter((cut) => !cut.shot).map((cut) => Math.max(cut.zoom.scale, 1 / cut.zoom.scale));
  const pushes = [];
  const edges = [0, ...cuts.map((cut) => cut.index), grays.length];
  for (let index = 1; index < edges.length; index++) {
    const from = edges[index - 1] + 2;
    const to = edges[index] - 3;
    if (to - from < 24) continue;
    const far = Math.min(to, from + 45);
    const zoom = bestZoom(grays[from], grays[far], width, height, [1.01, 1.02, 1.03, 1.04, 1.05, 1.06, 1.08, 1.1]);
    if (zoom.match > .75) pushes.push(zoom.scale);
  }
  const band = (index, key) => median(stats.map((item) => item.bands[index][key]));
  return { flashes, cuts, jumps, pushes, chroma: chroma / stats.length, seconds: grays.length / fps,
    layout: { dark: Math.min(band(0, 'dark'), band(2, 'dark')), blur: Math.max(band(0, 'detail'), band(2, 'detail')) / Math.max(.1, band(1, 'detail')) } };
}

async function readStyle(file, media) {
  const short = Math.min(media.width, media.height);
  const even = (value) => Math.max(2, Math.round(value / 2) * 2);
  const size = (target) => ({ width: even(media.width * target / short), height: even(media.height * target / short) });
  const { width, height } = size(540);
  const duration = Math.min(longest, media.duration);
  const start = 0;
  const lines = [];
  const text = eachFrame(file, { width, height, fps: 10, start, duration: Math.min(40, duration) }, (frame, index) => {
    for (const box of [false, true]) {
      for (const line of textLines(letters(letterMask(frame, width, height, box), frame, width, height), width)) {
        if (Math.abs(line.center - .5) > .12 || line.h < 10) continue;
        // White just above and below the line means a white box. That also sorts out the holes inside letters.
        let white = 0, around = 0;
        for (const y of [Math.round(line.y0 - line.h * .3), Math.round(line.y1 + line.h * .3)]) {
          if (y < 0 || y >= height) continue;
          for (let x = line.x0; x <= line.x1; x += 2) {
            const at = (y * width + x) * 3;
            if (Math.min(frame[at], frame[at + 1], frame[at + 2]) > 205) white++;
            around++;
          }
        }
        if (box !== white > around * .7) continue;
        const edges = [];
        for (let y = Math.round(line.y0 + line.h * .2); y < line.y1 - line.h * .2; y += 2) {
          const row = y * width;
          let x = line.x0 - 1;
          while (x > line.x0 - 24 && x > 0 && Math.max(frame[(row + x) * 3], frame[(row + x) * 3 + 1], frame[(row + x) * 3 + 2]) > 150) x--;
          let dark = 0;
          while (x > 0 && dark < 14 && Math.max(frame[(row + x) * 3], frame[(row + x) * 3 + 1], frame[(row + x) * 3 + 2]) < 90) { x--; dark++; }
          if (dark) edges.push(dark);
        }
        lines.push({ ...line, box, time: index / 10, y: (line.y0 + line.y1) / 2 / height, edge: edges.length ? median(edges) : 0 });
      }
    }
  });
  const [, motion] = await Promise.all([text, readMotion(file, { ...size(180), start, duration })]);
  const plain = rows(lines.filter((line) => !line.box));
  const boxed = rows(lines.filter((line) => line.box)).map((row) => ({ ...row, box: true }));
  return { motion, plain, boxed, duration, width, height, unit: 1080 / 540 };
}

const limit = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const tint = (value, fallback) => /^#[0-9a-f]{6}$/iu.test(value) ? value.toLowerCase() : fallback;
const soundSets = ['none', 'football', 'money', 'arbiter'];

// A saved style only holds these numbers and choices. Everything else is dropped.
function cleanStyle(input) {
  const { caption = {}, title = {} } = input || {};
  const font = Object.hasOwn(fonts, caption.font) ? caption.font : 'Montserrat ExtraBold';
  const colors = (list, fallback) => {
    const found = (Array.isArray(list) ? list : []).map((value) => tint(value)).filter(Boolean).slice(0, 4);
    return found.length ? found : [fallback];
  };
  const color = tint(caption.color, '#ffffff');
  const words = Math.round(limit(caption.words, 1, 6, 3));
  const box = title.look === 'box';
  const label = String(input?.label || '').replace(/[\u0000-\u001F\u007F]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 40) || 'My style';
  return {
    label, custom: true, framing: ['crop', 'fit', 'stage'].includes(input?.framing) ? input.framing : 'crop',
    caption: { font, file: fonts[font].file, size: Math.round(limit(caption.size, 30, 170, 80)), color, key: colors(caption.key, color),
      outline: Math.round(limit(caption.outline, 0, 16, 6)), y: round(limit(caption.y, .08, .92, .62)), upper: caption.upper === true,
      words, letters: Math.round(limit(caption.letters, 6, 32, words === 1 ? 14 : 18)), pop: caption.pop === true },
    title: { look: box ? 'box' : 'words', y: round(limit(title.y, .05, .9, .12)), size: Math.round(limit(title.size, 30, 110, 60)),
      key: colors(title.key, '#ffffff'), ...(box ? {} : { outline: 'all' }),
      ...(Number.isFinite(title.seconds) ? { seconds: round(limit(title.seconds, 1, 30, 3), 1) } : {}), sample: 'Your title\ngoes here 😳' },
    ...(input?.punch > 1.01 ? { punch: round(limit(input.punch, 1.02, 1.4, 1.12), 2) } : {}),
    ...(input?.push > .005 ? { push: round(limit(input.push, .01, .15, .05), 2) } : {}),
    ...(tint(input?.flash) ? { flash: tint(input.flash) } : {}),
    ...(input?.strong === true ? { strong: true, grade: 'eq=contrast=1.08:saturation=1.25,unsharp=5:5:0.6' } : {}),
    sounds: soundSets.includes(input?.sounds) ? input.sounds : 'none',
    rules: ['You copied this look from another video. Check the rules of the campaign you are clipping for before you post.',
      'It copies the look only. Music and sounds from the other video are not copied.'],
  };
}

function describe(result) {
  const { motion, plain, boxed, duration, width, height, unit } = result;
  const groups = [...plain, ...boxed];
  const row = readCaptions(plain, duration);
  const caption = row && captionLook(row, height, unit);
  const title = readTitle(groups, row, duration, unit, height);
  const punches = motion.jumps.filter((value) => value >= 1.04);
  const slow = motion.pushes.filter((value) => value > 1.015);
  const { dark, blur } = motion.layout;
  const tall = height > width * 1.2;
  const framing = tall && dark > .8 ? 'stage' : tall && blur < .3 && dark < .5 ? 'fit' : 'crop';
  const shots = motion.cuts.filter((cut) => cut.shot).length;
  return {
    style: {
      framing, caption, title, punch: punches.length > 1 ? median(punches) : 1,
      push: slow.length > 1 && slow.length >= motion.pushes.length / 2 ? median(slow) - 1 : 0,
      flash: motion.flashes.length ? hex(motion.flashes[0].color) : undefined, sounds: 'none',
    },
    found: { captions: Boolean(caption), title: Boolean(title), tall, flashes: motion.flashes.length, zooms: punches.length,
      shot: shots ? round(motion.seconds / (shots + 1), 1) : null },
    // A moment that shows the captions, for the picture next to your copy.
    moment: row ? row.spells.sort((a, b) => b.count - a.count)[0].line.time : Math.min(1, duration / 2),
  };
}

function picture(file, time) {
  return new Promise((resolve) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-ss', String(time), ...readable, '-i', path.resolve(file),
      '-frames:v', '1', '-vf', 'scale=400:-2', '-q:v', '4', '-f', 'mjpeg', 'pipe:1'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('error', () => resolve(''));
    child.on('close', () => resolve(Buffer.concat(chunks).toString('base64')));
  });
}

async function copyStyle(file, media) {
  if (!(media.duration >= 2)) throw new Error('Choose a video of at least 2 seconds.');
  const { style, found, moment } = describe(await readStyle(file, media));
  return { style: cleanStyle(style), found, picture: await picture(file, moment) };
}

module.exports = { copyStyle, cleanStyle, describe, readStyle, median };
