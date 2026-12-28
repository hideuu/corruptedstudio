// Checks and review pictures. Claude cannot play a video, so motion is measured
// on every frame and drawn as trails that can be judged in one still picture.
const fs=require('node:fs'),path=require('node:path'),L=require('./load.cjs');
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function motionCheck(film){
  const out=[],dt=1/60;
  for(const [n,shot] of film.shots.entries()){
    const len=shot.to-shot.from,seen=new Set(),bad=(t,key,m)=>{if(seen.has(key))return;seen.add(key);out.push(`shot ${n+1} (${shot.name}) at ${(shot.from+t).toFixed(2)}s: ${m}`);};
    let prev,quiet=0,path0=0,first=null;
    for(let t=0;t<len;t+=dt){
      const s=shot.at(t);
      for(const side of ['right','left']){const a=s.pose[side];
        if(a.stretch>s.pose.MAX_STRETCH)bad(t,side+'stretch',`the ${side} arm is stretched too far. Move that hand place closer to the cat`);
        if(prev)for(const [joint,limit] of [['elbow',240],['wrist',280]])if(dist(a[joint],prev.pose[side][joint])/dt>limit)bad(t,side+'fast',`the ${side} ${joint} jumps. Leave more time between hand rows`);}
      for(const [id,p] of Object.entries(s.props)){const q=prev?.props[id];if(p.shown<.05||!q||q.shown<.05)continue;
        if(dist([p.x,p.y],[q.x,q.y])>6.5)bad(t,id+'jump',`"${id}" jumps. If a hand should take it, add a hand row ["same word", "grab:${id}"] at the moment it is held`);
        if(p.held&&!q.held&&dist([p.x,p.y],shot.carry(id,s[p.held]))>9)bad(t,id+'grip',`"${id}" is held while the ${p.held} hand is somewhere else. Add a hand row that reaches it first, such as "grab:${id}"`);}
      if(prev){if(Math.abs(s.pose.a-prev.pose.a)*57.3/dt>55)bad(t,'lean','the body snaps sideways');if(Math.abs(s.tilt-prev.tilt)/dt>70)bad(t,'tilt','the head snaps. Space the expressions out');
        const move=dist(s.pose.right.wrist,prev.pose.right.wrist)+dist(s.pose.left.wrist,prev.pose.left.wrist)+Object.entries(s.props).reduce((v,[id,p])=>v+(prev.props[id]?dist([p.x,p.y],[prev.props[id].x,prev.props[id].y])+Math.abs(p.shown-prev.props[id].shown)*10:0),0);
        if(move>.25&&first===null)first=t;quiet=move>.12?0:quiet+dt;path0=Math.max(path0,quiet);}
      prev=s;
    }
    if(n===0&&(first===null||first>.6))out.push(`note: nothing obvious happens in the first ${first===null?len.toFixed(1):first.toFixed(1)}s of the video. Start with the action.`);
    if(path0>2.6)out.push(`note: shot ${n+1} (${shot.name}) goes ${path0.toFixed(1)}s with no hand or prop action. Add a move or split the shot.`);
  }
  return out;
}
function frameCheck(stats,film,timing){ // measured on the finished frames
  const out=[],near=t=>film.shots.some((s,i)=>t>s.from-.05&&t<s.from+(film.wipes[i]?.3:.05))||t>timing.loopEnd-.3||film.shots.some(s=>s.pops.some(p=>t>s.from+p-.05&&t<s.from+p+.5));let still=0,worst=0;
  for(const [i,moved,blink,x,y] of stats){const t=i/L.FPS;
    if(blink>70&&!near(t))out.push(`note: something may flicker at ${t.toFixed(2)}s, around x ${x}, y ${y}. Step through it in the player. If it looks fine, ignore this.`);
    still=moved<3?still+1:0;if(still===Math.round(L.FPS/2)&&t<timing.loopStart)out.push(`the picture is frozen for half a second at ${(t-.5).toFixed(2)}s`);worst=Math.max(worst,still);}
  return out;
}
function sheets(P,film,words,timing,folder){
  const word=t=>words.findLast(w=>w.from<=t+.01)?.word||'',tag=(x,s,X,Y)=>{x.font='bold 17px Arial';const w=x.measureText(s).width;x.fillStyle='rgba(20,14,30,.8)';x.fillRect(X,Y,w+12,24);x.fillStyle='#fff';x.fillText(s,X+6,Y+17);};
  // 1. The story: up to 24 key moments with the word being spoken.
  let times=film.shots.flatMap(s=>[...new Set(s.keys.map(k=>+(Math.min(s.to-s.from-.03,k+.04)+s.from).toFixed(2)))]).sort((a,b)=>a-b).filter((t,i,a)=>!i||t-a[i-1]>.12);
  while(times.length>24){let at=1,gap=9;for(let i=1;i<times.length-1;i++)if(times[i+1]-times[i-1]<gap){gap=times[i+1]-times[i-1];at=i;}times.splice(at,1);}
  const story=L.createCanvas(8*240,Math.ceil(times.length/8)*427),x=story.getContext('2d');x.imageSmoothingEnabled=true;
  times.forEach((t,i)=>{const c=L.createCanvas(L.WIDTH,L.HEIGHT);c.getContext('2d').drawImage(P.draw(t),0,0);x.drawImage(c,i%8*240,Math.floor(i/8)*427,240,427);tag(x,`${t.toFixed(2)}  ${word(t)}`,i%8*240,Math.floor(i/8)*427);});
  fs.writeFileSync(path.join(folder,'review-story.png'),story.toBuffer('image/png'));
  // 2. Motion trails: one dot per frame, blue early to yellow late. Wide spacing
  // is fast, tight spacing is slow; good motion bunches up at both ends.
  const n=film.shots.length,cols=Math.min(4,n),W=480,H=560,m=L.createCanvas(cols*W,Math.ceil(n/cols)*H),y=m.getContext('2d');
  film.shots.forEach((s,i)=>{const len=s.to-s.from,X=i%cols*W,Y=Math.floor(i/cols)*H,c=L.createCanvas(L.WIDTH,L.HEIGHT),q=c.getContext('2d'),wide={...film};
    film.draw(q,{t:s.from+len*.6,width:L.WIDTH,height:L.HEIGHT});y.save();y.beginPath();y.rect(X,Y,W-4,H-4);y.clip();y.drawImage(c,0,60,360,420,X,Y,W,H);y.fillStyle='rgba(20,14,30,.5)';y.fillRect(X,Y,W,H);
    const [cx,cy]=s.close?(Array.isArray(s.close)?s.close:[62,150]):[90,160],z=s.close?2:1,ox=s.close?Math.max(0,Math.min(90,cx-45)):0,oy=s.close?Math.max(0,Math.min(160,cy-80)):0;
    const spot=([a,b])=>[X+(a-ox)*z*2*W/360,Y+((b-oy)*z*2-60)*H/420];
    for(let t=0;t<=len;t+=1/L.FPS){const st=s.at(t),k=t/len,col=`rgb(${Math.round(70+185*k)},${Math.round(150+60*k)},${Math.round(255-175*k)})`,dot=(p,r,sq)=>{const [a,b]=spot(p);y.fillStyle='#140e1e';sq?y.fillRect(a-r-1,b-r-1,r*2+2,r*2+2):(y.beginPath(),y.arc(a,b,r+1.2,0,7),y.fill());y.fillStyle=col;sq?y.fillRect(a-r,b-r,r*2,r*2):(y.beginPath(),y.arc(a,b,r,0,7),y.fill());};
      dot([st.right.x,st.right.y],3.4);dot([st.left.x,st.left.y],3.4);for(const p of Object.values(st.props))if(p.shown>.5&&!p.on&&p.moves.length)dot([p.x,p.y],2.8,true);}
    tag(y,`${i+1} ${s.name}  ${s.from.toFixed(2)}-${s.to.toFixed(2)}s`,X,Y);y.restore();});
  fs.writeFileSync(path.join(folder,'review-motion.png'),m.toBuffer('image/png'));
}
// A small player for the person: slow motion, frame steps, and notes to paste into the chat.
function player(folder,title,words,film,timing){
  const data=JSON.stringify({words:words.map(w=>[w.from,w.to,w.word]),shots:film.shots.map(s=>[s.from,s.to,s.name]),fps:L.FPS,total:timing.duration}).replace(/</g,'\\u003c'),esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  fs.writeFileSync(path.join(folder,'player.html'),`<!DOCTYPE html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)}</title>
<style>body{margin:0;background:#1d1729;color:#f4ecdf;font:16px/1.45 system-ui,sans-serif}main{display:flex;gap:28px;justify-content:center;padding:20px;flex-wrap:wrap}video{height:min(82vh,860px);aspect-ratio:9/16;background:#000;border-radius:8px}section{width:min(430px,92vw)}h1{font-size:20px;margin:0 0 12px}button{font:inherit;color:inherit;background:#3a3050;border:1px solid #5b4d78;border-radius:7px;padding:7px 12px;margin:0 5px 7px 0;cursor:pointer}button:hover,button:focus-visible{background:#54466f}button.on{background:#ffcc70;color:#20182e}#now{font-size:18px;margin:12px 0;min-height:28px;font-variant-numeric:tabular-nums}#words span{cursor:pointer;padding:1px 3px;border-radius:4px}#words span.on{background:#ffcc70;color:#20182e}textarea{width:100%;height:150px;box-sizing:border-box;background:#120d1b;color:inherit;border:1px solid #5b4d78;border-radius:7px;font:14px/1.45 ui-monospace,monospace;padding:9px;margin:8px 0}</style>
<main><video src="short.mp4" loop playsinline></video><section><h1>${esc(title)}</h1><div id="speed"><button data-r="1" class="on">Full speed</button><button data-r=".5">Half</button><button data-r=".25">Quarter</button></div><div><button id="play">Play / pause</button><button id="back">◀ Frame</button><button id="next">Frame ▶</button></div><div id="now"></div><div id="words"></div><p>See something wrong? Pause there and press a button. Then copy the notes into your chat with Claude.</p><div id="marks"></div><textarea id="notes" aria-label="Notes for Claude"></textarea><button id="copy">Copy notes</button></section></main>
<script>const D=${data},v=document.querySelector('video'),$=i=>document.getElementById(i),at=(l,t)=>l.findLast(r=>r[0]<=t+.01)||l[0];
D.words.forEach(w=>{const s=document.createElement('span');s.textContent=w[2];s.onclick=()=>{v.currentTime=w[0]+.01};$('words').append(s,' ')});
['Too fast','Too slow','Hand looks wrong','Face looks wrong','Object looks wrong','Other'].forEach(n=>{const b=document.createElement('button');b.textContent=n;b.onclick=()=>{v.pause();const t=v.currentTime,s=at(D.shots,t);$('notes').value+=t.toFixed(2)+'s, shot "'+s[2]+'", word "'+at(D.words,t)[2]+'": '+n.toLowerCase()+'. \\n'};$('marks').append(b)});
document.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{v.playbackRate=+b.dataset.r;document.querySelectorAll('[data-r]').forEach(x=>x.classList.toggle('on',x===b))});
const step=n=>{v.pause();v.currentTime=Math.max(0,Math.min(D.total-.01,(Math.floor(v.currentTime*D.fps+.01)+n+.5)/D.fps))};$('play').onclick=()=>v.paused?v.play():v.pause();$('back').onclick=()=>step(-1);$('next').onclick=()=>step(1);
$('copy').onclick=async()=>{$('notes').select();try{await navigator.clipboard.writeText($('notes').value)}catch{document.execCommand('copy')}$('copy').textContent='Copied'};
addEventListener('keydown',e=>{if(e.target.tagName==='TEXTAREA')return;if(e.key===' '){e.preventDefault();$('play').click()}if(e.key==='ArrowLeft')step(-1);if(e.key==='ArrowRight')step(1)});
(function tick(){const t=v.currentTime,s=at(D.shots,t);$('now').textContent=t.toFixed(2)+'s · '+s[2];const i=D.words.findLastIndex(w=>w[0]<=t+.01);[...$('words').children].forEach((e,k)=>e.classList.toggle('on',k===i));requestAnimationFrame(tick)})()</script></html>`);
}
module.exports={motionCheck,frameCheck,sheets,player};
