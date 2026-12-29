'use strict';

// Our house editing styles. Plain rules and numbers, no AI: the browser uses this file for the preview
// and clip-engine.cjs uses it for the export, so both always follow the same recipe.
// Positions are fractions of the frame. Sizes are pixels on a 1080 px wide frame.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.clipStyles = factory();
})(typeof self === 'object' ? self : this, () => {
  const styles = {
    football: {
      label: 'Football (CLASH)', framing: 'crop',
      caption: { font: 'Anton', file: 'Anton.ttf', size: 92, color: '#ffffff', key: ['#39ff5c'], outline: 6,
        y: .625, upper: true, words: 4, letters: 17, pop: false },
      title: { look: 'box', y: .445, size: 62, seconds: 3, sample: 'Derrick Henry\nisn\'t A tier?! 😳' },
      punch: 1.12, sounds: 'football',
      rules: ['White title box for the first 3 seconds, then only captions.',
        'Green on names, tiers and numbers. Boom, whoosh and ding only, never the bonk.',
        'Tag @Clash.HoH and point to the full episode in your post.'],
    },
    modo: {
      label: 'Modo Rips', framing: 'crop', needsMoment: true,
      caption: { font: 'Luckiest Guy', file: 'LuckiestGuy.ttf', size: 128, color: '#ffffff',
        key: ['#ffe600', '#22ff2e', '#19e3ff', '#ff3b3b'], outline: 10, y: .62, upper: true, words: 1, letters: 14, pop: true },
      title: { look: 'words', y: .117, size: 70, shade: true, outline: 'all', key: ['#ffe600', '#22ff2e', '#e8202a'],
        sample: '*One* pull and he did\n*THIS* with his *POPCORN* 🍿' },
      entrance: true, push: .06, flash: '#28eb1e', sounds: 'modo', grade: 'eq=contrast=1.08:saturation=1.25:gamma=1.12,unsharp=5:5:0.6',
      rules: ['Aim for about 9 seconds, with the pull at 4 to 7 seconds.',
        'Show the rip, the pull and the crowd. Use only official Modo Rips footage.',
        'Never write Pokemon, and never promise wins or free money. No ticking sounds.'],
    },
    jordan: {
      label: 'Jordan Welch', framing: 'crop',
      caption: { font: 'Montserrat ExtraBold', file: 'Montserrat.ttf', size: 64, color: '#ffffff', key: ['#2ba6ff'],
        outline: 5, y: .56, upper: false, words: 4, letters: 21, pop: false },
      title: { look: 'words', y: .1625, size: 55, shadow: true, key: ['#2ba6ff'], sample: 'FROM *7 CENTS* TO\n*$480K* A MONTH' },
      endLine: { text: 'Full video: *Jordan Welch* on YouTube', y: .81, size: 38, shadow: true, seconds: 4.3, key: ['#2ba6ff'] },
      punch: 1.2, sounds: 'money',
      rules: ['Use only the supplied Jordan Welch footage. No unrelated B-roll.',
        'The rules say no unrelated music, so check the listing before you add a beat or an AI voice.',
        'Cash register on the biggest number, the softer buy sound on smaller ones.'],
    },
    arbiter: {
      label: 'Arbiter (square)', framing: 'stage',
      caption: { font: 'Luckiest Guy', file: 'LuckiestGuy.ttf', size: 108, color: '#ffffff',
        key: ['#22ff2e', '#ffe600', '#19e3ff', '#ff9a1f'], outline: 9, y: .589, upper: true, words: 1, letters: 14, pop: true },
      title: { look: 'words', y: .164, size: 72, outline: 'red', key: ['#22ff2e', '#e8202a', '#ffe600'], sample: '*DERRICK HENRY* only got\n*B TIER?!* 😭' },
      entrance: true, push: .05, flash: '#1eeb28', sounds: 'arbiter',
      grade: 'eq=contrast=1.10:saturation=1.32:brightness=0.01,unsharp=5:5:1.1',
      rules: ['Aim for 7 to 15 seconds, with a new shot every 1 to 2 seconds.',
        'Square picture on black, title above it, one word at a time.',
        'One or two flashes only, on the words that matter most.'],
    },
  };
  // Real sounds from our past edits. The files are in style-sounds.
  const sounds = { boom: 'Boom', swoosh: 'Whoosh (ours)', bell: 'Ding (ours)', vineboom: 'Vine Boom', cash: 'Cash register',
    buy: 'Buy', riser: 'Riser' };
  const riserLength = 1.85;
  const round = (value) => Math.round(value * 1000) / 1000;
  const strong = new Set(('best worst greatest never ever every only nobody insane crazy impossible million billion thousand hundred ' +
    'millionaire billionaire bankrupt broke dollars cents free first last wow').split(' '));
  const plain = (text) => text.replaceAll('*', '');
  const bare = (word) => plain(word).toLowerCase().replace(/[’]/gu, '\'').replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu, '');

  // "*HIGH B* honestly" becomes [{text: 'HIGH B', key: true}, {text: ' honestly', key: false}].
  function parts(text) {
    return text.split('*').map((piece, index) => ({ text: piece, key: index % 2 === 1 })).filter((piece) => piece.text);
  }

  function lookText(id, text) {
    const { upper } = styles[id].caption;
    return upper ? text.toUpperCase().replace(/[.,;:]+(?=[\s*]|$)/gu, '') : text.replace(/[.,;:]+(?=\**$)/gu, '');
  }

  function keyPhrases(input) {
    return String(input || '').split(/[,\n]/u).map((phrase) => phrase.trim().split(/\s+/u).map(bare).filter(Boolean))
      .filter((phrase) => phrase.length).sort((a, b) => b.length - a.length);
  }

  // Whisper captions arrive one word at a time. Longer lines get their time shared out by word length.
  function splitWords(cues) {
    return cues.flatMap((cue) => {
      const texts = plain(cue.text).split(/\s+/u).filter(Boolean);
      const sizes = texts.map((text) => text.length + 1.2);
      const total = sizes.reduce((sum, size) => sum + size, 0);
      let at = cue.start;
      return texts.map((text, index) => {
        const word = { text, start: at, end: at + (cue.end - cue.start) * sizes[index] / total };
        at = word.end;
        return word;
      });
    });
  }

  function isNumber(text) { return /\d/u.test(text) || /^\$/u.test(text); }

  // Group words that must stay together: your key phrases first, then full names said mid-sentence.
  function groupWords(words, phrases) {
    const groups = [];
    for (let index = 0; index < words.length;) {
      const phrase = phrases.find((list) => list.every((text, offset) => words[index + offset] && bare(words[index + offset].text) === text));
      let count = 1;
      let weight = 0;
      if (phrase) { count = phrase.length; weight = 3; } else {
        const name = (word) => word && /^\p{Lu}\p{Ll}/u.test(word.text) && !/^I['’]/u.test(word.text);
        const opens = index === 0 || /[.!?]["']?$/u.test(words[index - 1].text);
        if (!opens && name(words[index]) && !/[.,!?;:]$/u.test(words[index].text) && name(words[index + 1])) { count = 2; weight = 1; }
        else if (isNumber(words[index].text)) {
          weight = 2;
          if (words[index + 1] && /^(?:yards?|million|billion|thousand|hundred|percent|dollars?|cents?|bucks|years?)$/u
            .test(bare(words[index + 1].text))) count = 2;
        } else if (strong.has(bare(words[index].text))) weight = 1;
      }
      groups.push({ words: words.slice(index, index + count), weight });
      index += count;
    }
    return groups;
  }

  function chunkCaptions(id, cues, keys = '', length = Infinity) {
    const look = styles[id].caption;
    const words = splitWords([...cues].sort((a, b) => a.start - b.start));
    const lines = [];
    let line;
    const size = (item) => plain(lookText(id, item.words.map((word) => word.text).join(' '))).length;
    for (const group of groupWords(words, keyPhrases(keys))) {
      // One-word styles show a phrase word by word and keep its color.
      const items = look.words === 1 ? group.words.map((word) => ({ words: [word], weight: group.weight })) : [group];
      for (const item of items) {
        const last = line?.words.at(-1);
        const fits = line && look.words > 1 && !item.weight && !line.weight && line.words.length + item.words.length <= look.words &&
          size({ words: [...line.words, ...item.words] }) <= look.letters && !/[.,!?;:]["']?$/u.test(last.text) &&
          item.words[0].start - last.end < .35;
        if (fits) line.words.push(...item.words);
        else lines.push(line = { words: [...item.words], weight: item.weight });
      }
    }
    let sinceKey = 9;
    const result = lines.map((item, index) => {
      // Your own key words always get color. The automatic ones are spaced out so color keeps its meaning.
      const key = item.weight === 3 || (item.weight === 2 && sinceKey >= 1) || (item.weight > 0 && (sinceKey >= 2 || (look.words === 1 && sinceKey === 0)));
      sinceKey = key ? 0 : sinceKey + 1;
      const text = item.words.map((word) => word.text).join(' ');
      const next = lines[index + 1]?.words[0].start;
      const end = item.words.at(-1).end;
      return { start: item.words[0].start, end: next === undefined ? end + .4 : next - end < .45 ? next : end + .2, text: key ? `*${text}*` : text };
    });
    for (let index = 1; index < result.length; index++) {
      // Keep every caption up for at least three frames.
      const before = result[index - 1];
      if (before.end - before.start < .1) before.end = result[index].start = before.start + .1;
      if (result[index].end < result[index].start) result[index].end = result[index].start;
    }
    return result.map((cue) => ({ ...cue, start: round(cue.start), end: round(Math.min(length, cue.end)) }))
      .filter((cue) => cue.end - cue.start >= .01);
  }

  const keyed = (cues) => cues.filter((cue) => cue.text.includes('*'));

  function amount(text) {
    const match = /\$?\s?(\d[\d,]*(?:\.\d+)?)\s*(k|m|b|thousand|million|billion|mil)?\b/iu.exec(plain(text));
    if (!match) return 0;
    const scale = { k: 1e3, thousand: 1e3, m: 1e6, mil: 1e6, million: 1e6, b: 1e9, billion: 1e9 };
    return Number(match[1].replaceAll(',', '')) * (scale[match[2]?.toLowerCase()] || 1);
  }

  const isMoney = (text) => /\$|\b(?:dollars?|cents?|bucks|million|billion|penny|money|paid|revenue)\b/iu.test(plain(text));

  function placeSounds(id, cues, length, moment) {
    const list = [];
    const add = (type, time, volume) => {
      if (time >= 0 && time < length - .05) list.push({ type, time: round(time), volume });
    };
    const kind = styles[id].sounds;
    if (kind === 'none') return list;
    if (kind === 'football') {
      const cycle = [['boom', .3], ['swoosh', .45], ['bell', .25], ['swoosh', .45]];
      let previous = -9;
      for (const cue of keyed(cues)) {
        if (cue.start - previous < 1.6 || list.length === 8) continue;
        const [type, volume] = cycle[list.length % cycle.length];
        add(type, cue.start, volume);
        previous = cue.start;
      }
    } else if (kind === 'money') {
      add('boom', 0, .15);
      const money = cues.filter((cue) => isMoney(cue.text));
      const biggest = money.reduce((best, cue) => (!best || amount(cue.text) > amount(best.text) ? cue : best), undefined);
      let previous = -9;
      for (const cue of money) {
        if (cue !== biggest && (cue.start - previous < 1.3 || Math.abs(cue.start - biggest.start) < 1.3)) continue;
        if (cue === biggest) add('cash', Math.max(0, cue.start - .1), .55);
        else add('buy', cue.start, .3);
        previous = cue.start;
      }
    } else if (kind === 'modo') {
      add('swoosh', 0, .35);
      if (moment !== undefined) {
        if (moment >= riserLength) add('riser', moment - riserLength, .35);
        add('boom', moment, .35);
        add('vineboom', moment, .8);
        add('cash', moment + .8, .55);
        add('buy', moment + 1.6, .35);
      }
    } else {
      add('swoosh', 0, .4);
      for (const { time } of flashes(id, cues, length, moment)) add('boom', time, .3);
    }
    return list.sort((a, b) => a.time - b.time);
  }

  function flashes(id, cues, length, moment) {
    const color = styles[id].flash;
    if (!color) return [];
    if (moment !== undefined) return moment < length ? [{ time: round(moment), color }] : [];
    if (styles[id].needsMoment) return [];
    const keys = keyed(cues).filter((cue) => cue.start > 1);
    const picks = [keys[0], keys.at(-1)].filter(Boolean);
    return picks.filter((cue, index) => !index || cue.start - picks[0].start > 3).map((cue) => ({ time: cue.start, color }));
  }

  // Everything the export adds to the picture, worked out from the captions as they are now.
  function finish(id, cues, length, moment) {
    const { punch = 1, push = 0, entrance = false } = styles[id];
    const cuts = [0];
    for (const cue of cues) if (cue.start - cuts.at(-1) >= 1.2 && length - cue.start > .6) cuts.push(cue.start);
    if (moment !== undefined && moment > 0 && moment < length) {
      const near = cuts.findIndex((time) => time && Math.abs(time - moment) < .6);
      if (near > 0) cuts[near] = moment;
      else { cuts.push(moment); cuts.sort((a, b) => a - b); }
    }
    const zooms = cuts.map((start, index) => {
      const from = index % 2 ? punch : 1;
      return { start: round(start), end: round(cuts[index + 1] ?? length), from, to: round(from + push) };
    }).filter((zoom) => zoom.end > zoom.start && (zoom.from !== 1 || zoom.to !== 1));
    return { style: id, entrance, zooms, flashes: flashes(id, cues, length, moment) };
  }

  function zoomAt(zooms, time) {
    const zoom = zooms.find((item) => time >= item.start && time < item.end);
    return zoom ? zoom.from + (zoom.to - zoom.from) * (time - zoom.start) / (zoom.end - zoom.start) : 1;
  }

  return { styles, sounds, parts, plain, lookText, splitWords, chunkCaptions, placeSounds, finish, zoomAt };
});
