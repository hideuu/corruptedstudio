// Draws a share of the frames in its own process, encodes them, and measures them on the way.
const fs=require('node:fs'),{spawn}=require('node:child_process'),L=require('./load.cjs');
(async()=>{
  const [folder,job,part,parts,file]=process.argv.slice(2),{words,captionList,timing,ffmpeg}=JSON.parse(fs.readFileSync(job,'utf8'));
  const {film}=await L.load(folder,words,timing.loopStart+.4),P=L.painter(film,captionList,timing,L.OUT),W=L.WIDTH*L.OUT,H=L.HEIGHT*L.OUT;
  const n=timing.frames,a=Math.floor(n*part/parts),b=Math.floor(n*(+part+1)/parts),small=[];
  const enc=spawn(ffmpeg,['-loglevel','error','-y','-f','rawvideo','-pixel_format','rgba','-video_size',`${W}x${H}`,'-framerate',String(L.FPS),'-i','-','-c:v','libx264','-preset','veryfast','-threads','2','-crf','17','-pix_fmt','yuv420p','-video_track_timescale','15360',file],{windowsHide:true,stdio:['pipe','ignore','pipe']});
  let err='';enc.stderr.on('data',d=>err+=d);enc.stdin.on('error',()=>{});const ended=new Promise((ok,no)=>{enc.on('error',no);enc.on('exit',c=>c?no(new Error(err||'The video could not be encoded')):ok());});ended.catch(()=>{});
  // One extra frame either side, so changes across the joins are measured too.
  for(let i=Math.max(0,a-2);i<Math.min(n,b+1);i++){
    P.draw(i/L.FPS);const px=P.ctx.getImageData(0,0,W,H).data;
    if(i>=a&&i<b&&!enc.stdin.write(Buffer.from(px.buffer,px.byteOffset,px.byteLength)))await Promise.race([new Promise(ok=>enc.stdin.once('drain',ok)),ended]);
    const g=new Uint8Array(90*160),s=W/90;for(let y=0;y<160;y++)for(let x=0;x<90;x++){const k=(Math.floor((y+.5)*s)*W+Math.floor((x+.5)*s))*4;g[y*90+x]=px[k]*.3+px[k+1]*.59+px[k+2]*.11;}
    small.push([i,g]);
  }
  enc.stdin.end();await ended;
  const stats=[];for(let j=1;j<small.length;j++){const [i,g]=small[j];if(i<a||i>=b)continue;const q=small[j-1][1],nx=small[j+1]?.[1];let moved=0,blink=0,sx=0,sy=0;
    for(let k=0;k<g.length;k++){const d=Math.abs(g[k]-q[k]);if(d>10)moved++;if(nx&&d>45&&Math.abs(nx[k]-q[k])<8){blink++;sx+=k%90;sy+=Math.floor(k/90);}}
    stats.push([i,moved,blink,blink?Math.round(sx/blink*2):0,blink?Math.round(sy/blink*2):0]);}
  fs.writeFileSync(`${job}.${part}`,JSON.stringify(stats));
})().catch(e=>{console.error(e.message);process.exitCode=1;});
