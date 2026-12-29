# How to write episode.js

The file is one call: `episode({ title, number, script, props, shots, details })`. You say **what** happens and on **which spoken word**. The tool works out the arm paths, body language, blinks, falling and floating, captions, transitions, loop, music and export.

## Time is a word

Anywhere a time is needed, write a word from the voiceover.

| Write | Means |
|---|---|
| `'sinks'` | when "sinks" starts |
| `'sinks+0.3'` | 0.3 seconds later (`-0.3` for earlier) |
| `'sinks.end'` | when "sinks" ends |
| `'peel#2'` | the second "peel" **in this shot** |
| `'start'`, `'end'` | the start or end of this shot |

The word must be spoken during that shot. Ordinary speech is about 0.3 seconds a word, so use `+0.3` style offsets rather than long ones.

## Top level

- `script`: the exact voiceover. Put `*stars*` round 1 or 2 key words per sentence to colour them in the captions. Captions are made for you.
- `title`, `number`: used for the file and folder names.
- `cover`: seconds into the video for the cover picture (default 0.6).
- `details`: `{ description, source, hashtags, tags, comment }` for the upload.

## Shots

Use 5 to 8 shots, each 1.5 to 3.5 seconds. A shot can have:

- `name`: a short label.
- `from`: the word that starts the shot. Leave it out on the first shot only. `'peel#2'` here means the second "peel" after the previous shot began.
- `tank: true`: a glass water tank on the counter. Things dropped in it splash, then float or sink.
- `full: true`: the explanation fills the whole screen, with no cat and no counter. Use it for every shot that explains something. Leave out `hands`, `face` and `tank`. See "Full-screen scenes".
- `close: true`: a 2x close-up of the cat's hands. Use `close: [x, y]` to centre on something else. Only an area 90 wide and 160 tall is visible.
- `cut: true`: a hard cut instead of the usual wipe.
- `props`, `hands`, `moves`, `face`, `wink`: see below.

## The picture

The picture is 180 wide and 320 tall. `[0, 0]` is the top left and y goes **down**.

- The cat stands on the left. Its head covers about x 25 to 100, y 30 to 125. Don't put props there.
- The counter top starts at y 174. Captions cover y 235 and below.
- Good places: an object on the counter `[134, 195]`, something big `[134, 180]`, floating beside the head `[138, 105]`.
- The tank covers x 88 to 171, y 143 to 231. Its water line is y 172. Drop things in at x 118.
- The right hand (the one on our right) reaches x 85 to 118, y 110 to 175. The left hand reaches x 8 to 50.

## Props

`props: { name: { kind, at: [x, y], ...settings } }`. Leave out `kind` when the name is already a kind.

| Kind | Settings (default) |
|---|---|
| `orange` | `peeled` 0 to 1 (0), `r` (14.3) |
| `peel` | `r` (8) |
| `slice` | cut orange. `air` 0 to 1 fills the pith with bubbles |
| `ball`, `balloon` | `color`, `r` |
| `glass` | glass of water. `water` 0 to 1 (0.7), `r` half its width (20) |
| `pencil` | `length` (62), `bend` shifts the lower half (0), `color` |
| `scale` | balance; `at` is the pivot, best at `[134, 128]`. `left`, `right`: `'orange'` or a colour. `labels: ['A', 'B']`. `tip` -1 to 1, where 1 means the right side is heavier |
| `lens` | round close-up bubble. `r` (26), `from: [x, y]` draws a pointer line, `dots` number of bubbles, `inside(k, p)` draws anything in it |
| `dots` | moving particles. `n`, `r` how far they spread, `size`, `color`, `speed`, `drift: [x, y]` |
| `spark` | flickering electricity. `r`, `color` |
| `arrow` | `to: [x, y]` measured from `at`, `color` |
| `label` | `text`, `size` (8), `color`. One or two words |
| `lifejacket` | use with `on: 'orange', at: [0, 0]` |

Every prop also takes:

- `hidden: true`: not there until a `show` move.
- `floats: true`: floats when dropped in the tank. Without it, it sinks.
- `on: 'otherProp'`: moves with that prop. `at` is then measured from it.
- `layer`: `'front'` in front of the cat, `'wall'` behind the cat, or leave it out for the counter.
- `tilt`: turn, in radians.
- `wear: true`: for a hat or anything on the cat's head. It moves with the head. Use it with `layer: 'front'`, at about `[63, 60]`.
- `side: true, hold: [0, -15], grip: 8`: for your own tall, thin props (a brush, a straw, a candle). The hand closes around them at `hold`, measured from the middle. The `pencil` already does this.

### Drawing your own prop

Put it in the episode's own `props` section, then use its name as the `kind`.

```js
props: {
  magnet: { r: 16, on: 0, draw(p, k) {
    k.rect(-13, -15, 26, 30, k.ink);        // dark outline first, 1 bigger all round
    k.rect(-12, -14, 24, 28, '#c23743');    // main colour
    k.rect(-12, -14, 4, 28, '#ef8a86');     // light edge on the left
    k.rect(6, -14, 6, 28, '#8c2436');       // shadow on the right
    if (p.on > 0.5) k.text('ON', 0, 0);
  } },
}
```

- `0, 0` is the middle of the prop. `p` holds its settings, plus `p.t`, the time in seconds.
- Don't name a setting `hit`, `held`, `mode`, `shown`, `since`, `t`, `x` or `y`. The tool uses those names itself, so yours would be overwritten.
- `r` is its size from the middle to the edge. Hands and landing use it.
- Every number you add (like `on`) can be changed smoothly by a `set` move.
- Light comes from the top left. Give every shape a dark outline, a main colour, a light edge and a shadow, so it matches the cat.
- Tools: `k.rect(x, y, width, height, color)`, `k.oval(x, y, halfWidth, halfHeight, color)`, `k.poly([[x, y], ...], color)`, `k.line(x1, y1, x2, y2, color, width)`, `k.chain([[x, y], ...], color, width)`, `k.ring(x, y, halfWidth, halfHeight, color, width)`, `k.text(words, x, y, color, size)`, `k.arrow(x1, y1, x2, y2, color, width)`, `k.wave(p.t, speed, amount)`, `k.mix(a, b, 0to1)`, `k.ink`. Colours are `'#rrggbb'` or `'rgba(...)'`.

## Full-screen scenes

A `full: true` shot shows only its props, so the first prop has to paint the whole picture. Put it at `[90, 160]` and draw from the top left corner. **Start with the cat's kitchen**, so the whole video happens in one real place:

```js
props: {
  toss: { r: 60, draw(p, k) {
    const c = k.ctx(), s = p.since; // seconds since this shot began
    c.save(); c.translate(-90, -160); // now 0, 0 is the top left
    k.kitchen({ cam: [1.4 * Math.sin(p.t * 0.8), 0], light: 1 }); // light 0 is night
    k.sprite(90, 215 - 40, () => { /* the subject, drawn around 0, 0 */ });
    k.puff(90, 217, (s - 0.8) / 0.4, 1.5); // dust as something lands at 0.8
    c.restore();
  } },
}
```

- The counter top is y 174 to 246. A big subject stands on it with its bottom near y 215.
- `k.sprite(x, y, draw)` moves a drawing as one piece. Use it for everything that moves, because it glides instead of stepping.
- `k.puff(x, y, q, size)` is a puff of dust while `q` goes from 0 to 1.
- Draw big: the subject should fill at least half the width, between y 30 and 225. Keep y 230 to 270 calm for the captions.
- Leave the kitchen only for a real place the story goes to, such as the sky or the inside of a shell. Fill the picture past its edges, from -8 to 188 and -8 to 328.

## Make it look hand-made

DEXTER asked for smooth animation that doesn't look AI-made. These are the things that gave it away, and what to do instead.

1. **No sunburst rays, plain gradients or dark fades behind the subject.** Use `k.kitchen`.
2. **No floating arrows, glow rings or impact lines to explain something.** Let a paw do it: pull it, poke it, squeeze it, drop it.
3. **Nothing wobbles on a constant fast `Math.sin(t * 9)`.** Things move because something happened to them, then settle: `Math.exp(-5 * v) * Math.cos(v * 20)`, where `v` is the seconds since the hit. Idle sway stays under `t * 3`.
4. **Weight.** Falling speeds up (`1 - u * u`), rising slows down. Squash on contact for about 0.1 seconds, then stretch. When it gets shorter it gets wider.
5. **Loose parts arrive late.** A yolk, water, a lid or a tail keeps going when the thing around it stops.
6. **The world reacts.** When something heavy lands, nearby objects hop and dust puffs out.
7. **Slightly uneven drawing.** Corners a little off square, no perfect mirror images.
8. **True to life.** Before drawing something that happens in the real world, picture how it really looks: where it lands, what it does to the things around it, and what it would never do. A dropped raw egg makes a thin, see-through puddle with a burst yolk on the surface it hit. It doesn't stick to the wall and isn't white like a fried egg.
9. **Bubbles and drops grow, travel and shrink away.** They never pop in or out at full size.

The cat does its own part of this: its hands swing on arcs, its ears trail its head, and it nods on the `*starred*` words. Star the words that deserve a nod.

## Hands

`hands: { right: [[time, place], ...], left: [...] }`. **The time is when the hand arrives.** The tool starts the movement early enough. A third value sets the hand shape: `'open'`, `'grip'`, `'fist'`, `'rest'`, `'offer'` (relaxed, palm up) or `'point'` (one finger out).

| Place | |
|---|---|
| `rest` | paw on the counter. This is the default |
| `rim` | paw on the tank's edge. The right hand's default when there is a tank |
| `overTank`, `overCounter` | right hand only, held out |
| `chest`, `shrug`, `up` | either hand |
| `pull` | left hand only, pulling outwards |
| `grab:prop` | reach it and take hold |
| `over:prop` | just above it |
| `point:prop` | towards it. Use this for anything out of reach |
| `[x, y, angle]` | an exact wrist position. Angle 0 points right, 90 points down |

Leave at least 0.4 seconds between two places. One clear action per shot looks best. The other hand can rest.

Keep the hands natural. Start from `rest`, and give an arm at least 0.6 seconds to get anywhere. A gesture needs a reason: point at the thing being talked about, offer, hold, or shrug at a question. Don't start with both paws at the chest. Hold anything as big as an egg or a ball with both paws, in front of the chest. Put it at `[62, 159]` with `r: 19, grip: 25`, give the right hand `[87, 154, 176], 'grip'` and the left hand `[37, 154, 4], 'grip'`, and hold it with the right hand. Don't balance it on one open palm, it looks pasted on.

## Moves

`moves: [[time, prop, verb, value, seconds], ...]`

| Verb | |
|---|---|
| `hold`, `'right'` or `'left'` | the prop follows that hand. Add a `grab:prop` hand row at the **same time** |
| `drop` | let go. It falls into the tank, or onto the counter. A number sets the landing height |
| `sink`, `rise` | for something already in the tank |
| `to`, `[x, y]`, seconds | slide there |
| `show`, `hide` | pop in or out |
| `set`, `{ setting: value }`, seconds | change a setting smoothly |
| `shake` | a quick wobble. Write `null` as the value, then the seconds |

To carry something: `hold` it, move the hand to a new place, then `drop` it. Move a held object by moving the hand, not with `to`. A held pencil stays upright by itself, so its hand rows only need `[x, y]`.

## Face

`face: [[time, expression, lookAt], ...]`, starting with a `'start'` row. `lookAt` is a prop, `[x, y]`, or `'you'` for the viewer. The eyes follow a moving prop by themselves.

| Expression | Use for |
|---|---|
| `focused` | concentrating |
| `sly` | about to do something |
| `curious` | watching closely |
| `wonder` | delighted surprise |
| `effort` | hard work, tongue out |
| `startled` | shock |
| `worried` | it went wrong |
| `doubtful` | "why?", one eyebrow up |
| `deadpan` | unimpressed |
| `pleased` | satisfied |
| `delight` | laughing. Save it for the joke |

Use 2 to 4 per shot, each at least 0.4 seconds. React **after** the thing happens, by about 0.1 seconds. Look at the object for facts and at `'you'` for questions and jokes. `wink: time` adds a wink.

## What makes a good episode

1. The surprising thing happens in the first second. No introduction.
2. Every sentence is shown, not just said.
3. Every shot has one action, timed to the word that names it.
4. The explanation fills the screen with `full: true` shots. Never play it in a small circle beside the cat, which makes the cat look like a news anchor. The cat gets its own short shots for a reaction and for the final joke, about 2 of 8.
5. The last line is a dry joke, with `delight` or `deadpan` and a look at `'you'`.

## Script and pace, from the channel's numbers

Read in YouTube Studio on Dec 25, 2026. The samples are small (200 to 850 engaged views each), so check these again as more episodes finish.

| Short | Stayed to watch | Average viewed | Viewers lost from 4s to 8s |
|---|---|---|---|
| Orange | 73.8% | 108% | 26% |
| Pepper | 66.3% | 66% | 56% |
| Mint | 64.4% | 92% | 24% |
| Pencil | 56.5% | 69% | 41% |
| Balloon | 51.6% | 87% | 28% |
| Doorknobs | 51.1% | 60% | 33% |
| Fireworks (added Dec 26) | 62.8% | 84% | 22% |
| Santa (added Dec 26) | 64.3% | about 91% | not ready |
| Champagne (added Dec 26, 10 hours old) | 49.2% | about 100% | not ready |

1. **Open on the result, already happening.** Show the strange thing and say it in one short sentence. Orange did this. The object must be easy to recognise in the first frame. Champagne opened on a cork already in mid-air and only 49.2% stayed, the lowest of the last seven, so opening on action is not enough.
2. **Protect seconds 4 to 8.** Every Short loses viewers there. Something new must happen on screen in that window, with the same object.
3. **Never stop the demo to define something.** Pepper lost half its viewers on "Water molecules pull on each other. That creates surface tension." Say what the object is doing and leave the term out.
4. **One cause, in everyday words.** One idea per sentence, 12 words or fewer where possible.
5. **Show the main action again at about two thirds**, bigger or from closer, so there is a reason to stay.
6. **18 to 24 seconds.** Across 29 Shorts, length alone did not go with views, but seconds actually watched did. Santa ran 23 seconds, held people for 21 and got the most views of the cat Shorts. No recap. Go straight from the last fact to the joke.
7. **End where it began**, so the last picture leads into the first and people watch again.
