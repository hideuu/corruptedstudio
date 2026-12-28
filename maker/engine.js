// Turns an episode file into animation. The episode says what happens on which
// spoken word; this file works out the paths, body language, blinks and physics.
(function(){
  const Math=globalThis.Math,rig=window.catRig,cat=window.cat3d,K=window.stageKit;
  const {clamp,ease,mix,wave}=K,G=430,FALL_TO=172,rad=Math.PI/180;
  const norm=w=>String(w).toLowerCase().replace(/[^a-z0-9]/g,'');
  const near=(word,list)=>{ // closest name, for error messages
    const d=(a,b)=>{const m=[...Array(a.length+1).keys()].map(i=>[i]);for(let j=1;j<=b.length;j++)m[0][j]=j;
      for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return m[a.length][b.length];};
    return [...list].sort((a,b)=>d(String(word),a)-d(String(word),b))[0];};
  const hexmix=(h,to,q)=>'#'+[1,3,5].map(i=>Math.round(mix(parseInt(h.slice(i,i+2),16),parseInt(to.slice(i,i+2),16),q)).toString(16).padStart(2,'0')).join('');
  const dark=(h,q=.35)=>hexmix(h,'#20182e',q),light=(h,q=.4)=>hexmix(h,'#fff5de',q);

  // --- Hand places: [wrist x, wrist y, paw angle, shape, elbow] ---------------
  // [x, y, angle, hand shape, elbow (older cat only), palm to the viewer 0..1]
  const PLACES={
    right:{rest:[80,162,92,'rest',-.6],rim:[103,131,52,'rest',-.35],overTank:[109.5,126,65,'open',-.2],overCounter:[106,140,65,'open',-.3],
      chest:[84,152,170,'grip',-.75],shrug:[97,152,-17,'offer',-.6,1],up:[103,132,-68,'open',-.4,1]},
    left:{rest:[45,162,88,'rest',-.6],chest:[45,145,12,'grip',-.7],shrug:[28.5,153,196,'offer',-.6,1],up:[22,132,248,'open',-.4,1],pull:[28,157,62,'fist',-.6]}
  };
  // How the ears sit for each expression, degrees outwards.
  const EARS={focused:0,sly:3,curious:-5,wonder:-6,effort:9,startled:-9,worried:15,doubtful:4,deadpan:10,pleased:1,delight:5};
  // Follow a target like something with weight: it lags, carries on a little past
  // and settles. hz is how quick it is; less damp means more swing.
  const RATE=240;
  function follow(target,len,{hz=3,damp=.5,lead=0,push}={}){
    const n=Math.ceil((len+.5)*RATE)+2,out=new Float64Array(n),w=hz*2*Math.PI,dt=1/RATE;let x=target(0),v=0;
    for(let i=0;i<n;i++){out[i]=x;const t=i*dt;v+=(w*w*(target(t+lead)-x)-2*damp*w*v+(push?push(t):0))*dt;x+=v*dt;}
    return t=>{const k=Math.max(0,Math.min(n-1.001,t*RATE)),i=Math.floor(k);return out[i]+(out[i+1]-out[i])*(k-i);};
  }
  // A small dip that starts gently, lands on the beat and recovers.
  const beat=(t,at)=>{const q=(t-at+.13)/.52;return q<=0||q>=1?0:q<.3?-.22*Math.sin(q/.3*Math.PI):Math.sin((q-.3)/.7*Math.PI)**1.5;};
  const SHAPES=['rest','grip','open','fist','offer','point'];

  // --- Props ------------------------------------------------------------------
  // Each is drawn around 0,0. r is its size, used for gripping and landing.
  const KINDS={
    orange:{r:14.3,peeled:0,draw(p,k){
      if(p.peeled<=0)return k.fruit(0,0,p.r,false);
      const inner=p.r*mix(.9,.8,p.peeled);k.fruit(0,0,inner,true);
      if(p.peeled<1){const a=(-165+215*p.peeled)*rad,b=(135-25*p.peeled)*rad,c=k.ctx();c.save();c.beginPath();c.moveTo(0,0);
        for(let i=0;i<=16;i++){const q=mix(a,b,i/16);c.lineTo(Math.cos(q)*p.r*1.6,Math.sin(q)*p.r*1.6);}c.closePath();c.clip();k.fruit(0,0,p.r,false);c.restore();}
    }},
    peel:{r:8,draw(p,k){k.peelCurl(0,0,p.r/13);}},
    slice:{r:33,air:0,draw(p,k){const r=p.r,t=p.t; // cutaway orange with spongy pith
      k.oval(4,2,r+1,r+1,'#733c36');k.oval(3,1,r,r,'#bb5126');k.oval(0,0,r,r,'#f69232');k.oval(0,0,r-3,r-3,'#ffe9bd');k.oval(0,0,r-10,r-10,'#e99746');
      for(let i=0;i<9;i++){const a=(i+.08)*Math.PI*2/9,b=(i+.92)*Math.PI*2/9,m=(a+b)/2,q=r-13;
        k.poly([[Math.cos(m)*3,Math.sin(m)*3],[Math.cos(a)*q,Math.sin(a)*q],[Math.cos(m)*(q+2),Math.sin(m)*(q+2)],[Math.cos(b)*q,Math.sin(b)*q]],i%2?'#ffc478':'#fbb75d');}
      for(let i=0;i<20;i++){const a=i*Math.PI/10+wave(t+i,1.7,.05),rr=(1.5+(i%3)*.45)*clamp(p.air*20-i)*(1+wave(t+i*1.3,4,.12));if(rr<=0)continue;
        const x=Math.cos(a)*(r-6.5),y=Math.sin(a)*(r-6.5);k.oval(x,y,rr+.7,rr+.7,'#c39a78');k.oval(x,y,rr,rr,'#bfe8ec');}}},
    ball:{r:12,color:'#3c8fad',draw(p,k){k.oval(0,0,p.r+1,p.r+1,dark(p.color,.6));k.oval(0,0,p.r,p.r,p.color);k.oval(-p.r*.1,-p.r*.14,p.r*.8,p.r*.76,light(p.color,.22));k.oval(-p.r*.34,-p.r*.4,p.r*.34,p.r*.27,light(p.color,.6));}},
    balloon:{r:15,color:'#d8434a',draw(p,k){k.chain([[0,p.r*1.2],[wave(p.t,2,1.5),p.r*1.7],[wave(p.t,2.4,2.5),p.r*2.3]],'#d9ccd6',.9);
      k.poly([[-2.6,p.r*1.3],[0,p.r*1.05],[2.6,p.r*1.3]],dark(p.color));k.oval(0,0,p.r+1,p.r*1.15+1,dark(p.color,.6));k.oval(0,0,p.r,p.r*1.15,p.color);k.oval(-1,-1.4,p.r*.82,p.r*.95,light(p.color,.14));k.oval(-p.r*.38,-p.r*.5,p.r*.18,p.r*.28,light(p.color,.75));}},
    glass:{r:20,water:.7,draw(p,k){const w=p.r,h=p.r*1.25,top=mix(h,-h,p.water); // at = middle of the glass
      k.oval(3,h+1,w+3,3.4,'rgba(39,28,47,.32)');k.rect(-w,-h,w*2,h*2,'rgba(190,235,245,.13)');
      if(p.water>.02){k.rect(-w+1,top,w*2-2,h-top,'rgba(70,160,190,.42)');k.oval(0,top,w-1,2.6,'rgba(178,230,232,.8)');}
      k.line(-w,-h,-w,h,'#b2d7db',1.2);k.line(w,-h,w,h,'#b2d7db',1.2);k.line(-w,h,w,h,'#d8f2f2',1.8);k.ring(0,-h,w,2.8,'#d8f2f2',1);k.line(-w+3,-h+5,-w+3,h-6,'rgba(255,255,255,.5)',1.2);}},
    pencil:{r:5,length:62,side:true,hold:[0,-15],grip:8,bend:0,color:'#f2b53a',draw(p,k){ // eraser end at the top; bend shifts the lower half
      const L=p.length/2,b=p.bend,part=(y0,y1,dx,s)=>{k.rect(dx-3.4,y0,6.8,y1-y0,K.ink);k.rect(dx-2.6*s,y0,5.2*s,y1-y0,p.color);k.rect(dx-2.6*s,y0,1.6,y1-y0,light(p.color,.5));k.rect(dx+1.2,y0,1.4*s,y1-y0,dark(p.color,.22));};
      part(-L+6,0,0,1);part(0,L-8,b,1);
      k.rect(-3.4,-L-1,6.8,8,K.ink);k.rect(-2.6,-L,5.2,4,'#e58b94');k.rect(-2.6,-L+4,5.2,2.4,'#b9c3cc');
      k.poly([[b-3.4,L-8],[b+3.4,L-8],[b,L+2]],K.ink);k.poly([[b-2.5,L-8],[b+2.5,L-8],[b,L]],'#ffe1b8');k.poly([[b-1,L-3.6],[b+1,L-3.6],[b,L]],K.ink);}},
    lens:{r:26,from:null,dots:0,draw(p,k){const r=p.r; // round close-up bubble; give it inside(k,p) to draw anything
      if(p.from){const [a,b]=[p.from[0]-p.x,p.from[1]-p.y],d=Math.hypot(a,b)||1;k.line(a/p.scale,b/p.scale,a/d*(r-1),b/d*(r-1),K.ink,2.6);k.line(a/p.scale,b/p.scale,a/d*(r-1),b/d*(r-1),'#fff5de',1.1);}
      k.oval(1.5,2.5,r+1.5,r+1.5,'rgba(32,24,46,.45)');k.oval(0,0,r+1.5,r+1.5,K.ink);k.oval(0,0,r,r,'#fff5de');k.oval(0,0,r-1.8,r-1.8,p.color||'#ffe5b2');
      const c=k.ctx();c.save();c.beginPath();c.arc(0,0,r-1.8,0,7);c.clip();
      if(p.inside)p.inside(k,p);
      for(let i=0;i<p.dots;i++){const a=i*2.4+wave(p.t+i,1.3,.12),d=(r-8)*Math.sqrt((i+.4)/p.dots),x=Math.cos(a)*d,y=Math.sin(a)*d+wave(p.t+i*2,2.6,.7),q=3.4+(i%3)*.8;k.oval(x,y,q+.8,q+.8,'#c39a78');k.oval(x,y,q,q,'#afd7db');k.oval(x-q*.3,y-q*.3,q*.35,q*.35,'#eeffff');}
      c.restore();}},
    scale:{r:27,wide:42,tip:0,left:'#f59b40',right:'#3c8fad',labels:['',''],draw(p,k){const q=p.tip*.3+wave(p.t,2.3,.008),R=p.r,B=101; // at = the pivot; tip 1 = right side heavier
      k.oval(5,B+2,23,4.5,'rgba(39,28,47,.35)');k.poly([[-17,B],[-12,B-7],[12,B-7],[17,B]],K.ink);k.poly([[-15,B-1],[-11,B-6],[11,B-6],[15,B-1]],'#a57371');
      k.rect(-2.5,0,5,B-6,K.ink);k.rect(-1.5,0,3,B-6,'#c99a82');k.rect(-1.5,0,1,B-6,'#edc8ac');
      const L=[-Math.cos(q)*R,-Math.sin(q)*R],M=[-L[0],-L[1]];k.line(...L,...M,K.ink,5);k.line(...L,...M,'#d9ab90',2.8);k.oval(0,0,4,4,K.ink);k.oval(0,0,2.8,2.8,'#ffcc70');
      [[L,p.left,0],[M,p.right,1]].forEach(([[x,y],what,i])=>{const b=y+46;k.line(x,y,x-14,b,K.ink,1);k.line(x,y,x+14,b,K.ink,1);
        if(what==='orange')k.fruit(x,b-12,12.5,false);else{const c=k.ctx();c.save();c.translate(k.snap(x),k.snap(b-12));KINDS.ball.draw({r:12.5,color:what},k);c.restore();}
        k.poly([[x-16,b-1],[x+16,b-1],[x+11,b+4],[x-11,b+4]],K.ink);k.poly([[x-14.5,b-.2],[x+14.5,b-.2],[x+10.5,b+3],[x-10.5,b+3]],'#d9ab90');
        if(p.labels[i])k.text(p.labels[i],x,b+10,i?'#d6f7ff':'#ffcc70');});}},
    label:{r:4,text:'',color:'#fff5de',size:8,draw(p,k){k.text(p.text,0,0,p.color,p.size);}},
    arrow:{r:4,to:[24,0],color:'#ffcc70',width:2.4,draw(p,k){const n=wave(p.t,5,1.2),d=Math.hypot(...p.to)||1,a=[p.to[0]/d*n,p.to[1]/d*n];
      k.arrow(a[0],a[1],p.to[0]+a[0],p.to[1]+a[1],K.ink,p.width+2.4);k.arrow(a[0],a[1],p.to[0]+a[0],p.to[1]+a[1],p.color,p.width);}},
    dots:{r:20,n:14,size:2.2,color:'#bfe8ec',speed:1,drift:[0,0],draw(p,k){for(let i=0;i<p.n;i++){ // drifting particles: molecules, air, dust
      const a=i*2.4,d=p.r*Math.sqrt((i+.5)/p.n),wrap=v=>((v+p.r)%(2*p.r)+2*p.r)%(2*p.r)-p.r,m=p.drift[0]||p.drift[1];
      const x=Math.cos(a)*d+wave(p.t*p.speed+i*1.7,3,1.6),y=Math.sin(a)*d+wave(p.t*p.speed+i*2.3,2.6,1.6),X=m?wrap(x+p.t*p.drift[0]):x,Y=m?wrap(y+p.t*p.drift[1]):y;
      k.oval(X,Y,p.size+.7,p.size+.7,dark(p.color,.6));k.oval(X,Y,p.size,p.size,p.color);}}},
    spark:{r:12,color:'#ffe27a',draw(p,k){const f=Math.floor(p.t*15);for(let i=0;i<5;i++){const a=i*1.257+(f%3)*.4,pts=[[0,0]];for(let j=1;j<4;j++)pts.push([Math.cos(a+(((f+i*3+j*5)%5)-2)*.16)*p.r*j/3,Math.sin(a+(((f+i*3+j*5)%5)-2)*.16)*p.r*j/3]);k.chain(pts,K.ink,2.6);k.chain(pts,p.color,1.2);}}},
    lifejacket:{r:15.6,draw(p,k){const c=k.ctx();c.save();c.beginPath();c.arc(0,0,p.r,0,7);c.clip();
      k.poly([[-17,-9],[-8,-14],[-2.2,2],[-2.2,17],[-17,17]],'#7d2233');k.poly([[17,-9],[8,-14],[2.2,2],[2.2,17],[17,17]],'#7d2233');
      k.poly([[-17,-7],[-8.6,-12],[-3.2,2],[-3.2,17],[-17,17]],'#d8434a');k.poly([[17,-7],[8.6,-12],[3.2,2],[3.2,17],[17,17]],'#c23743');
      k.rect(-17,2,13.8,3,'#fff1cf');k.rect(3.2,2,13.8,3,'#e9d6bb');k.rect(-17,8,34,2.2,'#2a2036');k.rect(-2.4,7.2,4.8,3.8,'#ffcc70');c.restore();}}
  };
  const VERBS=['hold','drop','to','show','hide','set','shake','sink','rise'];
  const TILT={focused:3,sly:0,curious:2,wonder:3,effort:4,startled:-2,worried:6,doubtful:-4,deadpan:2,pleased:1,delight:-2};
  const pop=q=>q<=0?0:q>=1?1:1-Math.exp(-6*q)*Math.cos(q*9); // small overshoot

  function build(ep,words,total,guessed=false){ // guessed: no recording yet, so timing faults are only notes
    const problems=[],notes=[],bad=(where,m)=>problems.push(where+': '+m),tight=(where,m)=>(guessed?notes:problems).push(where+': '+m);
    const defs=Array.isArray(ep.shots)?ep.shots:[];if(!defs.length)bad('episode','it has no shots');
    // Which second is a word spoken? Forms: 'sinks', 'peel#2', 'sinks.end', 'sinks+0.2', 'start', 'end', or seconds.
    function find(ref,from,to,where){
      if(typeof ref==='number')return from+ref;
      const m=String(ref).trim().match(/^(.*?)(?:#(\d+))?(\.end)?\s*([+-]\s*\d*\.?\d+)?$/),off=m&&m[4]?Number(m[4].replace(/\s/g,'')):0,key=norm(m?m[1]:ref);
      if(key==='start')return from+off;
      if(key==='end'&&!words.some(w=>w.from>=from-.001&&w.from<to&&norm(w.word)==='end'))return to+off;
      const span=words.filter(w=>w.from>=from-.001&&w.from<to-.001),hit=span.filter(w=>norm(w.word)===key)[(+(m[2]||1))-1];
      if(!hit){bad(where,`the word "${ref}" is not spoken in this shot. Words here: ${span.map(w=>w.word).join(' ')}`);return from;}
      return (m[3]?hit.to:hit.from)+off;
    }
    // Shot boundaries.
    let cursor=-1;const cuts=defs.map((d,i)=>{const where=`shot ${i+1} (${d.name||'unnamed'})`;if(i===0){cursor=0;return 0;}
      const m=String(d.from??'').match(/^(.*?)(?:#(\d+))?$/),hits=words.filter(w=>w.from>cursor+.001&&norm(w.word)===norm(m[1]));const hit=hits[(+(m[2]||1))-1];
      if(!hit){bad(where,`its "from" word "${d.from}" is not spoken after the previous shot starts`);cursor+=.5;}else cursor=hit.from;return cursor;});
    const shots=defs.map((d,i)=>shot(d,i,cuts[i],cuts[i+1]??total));

    function shot(d,index,from,to){
      const name=d.name||'shot'+(index+1),where=`shot ${index+1} (${name})`,len=to-from,tank=!!d.tank;
      const time=(ref,w)=>{const v=find(ref,from,to,`${where}, ${w}`)-from;if(v<-.001||v>len+.35)tight(`${where}, ${w}`,`"${ref}" falls outside the shot`);return Math.max(0,Math.min(len,v));};
      for(const k of Object.keys(d))if(!['name','from','tank','close','cut','props','hands','moves','face','wink','lean','head','note','full'].includes(k))bad(where,`"${k}" is not a setting. Did you mean "${near(k,['props','hands','moves','face','wink','close','tank','cut','lean','head'])}"?`);
      if(len<.6)notes.push(`${where} lasts only ${len.toFixed(2)}s. Viewers may miss it.`);

      // Props and what happens to them.
      const props={};
      for(const [id,raw] of Object.entries(d.props||{})){
        const custom=ep.props&&ep.props[raw.kind||id],kind=custom||KINDS[raw.kind||id];
        if(!kind){bad(`${where}, prop "${id}"`,`there is no kind "${raw.kind||id}". Did you mean "${near(raw.kind||id,[...Object.keys(KINDS),...Object.keys(ep.props||{})])}"? You can also draw your own in the episode's props`);continue;}
        if(typeof kind.draw!=='function'){bad(`${where}, prop "${id}"`,'its drawing needs a draw(p,k) function');continue;}
        const p={at:[134,190],scale:1,tilt:0,layer:'behind',...kind,...raw,id};
        if(!Array.isArray(p.at)||p.at.length!==2||!p.at.every(Number.isFinite)){bad(`${where}, prop "${id}"`,'"at" must be [x, y]');p.at=[134,190];}
        if(p.at[0]<4||p.at[0]>176||p.at[1]<20||p.at[1]>238)if(!p.on)notes.push(`${where}, prop "${id}" sits at ${p.at}, which is off screen or under the captions. Keep x 10 to 170 and y 30 to 230.`);
        p.moves=[];props[id]=p;
      }
      for(const [i,m] of (d.moves||[]).entries()){
        const w=`move ${i+1}`,[at,id,verb,arg,secs]=m;
        if(!props[id]){bad(`${where}, ${w}`,`there is no prop "${id}" in this shot. Props here: ${Object.keys(props).join(', ')||'none'}`);continue;}
        if(!VERBS.includes(verb)){bad(`${where}, ${w}`,`"${verb}" is not a move. Did you mean "${near(verb,VERBS)}"?`);continue;}
        if(verb==='hold'&&!['right','left'].includes(arg)){bad(`${where}, ${w}`,'"hold" needs "right" or "left"');continue;}
        if(verb==='to'&&!(Array.isArray(arg)&&arg.length===2)){bad(`${where}, ${w}`,'"to" needs [x, y]');continue;}
        if(verb==='set'&&(typeof arg!=='object'||!arg)){bad(`${where}, ${w}`,'"set" needs a list of values such as {peeled:1}');continue;}
        if(['sink','rise'].includes(verb)&&!tank){bad(`${where}, ${w}`,`"${verb}" needs tank:true on the shot`);continue;}
        props[id].moves.push({t:time(at,w),verb,arg,secs});
      }
      for(const p of Object.values(props)){
        p.moves.sort((a,b)=>a.t-b.t);
        if(p.on&&!props[p.on]){bad(`${where}, prop "${p.id}"`,`it is attached to "${p.on}", which is not in this shot`);p.on=null;}
        const see=p.moves.find(m=>m.verb==='show'||m.verb==='hide');p.hidden=p.hidden??(see?.verb==='show');
      }

      // Hands. A row's time is when the hand arrives.
      const tracks={},shoulder={right:[75.5,136],left:[45,136]};
      const rows={right:[],left:[]};
      for(const side of ['right','left']){
        const list=(d.hands&&d.hands[side])||[];
        for(const [i,r] of list.entries())rows[side].push({t:time(r[0],`${side} hand row ${i+1}`),place:r[1],shape:r[2],w:`${where}, ${side} hand row ${i+1}`});
        // Two hands never leave together: the left one trails a little.
        if(side==='left')for(const r of rows.left)if(typeof r.place==='string'&&r.t>.02&&r.t<len-.12&&rows.right.some(q=>Math.abs(q.t-r.t)<.01))r.t+=.07;
        rows[side].sort((a,b)=>a.t-b.t);
        if(!rows[side].length||rows[side][0].t>.02)rows[side].unshift({t:0,place:side==='right'&&tank?'rim':'rest',w:where});
      }
      for(const k of Object.keys(d.hands||{}))if(!['right','left'].includes(k))bad(where,`hands can only be "right" and "left", not "${k}"`);
      const keys={right:[],left:[]},paws={right:[],left:[]},poles={right:[],left:[]};
      const grip=p=>p.grip??p.r*(p.scale||1)+2.7;
      // Tall thin things (side:true) are held upright in a closed hand, at `hold` from their middle.
      const SIDE={right:-28,left:208},off=p=>p.hold||[0,0],carry=(p,h)=>{const a=rig.ahead(h,grip(p));return [a[0]-off(p)[0],a[1]-off(p)[1]];};
      // Stressed words in this shot. The head, and any hand held in the air, dips on them.
      const beats=words.filter(w=>w.star&&w.from>=from-.001&&w.from<to-.1).map(w=>w.from-from),stress=t=>beats.reduce((v,b)=>v+beat(t,b),0);
      // Hands swing on arcs, arrive with a little weight and trail at the wrist.
      const remake=side=>{const K0=keys[side].map(k=>[...k]),plain=rig.handTrack(K0,paws[side],poles[side]),hops=[];
        for(let i=1;i<K0.length;i++){const a=K0[i-1],b=K0[i],dx=b[1]-a[1],dy=b[2]-a[2],d=Math.hypot(dx,dy);if(d<6)continue;const s=side==='right'?1:-1,h=Math.min(3.5,d*.09),up=dx*s>=0?1:-1;hops.push([a[0],b[0],dy/d*h*s*up*s,-Math.abs(dx/d)*h-h*.15]);
          const still=i<2||Math.hypot(a[1]-K0[i-2][1],a[2]-K0[i-2][2])<1&&a[0]-K0[i-2][0]>.2;if(still&&a[2]<158){const w=Math.min(1.8,d*.06);hops.push([a[0]-.13,a[0]+.1,-dx/d*w,-dy/d*w]);}}
        const arc=(t,k)=>hops.reduce((v,p)=>{const q=(t-p[0])/(p[1]-p[0]);return q>0&&q<1?v+p[k]*16*q*q*(1-q)*(1-q):v;},0);
        const go={hz:3.9,damp:.56,lead:.045},x=follow(t=>plain(t).x+arc(t,2),len,go),y=follow(t=>plain(t).y+arc(t,3),len,go),a=follow(t=>plain(t).angle,len,{hz:3,damp:.46,lead:.035});
        tracks[side]=t=>{const h=plain(t),Y=y(t),air=clamp((157-Y)/7);return {...h,x:x(t),y:Y+air*(stress(t)*1.5+wave(t,2.3,.35)),angle:a(t)+air*stress(t)*(side==='right'?5:-5)};};};
      function place(side,row){
        let v=row.place,out;
        if(Array.isArray(v)&&v.length>=2&&v.slice(0,3).every(Number.isFinite))out=[v[0],v[1],v[2]??(side==='right'?65:115),'open',side==='right'?(v[0]>104?-.2:v[0]>90?-.4:-.65):-.6,v[3]||0];
        else if(PLACES[side][v])out=[...PLACES[side][v]];
        else{
          const [what,id]=String(v).split(':');
          if(!['grab','over','point'].includes(what)||!id){bad(row.w,`"${v}" is not a hand place. Use ${Object.keys(PLACES[side]).join(', ')}, grab:prop, over:prop, point:prop or [x, y, angle]`);return [...PLACES[side].rest];}
          if(!props[id]){bad(row.w,`"${v}" names a prop that is not in this shot`);return [...PLACES[side].rest];}
          const p=state(id,row.t,true),tall=props[id].side&&what!=='point',a=tall?SIDE[side]:side==='right'?65:115,g=grip(props[id]);
          if(what==='point'){const [sx,sy]=shoulder[side],s=side==='right'?1:-1,ang=Math.atan2(p.y-sy,Math.abs(p.x-sx));const reach=Math.max(9,Math.min(24,Math.abs(p.x-sx)-(p.wide||p.r)*p.scale-13));out=[sx+s*reach,sy+9+Math.sin(ang*.55)*13,side==='right'?ang*.5/rad-12:192-ang*.5/rad,'open',.8,1];}
          else out=[p.x+off(p)[0]-Math.cos(a*rad)*g-(tall&&what==='over'?(side==='right'?9:-9):0),p.y+off(p)[1]-Math.sin(a*rad)*g-(what==='over'&&!tall?14:0),a,what==='grab'?'grip':'open',-.15,tall?1:0];
          const far=Math.hypot(out[0]-shoulder[side][0],out[1]-shoulder[side][1]);
          if(far>43)bad(row.w,`"${id}" is too far for the ${side} hand (it is at ${p.x.toFixed(0)}, ${p.y.toFixed(0)}). Bring it to about ${side==='right'?'x 95 to 118':'x 8 to 30'}, y 140 to 175, or use point:${id}`);
        }
        if(row.shape){if(SHAPES.includes(row.shape))out[3]=row.shape;else bad(row.w,`"${row.shape}" is not a hand shape. Use ${SHAPES.join(', ')}`);}
        return out;
      }
      // Work forward in time, so a grab knows where the prop has got to.
      for(const side of ['right','left']){const r=rows[side][0],q=place(side,{...r,t:0});keys[side].push([0,q[0],q[1],q[2],q[5]||0]);paws[side].push([0,q[3]]);poles[side].push([0,q[4]]);remake(side);r.done=q;}
      for(const r of [...rows.right.slice(1).map(r=>({...r,side:'right'})),...rows.left.slice(1).map(r=>({...r,side:'left'}))].sort((a,b)=>a.t-b.t)){
        const side=r.side,q=place(side,r),kept=Object.values(props).find(p=>p.side&&p.moves.findLast(m=>m.t<=r.t-.01&&['hold','drop','to'].includes(m.verb))?.arg===side);
        if(kept){q[2]=SIDE[side];q[3]='grip';q[5]=1;} // keep it upright while it is carried
        const last=keys[side].at(-1),d=Math.hypot(q[0]-last[1],q[1]-last[2]),want=Math.min(.6,Math.max(.2,d/115+.13)),easy=Math.min(.72,Math.max(want,d/75+.16,Math.abs(q[2]-last[3])/300+.2)),t0=Math.max(last[0]+.01,r.t-easy),took=r.t-t0; // easy: the time a relaxed arm takes
        if(took<=0||(d>3&&took<want*.55)){tight(r.w,`there is only ${Math.max(0,took).toFixed(2)}s to get there and it needs about ${want.toFixed(2)}s. Move it later or drop a row`);continue;}
        if(t0>last[0]+.02){keys[side].push([t0,last[1],last[2],last[3],last[4]]);poles[side].push([t0,poles[side].at(-1)[1]]);}
        keys[side].push([r.t,q[0],q[1],q[2],q[5]||0]);poles[side].push([r.t,q[4]]);
        const was=paws[side].at(-1)[1],put=(t,s)=>{if(paws[side].at(-1)[1]!==s)paws[side].push([Math.max(t,paws[side].at(-1)[0]+.01),s]);};
        const holding=Object.values(props).some(p=>p.moves.findLast(m=>m.t<=t0+.01&&['hold','drop','to'].includes(m.verb))?.arg===side);
        if(holding&&q[3]!=='grip'){/* keep the grip until the drop */}
        else if(q[3]==='grip'&&was!=='grip'){put(t0+took*.2,'open');put(r.t-.03,'grip');}
        else put(q[3]==='rest'?r.t-.1:t0+took*((q[5]||0)>.5?.5:.3),q[3]); // the paw turns over loosely closed, then opens
        remake(side);
      }
      for(const p of Object.values(props))for(const [i,m] of p.moves.entries()){
        if(m.verb==='hold'){const s=m.arg;paws[s]=[...paws[s].filter(x=>x[0]<m.t-.05),[Math.max(.001,m.t-.03),p.palm?'offer':'grip'],...paws[s].filter(x=>x[0]>=m.t-.05&&x[1]!=='open'&&x[1]!=='grip')];
          const end=p.moves.slice(i+1).find(x=>['drop','to','hold'].includes(x.verb));if(end){const after=paws[s].filter(x=>x[0]>end.t);paws[s]=[...paws[s].filter(x=>x[0]<=end.t&&!(x[0]>m.t&&x[1]!=='grip')),[end.t+.001,'open'],...after];}}
      }
      for(const s of ['right','left']){paws[s].sort((a,b)=>a[0]-b[0]);if(paws[s][0][0]>0)paws[s].unshift([0,paws[s][0][1]]);remake(s);}

      // Where a prop is at time t: replay its moves in order.
      function state(id,t,before=false){ // before: just ahead of anything that starts at t
        const p=props[id],bottom=229-p.r*(p.scale||1);
        const s={...p,x:p.at[0],y:p.at[1],scale:p.scale,tilt:p.tilt,t:from+t,since:t,hit:null,held:null,shown:p.hidden?0:1};
        if(p.on){const b=state(p.on,t);s.x=b.x+(raw(p).at?.[0]??0);s.y=b.y+(raw(p).at?.[1]??0);s.tilt=b.tilt+p.tilt;s.wet=b.wet;}
        let mode=tank&&!p.on&&p.at[1]>150&&p.at[0]>92&&p.at[0]<166?(p.at[1]>195?'bottom':'float'):'still',since=0,base;
        const moving=(now)=>{ // position within the current mode, `now` seconds into the shot
          const q=now-since;
          if(mode==='float')return [base[0],base[1]+wave(now,2.6,.7)];
          if(mode==='held'){const h=tracks[s.held](now),a=carry(p,h),b=ease(q/.09);return [mix(base[0],a[0],b),mix(base[1],a[1],b)];}
          if(mode==='fall'){const land=tank?FALL_TO:base[2],hit=Math.sqrt(Math.max(0,2*(land-base[1])/G));
            if(q<hit)return [base[0],base[1]+G*q*q/2];const u=q-hit;s.hit=since+hit;
            if(!tank)return [base[0],land-Math.abs(Math.sin(u*11))*5*Math.exp(-6*u)];
            if(p.floats)return [base[0],land+7*Math.exp(-3.1*u)*Math.sin(u*9.5)+.7*Math.sin(u*2.6)*clamp(u)];
            return [base[0],down(land)(u)];}
          if(mode==='down')return [base[0],down(base[1])(q)];
          if(mode==='up')return [base[0],rig.track([[0,base[1]],[.25,base[1]-3],[.9,FALL_TO-5],[1.15,FALL_TO+3],[1.5,FALL_TO]])(q)+wave(now,2.6,.7)*clamp(q-1.4)];
          if(mode==='to'){const b=ease(q/base[4]);return [mix(base[0],base[2],b),mix(base[1],base[3],b)];}
          return [base[0],base[1]];
        };
        const down=y=>{const d=bottom-y;return rig.track([[0,y],[.14,y+d*.17],[.36,y+d*.42],[.78,y+d*.88],[.94,bottom],[1.05,bottom-1.2],[1.2,bottom]]);};
        base=[s.x,s.y];
        for(const m of p.moves){
          if(before?m.t>t-.02:m.t>t+1e-9)break;
          if(m.verb==='show'){s.shown=pop((t-m.t)/(m.secs||.35));continue;}
          if(m.verb==='hide'){s.shown=1-ease((t-m.t)/(m.secs||.2));continue;}
          if(m.verb==='shake'){const q=t-m.t,n=m.secs||.5;if(q<n)s.shake=Math.sin(q*48)*1.6*(1-q/n);continue;}
          if(m.verb==='set'){const q=ease((t-m.t)/(m.secs||.4));for(const [k,v] of Object.entries(m.arg)){const a=s[k];s[k]=typeof v==='number'&&typeof a==='number'?mix(a,v,k==='tip'?pop((t-m.t)/(m.secs||1)):q):q>0?v:a;}continue;}
          const at=p.on?[s.x,s.y]:moving(m.t);since=m.t;s.held=null;
          if(m.verb==='hold'){mode='held';s.held=m.arg;base=at;}
          else if(m.verb==='drop'){mode='fall';base=[at[0],at[1],Array.isArray(m.arg)?m.arg[1]:typeof m.arg==='number'?m.arg:214-p.r];}
          else if(m.verb==='sink'){mode='down';base=at;}
          else if(m.verb==='rise'){mode='up';base=at;}
          else if(m.verb==='to'){mode='to';base=[at[0],at[1],m.arg[0],m.arg[1],m.secs||.4];}
        }
        if(!p.on)[s.x,s.y]=moving(t);
        s.x+=s.shake||0;s.mode=mode;s.inTank=tank&&!p.on&&['float','bottom','fall','down','up'].includes(mode);
        return s;
      }
      function raw(p){return d.props[p.id];}

      // Face and eyes.
      const list=d.face&&d.face.length?d.face:[['start','focused','you']],faces=[],gaze=[];
      list.forEach((r,i)=>{const w=`face row ${i+1}`,t=i===0?0:time(r[0],w);
        if(!rig.FACES[r[1]]){bad(`${where}, ${w}`,`"${r[1]}" is not an expression. Did you mean "${near(r[1],Object.keys(rig.FACES))}"?`);return;}
        faces.push([t,r[1],['startled','delight'].includes(r[1])?.13:.2]);
        const look=r[2];if(look!==undefined||i===0){
          if(look===undefined||look==='you')gaze.push([t,'you']);
          else if(Array.isArray(look))gaze.push([t,look]);
          else if(props[look])gaze.push([t,s=>[s.props[look].x,s.props[look].y]]);
          else bad(`${where}, ${w}`,`the eyes can look at "you", [x, y] or a prop in this shot, not "${look}"`);}});
      if(!faces.length)faces.push([0,'focused',.2]);if(!gaze.length)gaze.push([0,'you']);
      faces.forEach((f,i)=>{const end=faces[i+1]?.[0]??len;if(end-f[0]<.32&&len>.5)notes.push(`${where}: "${f[1]}" is only on screen for ${(end-f[0]).toFixed(2)}s, too short to read.`);});
      const blinks=[];let lastBlink=index?-1:0; // on a change of thought, or every 2.6s or so
      for(const t of [...gaze.slice(1).map(g=>g[0]-.06),...Array.from({length:12},(_,i)=>1.3+i*2.6)].sort((a,b)=>a-b))
        if(t>lastBlink+1.5&&t<len-.25&&!faces.some(f=>['startled','delight'].includes(f[1])&&Math.abs(f[0]-t)<.45)){blinks.push(t);lastBlink=t;}
      const wink=d.wink!==undefined?(t=>[t,t+.36])(time(d.wink,'wink')):undefined;
      const face=rig.faceTrack(faces,{blinks,wink}),look=rig.gazeTrack(gaze);
      const slow=rows=>{const out=[[0,rows[0][1]]];for(const [t,v] of rows.slice(1)){const s=Math.max(out.at(-1)[0]+.01,t-.04);out.push([s,out.at(-1)[1]],[s+.42,v]);}return rig.track(out.filter((r,i)=>!i||r[0]>out[i-1][0]));};
      const headTurn=d.head?rig.track(d.head.map((r,i)=>[i?time(r[0],'head'):0,r[1]])):slow(faces.map(f=>[f[0],TILT[f[1]]]));
      const extraLean=d.lean?rig.track(d.lean.map((r,i)=>[i?time(r[0],'lean'):0,r[1]])):()=>0;
      // Small hops of the body: a dip as each reach begins, a jump when startled.
      const pulses=[...['right','left'].flatMap(s=>keys[s].slice(1).filter((k,i)=>Math.hypot(k[1]-keys[s][i][1],k[2]-keys[s][i][2])>5).map(k=>[k[0]-.12,.4,.016])),...faces.slice(1).filter(f=>['startled','delight','wonder'].includes(f[1])).flatMap(f=>[[f[0]-.1,.24,.026],[f[0]+.06,.44,-.036]])];
      const aim=t=>{const r=tracks.right(t+.05),l=tracks.left(t+.05);return extraLean(t)+.8+.11*Math.max(0,r.x-88)+.05*Math.max(0,r.y-150)*(r.x>100?1:0)-.1*Math.max(0,42-l.x);};
      const idle=t=>wave(t,1.31,.55)+wave(t+1.7,2.17,.3),lean=follow(t=>aim(t)+idle(t),len,{hz:2.3,damp:.5,lead:.06});
      const slowTilt=follow(t=>headTurn(t)-stress(t)*1.4+wave(t+.6,1.7,.5),len,{hz:2.4,damp:.48,lead:.05});
      // Built on first use: the head turning after the eyes, and the ears after the head.
      let after;const motion=()=>{if(after)return after;
        const seen=new Map(),want=t=>{const k=Math.round(clamp(t/len)*len*60);if(!seen.has(k)){const u=k/60,s={props:{}};for(const id of Object.keys(props))s.props[id]=state(id,u);seen.set(k,look(u,poseAt(u),s));}return seen.get(k);};
        const X=follow(t=>want(t)[0],len,{hz:2.2,damp:.62,lead:.02}),Y=follow(t=>want(t)[1]+stress(t)*.42,len,{hz:2.5,damp:.58,lead:.06});
        const swing=t=>slowTilt(t)+lean(t)+X(t)*7,acc=t=>{const h=.02;return (swing(t+h)-2*swing(t)+swing(Math.max(0,t-h)))/(h*h);},hop=t=>{const h=.02;return (squashAt(t+h)-2*squashAt(t)+squashAt(Math.max(0,t-h)))/(h*h);};
        const mood=slow(faces.map(f=>[f[0],EARS[f[1]]]));const ear=(s,hz)=>follow(t=>s*mood(t),len,{hz,damp:.3,push:t=>t<.03?0:-acc(t)*.55+s*hop(t)*46});
        return after={X,Y,ears:[ear(-1,4.6),ear(1,5.1)]};};
      const squashAt=t=>pulses.reduce((v,[t0,n,a])=>{const q=(t-t0)/n;return q>0&&q<1?v+a*Math.sin(q*Math.PI)**2:v;},0)+stress(t)*.011;
      const HOME=rig.solve({feetX:63,feetY:217,scale:.86,lean:.8});
      const calm=index?1:t=>ease(t/.4),still=t=>typeof calm==='function'?calm(t):1;
      const poseAt=t=>rig.solve({feetX:63,feetY:217,scale:.86,lean:lean(t),squash:squashAt(t),breathe:still(t)*(wave(t,2.9,.5)+wave(t,1.3,.2)),right:tracks.right(t),left:tracks.left(t)});
      function at(t){
        const right=tracks.right(t),left=tracks.left(t),pose=poseAt(t);
        const s={name,t,len,index,pose,right,left,face:face(t),tilt:slowTilt(t)+(lean(Math.max(0,t-.09))-lean(t))*.8,props:{}};
        for(const id of Object.keys(props))s.props[id]=state(id,t);
        for(const p of Object.values(s.props))if(p.held)pose[p.held].held=true;
        s.look=look(t,pose,s);
        // Things the cat wears go wherever its head goes.
        if(!d.full)for(const id of Object.keys(props))if(props[id].wear){const m=motion(),r=s.tilt*rad,put=(P,q)=>{const x=41-42,y=22-55;return P.place([42+x*Math.cos(q)-y*Math.sin(q),55+x*Math.sin(q)+y*Math.cos(q)]);},a=put(pose,r),b=put(HOME,3*rad),o=s.props[id];
          o.x+=a[0]-b[0]+m.X(t)*2.4;o.y+=a[1]-b[1]+(m.Y(t)-.12)*2;o.tilt+=pose.a-HOME.a+r-3*rad;}
        // The eyes dart first, the head follows, and the ears follow the head.
        if(!d.full){const m=motion();s.turn=[m.X(t),m.Y(t)];s.ears=m.ears.map(e=>e(t));}else s.turn=s.look;
        return s;
      }
      return {name,from,to,tank,full:!!d.full,close:d.close,cut:d.cut,at,carry:(id,h)=>carry(props[id],h),pops:Object.values(props).flatMap(p=>p.moves.filter(m=>['show','hide','set','shake'].includes(m.verb)).map(m=>m.t)),keys:[0,...keys.right.map(k=>k[0]),...keys.left.map(k=>k[0]),...faces.map(f=>f[0]+.2),...Object.values(props).flatMap(p=>p.moves.map(m=>m.t+.1))]};
    }

    // --- Drawing ----------------------------------------------------------------
    function drawProp(s,shot){
      if(s.shown<=.02)return;const c=K.ctx();
      const k=s.scale*s.shown;
      if(Math.abs(k-1)<.004&&Math.abs(s.tilt)<.004){c.save();c.translate(K.fine(s.x),K.fine(s.y));s.draw(s,K);c.restore();}
      else{ // draw it upright at full size, then turn or resize the finished pixels
        const plate=document.createElement('canvas');plate.width=480;plate.height=640;const q=plate.getContext('2d');q.setTransform(2,0,0,2,240,320);K.use(q);s.draw(s,K);K.use(c);
        c.save();c.imageSmoothingEnabled=false;c.translate(K.fine(s.x),K.fine(s.y));c.rotate(s.tilt);c.scale(k,k);c.drawImage(plate,-120,-160,240,320);c.restore();}
      if(s.inTank){const y=K.waterAt(s.x),r=s.r*k;if(s.y+r>y){c.save();c.beginPath();c.rect(s.x-r-3,y,r*2+6,320-y);c.clip();K.oval(s.x,s.y,r+1,r+1,'rgba(68,150,173,.14)');c.restore();}}
    }
    function paintShot(shot,t){
      const s=shot.at(t),c=K.ctx(),all=Object.values(s.props),held=all.filter(p=>p.held),front=all.filter(p=>!p.held&&p.layer==='front'),back=all.filter(p=>!p.held&&p.layer!=='front');
      // full: the explanation fills the screen, with no cat and no counter.
      if(shot.full){all.filter(p=>p.layer==='wall').forEach(p=>drawProp(p,shot));[...back.filter(p=>p.layer!=='wall'),...held,...front].forEach(p=>drawProp(p,shot));return;}
      // A slow drift of the camera. The wall moves less than the cat, which gives depth.
      const drift=(shot.close?.5:1.3)*(s.index%2?-1:1)*(ease(s.t/s.len)*2-1);
      c.save();c.translate(K.fine(drift*.4),0);K.room();all.filter(p=>p.layer==='wall').forEach(p=>drawProp(p,shot));c.restore();
      c.save();c.translate(K.fine(drift),0);cat.draw(c,s.pose,s,'all');K.counter();
      if(shot.tank)K.glassBack();
      back.filter(p=>p.layer!=='wall').forEach(p=>drawProp(p,shot));
      const act=()=>{cat.draw(c,s.pose,s,'over');held.forEach(p=>drawProp(p,shot));if(held.length)cat.draw(c,s.pose,s,'paws');};
      act();
      if(shot.tank){
        const wet=all.filter(p=>p.inTank&&p.shown>.5).sort((a,b)=>(b.hit??-1)-(a.hit??-1))[0],since=wet?(wet.hit!==null?t-wet.hit:t+.5):0;
        K.glassFront(wet?wet.x:0,0,14,wet&&since>0?since:0);
        // Arms reach over the near-left rim; only what is inside shows through the pane.
        c.save();c.beginPath();c.moveTo(0,0);c.lineTo(180,0);c.lineTo(180,157);c.lineTo(96,157);c.lineTo(88,150);c.lineTo(88,320);c.lineTo(0,320);c.closePath();c.clip();act();c.restore();
        for(const p of all)if(p.hit!==null&&p.inTank)K.droplets(p.x,K.waterAt(p.x),(t-p.hit+.04)/.55,1);
      }
      front.forEach(p=>drawProp(p,shot));c.restore();
    }
    function draw(ctx,{t,width,height,only}){
      const i=only??Math.max(0,shots.findLastIndex(s=>s.from<=t+1e-6)),shot=shots[i],local=Math.max(0,t-shot.from);
      const [cx,cy]=Array.isArray(shot.close)?shot.close:[62,150],z=shot.close?2:1,k=width/180*z; // a close-up is exactly 2x, so pixels stay even
      ctx.save();K.use(ctx);ctx.setTransform(k,0,0,k,shot.close?-Math.round(clamp((cx-45)/90)*90*k):0,shot.close?-Math.round(clamp((cy-80)/160)*160*k):0);ctx.imageSmoothingEnabled=false;paintShot(shot,local);ctx.restore();
    }
    const wipes=shots.map((s,i)=>i>0&&!s.cut&&!s.close&&!shots[i-1].close);
    return {shots,draw,wipes,problems,notes};
  }
  window.maker={build,KINDS,PLACES,VERBS,norm};
})();
