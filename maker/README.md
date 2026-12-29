# Episode maker

One folder per episode in `episodes/`, holding `episode.js` and the voice recording. Drag that folder onto **Make Episode.bat**, or run `node studio/maker/make.cjs episodes/<name>`. `--check` skips the video. `--no-save` skips the copy in Videos. `--qa` checks the finished video again without drawing it. `--save` saves the finished video, whatever the checker said. `--no-qa` leaves the checking agent out.

It times the words, checks `episode.js`, draws and measures every frame, and writes:

- `short.mp4` (1080x1920, 60 frames a second), `cover.png`, `captions.srt`, `episode-details.md`. These go to `Videos\CorruptedBit` once nothing needs fixing. Earlier versions are never replaced.
- `report.txt`: what to fix, in plain words.
- `player.html`: full speed, slow motion, frame steps, and notes to paste to Claude.
- `review-story.png` and `review-motion.png`: pictures for Claude to judge. Claude can't play video, so motion is shown as one dot per frame.

## The checking agent

After every render, `qa.cjs` cuts pictures out of the finished `short.mp4` into a `check` folder, measures size, length and sound, and has the agent in `video-checker.md` look at every picture through the signed-in `claude` command. It uses some of the Claude plan each time.

- FIX lines starting with "checker" stop the video from being saved. Fix them and make the video again. If the same complaint comes back after three tries, or it is wrong, show DEXTER the picture and let them decide about `--save`.
- `CHECKED by the agent` in the report means it really opened the pictures. `NOT CHECKED` means it didn't run, and the reason follows. The video is then not saved to Videos. If the `claude` command is signed out, DEXTER runs `claude auth login`. Until then, do it yourself: follow `video-checker.md` with the pictures in `check`. Never tell DEXTER a video was checked when the report says it wasn't.
- When DEXTER points out a mistake it missed, add that kind of mistake to the list in `video-checker.md`.
- It can't hear the voice or judge how smooth the movement feels.

The format is described in `free-plan/episode-guide.md`. Read it before writing an episode, whichever model you are. The rest of `free-plan/` sets it up in a Claude Project.

Code: `engine.js` (meaning of episode.js), `kit.js` (kitchen, tank, shapes), `../app/cat3d.js` (the cat, one 3D solid drawn as pixel art), `../app/cat-rig.js` (its paths and face), `load.cjs` (captions, transitions), `frames.cjs` (drawing in parallel), `review.cjs` (checks, pictures, player), `qa.cjs` (the checking agent). After changing any of it, run `node studio/maker/test.cjs`.
