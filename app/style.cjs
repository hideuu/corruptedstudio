const LIMIT_BYTES = 48 * 1024;
const motionValues = new Set(['still', 'gentle', 'dynamic']);
const fallback = ['#17152B', '#453965', '#98A5DA', '#F7E2CB'];
const namedColors = {
  black: '#151517', charcoal: '#30313B', navy: '#182039', brown: '#54331D',
  purple: '#7048A9', violet: '#9555DE', blue: '#356BC0', teal: '#109687',
  green: '#48A267', olive: '#7B8034', red: '#BD3D4E', orange: '#DC7544',
  copper: '#B96E49', amber: '#E4A339', gold: '#F0BE62', yellow: '#F9D752',
  cyan: '#65E6F4', aqua: '#75EDD4', mint: '#A2F0CA', pink: '#F38ABA',
  magenta: '#E542AA', ivory: '#FEF0CD', cream: '#F6E5BD', white: '#FAFAFA',
};

function stripMarkup(value) {
  return value
    .replace(/(^|\n)[ \t]*(```|~~~)[^\n]*\n[\s\S]*?(?:\n[ \t]*\2[^\n]*(?=\n|$)|$)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\[([^\]\n]*)\]\([^\n)]*\)/g, '$1')
    .replace(/(?:https?|file):\/\/[^\s<>"']+/gi, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

function oneLine(value) {
  return stripMarkup(value).replace(/\s+/gu, ' ').trim();
}

function colorChannels(value) {
  const rgb = Number.parseInt(value.slice(1), 16);
  return [rgb >>> 16, (rgb >>> 8) & 255, rgb & 255];
}

function brightness(value) {
  const [r, g, b] = colorChannels(value);
  return r * .2126 + g * .7152 + b * .0722;
}

function darkestFirst(colors) {
  return [...colors].sort((a, b) => brightness(a) - brightness(b));
}

function validateStyle(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Choose a custom style first.');
  if (typeof input.name !== 'string' || input.name.length > 60 || !oneLine(input.name)) throw new Error('Use a style name of 1–60 characters.');
  if (typeof input.direction !== 'string' || input.direction.length > 600) throw new Error('Keep style direction within 600 characters.');
  if (!Array.isArray(input.colors) || input.colors.length !== 4 ||
      input.colors.some((color) => typeof color !== 'string' || !/^#[a-f\d]{6}$/i.test(color))) {
    throw new Error('Provide four HEX colors, such as #164D53.');
  }
  if (!motionValues.has(input.motion) || typeof input.scanlines !== 'boolean' || typeof input.grain !== 'boolean') {
    throw new Error('Choose a supported motion setting and select whether to add scanlines and grain.');
  }
  return {
    name: oneLine(input.name),
    direction: oneLine(input.direction),
    colors: input.colors.map((color) => color.toUpperCase()),
    motion: input.motion,
    scanlines: input.scanlines,
    grain: input.grain,
  };
}

function styleText(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > LIMIT_BYTES || !text.trim()) {
    throw new Error('Paste style instructions or choose a Markdown, text, or JSON file up to 48 KB.');
  }
  const cleaned = stripMarkup(text.replace(/^\uFEFF/u, '')).trim();
  if (!cleaned) throw new Error('Add some visual style guidance.');
  return cleaned;
}

function paletteFor(visual) {
  const hex = [...visual.matchAll(/(?<!\w)#([\da-f]{6}|[\da-f]{3})(?!\w)/gi)]
    .map(([, digits]) => digits.length === 3 ? [...digits].map((digit) => digit.repeat(2)).join('') : digits)
    .map((digits) => '#' + digits.toUpperCase());
  const named = [...visual.toLowerCase().matchAll(/\b[a-z]+\b/g)]
    .flatMap(([word]) => Object.hasOwn(namedColors, word) ? [namedColors[word]] : []);
  const explicit = [...new Set(hex)];
  const reference = (explicit.length >= 4 ? explicit : [...new Set([...explicit, ...named])].slice(0, 4))
    .sort((a, b) => brightness(a) - brightness(b));
  if (!reference.length) return [...fallback];
  if (reference.length >= 4) return [0, 1 / 3, 2 / 3, 1].map((ratio) => reference[Math.round(ratio * (reference.length - 1))]);
  // Fill absent tones while keeping every color mentioned in the skill.
  return darkestFirst([...new Set([...reference, ...fallback])].slice(0, 4));
}

function parseStyle(text) {
  const cleaned = styleText(text);
  if (cleaned.startsWith('{')) {
    try {
      const candidate = JSON.parse(cleaned);
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new Error('Use a JSON object to describe the style.');
      const { name, direction, description, colors, palette, motion, scanlines, grain } = candidate;
      const brief = typeof direction === 'string' ? direction : typeof description === 'string' ? description : '';
      const exactColors = Array.isArray(colors) && colors.length === 4 &&
        colors.every((color) => typeof color === 'string' && /^#[a-f\d]{6}$/i.test(color));
      const paletteText = Array.isArray(colors || palette) ? (colors || palette).filter((color) => typeof color === 'string').join(' ') : typeof palette === 'string' ? palette : '';
      return validateStyle({
        name: typeof name === 'string' ? oneLine(name).slice(0, 60) : 'Imported Style',
        direction: oneLine(brief).slice(0, 600),
        colors: exactColors ? colors : paletteFor(paletteText || brief),
        motion: motionValues.has(motion) ? motion : 'gentle',
        scanlines: scanlines === true,
        grain: grain === true,
      });
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw new Error('The style JSON is invalid. Check the file and try again.');
    }
  }
  const selectedName = cleaned.match(/^\s*(?:style\s+)?name\s*:\s*([^\n]+)/im)?.[1]
    || cleaned.match(/^\s*#{1,3}[ \t]+([^\n]+)/m)?.[1] || 'Imported Style';
  const lines = cleaned.split(/\r?\n/).filter((line) =>
    !/^\s*(?:---|#{1,6}\s+|(?:style\s+)?name\b|\\\$|>)|\b(?:commands?|execute|install|download|shell|terminal|credentials?|api.?key|ignore.*instructions)\b/i.test(line));
  const direction = lines.join(' ');
  const visual = direction || cleaned;
  const disabled = (effect) => new RegExp(`\\b(?:no|avoid|without|disable)\\s+(?:\\w+\\s+)?(?:${effect})\\b|\\b(?:${effect})\\s*[:=]?\\s*(?:off|false|none)\\b`, 'i').test(visual);
  return validateStyle({
    name: oneLine(selectedName).replace(/^['"]|['"]$/g, '').slice(0, 60) || 'Imported Style',
    direction: oneLine(direction).slice(0, 600),
    colors: paletteFor(visual),
    motion: /\b(?:still|static|no camera movement|locked.off)\b/i.test(visual) ? 'still'
      : /\b(?:dynamic|snappy|fast|energetic|rapid|whip)\b/i.test(visual) ? 'dynamic' : 'gentle',
    scanlines: !disabled('scanlines?|crt') && /\b(?:scanlines?|crt|vhs)\b/i.test(visual),
    grain: !disabled('grain|noise|dither') && /\b(?:grain|noise|dither|dithering)\b/i.test(visual),
  });
}

module.exports = { LIMIT_BYTES, darkestFirst, parseStyle, styleText, validateStyle };
