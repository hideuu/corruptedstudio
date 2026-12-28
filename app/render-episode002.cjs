const fs = require('node:fs');
const path = require('node:path');
const render = require('./render.cjs');
const episodes = require('./episodes.json');

async function main() {
  const workspace = path.resolve(__dirname, '..', '..');
  const output = path.resolve(process.argv[2] || path.join(workspace, 'final002'));
  const voiceDirectory = path.resolve(process.argv[3] || path.join(workspace, '.voice'));
  const episode = episodes.find((preset) => preset.theme === 'raisins' && preset.scenes[0].visual === 'bath');
  if (!episode) throw new Error('The Episode 002 preset is missing.');
  fs.mkdirSync(output, { recursive: true });
  await render(episode, output, (percent, message) => console.log(`${percent}% ${message}`), { voiceDirectory });
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
