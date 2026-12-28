const fs = require('node:fs');
const cleanCaptions = require('./episode-captions.cjs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { createCanvas, loadImage, Path2D, DOMMatrix } = require('@napi-rs/canvas');

const workspace = path.resolve(__dirname, '..', '..');
const width = 360;
const height = 640;
const fps = process.env.CORRUPTEDBIT_PREVIEW_FPS ? Number(process.env.CORRUPTEDBIT_PREVIEW_FPS) : 30;
const systemEncoder = spawnSync('ffmpeg', ['-version'], {windowsHide:true, encoding:'utf8'});
const ffmpeg = !systemEncoder.error && systemEncoder.status === 0 ? 'ffmpeg' : path.join(__dirname, 'ffmpeg.exe');
const labels = ['BROKEN PENCIL?','INTO WATER','LIGHT SPEED','REFRACTION','APPARENT POSITION','OPTICAL PRANK'];

function seconds(timestamp) {
  const [hours, minutes, seconds, millis] = timestamp.split(/[:,]/u).map(Number);
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

function readCaptions(source) {
  const captions = source.trim().split(/\r?\n\s*\r?\n/u).map((block, index) => {
    const [, timing, ...spoken] = block.split(/\r?\n/u);
    const [from, to] = timing.split(' --> ').map(seconds);
    const line = spoken.join(' ');
    return { from, to, line };
  });
  if (captions.length !== labels.length * 2
    || captions.some(({ from, to, line }) =>
      !Number.isFinite(from) || !Number.isFinite(to) || from >= to || !line)) {
    throw new Error('The synchronized Episode 007 cues do not match the caption layout.');
  }
  return captions;
}

async function loadArt() {
  const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'assets','corruptedbit','manifest.json'),'utf8'));
  const scope = vm.createContext({
    Path2D,
    DOMMatrix,
    corruptedBitAtlas: await loadImage(path.join(__dirname,'assets','corruptedbit',manifest.atlas)),
    corruptedBitManifest: manifest,
    document: { createElement: () => createCanvas(1, 1) },
  });
  scope.window = scope;
  for (const filename of ['viral.js', 'art.js', 'corruptedbit-character.js', 'episode-acting.js', 'art007.js']) {
    const script = new vm.Script(fs.readFileSync(path.join(__dirname, filename), 'utf8'), { filename });
    script.runInContext(scope);
  }
  if (typeof scope.drawArt007 !== 'function') throw new Error('art007.js must define window.drawArt007.');
  return scope.drawArt007;
}

function renderer(canvas, paint, captions, displayCaptions, timing) {
  const ctx = canvas.getContext('2d');
  const scenes = labels.map((label, index) => ({
    label,
    from: index === 0 ? 0 : captions[index * 2].from,
    to: index === labels.length - 1 ? timing.loopStart : captions[(index + 1) * 2].from,
  }));
  let openingFrame;
  const transitionPlates = new Map();
  return (time, includeCaptions=true) => {
    if (time >= timing.loopEnd && openingFrame) { ctx.putImageData(openingFrame, 0, 0); return; }
    const scene = scenes.findLastIndex(({ from }) => from <= time);
    const caption = displayCaptions.find(({ from, to }) => time >= from && time < to);
    const loop = Math.max(0, Math.min(1, (time - timing.loopStart) / (timing.loopEnd - timing.loopStart)));

    ctx.clearRect(0, 0, width, height);
    ctx.save();
    try {
      paint(ctx, {
        scene,
        t: time,
        local: time - scenes[scene].from,
        duration: scenes[scene].to - scenes[scene].from,
        width,
        height,
        loop,
        reaction: Math.max(0, time - captions[10].from),
      });
    } finally {
      ctx.restore();
    }
    const local = time - scenes[scene].from;
    if ((scene === 2 || scene === 5) && local < .3) {
      if (!transitionPlates.has(scene)) {
        const outgoing=createCanvas(width,height);
        const previous=scenes[scene-1];
        paint(outgoing.getContext('2d'),{scene:scene-1,t:previous.to-.045,local:previous.to-previous.from-.045,duration:previous.to-previous.from,width,height,loop:0});
        transitionPlates.set(scene,outgoing);
      }
      const p=Math.min(1,local/.3);
      const eased=p*p*(3-2*p);
      const edge=width*(1-eased);
      ctx.save();ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(edge+48,0);ctx.lineTo(edge-48,height);ctx.lineTo(0,height);ctx.closePath();ctx.clip();
      ctx.drawImage(transitionPlates.get(scene),-30*eased,0,width,height);
      ctx.restore();
    }
    if (includeCaptions && caption && time < timing.loopStart) cleanCaptions.paint(ctx,caption,width,height);
    if (time === 0) openingFrame = ctx.getImageData(0, 0, width, height);
  };
}

function voiceDuration(audio) {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-i', audio, '-f', 'null', '-'], {
    timeout: 15000, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'],
  });
  if (result.error) throw result.error;
  const match = result.stderr?.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/u);
  if (result.status !== 0 || !match) throw new Error('Could not determine narration duration.');
  const [, hours, minutes, seconds] = match.map(Number);
  return hours * 3600 + minutes * 60 + seconds;
}

async function encode(output, audio, canvas, draw, { duration, frames: totalFrames }) {
  const ctx = canvas.getContext('2d');
  const file = path.join(output, audio ? 'short.mp4' : 'preview.mp4');
  const temp = path.join(output, 'short.rendering.mp4');
  const raw = path.join(output, 'frames.rendering.rgba');
  const instrumental = path.join(workspace, 'ep003', 'bgm.wav');
  const tempo = Math.max(.5, 16 / duration);
  const bed = 'atrim=end=16,atempo=' + tempo + ',apad,volume=0.41,afade=t=out:st=' + (duration-.045) + ':d=0.045';
  const mix = audio ? '[1:a]aformat=sample_rates=48000,pan=stereo|c0=c0|c1=c0,apad,volume=0.85[voice];[2:a]'+bed+'[music];[voice][music]amix=inputs=2:duration=longest,volume=2[audio]' : '[1:a]'+bed+'[audio]';
  try {
    const fd = fs.openSync(raw, 'w');
    try {
      for(let frame=0; frame<totalFrames; frame++){
        draw(frame/fps,true);
        const pixels=ctx.getImageData(0,0,width,height).data;
        fs.writeSync(fd,Buffer.from(pixels.buffer,pixels.byteOffset,pixels.byteLength));
        if((frame+1)%fps===0) console.log('Rendered through '+(frame+1)/fps+'s of '+duration+'s.');
      }
    } finally {fs.closeSync(fd);}
    const result = spawnSync(ffmpeg, [
      '-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgba',
      '-video_size',width+'x'+height,'-framerate',String(fps),'-i',raw,
      ...(audio ? ['-i',audio] : []),'-i',instrumental,'-filter_complex_threads','2','-filter_complex',mix,
      '-map','0:v:0','-map','[audio]','-t',String(duration),'-vf','scale=1080:1920:flags=neighbor,fps=30',
      '-c:v','libx264','-preset','ultrafast','-threads','4','-crf','17','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','320k','-movflags','+faststart',temp,
    ], {windowsHide:true,encoding:'utf8',cwd:output});
    if(result.error || result.status !== 0) throw result.error || new Error(result.stderr);
    fs.renameSync(temp,file);
  } finally {fs.rmSync(raw,{force:true});fs.rmSync(temp,{force:true});}
}
async function main() {
  const output = path.resolve(process.argv[2] || path.join(workspace, 'ep007'));
  const audio = process.argv[3] ? path.resolve(process.argv[3]) : null;
  const sceneFile=path.join(output,'scene-cues.srt');
  const captions=readCaptions(fs.readFileSync(fs.existsSync(sceneFile)?sceneFile:path.join(output,'captions.srt'),'utf8'));
  const timedWords=cleanCaptions.readWordTimings(fs.readFileSync(path.join(output,'words.srt'),'utf8'));
  const groups=[
    [[3],[]],[[3],['broken']],[[1],['underwater']],
    [[3],['watch']],[[3,2],['dip']],
    [[3],['slower']],[[3,2],['water','air']],
    [[3],['crosses']],[[3,2],['surface','angle']],[[3],['direction']],
    [[3],['brain']],[[3],['light']],[[3,1],['straight']],
    [[3],['submerged']],[[3],['shifted']],
    [[3],['out']],[[3],['fine']],[[3,2],['pranked']]
  ].map(([rows,highlight])=>({rows,highlight}));
  const displayCaptions=cleanCaptions.groupWords(timedWords,groups);
  const loopStart = Math.max(captions.at(-1).to,displayCaptions.at(-1).to,audio?voiceDuration(audio):0);
  const frames = Math.ceil((loopStart + .48) * fps);
  const timing = { loopStart, frames, duration: frames / fps, loopEnd: (frames - 1) / fps };
  const canvas = createCanvas(width, height);
  const draw = renderer(canvas, await loadArt(), captions, displayCaptions, timing);

  fs.mkdirSync(output, { recursive: true });
  const ctx = canvas.getContext('2d');
  cleanCaptions.writeSrt(path.join(output,'captions.srt'),displayCaptions);
  draw(0);
  const opening = Buffer.from(ctx.getImageData(0, 0, width, height).data);
  draw(timing.loopEnd);
  const closing = Buffer.from(ctx.getImageData(0, 0, width, height).data);
  if (!opening.equals(closing)) throw new Error('Opening and closing artwork differ.');


  draw(1.6);
  const cover = createCanvas(1080, 1920);
  const coverCtx = cover.getContext('2d');
  coverCtx.imageSmoothingEnabled = false;
  coverCtx.drawImage(canvas, 0, 0, cover.width, cover.height);
  fs.writeFileSync(path.join(output, 'cover.png'), cover.toBuffer('image/png'));
  const sheet = createCanvas(810,960);
  const sheetCtx = sheet.getContext('2d');
  sheetCtx.imageSmoothingEnabled = false;
  for (let i=0;i<6;i++) {
    draw(captions[2*i].from + .75);
    sheetCtx.drawImage(canvas, (i%3)*270, Math.floor(i/3)*480,270,480);
  }
  fs.writeFileSync(path.join(output,'sample-sheet.png'),sheet.toBuffer('image/png'));
  const motion = createCanvas(1080,1440);
  const motionCtx=motion.getContext('2d');
  motionCtx.imageSmoothingEnabled=false;
  for(const [i,t] of [3.2,3.35,3.50,3.65,3.82,4.05,4.22,4.42,17.5,17.8,18.05,18.35].entries()){draw(t);motionCtx.drawImage(canvas,i%4*270,Math.floor(i/4)*480,270,480);}
  fs.writeFileSync(path.join(output,'motion-sheet.png'),motion.toBuffer('image/png'));
  if (!process.env.CORRUPTEDBIT_STILLS_ONLY) await encode(output, audio, canvas, draw, timing);
  console.log('Wrote Episode 007 to ' + output);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

















