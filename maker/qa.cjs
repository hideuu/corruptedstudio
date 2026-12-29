// Looks at the finished video the way a picky viewer would, before it is saved.
// 1. Cuts pictures out of short.mp4 itself (whole frames, big frames, hands, possible flickers, the loop).
// 2. Measures size, length, sound level and gaps.
// 3. Asks the checking agent (video-checker.md, run by the signed-in `claude` command) to judge them.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process'),L=require('./load.cjs');
const W=1080,H=1920,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const agentFile=path.join(__dirname,'video-checker.md');
async function gather(folder,{film,words,timing,ffmpeg,flicker=[]}){
  const video=path.join(folder,'short.mp4'),dir=path.join(folder,'check'),files=[];fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir);
  const last=timing.frames-1,shotAt=t=>Math.max(0,film.shots.findLastIndex(s=>s.from<=t+1e-6)),word=t=>words.findLast(w=>w.from<=t+.01)?.word||'';
  // Frame n of the video, cut to x,y,w,h and drawn at size a x b.
  const grab=(n,[x,y,w,h],a,b)=>new Promise(ok=>{const p=spawn(ffmpeg,['-loglevel','error','-ss',String(Math.max(0,(n-.5)/L.FPS)),'-i',video,'-frames:v','1','-vf',`crop=${w}:${h}:${x}:${y},scale=${a}:${b}:flags=${a>=w?'neighbor':'area'}`,'-f','rawvideo','-pix_fmt','rgba','-threads','1','-'],{windowsHide:true,stdio:['ignore','pipe','ignore']}),got=[];p.stdout.on('data',d=>got.push(d));p.on('error',()=>ok(null));p.on('close',()=>{
    const raw=Buffer.concat(got);if(raw.length!==a*b*4)return ok(null);const c=L.createCanvas(a,b),q=c.getContext('2d'),im=q.createImageData(a,b);im.data.set(raw);q.putImageData(im,0,0);ok(c);});});
  const pool=async(list,job)=>{const out=[];let i=0;await Promise.all(Array.from({length:Math.max(2,Math.min(6,os.cpus().length-1))},async()=>{while(i<list.length){const k=i++;out[k]=await job(list[k]);}}));return out;};
  const sheet=async(name,list,cols,a,b)=>{const pics=await pool(list,s=>grab(s.n,s.crop||[0,0,W,H],a-4,b)),per=cols*Math.max(1,Math.floor(1500/(b+26)));
    for(let k=0,part=1;k<list.length;k+=per,part++){const some=list.slice(k,k+per),c=L.createCanvas(cols*a,Math.ceil(some.length/cols)*(b+26)),x=c.getContext('2d');x.fillStyle='#140e1e';x.fillRect(0,0,c.width,c.height);
      some.forEach((s,i)=>{const X=i%cols*a,Y=Math.floor(i/cols)*(b+26),im=pics[k+i];x.fillStyle='#fff';x.font='bold 15px Arial';x.fillText(s.tag,X+5,Y+18,a-10);if(im)x.drawImage(im,X,Y+26);else{x.fillStyle='#f55';x.fillText('missing frame',X+5,Y+60);}});
      const f=`${name}-${part}.png`;fs.writeFileSync(path.join(dir,f),c.toBuffer('image/png'));files.push(f);}};
  const tag=n=>{const t=n/L.FPS;return `${t.toFixed(2)}s  shot ${shotAt(t)+1}  "${word(t)}"`;};
  // Whole video, four pictures a second.
  await sheet('1-story',Array.from({length:Math.floor(last/15)+1},(_,i)=>({n:i*15,tag:tag(i*15)})),6,256,455);
  // Each shot, bigger: just after it opens, in the middle, and before it ends.
  await sheet('2-big',film.shots.flatMap(s=>[.35,(s.to-s.from)/2,s.to-s.from-.08].map(d=>clamp(Math.round((s.from+d)*L.FPS),0,last)).filter((n,i,a)=>!i||n-a[i-1]>12).map(n=>({n,tag:tag(n)}))),4,400,711);
  // Every hand that is doing something, close up.
  const hands=[];
  for(const [i,s] of film.shots.entries()){if(s.full)continue;const z=s.close?2:1,[cx,cy]=s.close?(Array.isArray(s.close)?s.close:[62,150]):[90,160],ox=s.close?clamp(cx-45,0,90):0,oy=s.close?clamp(cy-80,0,160):0;
    for(const side of ['right','left']){let was=null;for(let t=.1;t<s.to-s.from-.03;t+=.1){const st=s.at(t),h=st[side],held=Object.entries(st.props).find(([,p])=>p.held===side)?.[0],busy=held||h.y<152,here=[h.x,h.y,held||''];
        if(!busy){was=null;continue;}
        if(was&&was[2]===here[2]&&Math.hypot(was[0]-h.x,was[1]-h.y)<6&&t-was[3]<.9)continue;was=[...here,t];
        const w=s.close?660:480,x=clamp(Math.round((h.x-ox)*z*6-w/2),0,W-w),y=clamp(Math.round((h.y-oy)*z*6-w/2),0,H-w);hands.push({n:Math.round((s.from+t)*L.FPS),crop:[x,y,w,w],tag:`${(s.from+t).toFixed(2)}s shot ${i+1} ${side}${held?' holds '+held:''}`});}}}
  const step=Math.max(1,hands.length/60);await sheet('3-hands',Array.from({length:Math.min(60,hands.length)},(_,i)=>hands[Math.floor(i*step)]),5,320,320);
  // Four frames in a row round each possible flicker, then across the loop.
  const spots=[];for(const [t,x,y] of flicker)if(!spots.some(q=>Math.abs(q[0]-t)<.2&&Math.hypot(q[1]-x,q[2]-y)<30))spots.push([t,x,y]);
  const rows=spots.slice(0,8).flatMap(([t,x,y])=>{const c=[clamp(Math.round(x*6-270),0,W-540),clamp(Math.round(y*6-270),0,H-540),540,540],n=Math.round(t*L.FPS);return [-1,0,1,2].map(d=>({n:clamp(n+d,0,last),crop:c,tag:`${((n+d)/L.FPS).toFixed(3)}s flicker?`}));});
  if(rows.length)await sheet('4-flicker',rows,4,360,360);
  await sheet('5-loop',[last-12,last-6,last,0].map((n,i)=>({n,tag:i<3?`end ${(n/L.FPS).toFixed(2)}s`:'first frame again'})),4,360,640);
  return {dir,files,skipped:Math.max(0,spots.length-8)};
}
function measure(folder,{ffmpeg,timing,voice}){
  const out=[],facts=[],r=spawnSync(ffmpeg,['-hide_banner','-i',path.join(folder,'short.mp4'),'-af','ebur128=peak=true,silencedetect=n=-45dB:d=0.7','-f','null','-'],{windowsHide:true,encoding:'utf8',maxBuffer:1e8}),e=r.stderr||'';
  if(r.status!==0)return {out:['the finished video could not be played: '+e.slice(-200)],facts};
  const size=e.match(/Video:.*?(\d{3,5})x(\d{3,5})/),fps=e.match(/([\d.]+) fps/),d=e.match(/Duration: (\d+):(\d+):([\d.]+)/),secs=d?+d[1]*3600+ +d[2]*60+ +d[3]:0,loud=[...e.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)?.[1],peak=[...e.matchAll(/Peak:\s+(-?[\d.]+) dBFS/g)].at(-1)?.[1];
  if(!size||+size[1]!==W||+size[2]!==H)out.push(`the video is ${size?size[1]+'x'+size[2]:'an unknown size'}, not 1080x1920`);
  if(!fps||Math.abs(fps[1]-60)>.5)out.push(`the video runs at ${fps?.[1]||'?'} frames a second, not 60`);
  if(Math.abs(secs-timing.duration)>.15)out.push(`the video is ${secs.toFixed(2)}s long but should be ${timing.duration.toFixed(2)}s`);
  if(secs>60)out.push(`the video is ${secs.toFixed(0)}s long. The channel aims for 18 to 24`);
  if(!/Audio:/.test(e))out.push('the video has no sound');
  else if(voice){if(+loud<-22||+loud>-11)out.push(`the sound level is ${loud} LUFS. Earlier episodes are about -16`);if(+peak>-.3)out.push(`the sound is so loud it may crackle (peak ${peak} dB)`);
    for(const m of e.matchAll(/silence_start: ([\d.]+)/g))if(+m[1]<timing.loopStart-.7)out.push(`there is silence at ${(+m[1]).toFixed(2)}s`);}
  facts.push(`${size?.[1]}x${size?.[2]}, ${fps?.[1]} fps, ${secs.toFixed(2)}s, sound ${loud} LUFS, peak ${peak} dB`);return {out,facts};
}
function claude(){const home=path.join(os.homedir(),'.local','bin',process.platform==='win32'?'claude.exe':'claude');if(process.env.CHECK_CLAUDE)return process.env.CHECK_CLAUDE;if(fs.existsSync(home))return home;
  const r=spawnSync(process.platform==='win32'?'where':'which',['claude'],{windowsHide:true,encoding:'utf8'});return r.status===0?r.stdout.split(/\r?\n/).find(l=>process.platform!=='win32'||/\.exe$/i.test(l)):null;}
function brief(folder,ep,film,words,files,facts,dir){
  return `Check this finished video.\n\nTitle: ${ep.title}\nMeasured: ${facts.join('; ')}\nSpoken words: ${words.map(w=>w.word).join(' ')}\n\nShots:\n${film.shots.map((s,i)=>`${i+1}. ${s.name}, ${s.from.toFixed(2)} to ${s.to.toFixed(2)}s${s.full?', full-screen scene':''}: "${words.filter(w=>w.from>=s.from-.02&&w.from<s.to-.02).map(w=>w.word).join(' ')}"`).join('\n')}\n\nOpen every one of these pictures with Read, in this order:\n${files.map(f=>path.join(dir,f)).join('\n')}\n`;
}
const REPLY='\n\nFinish with one JSON block and nothing after it:\n```json\n{"findings":[{"time":2.85,"level":"fix","problem":"what looks wrong, in plain words","change":"what to change in episode.js"}],"summary":"one plain sentence"}\n```\n`level` is "fix" or "look". Use an empty list when nothing is wrong.';
const readReply=text=>{const m=[...String(text).matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].at(-1)?.[1]??String(text).slice(String(text).indexOf('{'));const j=JSON.parse(m);if(!Array.isArray(j.findings))throw new Error('no findings list');return j;};
function ask(prompt,dir,files){return new Promise((ok,no)=>{
  const exe=claude();if(!exe)return no(new Error('the claude command is not installed on this computer'));
  const env={...process.env};for(const k of ['CLAUDECODE','CLAUDE_CODE_ENTRYPOINT','CLAUDE_CODE_SESSION_ID','CLAUDE_CODE_CHILD_SESSION'])delete env[k]; // may itself be started from a Claude session
  const p=spawn(exe,['-p','--tools','Read','--allowedTools','Read','--strict-mcp-config','--no-session-persistence','--model',process.env.CHECK_MODEL||'opus','--output-format','stream-json','--verbose'],{cwd:dir,env,windowsHide:true});
  let buf='',err='',result=null;const seen=new Set(),waiting=new Map(),timer=setTimeout(()=>{p.kill();no(new Error('the check took longer than 15 minutes'));},9e5);
  const line=l=>{let j;try{j=JSON.parse(l);}catch{return;}if(j.type==='result')result=j;
    for(const c of Array.isArray(j.message?.content)?j.message.content:[]){if(c.type==='tool_use'&&c.name==='Read')waiting.set(c.id,path.basename(String(c.input?.file_path||'').replace(/\\/g,'/')));if(c.type==='tool_result'&&!c.is_error&&waiting.has(c.tool_use_id))seen.add(waiting.get(c.tool_use_id));}};
  p.stdout.setEncoding('utf8');p.stdout.on('data',d=>{buf+=d;let i;while((i=buf.indexOf('\n'))>=0){line(buf.slice(0,i));buf=buf.slice(i+1);}});p.stderr.on('data',d=>err+=d);p.stdin.on('error',()=>{});
  p.on('error',e=>{clearTimeout(timer);no(e);});p.on('close',()=>{clearTimeout(timer);line(buf);if(!result||result.is_error)return no(new Error(String(result?.result||err||'the checking agent stopped').trim().slice(0,300)));
    try{ok({...readReply(result.result),missed:files.filter(f=>!seen.has(f))});}catch(e){no(new Error('the answer could not be read: '+e.message));}});
  p.stdin.end(prompt);});}
async function check(folder,o){
  const m=measure(folder,o),problems=m.out.map(s=>'checker: '+s),notes=[],{dir,files,skipped}=await gather(folder,o);
  const body=fs.readFileSync(agentFile,'utf8').replace(/^\uFEFF?---[\s\S]*?\n---\s*/,''),text=brief(folder,o.ep,o.film,o.words,files,m.facts,dir);fs.writeFileSync(path.join(dir,'brief.txt'),text);
  try{const r=await ask(body+'\n\n---\n\n'+text+REPLY,dir,files);
    for(const f of r.findings)(f.level==='fix'?problems:notes).push(`checker${Number.isFinite(+f.time)?` at ${(+f.time).toFixed(2)}s`:''}: ${String(f.problem).replace(/[.\s]*$/,'.')}${f.change?' Change: '+f.change:''}`);
    if(r.missed.length)notes.push(`the checker did not open ${r.missed.length} of ${files.length} pictures: ${r.missed.join(', ')}`);
    if(skipped)notes.push(`${skipped} more possible flickers were not shown to the checker`);
    return {problems,notes,line:`${r.missed.length?'NOT FULLY CHECKED':'CHECKED'} by the agent: it looked at ${files.length-r.missed.length} of ${files.length} pictures. ${r.summary||''}`};
  }catch(e){return {problems,notes,line:`NOT CHECKED by the agent, because ${e.message}. Ask Claude to "check this video with studio/maker/video-checker.md". The pictures are in ${dir}`};}
}
module.exports={check,gather,measure,readReply,brief};
