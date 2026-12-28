# Episode maker

One folder per episode in `episodes/`, holding `episode.js` and the voice recording. Drag that folder onto **Make Episode.bat**, or run `node studio/maker/make.cjs episodes/<name>`. `--check` skips the video. `--no-save` skips the copy in Videos.

It times the words, checks `episode.js`, draws and measures every frame, and writes:

- `short.mp4` (1080x1920, 60 frames a second), `cover.png`, `captions.srt`, `episode-details.md`. These go to `Videos\CorruptedBit` once nothing needs fixing. Earlier versions are never replaced.
- `report.txt`: what to fix, in plain words.
- `player.html`: full speed, slow motion, frame steps, and notes to paste to Claude.
- `review-story.png` and `review-motion.png`: pictures for Claude to judge. Claude can't play video, so motion is shown as one dot per frame.

The format is described in `free-plan/episode-guide.md`. Read it before writing an episode, whichever model you are. The rest of `free-plan/` sets it up in a Claude Project.

Code: `engine.js` (meaning of episode.js), `kit.js` (kitchen, tank, shapes), `../app/cat3d.js` (the cat, one 3D solid drawn as pixel art), `../app/cat-rig.js` (its paths and face), `load.cjs` (captions, transitions), `frames.cjs` (drawing in parallel), `review.cjs` (checks, pictures, player). After changing any of it, run `node studio/maker/test.cjs`.
