// Fetches a linked video for a moment, so its style can be read. Needs yt-dlp.exe in this folder. Without it, links stay hidden.
const fs = require('node:fs/promises');
const { existsSync } = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const program = path.join(__dirname, 'yt-dlp.exe');
const sites = ['tiktok.com', 'youtube.com', 'youtu.be', 'instagram.com', 'facebook.com', 'fb.watch'];
const ready = () => existsSync(program);

function checkLink(text) {
  let url;
  try { url = new URL(String(text).trim()); }
  catch { throw new Error('Choose a full link that starts with https://'); }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !sites.some((site) => host === site || host.endsWith(`.${site}`))) {
    throw new Error('Choose a link from TikTok, YouTube, Instagram or Facebook.');
  }
  return url.href;
}

// Downloads one video of up to 10 minutes into dir and returns its file.
async function fetchVideo(link, dir) {
  const url = checkLink(link);
  if (!ready()) throw new Error('Choose a video file instead. The program that opens links is not installed.');
  await new Promise((resolve, reject) => {
    execFile(program, ['--ignore-config', '--no-playlist', '--no-warnings', '--quiet', '--no-progress', '--no-cache-dir',
      '--max-filesize', '300M', '--match-filters', 'duration<=?600 & !is_live', '--socket-timeout', '20', '--retries', '2',
      '-f', 'b[height<=1920][ext=mp4]/bv*[height<=1920]+ba/b', '--merge-output-format', 'mp4', '--ffmpeg-location', path.join(__dirname, 'ffmpeg.exe'),
      '-o', path.join(dir, 'source.%(ext)s'), '--', url], { cwd: dir, timeout: 180_000, windowsHide: true, maxBuffer: 4 * 1024 ** 2 }, (error, _out, log) => {
      if (!error) return resolve();
      console.error('Opening a link failed:', String(log).trim().slice(-600) || error.message);
      reject(new Error('Choose a video file instead. The site did not let Studio open this link. Private videos and some sites are blocked.'));
    });
  });
  const name = (await fs.readdir(dir)).find((item) => /^source\.(?:mp4|webm|mkv|mov|m4v)$/u.test(item));
  if (!name) throw new Error('Choose a public video of up to 10 minutes.');
  return path.join(dir, name);
}

module.exports = { ready, checkLink, fetchVideo };
