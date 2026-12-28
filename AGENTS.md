# Corrupted.bit Studio: notes for AI coding tools

Read this before you change anything in `studio/`. The person who uses Studio is a video editor, not a programmer. Explain results in plain words.

Studio is a local web app: one Node server, plain HTML, CSS and JavaScript, no build step and no packages to install for the clipping page. It has two pages. **Make a Short** (`index.html`) makes the animated CorruptedBit episodes. **Whop Clipping** (`clips.html`) cuts and styles campaign clips. These notes are about Whop Clipping.

## Before you edit

- **This folder may not be in git.** On 28 December 2026 all of `studio/` was untracked, so an overwritten file could not be restored. Run `git status` first. If the files are still untracked, copy the ones you will change to a folder outside `studio/app`.
- Several AI tools work here. Read the current file from disk before you edit it, and change only what the task needs.
- Never delete `.clip-library/` (saved projects, templates and their videos), `Exports/`, `app/whisper/` or `app/ffmpeg.exe`.
- Do not stop a Studio that is already running without asking. There may be unsaved edits in the browser.

## Run it

- The user opens the desktop shortcut, which runs `Start Studio.cmd`, which runs `node server.cjs --clips` in `app/`. It listens on `http://127.0.0.1:48327`.
- To test next to a running Studio, use another port and no browser. In PowerShell: `$env:PORT=48999; node server.cjs --no-open`
- Changes to HTML, CSS and browser JavaScript need a page refresh. Changes to `server.cjs` or any `clip-*.cjs` file need a restart.
- Tests need Node 24. Run them from `app/`: `node --test clip-styles.test.cjs`, and the same for `clip-highlights`, `clip-scene-ranking`, `phase1`, `phase2`, `phase3` and `phase4`. They use the real `ffmpeg.exe`. No test covers dragging on the timeline, so try that in a browser.

## Files in `app/`

| File | What it does |
|---|---|
| `clips.html`, `clips.css` | The page, including the guide behind the Help button |
| `clips.js` | The edit itself: state, preview, captions, layers, audio, projects, templates, export request |
| `clip-timeline.js` | The timeline, right-hand settings, tool tabs, messages, export panel and guide. Loads after `clips.js` and shares its variables |
| `clip-styles.js` | The four campaign styles. The browser and the export both use it |
| `clip-engine.cjs` | FFmpeg: analysis, framing, captions, zooms, flashes, sound mix, export |
| `clip-api.cjs` | The `/api/clips/...` routes, uploads, saved projects and templates |
| `clip-highlights.cjs` | Local speech to text with Whisper, and suggested moments |
| `clip-ai.cjs`, `gemini.cjs` | Optional assistant. Nothing else needs AI or an API key |
| `server.cjs` | The web server. It only serves files listed in its `files` map |
| `style-fonts/`, `style-sounds/` | Fonts and sounds for the styles |

`clips.html` does not use `studio.css`. That file belongs to Make a Short.

## How the edit is stored

- `start` and `end` are the selected part. Before the first cut, `timeline` is empty, and `captions`, `sfx` and `house.moment` use times in the **source video**. After the first cut, `timeline` holds the segments, `start` is 0 and those times count from the start of the clip. `beginTimeline()` converts them.
- `overlays`, `audioTracks`, `house.zooms` and `house.flashes` always count from the start of the clip.
- `house` is the applied style. Zooms and flashes are worked out from the captions by `clipStyles.finish()` until the user changes one. After that, `house.zooms` and `house.flashes` hold the user's own version.
- Things that a style added carry a `house` value. Applying a style again replaces only those.
- Work is saved by itself: `autosave()` in `clips.js` stores the project 2.5 seconds after a change, when `editRevision` and `savedRevision` differ. Call `markEdit()` after any change, or it is not saved.
- The Make tab is the main path: pick the part, pick a style, write a title, click Make my clip. Keep it that simple. Extra options belong in the other tabs.
- Every change must be undoable. Use `commitDock()` for changes on the timeline, `commitComposition()` for layers, audio and style, and `changeTimeline()` for video segments.
- If a change alters the length or order of the video, everything after it must move too. Reuse `trimSegment`, `splitSegment`, `moveSegment`, `cutTimelineInterval` and `insertTimelineSpace`.
- `live` means the preview jumps between the original videos without rendering. Fades, color, keyframes and replaced pictures need a rendered preview. `canPlayLive()` decides.

## Rules that keep it working

- The page has a strict Content Security Policy: no inline scripts, no `style="..."` in HTML, no `data:` images and nothing from other websites. Use `blob:` for images made in the browser.
- A new file that the browser loads must be added to the `files` map in `server.cjs`.
- Keep existing element `id`s. The scripts look them up by name and stop working if one is missing.
- The preview and the export must match. If you change how a caption, zoom or flash looks, change both `clips.js` and `clip-engine.cjs`, then export a clip and compare a still.
- If you change what the user sees or clicks, update the guide in `clips.html` (`help-panel`) too.
- Keep it working offline and without AI.

## The four styles

They belong to different campaigns, so never mix them or copy a sound or color from one to another. The numbers are in `clip-styles.js`.

- **Football (CLASH):** boom, whoosh and ding only. Never the bonk. The user had it removed.
- **Modo Rips:** needs a big moment, which is the pull. No ticking or clicking sounds. Never write "Pokemon" and never promise wins or free money.
- **Jordan Welch:** no visible jumps between sentences and no unrelated footage.
- **Arbiter:** square picture on black, one or two flashes at most.

## Known gaps

- One crop position for the whole clip. It does not follow camera switches.
- No beats or voice lines are made here. The user adds audio files.
- Captions are English only.
- Modo Rips and Jordan Welch were tested on football clips, not yet on their own footage.
