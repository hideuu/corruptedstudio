# Corrupted.bit Studio

A local video studio for Windows. It has two pages:

- **Whop Clipping** turns a long video into a styled vertical clip: pick the part, pick a style, write a title, click Make my clip.
- **Make a Short** makes the animated CorruptedBit episodes. The newer episode maker is in `maker/`.

Everything runs on your own computer. Clipping needs no AI and no API key.

Whop Clipping also has a timeline, one-click removal of dead air, motion graphics, B-roll, copying the style of another video, and notes on the timeline that Claude Code or Codex can carry out.

## Set up on a new PC

Some programs are not in this repo because of their size:

1. Install [Node.js](https://nodejs.org) 24.
2. Put `ffmpeg.exe` in `app/`. Windows builds are linked from [ffmpeg.org](https://ffmpeg.org/download.html).
3. For automatic captions, make the folder `app/whisper/`. Put `whisper-cli.exe` and its `.dll` files there, from the Windows download of [whisper.cpp](https://github.com/ggml-org/whisper.cpp/releases). Add [`ggml-base.en.bin`](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-base.en.bin) to the same folder.
4. For the CorruptedBit episodes only, run `npm install --no-save @napi-rs/canvas@0.1.100` inside `app/`.

5. Optional, to copy a style from a pasted link: put `yt-dlp.exe` from [yt-dlp](https://github.com/yt-dlp/yt-dlp/releases) in `app/`. Without it, you can still copy a style from a video file.

Then double-click `Start Studio.cmd`. The Help button in Whop Clipping explains the rest.

Saved projects, imported videos and exports stay on your PC and are never part of this repo.

If you change the code, read [AGENTS.md](AGENTS.md) first.
