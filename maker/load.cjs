// Loads the cat, the kitchen, the engine and one episode file.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const app=path.join(__dirname,'..','app'),{createCanvas,loadImage,Path2D,DOMMatrix}=require(path.join(app,'node_modules','@napi-rs','canvas'));
const captions=require(path.join(app,'episode-captions.cjs')); // also registers the lettering
const norm=w=>String(w).toLowerCase().replace(/[^a-z0-9]/g,'');
function readEpisode(file){
  // Copies from a chat often keep the ``` fences; ignore them.
  const code=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(l=>/^\s*```/.test(l)?'':l).join('\n');
  let ep;const box=vm.createContext({episode:e=>{ep=e;},Math});
  try{vm.runInContext(code,box,{filename:'episode.js',timeout:3000});}
  catch(e){const at=String(e.stack).match(/episode\.js:(\d+)/);throw new Error(`episode.js could not be read${at?' at line '+at[1]:''}: ${e.message}`);}
  if(!ep)throw new Error('episode.js must contain one episode({ ... }) call');
  if(typeof ep.script!=='string'||!ep.script.trim())throw new Error('episode.js needs a script: the exact words of the voiceover');
  return ep;
}
const L0=w=>w.toLowerCase().replace(/[^a-z0-9']/g,'');
const scriptWords=ep=>ep.script.trim().split(/\s+/).filter(w=>norm(w)).map(raw=>({word:raw.replace(/\*/g,''),star:raw.includes('*')}));
// Captions: break at punctuation, then into short lines of at most three words.
const LEAN=new Set('a an the and but or so that than to of in on at with from is are its it\'s their your my no not very less more because when if as by for into tiny'.split(' '));
const STARTS=new Set('and but or so that than because when if with from as by for into where while then'.split(' '));
function groupCaptions(words,cuts=[]){
  // Choose breaks that keep phrases whole: after punctuation, at a change of
  // shot, before a joining word, and never just after a small word.
  const n=words.length,best=[0],back=[0],atCut=i=>cuts.some(c=>Math.abs(c-words[i].from)<.02);
  for(let j=1;j<=n;j++){best[j]=1e9;for(let i=Math.max(0,j-6);i<j;i++){
    const g=words.slice(i,j),len=g.length,secs=(words[j]?.from??g.at(-1).to)-g[0].from,last=L0(g.at(-1).word);let v=best[i]+[0,6,1.5,0,0,1,2.5][len]+2;
    for(let k=i;k<j-1;k++){if(/[.!?]["'”’]?$/.test(words[k].word))v+=50;else if(/[,;:]["'”’]?$/.test(words[k].word))v+=5;if(atCut(k+1))v+=8;}
    if(secs<.45)v+=5;if(g.reduce((a,w)=>a+w.word.length+1,0)>27)v+=6;
    if(j<n&&!/[.,!?;:]["'”’]?$/.test(g.at(-1).word)){if(LEAN.has(last))v+=4;if(STARTS.has(L0(words[j].word)))v-=2;}
    if(v<best[j]){best[j]=v;back[j]=i;}}}
  const out=[];for(let j=n;j>0;j=back[j])out.unshift(words.slice(back[j],j));
  return out.map((g,i)=>{const long=g.reduce((a,w)=>a+w.word.length+1,0)>17,cut=g.length<3||(g.length===3&&!long)?g.length:[2,3].filter(k=>g.length-k<=3&&g.length-k>0).sort((a,b)=>{const c=k=>Math.abs(g.slice(0,k).map(w=>w.word).join(' ').length-g.slice(k).map(w=>w.word).join(' ').length)+(LEAN.has(L0(g[k-1].word))?4:0);return c(a)-c(b);})[0],rows=[g.slice(0,cut),g.slice(cut)].filter(r=>r.length);
    return {from:g[0].from,to:out[i+1]?.[0].from??g.at(-1).to,rows:rows.map(r=>r.map(w=>({word:w.word,highlight:w.star})))};});
}
async function load(folder,words,total,guessed){
  const dir=path.join(app,'assets','corruptedbit'),read=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')),m=read('manifest.json');
  const w=vm.createContext({Path2D,DOMMatrix,corruptedBitAtlas:await loadImage(path.join(dir,m.atlas)),corruptedBitManifest:m,corruptedBitPaws:await loadImage(path.join(dir,'paws.png')),corruptedBitPawMeta:read('paws.json'),
    corruptedBitSurprised:await loadImage(path.join(dir,'head-surprised.png')),document:{createElement:()=>createCanvas(1,1)}});w.window=w;
  for(const f of [path.join(app,'cat-rig.js'),path.join(app,'cat3d.js'),path.join(__dirname,'kit.js'),path.join(__dirname,'engine.js')])vm.runInContext(fs.readFileSync(f,'utf8'),w,{filename:path.basename(f)});
  const ep=readEpisode(path.join(folder,'episode.js')),film=w.maker.build(ep,words,total,guessed);
  return {ep,film,w};
}
const WIDTH=360,HEIGHT=640,FPS=60; // review pictures are WIDTH x HEIGHT; the video is drawn at OUT times that
const OUT=3;
// One finished frame: art, change-of-shot wipe, loop wipe and caption.
function painter(film,captionList,timing,zoom=1){
  const WIDTH=360*zoom,HEIGHT=640*zoom,canvas=createCanvas(WIDTH,HEIGHT),ctx=canvas.getContext('2d'),smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  const still=(t,only)=>{const c=createCanvas(WIDTH,HEIGHT);film.draw(c.getContext('2d'),{t,width:WIDTH,height:HEIGHT,only});return c;};
  const opening=still(0),old=new Map();
  const wipe=(p,over,left)=>{const e=WIDTH*(1-p);ctx.save();ctx.beginPath();if(left){ctx.moveTo(0,0);ctx.lineTo(e+32*zoom,0);ctx.lineTo(e-32*zoom,HEIGHT);ctx.lineTo(0,HEIGHT);}else{ctx.moveTo(e+32*zoom,0);ctx.lineTo(WIDTH,0);ctx.lineTo(WIDTH,HEIGHT);ctx.lineTo(e-32*zoom,HEIGHT);}ctx.closePath();ctx.clip();ctx.drawImage(over,left?Math.round(-23*zoom*p):0,0);ctx.restore();};
  const draw=(t,withCaption=true)=>{
    ctx.clearRect(0,0,WIDTH,HEIGHT);
    if(t>=timing.loopEnd-1e-6){ctx.drawImage(opening,0,0);return canvas;}
    film.draw(ctx,{t,width:WIDTH,height:HEIGHT});
    const i=Math.max(0,film.shots.findLastIndex(s=>s.from<=t+1e-6)),q=t-film.shots[i].from;
    if(film.wipes[i]&&q<.22){if(!old.has(i))old.set(i,still(film.shots[i].from-.02,i-1));wipe(smooth(q/.22),old.get(i),true);}
    const p=smooth((t-timing.loopEnd+.24)/.22);if(p>0)wipe(p,opening,false);
    if(withCaption&&t<timing.loopEnd-.24){const c=captionList.find(c=>t>=c.from&&t<c.to);if(c){ // each caption rises the last few pixels into place
      const up=(1-Math.min(1,(t-c.from)/.12))**3;ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(0,Math.round(7*up*zoom));ctx.scale(zoom,zoom);captions.paint(ctx,c,360,640);ctx.restore();}}
    return canvas;
  };
  return {canvas,ctx,draw,cutTimes:film.shots.map(s=>s.from)};
}
module.exports={app,createCanvas,captions,norm,readEpisode,scriptWords,groupCaptions,load,painter,WIDTH,HEIGHT,FPS,OUT};
