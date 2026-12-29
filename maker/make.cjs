// Makes an episode from a folder holding episode.js and a voice recording.
//   node make.cjs <folder>            everything, then saves to Videos
//   node make.cjs <folder> --check    quick check and review pictures, no video
//   node make.cjs <folder> --no-save  everything, without the copy in Videos
//   node make.cjs <folder> --qa       check the video that is already there, without drawing it again
//   node make.cjs <folder> --save     save the video that is already there, whatever the checker said
//   node make.cjs <folder> --no-qa    everything, without the checking agent
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process');
const L=require('./load.cjs'),R=require('./review.cjs'),Q=require('./qa.cjs');
const args=process.argv.slice(2),flags=new Set(args.filter(a=>a.startsWith('--'))),folder=path.resolve(args.find(a=>!a.startsWith('--'))||'.');
const has=spawnSync('ffmpeg',['-version'],{windowsHide:true}).status===0,ffmpeg=has?'ffmpeg':path.join(L.app,'ffmpeg.exe');
const ff=a=>{const r=spawnSync(ffmpeg,a,{windowsHide:true,encoding:'utf8',maxBuffer:1e8});if(r.error||r.status!==0)throw r.error||new Error(r.stderr.slice(-600));return r;};
const say=m=>console.log(m);
function voiceFile(){const f=fs.readdirSync(folder).filter(n=>/\.(wav|mp3|m4a|aac|ogg|flac)$/i.test(n)&&!/^voice-16k/.test(n));
  if(f.length>1){const v=f.find(n=>/^(user-)?voice\./i.test(n));if(!v)throw new Error('There is more than one sound file in the folder. Name the voiceover voice.wav: '+f.join(', '));return path.join(folder,v);}
  return f[0]&&path.join(folder,f[0]);}
const lengthOf=f=>{const m=ff(['-hide_banner','-i',f,'-f','null','-']).stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);return +m[1]*3600+ +m[2]*60+ +m[3];};
// Hear when each word is spoken, then match that to the written script.
function timings(ep,voice,notes){
  const script=L.scriptWords(ep);
  if(!voice){notes.push('No voiceover in the folder yet, so word times are guessed.');let t=.05;
    return script.map(s=>{const d=.15+L.norm(s.word).length*.055,w={...s,from:t,to:t+d};t+=d+(/[.!?]/.test(s.word)?.5:/[,;:]/.test(s.word)?.2:.03);return w;});}
  const cache=path.join(folder,'voice-words.json');let heard;
  const stat=fs.statSync(voice),key=`${path.basename(voice)} ${stat.size} ${Math.round(stat.mtimeMs)}`;
  try{const c=JSON.parse(fs.readFileSync(cache,'utf8'));if(c.key===key)heard=c.words;}catch{}
  if(!heard){say('Listening to the voiceover...');const wav=path.join(folder,'voice-16k.tmp.wav'),out=path.join(folder,'voice-16k.tmp'),dir=path.join(L.app,'whisper');
    try{ff(['-y','-loglevel','error','-i',voice,'-ar','16000','-ac','1',wav]);
      const r=spawnSync(path.join(dir,'whisper-cli.exe'),['-m',path.join(dir,'ggml-base.en.bin'),'-f',wav,'-oj','-of',out,'-ml','1','-sow','-l','en'],{cwd:dir,windowsHide:true,encoding:'utf8'});
      if(r.error||r.status!==0)throw r.error||new Error('The voice could not be transcribed: '+r.stderr.slice(-300));
      heard=JSON.parse(fs.readFileSync(out+'.json','utf8')).transcription.map(s=>({word:s.text.trim(),from:s.offsets.from/1000,to:s.offsets.to/1000})).filter(w=>L.norm(w.word));
      fs.writeFileSync(cache,JSON.stringify({key,words:heard}));
    }finally{fs.rmSync(wav,{force:true});fs.rmSync(out+'.json',{force:true});}}
  // Best line-up of the two word lists.
  const A=script.map(s=>L.norm(s.word)),B=heard.map(h=>L.norm(h.word)),cost=(a,b)=>a===b?0:a[0]===b[0]&&Math.abs(a.length-b.length)<3?.6:1.3;
  const M=Array.from({length:A.length+1},(_,i)=>Array.from({length:B.length+1},(_,j)=>i?j?0:i:j));
  for(let i=1;i<=A.length;i++)for(let j=1;j<=B.length;j++)M[i][j]=Math.min(M[i-1][j]+1,M[i][j-1]+1,M[i-1][j-1]+cost(A[i-1],B[j-1]));
  const hit=[];for(let i=A.length,j=B.length;i&&j;){if(M[i][j]===M[i-1][j-1]+cost(A[i-1],B[j-1])){if(cost(A[i-1],B[j-1])<1)hit[i-1]=heard[j-1];i--;j--;}else if(M[i][j]===M[i-1][j]+1)i--;else j--;}
  const missed=script.filter((_,i)=>!hit[i]).map(s=>s.word);
  if(missed.length>script.length*.3)throw new Error(`The voiceover does not match the script. Heard: "${heard.map(h=>h.word).join(' ')}"`);
  if(missed.length)notes.push('Not clearly heard in the voiceover, so their timing is estimated: '+missed.join(', '));
  const end=lengthOf(voice),W=script.map((s,i)=>({...s,from:hit[i]?.from,to:hit[i]?.to}));
  for(let i=0;i<W.length;i++)if(W[i].from===undefined){let j=i;while(j<W.length&&W[j].from===undefined)j++;const a=i?W[i-1].to:0,b=j<W.length?W[j].from:end,n=j-i;for(let k=i;k<j;k++){W[k].from=a+(b-a)*(k-i)/n;W[k].to=a+(b-a)*(k-i+1)/n;}}
  // Some words come back with almost no length; share time with the word before.
  for(let i=1;i<W.length;i++)if(W[i].to-W[i].from<.06&&W[i-1].to-W[i-1].from>.2){const a=W[i-1].from,b=Math.max(W[i].to,W[i].from+.01),p=L.norm(W[i-1].word).length,q=L.norm(W[i].word).length;W[i].from=W[i-1].to=a+(b-a)*p/(p+q);W[i].to=b;}
  return W;
}
const cores=Math.max(1,Math.min(4,Math.floor(os.cpus().length/2)));
async function film(words,captionList,timing,voice){
  const part=i=>path.join(folder,`part${i}.tmp.mp4`),list=path.join(folder,'parts.tmp.txt'),job=path.join(folder,'job.tmp.json'),temp=path.join(folder,'short.tmp.mp4');
  try{
    fs.writeFileSync(job,JSON.stringify({words,captionList,timing,ffmpeg}));
    await Promise.all(Array.from({length:cores},(_,i)=>new Promise((ok,no)=>{let err='';const p=spawn(process.execPath,[path.join(__dirname,'frames.cjs'),folder,job,i,cores,part(i)],{windowsHide:true});p.stderr.on('data',d=>err+=d);p.on('error',no);p.on('exit',c=>c?no(new Error(err||'A drawing process stopped')):ok());})));
    const stats=Array.from({length:cores},(_,i)=>JSON.parse(fs.readFileSync(`${job}.${i}`,'utf8'))).flat();
    fs.writeFileSync(list,Array.from({length:cores},(_,i)=>`file 'part${i}.tmp.mp4'\n`).join(''));
    const music=path.join(__dirname,'..','..','ep003','bgm.wav'),d=timing.duration,bed=`atrim=end=16,atempo=${Math.max(.5,Math.min(1,16/d))},apad,volume=0.41,afade=t=out:st=${d-.045}:d=0.045`;
    const sound=voice?['-i',voice]:['-f','lavfi','-i','anullsrc=r=48000:cl=mono'];
    ff(['-loglevel','error','-y','-f','concat','-safe','0','-i',list,...sound,'-i',music,'-filter_complex',`[1:a]aformat=sample_rates=48000:channel_layouts=mono,pan=stereo|c0=c0|c1=c0,apad,volume=0.85[v];[2:a]${bed}[m];[v][m]amix=inputs=2:duration=longest,volume=2[a]`,
      '-map','0:v:0','-map','[a]','-t',String(d),'-c:v','copy','-c:a','aac','-b:a','320k','-movflags','+faststart',temp]);
    fs.renameSync(temp,path.join(folder,'short.mp4'));return stats;
  }finally{for(const f of [job,temp,list,...Array.from({length:cores},(_,i)=>part(i)),...Array.from({length:cores},(_,i)=>`${job}.${i}`)])fs.rmSync(f,{force:true});}
}
function save(ep){
  const clean=s=>s.replace(/[<>:"/\\|?*\x00-\x1f]/g,'').replace(/[. ]+$/,'').trim(),title=clean(ep.title||path.basename(folder)),base=path.join(os.homedir(),'Videos','CorruptedBit',clean((ep.number?`Episode ${String(ep.number).padStart(3,'0')} - `:'')+title));
  let dir=base;for(let n=2;fs.existsSync(dir);n++)dir=`${base} (version ${n})`; // never replaces an earlier version
  fs.mkdirSync(dir,{recursive:true});fs.copyFileSync(path.join(folder,'short.mp4'),path.join(dir,title+'.mp4'));
  for(const f of ['cover.png','captions.srt','episode-details.md'])if(fs.existsSync(path.join(folder,f)))fs.copyFileSync(path.join(folder,f),path.join(dir,f));return dir;
}
async function main(){
  const notes=[],problems=[],began=Date.now(),report=path.join(folder,flags.has('--qa')?'check-report.txt':'report.txt'),spots=path.join(folder,'flicker.json');let where='',qa='',ep;
  const finish=()=>{const text=[qa&&!qa.startsWith('CHECKED')&&!problems.length?'Drawn with no problems found, but the checking agent did not finish its check.':problems.length?`${problems.length} thing${problems.length>1?'s':''} to fix in episode.js. Paste this whole report into your chat with Claude.`:'No problems found.','',...problems.map(p=>'FIX  '+p),...notes.map(n=>'NOTE '+n.replace(/^note: /,'')),qa,where].filter((l,i,a)=>l||a[i-1]).join('\n').trim()+'\n';fs.writeFileSync(report,text);say('\n'+text);if(problems.length||qa&&!qa.startsWith('CHECKED'))process.exitCode=1;};
  try{
    if(!fs.existsSync(path.join(folder,'episode.js')))throw new Error('There is no episode.js in '+folder);
    ep=L.readEpisode(path.join(folder,'episode.js'));const voice=voiceFile(),words=timings(ep,voice,notes);
    const loopStart=Math.max(words.at(-1).to,voice?lengthOf(voice):0),frames=Math.ceil((loopStart+.48)*L.FPS),timing={loopStart,frames,duration:frames/L.FPS,loopEnd:(frames-1)/L.FPS};
    const {film:f}=await L.load(folder,words,loopStart+.4,!voice),captionList=L.groupCaptions(words,f.shots.map(s=>s.from));captionList.at(-1).to=Math.max(captionList.at(-1).to,timing.loopEnd-.24); // the last words stay up until the loop
    problems.push(...f.problems);notes.push(...f.notes);
    const done=path.join(folder,'short.mp4'),again=flags.has('--qa')||flags.has('--save');
    if(again){if(!fs.existsSync(done))throw new Error('There is no short.mp4 in the folder yet. Make the video first.');
      if(fs.statSync(done).mtimeMs<fs.statSync(path.join(folder,'episode.js')).mtimeMs)throw new Error('episode.js was changed after short.mp4 was made. Make the video again first.');}
    if(flags.has('--save')){where=`\nSaved to ${save(ep)}`;return finish();}
    const look=async flicker=>{if(flags.has('--no-qa'))return;say('The checking agent is looking at the video. This takes a few minutes...');const r=await Q.check(folder,{ep,film:f,words,timing,ffmpeg,voice,flicker});problems.push(...r.problems);notes.push(...r.notes);qa=r.line;};
    if(again){await look(fs.existsSync(spots)?JSON.parse(fs.readFileSync(spots,'utf8')):[]);if(qa.startsWith('CHECKED')&&!problems.length)where='\nIf it is not in Videos yet, save it with --save.';return finish();}
    if(problems.length)return finish(); // no point drawing until the file makes sense
    for(const m of R.motionCheck(f))(m.startsWith('note: ')||(!voice&&/jumps\. Leave|snaps/.test(m))?notes:problems).push(m);
    L.captions.writeSrt(path.join(folder,'captions.srt'),captionList);
    const P=L.painter(f,captionList,timing);R.sheets(P,f,words,timing,folder);
    const cover=L.createCanvas(1080,1920),x=cover.getContext('2d');x.imageSmoothingEnabled=false;x.drawImage(P.draw(Math.min(ep.cover??.6,loopStart)),0,0,1080,1920);fs.writeFileSync(path.join(folder,'cover.png'),cover.toBuffer('image/png'));
    const d=ep.details;if(d)fs.writeFileSync(path.join(folder,'episode-details.md'),`# ${ep.title}\n\n**Description** — ${d.description||''}\n\n${d.source?`Source — ${d.source}\n\n`:''}${d.hashtags||''}\n\n**Tags** — ${d.tags||''}\n\n**Pinned comment** — ${d.comment||''}\n`);
    if(!flags.has('--check')){say(`Drawing ${frames} frames...`);const flicker=[];for(const m of R.frameCheck(await film(words,captionList,timing,voice),f,timing)){const k=m.match(/flicker at ([\d.]+)s, around x (\d+), y (\d+)/);if(k)flicker.push(k.slice(1).map(Number));(m.startsWith('note: ')?notes:problems).push(m);}R.player(folder,ep.title||path.basename(folder),words,f,timing);
      fs.writeFileSync(spots,JSON.stringify(flicker));if(!problems.length)await look(flicker);const unseen=qa&&!qa.startsWith('CHECKED');
      where=voice&&!problems.length&&!unseen&&!flags.has('--no-save')?`\nSaved to ${save(ep)}`:`\nDraft video: ${path.join(folder,'short.mp4')}`+(problems.length&&problems.every(p=>p.startsWith('checker'))?'\nIf you have looked and it is fine, save it with --save.':unseen?'\nNot saved to Videos, because nobody has checked it. If the claude command is signed out, run: claude auth login. Then check it with --qa, or save it anyway with --save.':'');}
    say(`Took ${Math.round((Date.now()-began)/1000)}s`);
  }catch(e){problems.push(e.message);}
  finish();
}
main();
