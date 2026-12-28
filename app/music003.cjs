const fs = require('node:fs');
const path = require('node:path');

const sampleRate = 48000;
const beat = 0.5;
const duration = 24;
const frameCount = sampleRate * duration;
const left = new Float32Array(frameCount);
const right = new Float32Array(frameCount);
const tau = 2 * Math.PI;
let seed = 103;

function noise() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}

function mix(startBeat, length, gain, pan, sample) {
  const start = Math.round(startBeat * beat * sampleRate);
  const end = Math.min(start + Math.round(length * sampleRate), frameCount);
  const leftGain = gain * Math.sqrt((1 - pan) / 2);
  const rightGain = gain * Math.sqrt((1 + pan) / 2);
  for (let frame = start; frame < end; frame++) {
    const value = sample((frame - start) / sampleRate);
    left[frame] += value * leftGain;
    right[frame] += value * rightGain;
  }
}

function tone(start, length, note, gain, pan, type) {
  const frequency = 440 * 2 ** ((note - 69) / 12);
  mix(start, length, gain, pan, (t) => {
    const phase = tau * frequency * t;
    const attack = Math.min(1, t / 0.006);
    const release = Math.min(1, (length - t) / 0.025);
    if (type === 'bass') {
      return attack * release * Math.exp(-6 * t) *
        (Math.sin(phase) + 0.19 * Math.sin(2 * phase) + 0.06 * Math.sin(3 * phase));
    }
    const accent = type === 'lead' ? 0.22 : 0.13;
    const shimmer = accent * Math.sin(3 * phase) * Math.exp(-11 * t);
    return attack * release * Math.exp(-(type === 'lead' ? 9 : 13) * t) *
      (0.83 * Math.sin(phase) + shimmer + 0.06 * Math.sin(5 * phase) * Math.exp(-18 * t));
  });
}

function kick(start, gain = 0.22) {
  mix(start, 0.21, gain, 0, (t) => {
    const phase = tau * (48 * t + 4.4 * (1 - Math.exp(-31 * t)));
    return Math.sin(phase) * Math.min(1, t / 0.003) * Math.exp(-22 * t);
  });
}

function percussion(start, gain, pan, snare = false) {
  let previous = 0;
  mix(start, snare ? 0.16 : 0.095, gain, pan, (t) => {
    const white = noise();
    const bright = white - 0.72 * previous;
    previous = white;
    const attack = Math.min(1, t / 0.002);
    if (!snare) return attack * bright * Math.exp(-65 * t);
    const body = 0.35 * Math.sin(tau * 175 * t) * Math.exp(-40 * t);
    return attack * (0.75 * bright * Math.exp(-29 * t) + body);
  });
}

const chords = [
  { notes: [69, 72, 76, 79], bass: 41 },
  { notes: [67, 72, 74, 76], bass: 36 },
  { notes: [69, 72, 76, 77], bass: 38 },
  { notes: [67, 71, 74, 81], bass: 43 },
];

const phrases = [
  [[0.75, 84], [1.5, 81], [2.75, 79], [3.5, 81]],
  [[1.75, 79], [2.5, 76]],
  [[0.75, 81], [1.5, 84], [2.75, 83], [3.5, 81]],
  [[1.75, 79], [2.5, 83], [3.5, 86]],
];

for (let bar = 0; bar < 11; bar++) {
  const start = bar * 4;
  const chord = chords[bar % chords.length];
  const hits = bar % 2 ? [0.5, 1.25, 2.5, 3.25] : [0, 0.75, 1.75, 2.5, 3.25];
  for (const hit of hits) {
    chord.notes.forEach((note, index) => {
      tone(start + hit + index * 0.012, 0.23, note, 0.040 - index * 0.005, (index - 1.5) * 0.38, 'pluck');
    });
  }
  for (const [offset, interval] of [[0, 0], [0.75, 12], [1.5, 0], [2.25, 7], [3, 0], [3.75, 12]]) {
    tone(start + offset, 0.22, chord.bass + interval, offset === 0 ? 0.15 : 0.108, 0, 'bass');
  }
  for (const offset of bar % 2 ? [0, 1.75, 2.5] : [0, 1.5, 2.25]) kick(start + offset);
  for (const offset of [1, 3]) percussion(start + offset, 0.148, 0.025, true);
  for (let step = 0; step < 8; step++) {
    percussion(start + step / 2, step % 2 ? 0.061 : 0.039, step % 2 ? 0.48 : -0.32);
  }
  if (bar === 2 || bar >= 4) {
    for (const [offset, note] of phrases[bar % phrases.length]) {
      tone(start + offset, 0.23, note, 0.046, 0.32, 'lead');
      tone(start + offset + 0.215, 0.17, note, 0.013, -0.45, 'lead');
    }
  }
}

kick(44);
kick(46);
percussion(45, 0.13, 0, true);
tone(44, 0.38, 43, 0.14, 0, 'bass');
tone(45.5, 0.22, 47, 0.10, 0, 'bass');
tone(46, 0.85, 36, 0.16, 0, 'bass');
for (const [offset, note] of [[44.5, 79], [45, 83], [45.5, 86], [46, 84], [46.5, 88]]) {
  tone(offset, 0.34, note, 0.060, 0.24, 'lead');
}
[60, 67, 72, 76, 81].forEach((note, index) => {
  tone(46 + index * 0.021, 0.82, note, 0.060, (index - 2) * 0.27, 'pluck');
});

for (let frame = 0; frame < frameCount; frame++) {
  const fade = Math.min(1, frame / 240, (frameCount - 1 - frame) / 1536);
  left[frame] *= fade;
  right[frame] *= fade;
}
const ceiling = 10 ** (-5.08 / 20);
const masterSample = (sample) => ceiling * Math.tanh(sample * 2.36 / ceiling);
let sumSquares = 0;
let peak = 0; 
const dataSize = frameCount * 4;
const wav = Buffer.alloc(44 + dataSize);
wav.write('RIFF', 0);
wav.writeUInt32LE(36 + dataSize, 4);
wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(sampleRate, 24);
wav.writeUInt32LE(sampleRate * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write('data', 36);
wav.writeUInt32LE(dataSize, 40);
for (let frame = 0; frame < frameCount; frame++) {
  const l = masterSample(left[frame]);
  const r = masterSample(right[frame]);
  sumSquares += l ** 2 + r ** 2;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
  wav.writeInt16LE(Math.round(l * 32767), 44 + frame * 4);
  wav.writeInt16LE(Math.round(r * 32767), 46 + frame * 4);
}

const target = path.resolve(__dirname, '../../ep003/bgm.wav');
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, wav);
const db = (amplitude) => (20 * Math.log10(amplitude)).toFixed(2);
console.log(`Rendered ${duration.toFixed(3)} s stereo PCM, RMS ${db(Math.sqrt(sumSquares / (2 * frameCount)))} dBFS, peak ${db(peak)} dBFS`);
