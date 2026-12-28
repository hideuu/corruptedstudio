(function () {
  const W = 180, H = 320;
  const ink = '#20182e', gold = '#ffcc70', ice = '#d6f7ff';
  const peach = '#f59b40';
  const clamp = x => Math.max(0, Math.min(1, x));
  const ease = x => { x = clamp(x); return x*x*(3-2*x); };
  const mix = (a,b,t) => a+(b-a)*t;
  const snap = v => Math.round(v*2)/2;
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
    for(let yy=-Math.floor(ry*2)/2; yy<=ry; yy+=.5){
      const q=Math.sqrt(Math.max(0,1-(yy/ry)**2)), a=snap(x-rx*q),b=snap(x+rx*q);
      c.fillRect(a,snap(y+yy),b-a+.5,.5);
    }
  }
  function line(x,y,a,b,fill,w=1){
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
    c.save();c.strokeStyle=color;c.lineWidth=width;c.beginPath();
    c.ellipse(snap(x),snap(y),rx,ry,0,front?0:0,front?Math.PI:Math.PI*2);c.stroke();c.restore();
  }

  // Three depth planes: wall, side-lit window and cabinet, foreground countertop.
  function room(push) {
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
  function counter(){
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

  // One continuous performance covers the hook (scenes 0 and 1), so the cat
  // never resets at a cut. Hand rows are [time, wrist x, wrist y, paw angle].
  const rig=window.catRig,ORANGE=118,HOLD=20,HOLD_PEELED=17.5;
  const OPEN=[109.5,123,65],GRAB=[109.5,154,65],CHEST=[85,155,178],REST=[80,162,92],LREST=[45,162,88];
  const hookRight=rig.handTrack([
    [0,...OPEN],[.1,109.5,124,65],[.42,103,116,48],[.85,98,122,38],[1.3,98,122,38],[1.5,99,117,50],
    [1.86,...GRAB],[1.98,...GRAB],[2.26,110,119,74],[2.44,102,114,100],[2.6,94,128,142],[2.78,...CHEST],
    [3.2,...CHEST],[3.36,94,128,142],[3.48,102,115,100],[3.6,109,122,70],[3.72,109.5,131,65],
    [3.98,104,118,50],[4.28,99,121,44],[4.5,91,134,68],[4.74,...REST],[6,...REST]
  ],[[0,'grip'],[.1,'open'],[1.86,'grip'],[3.72,'open'],[4.62,'rest']],
    [[0,-.25],[.85,-.2],[1.86,-.1],[2.26,.1],[2.6,-.35],[2.78,-.7],[3.2,-.7],[3.5,-.1],[3.72,-.25],[4.3,-.3],[4.72,-.65],[6,-.65]]);
  const hookLeft=rig.handTrack([
    [0,...LREST],[2.3,...LREST],[2.46,41,158,70],[2.74,47,143,18],[2.82,48,144,18],[3.0,40,146,40],[3.18,33,161,75],
    [3.26,33,162,75],[3.6,...LREST],[4.86,...LREST],[5.12,26,147,205],[5.5,26,148,205],[5.82,...LREST],[6,...LREST]
  ],[[0,'rest'],[2.46,'open'],[2.78,'fist'],[3.2,'open'],[3.5,'rest'],[4.96,'open'],[5.72,'rest']],
    [[0,-.65],[2.3,-.65],[2.74,-.8],[3.2,-.6],[6,-.65]]);
  const hookLean=rig.track([[0,3],[.5,1.5],[1.3,.5],[1.5,-1],[1.86,5],[1.98,5],[2.44,0],[2.78,-1],[3.0,-2],[3.2,-1],[3.72,3.2],[4.3,1],[4.72,0],[5.12,-1.5],[5.5,-1.5],[5.9,0]]);
  const hookTilt=rig.track([[0,1],[.5,-1],[1.3,-1.5],[1.86,3],[2.3,1],[2.8,4],[3.15,2],[3.7,1],[4.3,3],[4.8,3],[5.15,-4],[5.5,-4],[5.9,-1]]);
  // The last shot reaches back in and lifts the orange into the first frame.
  const endRight=rig.handTrack([
    [0,...REST],[2.42,...REST],[2.7,97,120,55],[2.98,...GRAB],[3.06,...GRAB],[3.55,...OPEN],[3.7,...OPEN]
  ],[[0,'rest'],[2.52,'open'],[2.98,'grip']],[[0,-.65],[2.42,-.65],[2.7,-.3],[2.98,-.1],[3.55,-.25]]);
  const endLeft=rig.handTrack([
    [0,...LREST],[1.0,...LREST],[1.3,26,147,205],[2.1,26,148,205],[2.45,...LREST],[3.7,...LREST]
  ],[[0,'rest'],[1.12,'open'],[2.34,'rest']],[[0,-.65],[3.7,-.65]]);
  const endLean=rig.track([[0,0],[1,0],[1.3,-1.5],[2.1,-1.5],[2.5,-1],[2.98,5],[3.06,5],[3.55,3]]);
  const endTilt=rig.track([[0,0],[1,0],[1.35,-3],[2.1,-3],[2.98,3],[3.55,1]]);

  // Water contact: a fall under gravity, then buoyancy decides what happens.
  const bob=t=>172+7*Math.exp(-3.1*t)*Math.sin(t*9.5)+.6*Math.sin(t*2.6)*clamp(t);
  const sink=rig.track([[0,166],[.14,177],[.4,190],[.72,212],[.86,217.5],[1,216.4],[1.14,217.5]]);
  const PEEL_START=2.82,PEEL_END=3.18;

  // Everything about one instant, with no drawing, so rig-check.cjs can test it.
  function stage(kind,u){
    const hook=kind!==2,T=kind===1?u+1.93:u;
    const right=(hook?hookRight:endRight)(T),left=(hook?hookLeft:endLeft)(T);
    const peeled=hook&&T>=PEEL_END,peel=hook?ease((T-PEEL_START)/(PEEL_END-PEEL_START)):0;
    const from=hook?1.92:3.02,held=hook?(T<.1||(T>=from&&T<3.72)):T>=from;
    const hold=mix(HOLD,HOLD_PEELED,peel);
    let orange,disturb=0,splash=-1,tilt=0;
    const g=430; // scene units per second squared
    if(held){orange=rig.ahead(right,hold);tilt=(right.angle-65)*Math.PI/180;}
    else if(hook&&T<1.92){
      const y0=rig.ahead(hookRight(.1),HOLD)[1],hit=.1+Math.sqrt(2*(172-y0)/g);
      orange=[ORANGE,T<hit?y0+g*(T-.1)**2/2:bob(T-hit)];splash=T-hit+.05;disturb=Math.max(0,splash);
      if(T>1.72)orange[1]=mix(orange[1],172.1,ease((T-1.72)/.16));
    }else if(hook){
      const y0=rig.ahead(hookRight(3.72),HOLD_PEELED)[1],hit=3.72+Math.sqrt(2*(166-y0)/g);
      orange=[ORANGE,T<hit?y0+g*(T-3.72)**2/2:sink(T-hit)];splash=T-hit+.05;disturb=Math.max(0,splash);
      tilt=T<hit?0:.5*ease((T-hit)/.9);
    }else{orange=[ORANGE,T>2.6?mix(bob(T+1.2),172.1,ease((T-2.6)/.3)):bob(T+1.2)];disturb=T+.4;}
    if(hook&&T>=1.92&&T<2.5){splash=T-1.98;disturb=T-1.9;}
    if(!hook&&T>=3.02){splash=T-3.06;disturb=T-3;}
    const lean=(hook?hookLean:endLean)(T),tiltHead=(hook?hookTilt:endTilt)(T);
    const calm=hook?ease(T/.4):1-ease((T-3)/.5);
    const pose=rig.solve({feetX:63,feetY:217,scale:.86,lean,breathe:.45*calm*Math.sin(T*3.4),right,left});
    return {T,hook,pose,right,left,held,hold,orange,peel,peeled,disturb,splash,tilt,tiltHead,calm};
  }
  window.stage008=stage;

  // The rind comes away as one ribbon that stays pinched in the left paw.
  function peelRibbon(s){
    const paw=s.T<3.2?rig.ahead(s.left,7):null;
    if(!paw||s.T<PEEL_START)return;
    const [ox,oy]=s.orange,r=14.3,a=(-150+235*s.peel)*Math.PI/180;
    const root=s.peeled?[paw[0]+3,paw[1]+17]:[ox+Math.cos(a)*r*.75,oy+Math.sin(a)*r*.9];
    const sag=[(paw[0]+root[0])/2-3,(paw[1]+root[1])/2+7*s.peel+3];
    const pts=[];for(let i=0;i<=9;i++){const q=i/9,p=1-q;pts.push([p*p*paw[0]+2*p*q*sag[0]+q*q*root[0],p*p*paw[1]+2*p*q*sag[1]+q*q*root[1]]);}
    chain(pts,'#6f3329',8);chain(pts,'#e98032',6);chain(pts.map(([x,y])=>[x+1.3,y+.6]),'#ffdca6',2.2);
  }
  function heldFruit(s){
    const [x,y]=s.orange,r=mix(14.3,11.5,s.peel);
    if(s.peel<=0||s.peeled){
      // Still tinted by the water while the paw lifts it out.
      const wet=x>104&&y+14.3>waterAt(x);
      (wet?submerged:fruit)(x,y,s.peeled?11.5:14.3,s.peeled,s.tilt);return;
    }
    fruit(x,y,r,true,s.tilt);
    // Remaining rind: everything the ribbon has not passed yet.
    const a=(-150+235*s.peel)*Math.PI/180,end=(-150+300)*Math.PI/180;
    c.save();c.beginPath();c.moveTo(x,y);
    for(let i=0;i<=14;i++){const q=mix(a,end,i/14);c.lineTo(x+Math.cos(q)*20,y+Math.sin(q)*20);}
    c.closePath();c.clip();fruit(x,y,14.3,false,s.tilt);c.restore();
  }
  function fallenPeel(T){
    if(T<3.2)return;
    const q=clamp((T-3.2)/.27),e=q*q,land=Math.max(0,1-(T-3.47)/.12)*(T>3.47?1:0);
    if(q>.6)oval(47,214,17*q,3.6,'rgba(39,28,47,.3)');
    c.save();c.translate(mix(38,47,q),mix(181,212,e)-land*1.5);c.rotate(mix(1.3,0,q));peelCurl(0,0,.85);c.restore();
  }

  function experiment(u,kind,loop){
    const s=stage(kind,u),{pose,T,orange}=s,radius=s.peeled?11.5:14.3;
    room(s.hook?2*ease(T/2):2*(1-ease((T-2.6)/.9)));
    rig.drawTorso(c,pose);
    counter();
    if(s.hook)fallenPeel(T);
    glassBack();
    if(!s.held){if(orange[1]+radius>waterAt(orange[0]))submerged(orange[0],orange[1],radius,s.peeled,s.tilt);else fruit(orange[0],orange[1],radius,s.peeled,s.tilt);}
    const smile=s.hook?T>4.35&&T<4.8:T>1.05&&T<2.5;
    const blink=s.hook?(T>.95&&T<1.05)||(T>5.3&&T<5.4):(T>.6&&T<.7);
    const actor=()=>{
      rig.drawArm(c,pose,'left');rig.drawArm(c,pose,'right');
      rig.drawHead(c,pose,{face:smile||blink?'smile':s.hook&&T>4.95&&T<5.75?'inspect':'hold',tilt:s.tiltHead});
      if(s.held)heldFruit(s);
      if(s.hook)peelRibbon(s);
      rig.drawPaw(c,pose,'left');rig.drawPaw(c,pose,'right');
    };
    actor();
    glassFront(orange[0],orange[1],radius,s.disturb);
    // Whatever reaches over the near-left rim stays in front of it; only the
    // part inside the opening is seen through the front pane.
    c.save();c.beginPath();c.moveTo(0,0);c.lineTo(W,0);c.lineTo(W,157);c.lineTo(103,157);c.lineTo(103,H);c.lineTo(0,H);c.closePath();c.clip();
    actor();c.restore();
    if(s.splash>0)droplets(ORANGE,waterAt(ORANGE),s.splash/.55,s.held?.6:1);
    if(kind===2){
      const show=ease((u-.7)/.4)*(1-ease((u-2.72)/.3));
      if(show>.02){
        c.save();c.globalAlpha=show;
        oval(128,107,20,14,'rgba(40,28,48,.7)');oval(128,106,16,10,'#f7a54b');
        oval(128,106,10,5,'#5c455b');rect(110,102,6,3,'#ffe0a1');rect(140,102,6,3,'#ffe0a1');
        line(117,112,117,117,'#f7dfb4',2);line(138,112,138,117,'#f7dfb4',2);
        c.restore();
      }
    }
  }

  function diagramBg(u){
    rect(0,0,W,H,linear(0,0,160,320,[[0,'#53486b'],[.50,'#344761'],[1,'#26243d']]));
    glow(91,125,150,'#7dbeaf',.14);
    for(let y=36;y<238;y+=9){
      for(let x=9;x<175;x+=9)rect(x+((y%2)?2:0),y,.5,.5,'rgba(207,220,232,.22)');
    }
  }
  function crossSection(u){
    diagramBg(u);
    const x=90,y=118,r=46;
    // Thick cutaway with actual visible sidewall and depth contact shadow.
    oval(x+5,y+52,51,8,'rgba(27,22,45,.6)');
    oval(x+7,y+4,r,r*.89,'#9b492e');
    oval(x+4,y+1,r,r*.89,'#e47932');
    oval(x,y,r,r*.87,'#f9a441');oval(x,y,r-4,r*.87-4,'#ffe1a0');
    oval(x,y,r-10,r*.87-9,'#e99746');
    for(let i=0;i<10;i++){
      const a=(i+.5)*Math.PI*2/10,b=(i+1.5)*Math.PI*2/10;
      const edge=[x+Math.cos(a)*35,y+Math.sin(a)*30];
      const next=[x+Math.cos(b)*35,y+Math.sin(b)*30];
      const mid=[x+Math.cos((a+b)/2)*38,y+Math.sin((a+b)/2)*32];
      poly([[x,y],edge,mid,next],i%2?'#ffc478':'#fbb75d');
      chain([[x,y],edge],'#f7dfaa',.9);
      const a0=(a+b)/2;
      for(let j=0;j<5;j++){
        const d=12+j*4;
        rect(x+Math.cos(a0)*d,y+Math.sin(a0)*d*.86,.5,1,'#ffe4a8');
      }
    }
    oval(x,y,4,4,'#ffebc7');
    // Air-filled pith pockets along rind exposed as magnified translucent holes.
    for(let i=0;i<18;i++){
      const a=i*Math.PI*2/18;
      const px=x+Math.cos(a)*(r-7),py=y+Math.sin(a)*(r*.87-7);
      oval(px,py,1.1+(i%3)*.25,1.3,'#8a6b61');
      oval(px-.25,py-.25,.7,.65,'#bfe8ec');
    }
    const p=ease((u-.5)/.7);
    if(p>.01){
      const mx=142,my=55;const mr=25*p;
      line(117,91,mx-10,my+14,'#e5ceab',1);
      oval(mx+2,my+3,mr+1,mr+1,'#21192c');
      oval(mx,my,mr,mr,'#f2d2a2');
      oval(mx,my,mr-2,mr-2,'#ffe5b2');
      for(let i=0;i<7;i++){
        const a=i*2.4,rr=(mr-6)*Math.sqrt((i+1)/8);
        const px=mx+Math.cos(a)*rr,py=my+Math.sin(a)*rr;
        oval(px,py,3.8,4.3,'#bd9276');oval(px-.5,py-.5,3.2,3.6,'#afd7db');
        oval(px-1,py-1,.8,1,'#eeffff');
      }
      label('AIR POCKETS',mx,21,gold,8);
    }
    label('PEEL + PITH',90,188,peach,10);
    line(33,178,147,178,'#896e87',.8);
  }

  function density(u){
    diagramBg(u);
    // Equal-volume block illustration made 3D by three projected faces.
    const y=128,w=50,d=13;
    for(const [x,fill,top,side,count,denser] of [[25,'#d48a49','#f7b66e','#974b37',8,false],[108,'#3c8fad','#81d4df','#285e88',12,true]]){
      oval(x+w/2+5,y+76,34,7,'rgba(0,0,0,.25)');
      poly([[x,y],[x+d,y-d],[x+w+d,y-d],[x+w,y]],top);
      rect(x,y,w,63,fill);
      poly([[x+w,y],[x+w+d,y-d],[x+w+d,y+63-d],[x+w,y+63]],side);
      chain([[x,y],[x+w,y],[x+w,y+63],[x,y+63],[x,y]],'#e9cb9a',1);
      if(denser) {
        for(let k=0;k<count;k++){const a=k%4,b=Math.floor(k/4);oval(x+9+a*10,y+14+b*16,3,3,'#9fdfdf');}
      } else {
        for(let k=0;k<count;k++){const a=k%3,b=Math.floor(k/3);oval(x+9+a*15,y+14+b*16,2.6,2.6,'#fde4b5');}
      }
    }
    label('ORANGE',53,101,gold,9);label('WATER',137,101,ice,9);
    label('SAME VOLUME',90,71,'#ded0e8',9);
    const reveal=ease((u-.2)/.62);
    c.save();c.globalAlpha=reveal;label('LESS DENSE',53,219,gold,9);label('MORE DENSE',137,219,ice,9);c.restore();
  }

  function buoyancy(u){
    diagramBg(u);
    const shift=ease((u-.1)/1.1);
    const r=mix(34,29,shift);
    const x=90,y=113;
    oval(x,y+43,42,7,'rgba(28,23,41,.36)');
    fruit(x,y,r,shift>.58,-.05);
    // Peel lifts away in three clearly detached curled fragments, leaving packed pulp.
    if(shift>0.1){
      c.save();c.globalAlpha=clamp((shift-.1)*2);
      c.save();c.translate(55-11*shift,116+12*shift);c.rotate(-.9);peelCurl(0,0,1.1);c.restore();
      c.save();c.translate(125+8*shift,101+19*shift);c.rotate(1.1);peelCurl(0,0,1.15);c.restore();
      c.save();c.translate(95,67-15*shift);c.rotate(.1);peelCurl(0,0,.95);c.restore();
      c.restore();
    }
    // The downward arrow rather than an absolute claim about buoyant force.
    const reveal=ease((u-1.12)/.65);
    c.save();c.globalAlpha=reveal;arrow(90,162,90,201,gold,2.8);
    label('DENSER THAN WATER',90,220,ice,8);c.restore();
  }

  window.drawArt008=(ctx,{scene,local,width,height,loop=0})=>{
    c=ctx;c.save();c.setTransform(width/W,0,0,height/H,0,0);c.imageSmoothingEnabled=false;
    switch(scene){
      case 0:experiment(local,0,loop);break;
      case 1:experiment(local,1,loop);break;
      case 2:crossSection(local);break;
      case 3:density(local);break;
      case 4:buoyancy(local);break;
      default:experiment(local,2,loop);
    }
    c.restore();
  };
})();
window.drawArt008.seamless=true;
