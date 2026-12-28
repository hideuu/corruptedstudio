const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { createCanvas, loadImage, Path2D, DOMMatrix } = require('@napi-rs/canvas');
const cleanCaptions = require('./episode-captions.cjs');

const workspace = path.resolve(__dirname, '..', '..');
const width = 360;
const height = 640;
const fps = 30;
const ffmpeg = spawnSync('ffmpeg',['-version'],{windowsHide:true,encoding:'utf8'}).status===0
  ? 'ffmpeg' : path.join(__dirname,'ffmpeg.exe');
const sceneStarts = [0,1.93,5.88,8.08,10.72,14.36];
const captionGroups = [
  [[2,2],['orange','float']],[[3],['peel']],[[2,2],['sinks']],[[1],['why']],
  [[3],['peel']],[[3],['air','pockets']],[[3,2],['orange']],[[2,2],['dense','water']],
  [[3],['peel']],[[3],['orange']],[[3,1],['buoyancy']],[[2,2],[]],
  [[3],[]],[[2],['life','jackets']]
].map(([rows,highlight])=>({rows,highlight}));

function encoder(args,opts={}){
  const result=spawnSync(ffmpeg,args,{windowsHide:true,encoding:'utf8',...opts});
  if(result.error||result.status!==0)throw result.error||new Error(result.stderr);
  return result;
}
function voiceDuration(file){
  const result=encoder(['-hide_banner','-i',file,'-f','null','-']);
  const m=result.stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/u);
  if(!m)throw new Error('Could not read narration duration');
  return +m[1]*3600 + +m[2]*60 + +m[3];
}
async function loadArt(){
  const dir=path.join(__dirname,'assets','corruptedbit');
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  const scope=vm.createContext({
    Path2D,DOMMatrix,
    corruptedBitAtlas:await loadImage(path.join(dir,manifest.atlas)),
    corruptedBitManifest:manifest,
    document:{createElement:()=>createCanvas(1,1)}
  });
  scope.window=scope;
  // The fourth argument picks the artwork; art008-v2.js uses the shared cat-rig.js.
  const art=process.argv[4]||'art008.js';
  scope.corruptedBitPaws=await loadImage(path.join(dir,'paws.png'));
  scope.corruptedBitSurprised=await loadImage(path.join(dir,'head-surprised.png'));
  scope.corruptedBitPawMeta=JSON.parse(fs.readFileSync(path.join(dir,'paws.json'),'utf8'));
  for(const file of ['corruptedbit-character.js','cat-rig.js',art]){
    const script = new vm.Script(fs.readFileSync(path.join(__dirname,file),'utf8'),{filename:file});
    script.runInContext(scope);
  }
  if(typeof scope.drawArt008 !== 'function') throw new Error('Artwork function not loaded');
  return scope.drawArt008;
}
function makeRenderer(canvas,paint,displayCaptions,timing){
  const ctx=canvas.getContext('2d');
  const opening=createCanvas(width,height);
  paint(opening.getContext('2d'),{scene:0,local:0,t:0,width,height,loop:0});
  const outgoing=new Map();
  const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  return(time,includeCaption=true)=>{
    ctx.clearRect(0,0,width,height);
    if(time>=timing.loopEnd){
      ctx.drawImage(opening,0,0);return;
    }
    const scene=sceneStarts.findLastIndex(start=>start<=time);
    const start=sceneStarts[scene];
    const end=sceneStarts[scene+1]||timing.loopStart;
    const local=time-start;
    const loop=smooth((time-timing.loopStart)/(timing.loopEnd-timing.loopStart));
    paint(ctx,{scene,t:time,local,duration:end-start,width,height,loop});
    // A short angled wipe makes the experiment-to-cutaway transitions clear.
    if((paint.wipes||[2,5]).includes(scene)&&local<.22){
      if(!outgoing.has(scene)){
        const c=createCanvas(width,height);
        paint(c.getContext('2d'),{scene:scene-1,t:start-.05,local:start-sceneStarts[scene-1]-.05,width,height,loop:0});
        outgoing.set(scene,c);
      }
      const p=smooth(local/.22);
      const edge=width*(1-p);
      ctx.save();ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(edge+32,0);ctx.lineTo(edge-32,height);ctx.lineTo(0,height);ctx.closePath();ctx.clip();
      ctx.drawImage(outgoing.get(scene),-23*p,0);
      ctx.restore();
    }
    if(loop>0&&paint.loopWipe){ // The loop uses the same wipe as every other change of shot.
      const p=smooth((time-timing.loopEnd+.24)/.22),edge=width*(1-p);
      if(p>0){ctx.save();ctx.beginPath();ctx.moveTo(edge+32,0);ctx.lineTo(width,0);ctx.lineTo(width,height);ctx.lineTo(edge-32,height);ctx.closePath();ctx.clip();ctx.drawImage(opening,0,0);ctx.restore();}
    }
    if(loop>0&&!paint.seamless&&!paint.loopWipe){
      ctx.save();ctx.globalAlpha=loop;ctx.drawImage(opening,0,0);ctx.restore();
    }
    if(includeCaption&&time<timing.loopStart){
      const caption=displayCaptions.find(({from,to})=>time>=from&&time<to);
      if(caption)cleanCaptions.paint(ctx,caption,width,height);
    }
  };
}
function still(draw,canvas,time,file){
  draw(time);
  const cover=createCanvas(1080,1920);
  const c=cover.getContext('2d');c.imageSmoothingEnabled=false;c.drawImage(canvas,0,0,cover.width,cover.height);
  fs.writeFileSync(file,cover.toBuffer('image/png'));
}
function sheet(draw,canvas,times,columns,file){
  const rows=Math.ceil(times.length/columns),sw=270,sh=480;
  const board=createCanvas(sw*columns,sh*rows),ctx=board.getContext('2d');
  ctx.imageSmoothingEnabled=false;
  for(const [i,t] of times.entries()){
    draw(t);ctx.drawImage(canvas,i%columns*sw,Math.floor(i/columns)*sh,sw,sh);
  }
  fs.writeFileSync(file,board.toBuffer('image/png'));
}
function writeScenes(output,captionEnd) {
  const lines=['This orange can float,','but peel it and suddenly it sinks. Why?','The peel contains tiny air pockets','that make the whole orange less dense than water.','Remove the peel and the orange loses that extra buoyancy.','Turns out, oranges come with their own life jackets.'];
  const stamp=s=>{const x=Math.round(s*1000);return new Date(x).toISOString().slice(11,23).replace('.',',');};
  fs.writeFileSync(path.join(output,'scene-cues.srt'),sceneStarts.map((start,i)=>i+1+'\n'+stamp(start)+' --> '+stamp(sceneStarts[i+1]||captionEnd)+'\n'+lines[i]).join('\n\n')+'\n');
}
function encode(output,audio,canvas,draw,timing){
  const ctx=canvas.getContext('2d');
  const raw=path.join(output,'frames.rendering.rgba'),temp=path.join(output,'short.rendering.mp4');
  const music=path.join(workspace,'ep003','bgm.wav');
  const tempo=Math.max(.5,16/timing.duration);
  const bed='atrim=end=16,atempo='+tempo+',apad,volume=0.41,afade=t=out:st='+(timing.duration-.045)+':d=0.045';
  const mix='[1:a]aformat=sample_rates=48000,pan=stereo|c0=c0|c1=c0,apad,volume=0.85[voice];[2:a]'+bed+'[music];[voice][music]amix=inputs=2:duration=longest,volume=2[audio]';
  try {
    const fd=fs.openSync(raw,'w');
    try{
      for(let i=0;i<timing.frames;i++){
        draw(i/fps);const pixels=ctx.getImageData(0,0,width,height).data;
        fs.writeSync(fd,Buffer.from(pixels.buffer,pixels.byteOffset,pixels.byteLength));
        if((i+1)%fps===0)console.log('Rendered '+(i+1)/fps+'s of '+timing.duration+'s');
      }
    } finally {fs.closeSync(fd);}
    encoder(['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgba','-video_size',width+'x'+height,'-framerate',String(fps),'-i',raw,
      '-i',audio,'-i',music,'-filter_complex_threads','2','-filter_complex',mix,'-map','0:v:0','-map','[audio]','-t',String(timing.duration),
      '-vf','scale=1080:1920:flags=neighbor,fps=30','-c:v','libx264','-preset','ultrafast','-threads','4','-crf','17','-pix_fmt','yuv420p',
      '-c:a','aac','-b:a','320k','-movflags','+faststart',temp],{cwd:output});
    fs.renameSync(temp,path.join(output,'short.mp4'));
  } finally {
    fs.rmSync(raw,{force:true});fs.rmSync(temp,{force:true});
  }
}
async function main(){
  const output=path.resolve(process.argv[2]||path.join(workspace,'ep008'));
  const audio=path.resolve(process.argv[3]||path.join(output,'user-voice.wav'));
  const timedWords=cleanCaptions.readWordTimings(fs.readFileSync(path.join(output,'words.srt'),'utf8'));
  const captions=cleanCaptions.groupWords(timedWords,captionGroups);
  const end=captions.at(-1).to;
  const loopStart=Math.max(end,voiceDuration(audio));
  const frames=Math.ceil((loopStart+.48)*fps);
  const timing={loopStart,frames,duration:frames/fps,loopEnd:(frames-1)/fps};
  const canvas=createCanvas(width,height);
  const draw=makeRenderer(canvas,await loadArt(),captions,timing);
  cleanCaptions.writeSrt(path.join(output,'captions.srt'),captions);
  writeScenes(output,end);
  still(draw,canvas,.95,path.join(output,'cover.png'));
  sheet(draw,canvas,[.82,4.62,7.5,9.7,13.2,16.9],3,path.join(output,'sample-sheet.png'));
  sheet(draw,canvas,[.25,.55,1.08,2.22,2.48,2.86,3.2,3.88,4.12,4.38,4.66,5.1],4,path.join(output,'motion-sheet.png'));
  draw(0,false);const first=Buffer.from(canvas.getContext('2d').getImageData(0,0,width,height).data);
  draw(timing.loopEnd,false);const last=Buffer.from(canvas.getContext('2d').getImageData(0,0,width,height).data);
  if(!first.equals(last))throw new Error('Loop end and start do not match');
  if(!process.env.CORRUPTEDBIT_STILLS_ONLY) encode(output,audio,canvas,draw,timing);
  console.log('Episode 008 ready '+output);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
