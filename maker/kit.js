// Drawing kit: the kitchen, the tank and pixel-shape helpers, shared by every episode.
(function () {
  const Math=globalThis.Math;
  const W = 180, H = 320;
  const ink = '#20182e', gold = '#ffcc70', ice = '#d6f7ff';
  const peach = '#f59b40';
  const clamp = x => Math.max(0, Math.min(1, x));
  const ease = x => { x = clamp(x); return x*x*(3-2*x); };
  const mix = (a,b,t) => a+(b-a)*t;
  const snap = v => Math.round(v*2)/2;
  // Pixels inside a drawing sit on a half-unit grid. Whole drawings slide on the
  // much finer grid of the finished video, so slow movement glides.
  const fine = v => {const m=c.getTransform(),s=Math.hypot(m.a,m.b)||2;return Math.round(v*s)/s;};
  function animate(u, points) {
    if(u <= points[0][0]) return points[0][1];
    for(let i=1;i<points.length;i++){
      if(u<=points[i][0]) {
        const [a,x]=points[i-1], [b,y]=points[i];
        return mix(x,y,ease((u-a)/(b-a)));
      }
    }
    return points.at(-1)[1];
  }
  let c;
  function rect(x,y,w,h,fill){c.fillStyle=fill;c.fillRect(snap(x),snap(y),snap(w),snap(h));}
  function poly(p,fill){
    c.fillStyle=fill;
    const top=Math.floor(Math.min(...p.map(a=>a[1]))*2)/2;
    const bottom=Math.ceil(Math.max(...p.map(a=>a[1]))*2)/2;
    for(let y=top;y<bottom;y+=.5){
      const xs=[];
      for(let i=0;i<p.length;i++){
        const [ax,ay]=p[i],[bx,by]=p[(i+1)%p.length];
        const py=y+.25;
        if((ay<=py&&py<by)||(by<=py&&py<ay))xs.push(ax+(py-ay)*(bx-ax)/(by-ay));
      }
      xs.sort((a,b)=>a-b);
      for(let i=0;i+1<xs.length;i+=2){const a=snap(xs[i]),b=snap(xs[i+1]);c.fillRect(a,y,b-a,.5);}
    }
  }
  function oval(x,y,rx,ry,fill) {
    c.fillStyle=fill;
    // Larger rounds are a touch uneven, always in the same places, like a drawn circle.
    const wob=ry>3&&rx>3?.02:0;
    for(let yy=-Math.floor(ry*2)/2; yy<=ry; yy+=.5){
      const v=yy/ry,q=Math.sqrt(Math.max(0,1-v**2)), a=snap(x-rx*q*(1+wob*Math.sin(3.1*v+1))),b=snap(x+rx*q*(1+wob*Math.sin(2.7*v+2.4)));
      c.fillRect(a,snap(y+yy),b-a+.5,.5);
    }
  }
  let soft=false; // the painted room keeps its softer strokes
  function line(x,y,a,b,fill,w=1){
    if(!soft){ // a pixel stroke with square ends
      x=snap(x);y=snap(y);a=snap(a);b=snap(b);w=Math.max(.75,w);const d=Math.hypot(a-x,b-y),u=d?(a-x)/d*w/2:w/2,v=d?(b-y)/d*w/2:0;
      return poly([[x-u+v,y-v-u],[a+u+v,b+v-u],[a+u-v,b+v+u],[x-u-v,y-v+u]],fill);
    }
    c.strokeStyle=fill;c.lineWidth=w;c.lineCap='square';c.lineJoin='round';
    c.beginPath();c.moveTo(snap(x),snap(y));c.lineTo(snap(a),snap(b));c.stroke();
  }
  function chain(points,fill,w=1){for(let i=1;i<points.length;i++)line(...points[i-1],...points[i],fill,w);}
  function linear(x,y,a,b,stops){
    const g=c.createLinearGradient(x,y,a,b);
    stops.forEach(([n,color])=>g.addColorStop(n,color));
    return g;
  }
  function glow(x,y,r,col,opacity=.18){
    const g=c.createRadialGradient(x,y,1,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'rgba(0,0,0,0)');
    c.save();c.globalAlpha=opacity;rect(0,0,W,H,g);c.restore();
  }
  function label(text,x,y,color=ice,size=9){
    c.save();c.font='bold '+size+'px monospace';c.textAlign='center';c.textBaseline='middle';
    c.fillStyle=ink;c.fillText(text,x+.7,y+.7);c.fillStyle=color;c.fillText(text,x,y);c.restore();
  }
  function arrow(x,y,a,b,color=gold,w=2){
    const angle=Math.atan2(b-y,a-x);
    line(x,y,a,b,color,w);
    chain([[a-6*Math.cos(angle-.58),b-6*Math.sin(angle-.58)],[a,b],[a-6*Math.cos(angle+.58),b-6*Math.sin(angle+.58)]],color,w);
  }
  function ring(x,y,rx,ry,color,width=.8,front=false){
    const h=Math.max(.75,width)/2,n=40,end=front?Math.PI:Math.PI*2,go=k=>Array.from({length:n+1},(_,i)=>[x+(rx+k)*Math.cos(end*i/n),y+(ry+k)*Math.sin(end*i/n)]);
    poly([...go(h),...go(-Math.min(h,rx,ry)).reverse()],color);
  }

  // Three depth planes: wall, side-lit window and cabinet, foreground countertop.
  function paintRoom(push) {
    rect(0,0,W,H,linear(0,0,160,240,[[0,'#76617b'],[.45,'#5b506e'],[1,'#29233e']]));
    c.save();c.translate(snap(-push*.30),0);
    for(let y=43;y<171;y+=24){
      line(0,y,180,y,'#403754',1.1);line(0,y+.7,180,y+.7,'#82728e',.5);
      for(let x=y%3?12:0;x<180;x+=28)line(x,y,x,y+23.5,'#645770',.7);
    }
    glow(29,41,126,'#ffc695',.37);
    // Deep window recess with lit sash, sky gradient and subtle landscape.
    poly([[9,26],[64,23],[64,107],[9,112]],'#21192c');
    poly([[13,29],[62,26],[62,103],[13,108]],'#a16b73');
    poly([[17,32],[58,29],[58,99],[17,103]],linear(18,32,51,103,[[0,'#9cc9e3'],[.52,'#f6c4a2'],[1,'#dea787']]));
    poly([[18,86],[30,72],[44,82],[57,66],[58,100],[17,103]],'#b17f88');
    poly([[17,92],[30,83],[44,93],[58,81],[58,100],[17,103]],'#926b8b');
    line(37,31,37,100,'#784b61',2);line(17,65,58,62,'#754961',2);
    line(38,31,38,99,'#f1ab94',.7);line(18,66,58,63,'#e2aa95',.6);
    poly([[8,109],[63,103],[68,107],[13,116]],'#55374d');
    line(9,109,63,103,'#e7a88f',1.3);
    c.restore();
    c.save();c.translate(snap(-push*.63),0);
    // A shelf and two jars sit at a slightly different apparent depth.
    poly([[111,69],[170,65],[177,68],[118,76]],'#a57371');
    poly([[118,76],[177,68],[177,72],[118,79]],'#3d304a');
    for(const j of [{x:122,y:49,w:13,h:22,color:'#658995'},{x:144,y:43,w:19,h:28,color:'#ae8074'}]){
      const {x,y,w,h,color}=j;
      oval(x+w/2,y+h,w/2+2,2.5,'rgba(25,19,39,.30)');
      rect(x,y+4,w,h-4,ink);rect(x+1,y+4,w-2,h-5,color);
      rect(x+2,y+6,2,h-8,'rgba(231,218,197,.22)');
      oval(x+w/2,y+4,w/2,2.5,'#e2c1a5');rect(x+1,y+2,w-2,5,'#b68c81');
      rect(x+1,y+7,w-2,.5,'#edc8ac');
      poly([[x+3,y+12],[x+w-3,y+12],[x+w-3,y+17],[x+3,y+17]],'#dbc2a9');
    }
    c.restore();
    // Warm light crosses the back wall, remaining behind the sprite.
    poly([[15,107],[61,103],[132,174],[92,174]],'rgba(255,192,139,.09)');
    poly([[0,160],[180,151],[180,320],[0,320]],linear(0,150,160,320,[[0,'#865d72'],[1,'#30243c']]));
  }
  function paintCounter(){
    // Horizontal tabletop edges use the same projection as the front and back of the glass.
    poly([[0,174],[180,174],[180,252],[0,252]],'#553c54');
    poly([[0,174],[180,174],[180,246],[0,246]],linear(0,171,180,248,[[0,'#c79b8a'],[.42,'#a77b78'],[1,'#72576b']]));
    poly([[24,174],[66,174],[137,246],[88,246]],linear(24,175,129,245,[[0,'rgba(255,210,161,.12)'],[1,'rgba(255,201,150,.035)']]));
    poly([[0,249],[180,249],[180,320],[0,320]],linear(0,249,170,320,[[0,'#3c304d'],[1,'#282038']]));
    line(0,174,180,174,'#d2a28b',1);
    line(0,246,180,246,'#edb197',1);line(0,250,180,250,'#66475e',1.5);
    for(let y=188;y<246;y+=15){
      line(0,y,180,y,'rgba(78,52,77,.36)',.65);
      line(0,y+.8,180,y+.8,'rgba(247,193,150,.16)',.5);
    }
    for(let i=0;i<24;i++){
      const x=(i*37)%168,y=186+(i*13)%51;
      line(x,y,x+5+i%7,y-.5,'rgba(238,191,164,.15)',.5);
    }
    for(let x=19;x<180;x+=45){line(x,251,x,320,'#594059',1);line(x+1,251,x+1,320,'#30253d',.5);}
  }
  function fruit(x,y,r,peeled=false,tilt=0){
    c.save();c.translate(snap(x),snap(y));c.rotate(tilt);
    // Hand-shaded, banded sphere with deliberate pepper texture and highlight.
    oval(0,0,r+1,r+1,peeled?'#804d31':'#733c36');
    const colors=peeled?['#e1a06a','#f6c179','#ffd38c','#ffe0a5']:['#bb5126','#e5742c','#f69232','#ffc050'];
    oval(0,0,r,r,colors[0]);oval(-r*.09,-r*.11,r*.91,r*.90,colors[1]);
    oval(-r*.19,-r*.20,r*.72,r*.70,colors[2]);oval(-r*.32,-r*.38,r*.42,r*.32,colors[3]);
    if(peeled){
      // Vertical segment membranes and uneven white pith strands.
      for(let i=0;i<5;i++){
        const px=(i-2)*r*.32;
        chain([[px*.48,-r*.86],[px*.87,-r*.48],[px,r*.12],[px*.66,r*.67],[px*.2,r*.91]],i%2?'#ffe5b5':'#db9d61',.65);
      }
      for(let i=0;i<11;i++){
        const a=i*2.392,r0=r*.68;
        rect(Math.cos(a)*r0,Math.sin(a)*r0,.8,.6,'#ffeac1');
      }
      oval(0,-r*.70,r*.22,r*.12,'#fff1c9');
    }else{
      for(let i=0;i<46;i++){
        const a=i*2.399963,r0=r*Math.sqrt((i+.5)/47)*.88;
        const px=Math.cos(a)*r0,py=Math.sin(a)*r0;
        rect(px,py,i%6===0?.9:.5,.5,(px+py<0)?'#ffce62':'#a64627');
      }
      oval(-r*.11,-r*.78,r*.13,r*.065,'#725e3a');
      rect(-r*.12,-r*.85,.7,1,'#b3a35a');
    }
    c.restore();
  }
  function peelCurl(x,y,scale=.62){
    c.save();c.translate(x,y);c.scale(scale,scale);
    poly([[-17,-2],[-8,-7],[4,-5],[12,1],[17,6],[8,9],[-2,5],[-9,0],[-12,4],[-21,2]],'#813d28');
    poly([[-17,-3],[-8,-6],[4,-4],[12,1],[16,4],[8,7],[-1,3],[-9,-1],[-12,2],[-21,0]],'#e98032');
    chain([[-20,0],[-12,2],[-9,-1],[-1,3],[8,7],[15,4]],'#ffd09a',1.3);
    c.restore();
  }

  // Transparent tank: dark back and side surfaces, volume, object, then front.
  const tank={left:88,right:151,fl:103,fr:171,top:143,frontTop:158,bottom:231,waterY:177,waterBack:162};
  function tankShadow(){
    const {left:l,right:r,fl,fr,bottom:b}=tank;
    // Window is high left and behind the tank. The contact and the projected
    // cast shadow follow the rectangular footprint instead of an oval.
    poly([[l,b-15],[r,b-15],[r+28,b-1],[fr+27,b+13],[fl+25,b+13],[l+23,b-1]],'rgba(34,26,48,.18)');
    poly([[l,b-15],[r,b-15],[r+20,b-4],[fr+19,b+10],[fl+18,b+10],[l+15,b-3]],'rgba(27,23,39,.19)');
    poly([[l-1,b-16],[r+1,b-16],[fr+3,b+2],[fl-1,b+2]],'rgba(34,24,40,.63)');
    poly([[l+3,b-14],[r-2,b-14],[fr-3,b-.5],[fl+2,b-.5]],'rgba(124,132,145,.48)');
    chain([[fl+3,b+1],[fr-4,b+1],[fr+7,b+5]],'rgba(235,190,156,.25)',.7);
  }
  function glassBack(){
    const {left:l,right:r,fl,fr,top:t,frontTop:ft,bottom:b,waterY:wy,waterBack:wb}=tank;
    tankShadow();
    poly([[l,t],[r,t],[r,b-15],[l,b-15]],'rgba(158,209,230,.10)');
    poly([[l,t],[fl,ft],[fl,b],[l,b-15]],'rgba(100,173,198,.19)');
    poly([[l,b-15],[r,b-15],[fr,b],[fl,b]],'#457a96');
    poly([[l,wb],[r,wb],[r,b-15],[l,b-15]],linear(l,wb,r,b,[[0,'rgba(94,163,178,.72)'],[1,'rgba(45,96,125,.85)']]));
    poly([[l,wb],[fl,wy],[fl,b],[l,b-15]],'rgba(90,146,166,.72)');
    poly([[r,wb],[fr,wy],[fr,b],[r,b-15]],'rgba(43,91,121,.76)');
    poly([[l,wb],[r,wb],[fr,wy],[fl,wy]],linear(l,wb,fr,wy,[[0,'rgba(178,223,219,.80)'],[.55,'rgba(100,171,191,.75)'],[1,'rgba(146,205,214,.73)']]));
    // Back lip and light through glass.
    chain([[l,t],[r,t],[fr,ft]],'#80aab6',1.5);
    chain([[l+1,t+1],[r-1,t+1],[fr-1,ft]],'rgba(235,253,248,.83)',.7);
    line(l,t,l,b-15,'rgba(221,253,255,.61)',1.2);
    line(l+2,wb+3,l+2,b-18,'rgba(225,255,255,.30)',.7);
  }
  function waterAt(x){return mix(tank.waterBack,tank.waterY,clamp((x-88)/83)*.38+.28);}
  function submerged(x,y,r,peeled,tilt){
    fruit(x,y,r,peeled,tilt);
    const cy=waterAt(x);
    if(y+r>cy){
      c.save();c.beginPath();c.rect(x-r-3,cy,r*2+6,H-cy);c.clip();
      oval(x,y,r+1,r+1,'rgba(68,150,173,.14)');c.restore();
    }
  }
  function glassFront(x,y,r,sub){
    const {left:l,right:rgt,fl,fr,top:t,frontTop:ft,bottom:b,waterY:wy,waterBack:wb}=tank;
    poly([[fl,ft],[fr,ft],[fr,b],[fl,b]],'rgba(191,242,249,.046)');
    poly([[fl,wy],[fr,wy],[fr,b],[fl,b]],'rgba(70,169,202,.085)');
    poly([[fl,b-2],[fr,b-2],[fr,b],[fl,b]],'#a6d5de');
    chain([[l,t],[fl,ft],[fr,ft]],'#b2d7db',1.2);
    chain([[fl,ft],[fl,b],[fr,b],[fr,ft]],'#b2d7db',1.2);
    line(fl+1.5,ft+2,fl+1.5,b-4,'#edfaff',.7);
    line(fr-1.5,ft+4,fr-1.5,b-4,'rgba(244,255,248,.72)',.6);
    // A visible water meniscus goes in front of immersed fruit.
    line(fl,wy,fr,wy,'#c0e8e7',1.05);
    line(l,wb,fl,wy,'rgba(210,240,241,.86)',.7);
    poly([[fl+4,ft+5],[fl+6,ft+5],[fl+6,b-14],[fl+4,b-14]],'rgba(248,240,220,.38)');
    poly([[fl+9,ft+9],[fl+10,ft+9],[fl+10,wy+13],[fl+9,wy+13]],'rgba(249,230,207,.18)');
    rect(fr-5,ft+8,.7,14,'rgba(236,255,255,.57)');
    rect(fr-5,wy+10,1,31,'rgba(209,247,255,.35)');
    if(sub) {
      const cy=waterAt(x);
      for(let i=0;i<3;i++){
        const q=(sub*19+i*9)%24;
        ring(x,cy,Math.min(22,8+q*.45),2+q*.12,'rgba(226,255,250,'+(.6*(1-q/24))+')',.65);
      }
    }
  }
  function droplets(x,y,phase,amplitude=1){
    if(phase<0||phase>1) return;
    for(let i=0;i<5;i++){
      const p=phase*amplitude;
      const dx=(i-2)*5*(.55+p);
      const dy=-Math.sin(phase*Math.PI)*(7+(i%3)*2)*amplitude;
      oval(x+dx,y+dy,.65,.95,'rgba(210,248,250,'+(1-phase)+')');
    }
  }

  const wave=(t,f,a)=>a*Math.sin(t*f);
  function text(str,x,y,color='#fff5de',size=7){ // same lettering as the captions
    const key=[str,color,size].join('|');let plate=words.get(key);
    if(!plate){const p=document.createElement('canvas');p.width=Math.ceil(str.length*size*2+16);p.height=Math.ceil(size*4+12);const q=p.getContext('2d');
      q.scale(2,2);q.font=size+'px "CorruptedBit Bold"';q.textAlign='center';q.textBaseline='middle';q.lineJoin='round';
      q.strokeStyle=ink;q.lineWidth=2.4;q.strokeText(str,p.width/4,p.height/4);q.fillStyle=color;q.fillText(str,p.width/4,p.height/4);words.set(key,plate=p);}
    blit(plate,x-plate.width/4,y-plate.height/4);
  }
  const words=new Map();
  function blit(plate,x,y){c.save();c.imageSmoothingEnabled=false;c.drawImage(plate,fine(x),fine(y),plate.width/2,plate.height/2);c.restore();}

  // The room and the counter are painted once in a limited palette, with a broken
  // edge between tones, and kept. They carry spare edges so the camera can drift.
  const painted=new Map(),BAYER=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
  function paintOnce(name,draw){
    if(!painted.has(name)){
      const p=document.createElement('canvas');p.width=W*2;p.height=H*2;const q=p.getContext('2d'),was=c;q.scale(2,2);c=q;soft=true;draw();soft=false;c=was;
      const im=q.getImageData(0,0,p.width,p.height),d=im.data,step=11;
      for(let i=0;i<d.length;i+=4){if(!d[i+3])continue;const n=i/4,b=(BAYER[(n%p.width)%4+(Math.floor(n/p.width)%4)*4]/15-.5)*.62;for(let k=0;k<3;k++)d[i+k]=Math.round(d[i+k]/step+b)*step;}
      q.setTransform(1,0,0,1,0,0);q.putImageData(im,0,0);
      const M=16,wide=document.createElement('canvas');wide.width=p.width+M*2;wide.height=p.height+M*2;const w=wide.getContext('2d');w.imageSmoothingEnabled=false;
      for(const [sx,sw,dx,dw] of [[0,1,0,M],[0,p.width,M,p.width],[p.width-1,1,M+p.width,M]])for(const [sy,sh,dy,dh] of [[0,1,0,M],[0,p.height,M,p.height],[p.height-1,1,M+p.height,M]])w.drawImage(p,sx,sy,sw,sh,dx,dy,dw,dh);
      painted.set(name,wide);
    }
    blit(painted.get(name),-8,-8);
  }
  const room=()=>paintOnce('room',()=>paintRoom(1)),counter=()=>paintOnce('counter',paintCounter);

  // The cat's kitchen for a full-screen scene. light: 1 day, 0 night.
  // cam [x, y] slides the view, and the far wall moves less than the counter.
  function kitchen({cam=[0,0],light=1,counter:top=true}={}){
    c.save();c.translate(fine(cam[0]*.45),fine(cam[1]*.45));room();c.restore();
    if(top){c.save();c.translate(fine(cam[0]),fine(cam[1]));counter();c.restore();}
    if(light<.995){c.fillStyle=`rgba(17,16,58,${(.62*(1-light)).toFixed(3)})`;c.fillRect(-10,-10,W+20,H+20);}
  }
  // Draws something as one piece at x, y, so it glides instead of stepping.
  function sprite(x,y,draw){c.save();c.translate(fine(x),fine(y));draw();c.restore();}
  // A puff of dust: q runs 0 to 1. The blobs grow, then shrink away.
  function puff(x,y,q,size=1,color='#e9cdb8',side=0){
    if(q<=0||q>=1)return;const out=1-(1-q)**3;
    for(let i=0;i<6;i++){const s=i%2?1:-1;if(side&&s!==side)continue;const far=(12+7*(i>>1))*out*size,r=(5.2-(i>>1)*1.1)*size*Math.sin(Math.PI*Math.min(1,q*.86+.14))*(1-.35*q);
      if(r>.5)sprite(x+s*(far+5*size),y-(2+(i>>1)*2.6)*size*out*(1+q),()=>oval(0,0,r*1.15,r*.85,color));}
  }
  window.stageKit={W,H,ink,tank,use:ctx=>{c=ctx;},ctx:()=>c,clamp,ease,mix,snap,fine,blit,kitchen,sprite,puff,animate,rect,poly,oval,line,chain,ring,text,arrow,wave,
    sheet:(w,h)=>{const p=document.createElement('canvas');p.width=w;p.height=h;return p;}, // a blank canvas, for light worked out pixel by pixel
    room,counter,fruit,peelCurl,glassBack,glassFront,waterAt,droplets};
})();
