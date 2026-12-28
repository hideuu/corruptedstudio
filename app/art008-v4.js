(function () {
  const Math=globalThis.Math;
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

  // Fourth pass, with a moving face: every shot is staged in this one kitchen with the cat on
  // screen. Hands are rows of [time, wrist x, wrist y, paw angle].
  const rig=window.catRig,ORANGE=118,HOLD=17,HOLD_PEELED=15,G=430,WET=1.93;
  const OPEN=[109.5,126,65],GRAB=[110.8,156.5,65],RIM=[103,131,80],REST=[80,162,92],LREST=[45,162,88],CHEST=[84,152,170];
  const still=rows=>rows.map(r=>[r[0],-.6]);
  const hand=(rows,paws,poles=still(rows))=>rig.handTrack(rows,paws,poles);
  const wave=(t,f,a)=>a*Math.sin(t*f);

  const orange=s=>s.orange;
  // Acting for each shot: hands, weight, head and face.
  const acts={
    drop:{
      right:hand([[0,...OPEN],[.14,109.5,127,65],[.36,110,119,58],[.78,...RIM],[1.28,...RIM],[1.48,103,125,68],[1.8,...GRAB],[1.93,...GRAB]],
        [[0,'grip'],[.14,'open'],[.68,'rest'],[1.4,'open'],[1.78,'grip']],[[0,-.2],[.78,-.35],[1.28,-.35],[1.8,-.1]]),
      left:hand([[0,...LREST],[2,...LREST]],[[0,'rest']]),
      lean:rig.track([[0,3],[.14,3],[.8,1],[1.28,1],[1.48,-1.2],[1.8,5],[1.93,5]]),
      squash:rig.track([[0,0],[.14,0],[.3,-.018],[.55,.02],[.8,0],[1.3,0],[1.48,-.02],[1.8,.03],[1.93,.03]]),
      head:rig.track([[0,1],[.2,3],[.6,4],[1.28,1],[1.48,-1],[1.85,4]]),
      face:rig.faceTrack([[0,'sly'],[.16,'curious',.16],[.48,'wonder',.16],[1.0,'pleased',.2],[1.46,'focused',.16]],{blinks:[1.38]}),gaze:rig.gazeTrack([[0,orange],[1.02,'you'],[1.42,orange]])
    },
    peel:{
      right:hand([[0,...CHEST],[.3,85,151,166],[.68,85.5,152,172],[.8,85.5,152,172]],[[0,'grip']],[[0,-.75],[.8,-.75]]),
      left:hand([[0,45,145,12],[.1,46,146,14],[.3,37,146,34],[.6,28,157,62],[.8,27,159,64]],[[0,'fist']],[[0,-.7],[.8,-.6]]),
      lean:rig.track([[0,0],[.1,.6],[.6,-1.6],[.8,-1.6]]),squash:rig.track([[0,.01],[.1,.025],[.6,-.01],[.8,0]]),
      head:rig.track([[0,4],[.6,1.5],[.8,1.5]]),face:rig.faceTrack([[0,'focused'],[.02,'effort',.12]]),gaze:rig.gazeTrack([[0,orange]])
    },
    sink:{ // starts at 2.70s
      right:hand([[0,...OPEN],[.4,109.5,121,64],[.74,109.5,129,65],[.8,109.5,129,65],[1.0,110,121,58],[1.42,...RIM],[3.2,...RIM]],
        [[0,'grip'],[.8,'open'],[1.32,'rest']],[[0,-.2],[1.42,-.35],[3.2,-.35]]),
      left:hand([[0,...LREST],[2.14,...LREST],[2.44,27,147,205],[2.86,27,148,203],[3.14,...LREST],[3.2,...LREST]],[[0,'rest'],[2.26,'open'],[3.02,'rest']]),
      lean:rig.track([[0,2.5],[.4,1.5],[.76,3.2],[1.4,1.5],[1.8,2.4],[2.14,1.6],[2.44,-1.4],[2.86,-1.4],[3.18,0]]),
      squash:rig.track([[0,0],[.4,-.015],[.78,.015],[1.0,-.018],[1.3,0],[1.9,.02],[2.14,.02],[2.4,-.022],[2.65,0],[3.2,0]]),
      head:rig.track([[0,0],[.4,-1],[.9,3],[1.8,6],[2.0,6],[2.46,-4],[2.86,-4],[3.18,0]]),
      face:rig.faceTrack([[0,'sly'],[.82,'curious',.12],[1.12,'startled',.13],[1.72,'worried',.22],[2.18,'doubtful',.2]],{blinks:[.42,2.1]}),gaze:rig.gazeTrack([[0,orange],[.3,'you'],[.62,orange],[2.2,'you']])
    },
    peek:{ // the cutaway orange on the counter
      right:hand([[0,...REST],[.22,...REST],[.6,99,139,14],[.78,97,140,18],[1.1,100,139,10],[1.35,98,140,16],[2.3,98.5,140,14]],[[0,'rest'],[.34,'open']],[[0,-.6],[.6,-.4],[2.3,-.4]]),
      left:hand([[0,...LREST],[3,...LREST]],[[0,'rest']]),
      lean:rig.track([[0,0],[.22,-.8],[.6,2.2],[2.2,1.6]]),squash:rig.track([[0,0],[.22,.02],[.5,-.015],[.8,0],[2,0]]),
      head:rig.track([[0,-1],[.6,3],[1.2,1],[2.2,2.5]]),face:rig.faceTrack([[0,'doubtful'],[.2,'curious',.2],[.85,'wonder',.2],[1.75,'pleased',.2]],{blinks:[.16,1.7]}),gaze:rig.gazeTrack([[0,[134,180]],[.8,[140,109]],[1.8,'you']])
    },
    weigh:{
      right:hand([[0,...REST],[3,...REST]],[[0,'rest']]),left:hand([[0,...LREST],[3,...LREST]],[[0,'rest']]),
      lean:rig.track([[0,0],[.35,2],[.9,1],[2.6,1.4]]),squash:rig.track([[0,0],[.35,.015],[.6,-.012],[.95,0],[2.6,0]]),
      head:rig.track([[0,2],[.4,-3],[1.1,-3],[1.7,4],[2.6,4]]),face:rig.faceTrack([[0,'focused'],[.34,'curious',.14],[.95,'doubtful',.2],[1.7,'sly',.22]],{blinks:[.9,1.66]}),gaze:rig.gazeTrack([[0,[134,128]],[.36,[107,150]],[.95,[161,160]],[1.72,'you']])
    },
    shed:{ // one tap and the rind lets go
      right:hand([[0,...RIM],[.2,102,125,72],[.46,111,145,66],[.52,111,145,66],[.8,107,121,58],[1.25,...RIM],[4,...RIM]],
        [[0,'rest'],[.12,'open'],[1.14,'rest']],[[0,-.35],[.5,-.1],[1.25,-.35],[4,-.35]]),
      left:hand([[0,...LREST],[4,...LREST]],[[0,'rest']]),
      lean:rig.track([[0,1],[.2,-.5],[.48,4],[.85,0],[1.3,1.5],[2.4,2.6],[3.6,2]]),
      squash:rig.track([[0,0],[.2,-.015],[.48,.025],[.8,-.02],[1.1,0],[2.4,.018],[3.6,.012]]),
      head:rig.track([[0,1],[.48,3],[.85,-2],[1.3,1],[2.4,6],[3.6,5]]),
      face:rig.faceTrack([[0,'sly'],[.2,'focused',.12],[.54,'startled',.12],[1.3,'worried',.25],[2.55,'deadpan',.2]],{blinks:[1.24,2.48,3.2]}),gaze:rig.gazeTrack([[0,'you'],[.14,orange],[2.55,'you']])
    },
    jacket:{ // punchline
      right:hand([[0,...RIM],[4,...RIM]],[[0,'rest']],[[0,-.35],[4,-.35]]),
      left:hand([[0,...LREST],[.12,...LREST],[.5,27,147,205],[1.5,27,148,203],[1.95,...LREST],[4,...LREST]],[[0,'rest'],[.26,'open'],[1.8,'rest']]),
      lean:rig.track([[0,1],[.5,-1.2],[1.5,-1],[2.0,1.5],[2.4,.4],[4,.4]]),
      squash:rig.track([[0,0],[.12,.015],[.45,-.02],[.75,0],[2.0,0],[2.2,.025],[2.45,-.02],[2.7,0],[4,0]]),
      head:rig.track([[0,1],[.5,-4],[1.5,-3],[2.1,3],[2.45,-1],[3.6,-2]]),
      face:rig.faceTrack([[0,'deadpan'],[.14,'doubtful',.2],[1.0,'sly',.25],[1.86,'curious',.16],[2.24,'delight',.15],[2.98,'sly',.16]],{blinks:[.1,.94],wink:[3.08,3.44]}),gaze:rig.gazeTrack([[0,'you'],[1.8,orange],[2.9,'you']])
    }
  };
  // The head trails the body slightly, and nothing alive is ever fully still.
  function actor(name,t,calm=1){
    const a=acts[name],right=a.right(t),left=a.left(t),lean=a.lean(t);
    const drag=(a.lean(Math.max(0,t-.09))-lean)*.8;
    const pose=rig.solve({feetX:63,feetY:217,scale:.86,lean,squash:a.squash(t),breathe:calm*wave(t,3.2,.5),right,left});
    return {name,t,pose,right,left,face:a.face(t),tilt:a.head(t)+drag+calm*wave(t,2.1,.45)};
  }
  const bob=t=>172+7*Math.exp(-3.1*t)*Math.sin(t*9.5)+.7*Math.sin(t*2.6)*clamp(t);
  const sinkPath=rig.track([[0,166],[.12,175],[.34,187],[.74,212],[.88,217.5],[1.0,216.2],[1.14,217.5]]);

  // What the held or floating orange is doing, separate from drawing it.
  function stage(shot,t){
    const s=actor(shot,t,shot==='drop'?ease(t/.4):1);
    s.held=false;s.hold=HOLD;s.peeled=false;s.tilt0=0;s.splash=-1;s.ripple=t+.5;
    if(shot==='drop'){
      const y0=rig.ahead(acts.drop.right(.14),HOLD)[1],hit=.14+Math.sqrt(2*(172-y0)/G);
      s.held=t<.14||t>=1.8;
      s.orange=s.held?rig.ahead(s.right,HOLD):[ORANGE,t<hit?y0+G*(t-.14)**2/2:mix(bob(t-hit),rig.ahead(acts.drop.right(1.8),HOLD)[1],ease((t-1.5)/.3))];
      s.splash=t-hit+.04;s.ripple=Math.max(0,t-hit);
    }else if(shot==='peel'){
      s.held=true;s.orange=rig.ahead(s.right,HOLD+3);s.hold=HOLD+3;s.peel=ease((t-.1)/.55);
    }else if(shot==='sink'){
      const y0=rig.ahead(acts.sink.right(.8),HOLD_PEELED)[1],hit=.8+Math.sqrt(2*(166-y0)/G);
      s.held=t<.8;s.hold=HOLD_PEELED;s.peeled=true;s.splash=t-hit+.04;s.ripple=Math.max(0,t-hit);
      s.orange=s.held?rig.ahead(s.right,HOLD_PEELED):[ORANGE,t<hit?y0+G*(t-.8)**2/2:sinkPath(t-hit)];s.tilt0=.5*ease((t-hit)/.9);
    }else if(shot==='shed'){
      const q=t-.5;s.peeled=q>0;s.pop=q;s.ripple=q>0?q:t+.5;s.splash=q;
      s.orange=[ORANGE,q<0?172+wave(t,2.6,.7):q<.45?172+wave(q,7,1.6):rig.track([[.45,172],[.8,177],[1.7,205],[2.1,217.5],[2.24,216.4],[2.4,217.5]])(q)];
      s.tilt0=.45*ease((q-.4)/1.6);
    }else if(shot==='jacket'){
      const q=t-2.22;s.vest=q<0?0:1+.35*Math.exp(-6*q)*Math.cos(q*17);
      s.orange=[ORANGE,172+wave(t,2.6,.8)-(q>0?6*(1-Math.exp(-5*q)*Math.cos(q*11)):0)];s.tilt0=wave(t,1.9,.05);
    }else s.orange=[0,0];
    s.look=acts[shot].gaze(t,s.pose,s);
    return s;
  }

  function cat(s,{fruitInHand,front}={}){
    const {pose}=s;
    rig.drawArm(c,pose,'left');rig.drawArm(c,pose,'right');
    rig.drawHead(c,pose,{face:s.face,look:s.look,tilt:s.tilt});
    if(fruitInHand)fruitInHand();
    if(front)front();
    rig.drawPaw(c,pose,'left');rig.drawPaw(c,pose,'right');
  }
  const setting=s=>{room(1);rig.drawTorso(c,s.pose);counter();};
  function peelPile(){oval(47,214,17,3.6,'rgba(39,28,47,.3)');peelCurl(47,212,.85);}
  function wetFruit(s){
    const [x,y]=s.orange,r=s.peeled?11.5:14.3;
    if(y+r>waterAt(x))submerged(x,y,r,s.peeled,s.tilt0);else fruit(x,y,r,s.peeled,s.tilt0);
  }
  function vest(x,y,k){
    // A small red life jacket with a reflective band, buckled round the middle.
    c.save();c.translate(snap(x),snap(y));c.scale(k,k);
    c.save();c.beginPath();c.arc(0,0,15.6,0,Math.PI*2);c.clip();
    poly([[-17,-9],[-8,-14],[-2.2,2],[-2.2,17],[-17,17]],'#7d2233');poly([[17,-9],[8,-14],[2.2,2],[2.2,17],[17,17]],'#7d2233');
    poly([[-17,-7],[-8.6,-12],[-3.2,2],[-3.2,17],[-17,17]],'#d8434a');poly([[17,-7],[8.6,-12],[3.2,2],[3.2,17],[17,17]],'#c23743');
    rect(-17,2,13.8,3,'#fff1cf');rect(3.2,2,13.8,3,'#e9d6bb');
    rect(-17,8,34,2.2,'#2a2036');rect(-2.4,7.2,4.8,3.8,'#ffcc70');
    c.restore();
    c.restore();
  }
  function bubbles(x,y,t,n,rise,spread){
    for(let i=0;i<n;i++){const q=(t*.55+i*.37)%1,px=x+Math.sin(i*2.4+q*5)*spread*(.4+q*.6),py=y-q*rise;
      if(py<waterAt(x)+3)continue;oval(px,py,.8+(i%3)*.35,.8+(i%3)*.35,'rgba(214,247,255,'+(.8*(1-q*.6))+')');}
  }
  const label3=(text,x,y,color='#fff5de')=>{ // same lettering as the captions
    c.save();c.font='7px "CorruptedBit Bold"';c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';
    c.strokeStyle='#20182e';c.lineWidth=2.4;c.strokeText(text,x,y);c.fillStyle=color;c.fillText(text,x,y);c.restore();
  };

  function tankShot(s,{pile,extra}={}){
    setting(s);if(pile)peelPile();
    glassBack();
    if(!s.held)wetFruit(s);
    if(extra)extra();
    const act=()=>cat(s,{fruitInHand:s.held?()=>wetFruit(s):null});
    act();
    glassFront(s.orange[0],s.orange[1],14,s.vest?0:s.orange[1]>150||s.splash>0?s.ripple:0);
    // Arms reach over the near-left rim, so only the part inside the opening
    // is seen through the front pane.
    c.save();c.beginPath();c.moveTo(0,0);c.lineTo(W,0);c.lineTo(W,157);c.lineTo(103,157);c.lineTo(96,157);c.lineTo(88,150);c.lineTo(88,H);c.lineTo(0,H);c.closePath();c.clip();act();c.restore();
    if(s.splash>0)droplets(ORANGE,waterAt(ORANGE),s.splash/.55,1);
  }

  function peelShot(s){
    // Close-up: the same picture enlarged exactly twice, so pixels stay even.
    setting(s);glassBack();glassFront(0,0,0,0);
    const [x,y]=s.orange,p=s.peel,edge=(-165+215*p)*Math.PI/180,R=14.3;
    cat(s,{fruitInHand:()=>{
      if(p<=0){fruit(x,y,R,false,0);return;}
      fruit(x,y,R-1.6*p,true,0);
      c.save();c.beginPath();c.moveTo(x,y);
      for(let i=0;i<=16;i++){const q=mix(edge,(-165+300-25*p)*Math.PI/180,i/16);c.lineTo(x+Math.cos(q)*22,y+Math.sin(q)*22);}
      c.closePath();c.clip();fruit(x,y,R,false,0);c.restore();
    },front:()=>{
      if(p<=.02)return;
      const from=rig.ahead(s.left,8),to=[x+Math.cos(edge)*R*.82,y+Math.sin(edge)*R*.82];
      const bend=[mix(from[0],to[0],.5)+2,mix(from[1],to[1],.5)-9*Math.sin(p*Math.PI)+7*p],top=[],low=[],inner=[];
      for(let i=0;i<=14;i++){const q=i/14,k=1-q,px=k*k*from[0]+2*k*q*bend[0]+q*q*to[0],py=k*k*from[1]+2*k*q*bend[1]+q*q*to[1];
        const dx=2*k*(bend[0]-from[0])+2*q*(to[0]-bend[0]),dy=2*k*(bend[1]-from[1])+2*q*(to[1]-bend[1]),d=Math.hypot(dx,dy)||1,w=2.2+2.3*Math.sin(Math.min(1,q*1.4)*Math.PI*.6);
        top.push([px-dy/d*w,py+dx/d*w]);low.push([px+dy/d*w,py-dx/d*w]);inner.push([px-dy/d*w*.15,py+dx/d*w*.15]);}
      const ribbon=[...top,...low.reverse()];
      poly(ribbon,'#e98032');poly([...top,...inner.reverse()],'#ffdca6');chain([...ribbon,ribbon[0]],'#6f3329',.8);
    }});
  }

  function peekShot(s){
    const t=s.t;setting(s);
    const x=134,y=184+(1-ease(t/.3))*-10,r=33,grow=ease((t-.75)/.45);
    oval(x+6,220,36,6,'rgba(39,28,47,.35)');
    // Cutaway orange with a thick, spongy white pith.
    oval(x+4,y+2,r+1,r+1,'#733c36');oval(x+3,y+1,r,r,'#bb5126');oval(x,y,r,r,'#f69232');oval(x,y,r-3,r-3,'#ffe9bd');oval(x,y,r-10,r-10,'#e99746');
    for(let i=0;i<9;i++){const a=(i+.08)*Math.PI*2/9,b=(i+.92)*Math.PI*2/9,m=(a+b)/2;
      poly([[x+Math.cos(m)*3,y+Math.sin(m)*3],[x+Math.cos(a)*20,y+Math.sin(a)*20],[x+Math.cos(m)*22,y+Math.sin(m)*22],[x+Math.cos(b)*20,y+Math.sin(b)*20]],i%2?'#ffc478':'#fbb75d');}
    // Air pockets swell and drift inside the pith.
    for(let i=0;i<20;i++){const a=i*Math.PI/10+wave(t+i,1.7,.05),q=ease((t-.5-i*.03)/.3),rr=(1.5+(i%3)*.45)*q*(1+wave(t+i*1.3,4,.12));if(q<=0)continue;
      const px=x+Math.cos(a)*(r-6.5),py=y+Math.sin(a)*(r-6.5);oval(px,py,rr+.7,rr+.7,'#c39a78');oval(px,py,rr,rr,'#bfe8ec');rect(px-rr*.5,py-rr*.5,.6,.6,'#fff');}
    if(grow>.03){
      const mx=140,my=109+wave(t,2.2,.8),mr=26*grow;
      line(x+4,y-r+6,mx,my+mr-2,'#20182e',2.6);line(x+4,y-r+6,mx,my+mr-2,'#fff5de',1.1);
      oval(mx+1.5,my+2.5,mr+1.5,mr+1.5,'rgba(32,24,46,.45)');oval(mx,my,mr+1.5,mr+1.5,'#20182e');oval(mx,my,mr,mr,'#fff5de');oval(mx,my,mr-1.8,mr-1.8,'#ffe5b2');
      for(let i=0;i<8;i++){const a=i*2.4+wave(t+i,1.3,.12),d=(mr-8)*Math.sqrt((i+.4)/8),px=mx+Math.cos(a)*d,py=my+Math.sin(a)*d+wave(t+i*2,2.6,.7),k=(3.4+(i%3)*.8)*grow;
        oval(px,py,k+.8,k+.8,'#c39a78');oval(px,py,k,k,'#afd7db');oval(px-k*.3,py-k*.3,k*.35,k*.35,'#eeffff');}
    }
    cat(s);
  }

  function weighShot(s){
    const t=s.t;setting(s);
    // Two equal balls on a balance: the whole orange is lighter than water.
    const q=Math.max(0,t-.3),tip=.27*(1-Math.exp(-3.2*q)*Math.cos(q*7.5))+wave(t,2.3,.008),x=134,y=128,arm=27;
    oval(x+5,231,23,4.5,'rgba(39,28,47,.35)');
    poly([[x-17,229],[x-12,222],[x+12,222],[x+17,229]],'#20182e');poly([[x-15,228],[x-11,223],[x+11,223],[x+15,228]],'#a57371');
    rect(x-2.5,y,5,95,'#20182e');rect(x-1.5,y,3,95,'#c99a82');rect(x-1.5,y,1,95,'#edc8ac');
    const L=[x-Math.cos(tip)*arm,y-Math.sin(tip)*arm],Rr=[x+Math.cos(tip)*arm,y+Math.sin(tip)*arm];
    line(...L,...Rr,'#20182e',5);line(...L,...Rr,'#d9ab90',2.8);oval(x,y,4,4,'#20182e');oval(x,y,2.8,2.8,'#ffcc70');
    const swing=Math.exp(-1.8*q)*wave(q,8,2.2);
    for(const [[px,py],orange] of [[L,true],[Rr,false]]){
      const bx=px+swing,by=py+46;
      line(px,py,bx-14,by,'#20182e',1);line(px,py,bx+14,by,'#20182e',1);
      if(orange)fruit(bx,by-12,12.5,false,swing*.04);
      else{oval(bx,by-12,13.5,13.5,'#28586f');oval(bx,by-12,12.5,12.5,'#3c8fad');oval(bx-1.5,by-14,10,9.5,'#5fb4c8');oval(bx-4,by-17,4.5,3.6,'#a9e2e6');}
      poly([[bx-16,by-1],[bx+16,by-1],[bx+11,by+4],[bx-11,by+4]],'#20182e');poly([[bx-14.5,by-.2],[bx+14.5,by-.2],[bx+10.5,by+3],[bx-10.5,by+3]],'#d9ab90');
      if(t>.15)label3(orange?'ORANGE':'WATER',bx,by+10,orange?'#ffcc70':'#d6f7ff');
    }
    cat(s);
  }

  function shedShot(s){
    const q=s.pop;
    tankShot(s,{extra:()=>{
      if(q<=0)return;
      // The rind stays afloat on its own trapped air while the fruit goes down.
      for(const [i,dx,a] of [[0,-9,-.25],[1,8,.3],[2,25,.1]]){
        const o=ease(q/.7),px=ORANGE+dx*mix(.75,1,o)-(i===2?9*(1-o):0),py=mix(167+(i===1?-4:3),169+i*1.6,o)-9*Math.sin(clamp(q/.5)*Math.PI)*(i===1?1.2:.8)+wave(q+i,2.8,.8)*o;
        c.save();c.translate(snap(px),snap(py));c.rotate(a*(1+wave(q+i,2.2,.35))+(1-o)*(i-1)*.75);peelCurl(0,0,.62);c.restore();
      }
      if(q>.6)bubbles(s.orange[0],s.orange[1]-9,q,7,40,7);
    }});
  }
  function jacketShot(s){
    const wear=()=>{if(!s.vest)return;const [x,y]=s.orange;c.save();c.translate(x,y);c.rotate(s.tilt0);c.translate(-x,-y);vest(x,y,s.vest);c.restore();
      const cy=waterAt(x);c.save();c.beginPath();c.rect(x-24,cy,48,H-cy);c.clip();oval(x,y,15.6*s.vest,15.6*s.vest,'rgba(68,150,173,.12)');c.restore();};
    tankShot(s,{extra:wear});
  }

  // Shots in story order. The preview and motion check read this list too.
  const SINK_AT=2.70;
  window.episodeShots=[
    {name:'drop',from:0,to:1.93},{name:'peel',from:1.93,to:SINK_AT},{name:'sink',from:SINK_AT,to:5.88},{name:'peek',from:5.88,to:8.08},
    {name:'weigh',from:8.08,to:10.72},{name:'shed',from:10.72,to:14.36},{name:'jacket',from:14.36,to:17.97}
  ].map(shot=>({...shot,at:t=>stage(shot.name,t)}));
  let wide;
  function drawArt(ctx,{t,width,height}){
    const shot=window.episodeShots.findLast(s=>s.from<=t+1e-6),s=stage(shot.name,Math.max(0,t-shot.from));
    const paint=(target,run)=>{c=target;c.save();c.setTransform(width/W,0,0,height/H,0,0);c.imageSmoothingEnabled=false;run();c.restore();};
    if(shot.name==='peel'){
      wide=document.createElement('canvas');wide.width=width;wide.height=height;
      paint(wide.getContext('2d'),()=>peelShot(s));
      ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.imageSmoothingEnabled=false;ctx.drawImage(wide,34,140,width/2,height/2,0,0,width,height);ctx.restore();return;
    }
    paint(ctx,()=>{
      if(shot.name==='drop')tankShot(s);else if(shot.name==='sink')tankShot(s,{pile:true});
      else ({peek:peekShot,weigh:weighShot,shed:shedShot,jacket:jacketShot})[shot.name](s);
    });
  }
  drawArt.wipes=[2,3,4,5];drawArt.loopWipe=true;
  window.drawArt008=drawArt;
})();
