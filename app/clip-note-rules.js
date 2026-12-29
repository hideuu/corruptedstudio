// What a note on the timeline can ask for, and the simple notes that Studio understands without AI.
// Used by the page and by the server.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.clipNoteRules = factory();
})(typeof self === 'object' ? self : this, () => {
  const sounds = ['pop', 'whoosh', 'ding', 'impact', 'boom', 'swoosh', 'bell', 'vineboom', 'cash', 'buy', 'riser'];
  const graphics = ['name', 'number', 'list', 'versus', 'circle', 'arrow', 'progress'];
  const removable = ['caption', 'zoom', 'flash', 'sound', 'text'];

  const speech = {
    sound: `(?:${sounds.join('|')}|vine boom|cash register)`,
    fill: '(?: (?:here|there|now|please|at this point|on this part|on this|in this part|this part))*',
  };
  const whole = (pattern) => new RegExp(`^(?:please |can you |just )*${pattern}${speech.fill}$`, 'u');
  const rules = [
    [whole('(?:cut|delete|remove|take out|trim)(?: out)?(?: (?:it|this|that|the pause|pause|the silence|this part|this bit|that part|out))*'), () => ({ do: 'cut' })],
    [whole('(?:remove|delete|hide|no|take out) (?:the |this |these |that |any )?(caption|zoom|flash|sound|text|title|graphic)(?:s|es)?'),
      ([, what]) => ({ do: 'remove', what: ['title', 'graphic'].includes(what) ? 'text' : what })],
    [whole('(?:add |do |put )?(?:an? )?(slowly |slow )?(big |bigger |small |little |quick |fast )?(?:zoom|punch)(?: ?in)?( slowly)?( a lot| closer| more| a little)?'),
      ([, before, size = '', after, more = '']) => {
        const amount = /big|lot|closer|more/u.test(size + more) ? 1.4 : /small|little/u.test(size + more) ? 1.1 : 1.2;
        return { do: 'zoom', amount, ...(before || after ? { fromAmount: 1 } : {}) };
      }],
    [whole('(?:add |put )?(?:an? )?(?:white )?flash'), () => ({ do: 'flash' })],
    [whole(`(?:add |play |put )?(?:an? |the )?(${speech.sound})(?: sound)?(?: effect)?`), ([, name]) =>
      ({ do: 'sound', type: { 'vine boom': 'vineboom', 'cash register': 'cash' }[name] || name })],
    [whole('(?:make (?:it|this) |play (?:it|this) (?:at )?|set (?:it|this) to |speed (?:it |this )?(?:up )?(?:to )?)?(\\d(?:\\.\\d+)?) ?(?:x|×|times)(?: speed)?'),
      ([, value]) => Number(value) >= .5 && Number(value) <= 2 ? { do: 'speed', value: Number(value) } : undefined],
    [whole('(?:speed (?:it |this )?up|speed up (?:it|this)|(?:make (?:it|this) )?(?:a bit )?faster)'), () => ({ do: 'speed', value: 1.25 })],
    [whole('(?:slow (?:it |this )?down|slow down (?:it|this)|(?:make (?:it|this) )?slower)'), () => ({ do: 'speed', value: .75 })],
    [whole('(?:make (?:it|this) )?(?:in )?(?:slow motion|slow mo)'), () => ({ do: 'speed', value: .5 })],
    [whole('(?:add |draw |put )?(?:an? )?(?:hand-drawn )?(circle|arrow)'), ([, graphic]) => ({ do: 'graphic', graphic })],
  ];

  // Returns the changes for a note, or nothing if any part of it is unclear. A half-understood note is worse than none.
  function simple(note) {
    const text = String(note).replace(/[“”]/gu, '"').trim();
    const quoted = /^(?:add|put|write|show)(?: the)?(?: text| words)?:? ?"([^"]{1,120})"[.!]?$/iu.exec(text);
    if (quoted) return [{ do: 'text', text: quoted[1] }];
    const parts = text.toLowerCase().replace(/[.!?]+(?=\s|$)/gu, ',').split(/,| and then | then | and | with /u)
      .map((part) => part.trim().replace(/\s+/gu, ' ')).filter(Boolean);
    if (!parts.length) return undefined;
    const changes = parts.map((part) => {
      for (const [pattern, make] of rules) {
        const found = pattern.exec(part);
        if (found) return make(found);
      }
      return undefined;
    });
    if (changes.some((change) => !change)) return undefined;
    // Nothing else makes sense on a part that is cut out.
    if (changes.length > 1 && changes.some((change) => change.do === 'cut')) return undefined;
    return changes;
  }

  return { simple, sounds, graphics, removable };
});
