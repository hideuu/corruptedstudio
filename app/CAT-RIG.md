# Animating the cat

`cat3d.js` draws the cat for the episode maker as one 3D solid with pixel shading. `cat-rig.js` supplies its hand paths, elbows and face, and still draws the older cut-out cat for episode 8.

## Style rules
- Keep every shot in the same kitchen with the cat on screen. Show explanations as real props on the counter, not on a separate diagram background.
- Use one wipe for changes of set, and a hard cut for a close-up. Close-ups are exactly 2x so the pixels stay even.
- Label props in the caption lettering (`label3`).
- One clear action per shot. Give it a small wind-up, a follow-through and a rest. Resting paws go on the counter or the tank rim, never in mid-air.
- Change the face when the story changes: `hold`, `surprised`, `inspect`, `smile`, plus `blink`.

## Steps
1. For each shot, write the acting: both hands as `[time, wrist x, wrist y, paw angle]`, plus `lean`, `squash`, `head` and `face`.
2. List the shots in `window.episodeShots`.
3. Run `node rig-check.cjs <art file>`. It fails on jumps, stretched arms, snapping heads, frozen poses and dropped objects.
4. Look at it: `node preview-motion.cjs <art file> out.png 0 6 0.1`.
5. Render. Episode 8: `node render008.cjs ../../ep008-v3 ../../ep008-v3/user-voice.wav art008-v3.js`

The sleeve, arm and hand are drawn as one shape, so never paste a separate paw picture onto an arm. Hand shapes are `grip`, `open`, `fist` and `rest` in `cat-rig.js`, and they blend from one to the next. Check them enlarged with `node closeups.cjs <art file> out.png 0 1.85 2.45`. The surprised face is cut from the character sheet by `build-paws.cjs`.

## Face

The eyes, lids, brows, pupils and mouth are drawn each frame by `cat-rig.js`, so don't swap whole head pictures. Give each shot a `faceTrack` (expression changes, blinks, a wink) and a `gazeTrack` (what the eyes look at: a point, a moving object, or `'you'` for the viewer). Time each change to the word it reacts to, and move the eyes before the head or hand. See `art008-v4.js` for an example, and list every expression with `node expressions.cjs art008-v4.js out.png`.
