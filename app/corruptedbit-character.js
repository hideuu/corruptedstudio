(function(){
  const master=window.corruptedBitAtlas, manifest=window.corruptedBitManifest;
  if(!master||!manifest)return;
  const poses=new Map(manifest.poses.map(p=>[p.name,p]));
  const hold=poses.get('hold');
  const density=manifest.atlasPixelsPerUnit||1;
  const makeCanvas=(w,h)=>{const c=document.createElement('canvas');c.width=w*density;c.height=h*density;return c;};
  function surface(canvas){const ctx=canvas.getContext('2d');ctx.scale(density,density);ctx.imageSmoothingEnabled=false;return ctx;}
  function sample(ctx,image,sx,sy,sw,sh,dx,dy,dw,dh){ctx.drawImage(image,sx*density,sy*density,sw*density,sh*density,dx,dy,dw,dh);}
  const body=makeCanvas(80,108), bodyCtx=surface(body);
  bodyCtx.imageSmoothingEnabled=false;
  sample(bodyCtx,master,...hold.bounds,0,0,80,108);
  // Clean the old forearm from the authored upright torso, retaining the sleeve and head.
  bodyCtx.clearRect(60,48,20,21);
  bodyCtx.clearRect(55,53,25,16);
  bodyCtx.clearRect(51,58,29,11);
  function keepLargestShape(ctx,w,h){
    // Pixel I/O in the native canvas follows its current transform. Inspect the
    // actual backing pixels before restoring the rig's logical coordinate scale.
    ctx.save();ctx.setTransform(1,0,0,1,0,0);
    const image=ctx.getImageData(0,0,w,h),pixels=image.data,seen=new Set();let largest=[];
    for(let i=0;i<w*h;i++){
      if(seen.has(i)||pixels[i*4+3]<150)continue;
      const cluster=[i];seen.add(i);
      for(let k=0;k<cluster.length;k++){
        const v=cluster[k],x=v%w,y=Math.floor(v/w);
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const nx=x+dx,ny=y+dy,n=ny*w+nx;
          if(nx<0||nx>=w||ny<0||ny>=h||seen.has(n)||pixels[n*4+3]<150)continue;
          seen.add(n);cluster.push(n);
        }
      }
      if(cluster.length>largest.length)largest=cluster;
    }
    const keep=new Set(largest);
    for(let i=0;i<w*h;i++)pixels[i*4+3]=keep.has(i)?255:0;
    ctx.putImageData(image,0,0);ctx.restore();
  }
  keepLargestShape(bodyCtx,body.width,body.height);
  const hand=makeCanvas(13,13), handCtx=surface(hand);
  handCtx.imageSmoothingEnabled=false;
  sample(handCtx,master,hold.bounds[0]+57,hold.bounds[1]+48,13,13,0,0,13,13);keepLargestShape(handCtx,hand.width,hand.height);
  const shoulder=[48,59], upper=13, lower=15;
  function record(name){const p=poses.get(name);if(!p)throw new Error('Unknown CorruptedBit pose: '+name);return p;}
  function target(name,{feetX,feetY,scale=1}){const p=record(name),size=2*scale;return {p,size,x:Math.round(feetX-p.foot[0]*size),y:Math.round(feetY-p.foot[1]*size)};}
  function draw(ctx,name,placement){const {p,size,x,y}=target(name,placement);ctx.save();ctx.imageSmoothingEnabled=false;sample(ctx,master,...p.bounds,x,y,p.bounds[2]*size,p.bounds[3]*size);ctx.restore();}
  function grip(name,placement){const {p,size,x,y}=target(name,placement);if(!p.grip)throw new Error('Pose does not have a grip: '+name);return [x+p.grip[0]*size,y+p.grip[1]*size];}
  function drawGrip(ctx,name,placement){const {p,size,x,y}=target(name,placement);if(!p.grip)return;const [gx,gy]=p.grip,r=3;ctx.save();ctx.imageSmoothingEnabled=false;sample(ctx,master,p.bounds[0]+gx-r,p.bounds[1]+gy-r,r*2,r*2,x+(gx-r)*size,y+(gy-r)*size,r*2*size,r*2*size);ctx.restore();}
  function rigPlacement(placement,wrist,{raisedElbow=false,rest=0}={}){
    const {size,x,y}=target('hold',placement);
    const dx=wrist[0]-shoulder[0], dy=wrist[1]-shoulder[1], d=Math.min(upper+lower-.1,Math.max(4,Math.hypot(dx,dy)));
    const a=Math.atan2(dy,dx), bend=Math.acos((upper*upper+d*d-lower*lower)/(2*upper*d));
    const elbowAngle=a+bend*(1-2*Number(raisedElbow));
    const elbow=[shoulder[0]+upper*Math.cos(elbowAngle),shoulder[1]+upper*Math.sin(elbowAngle)];
    // As the arm folds back alongside the body it foreshortens in depth.
    elbow[0]=elbow[0]*(1-rest)+(shoulder[0]+1.7)*rest;
    elbow[1]=elbow[1]*(1-rest)+(shoulder[1]+8.4)*rest;
    const grip=[shoulder[0]+d*Math.cos(a),shoulder[1]+d*Math.sin(a)];
    return {size,x,y,elbow,grip,rest,worldGrip:[x+grip[0]*size,y+grip[1]*size]};
  }
  function segment(ctx,a,b,outline,width,color){
    ctx.lineCap='round';ctx.lineJoin='round';
    for(const [w,c,offset] of [[outline,'#211a2b',0],[width,'#c5b9cd',0],[width-1.8,color,-.7]]){
      ctx.lineWidth=w;ctx.strokeStyle=c;ctx.beginPath();ctx.moveTo(a[0],a[1]+offset);ctx.lineTo(b[0],b[1]+offset);ctx.stroke();
    }
  }
  function limb(ctx,rig){
    segment(ctx,shoulder,rig.elbow,8.8,6.1,'#ded2cf');
    segment(ctx,rig.elbow,rig.grip,8,5.9,'#eee0ca');
    // Shirt sleeve and seam are anchored over the shoulder, behind the body edge.
    ctx.strokeStyle='#241d2d';ctx.lineWidth=9;ctx.lineCap='round';ctx.beginPath();
    ctx.moveTo(shoulder[0]-2,shoulder[1]-1);ctx.lineTo(shoulder[0]+(rig.elbow[0]-shoulder[0])*.58,shoulder[1]+(rig.elbow[1]-shoulder[1])*.58);ctx.stroke();
    ctx.strokeStyle='#36313e';ctx.lineWidth=6.7;ctx.stroke();
  }
  // A connected, shaded forearm and paw. Local paw coordinates have +X
  // pointing toward the object, so the fingers can uncurl without a wrist cut.
  function connectedArm(ctx,rig,paw,frontOnly=false){
    const {angle=.8,closure=0}=paw;
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const pt=(x,y)=>[rig.grip[0]+x*cos-y*sin,rig.grip[1]+x*sin+y*cos];
    const trace=(points)=>{ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1))ctx.lineTo(...p);};
    const digits=[[-2.8,5.7,closure*1.7],[-.5,7.5,closure*1.2],[1.8,6.7,closure*.5]].map(([y,len,bend])=>
      [pt(.9,y),pt(len*.65,y),pt(len-bend,y+bend)]);
    const thumb=[pt(0,2.6),pt(2.5,4.2),pt(5.2-closure*.7,3.8-closure*2.3)];
    const palm=[rig.grip,pt(2.2,0)];
    const paths=frontOnly?[...digits,thumb]:[palm,...digits,thumb];
    ctx.lineCap='round';ctx.lineJoin='round';
    function stroke(points,width,color){trace(points);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();}
    function creases(){
      stroke([pt(3.8,-1.7),pt(6.1-closure*1.35,-1.7+closure*1.7)],.8,'#a48d9d');
      stroke([pt(4.1,.6),pt(6.5-closure*1.2,.8+closure*1.2)],.8,'#a48d9d');
    }
    // In the front pass, only the fingertips that actually wrap the orange
    // appear over it. The wrist and palm remain in the shared silhouette.
    if(frontOnly){
      if(closure<.05)return;
      for(const d of paths)stroke(d,3.8,'#211a2b');
      for(const d of paths)stroke(d,2.4,'#e8d9ca');
      creases();
      return;
    }
    const upperArm=[shoulder,rig.elbow];
    const forearm=[rig.elbow,rig.grip,pt(1,0)];
    stroke(upperArm,8.8,'#211a2b');
    stroke(forearm,7.8,'#211a2b');
    // Join the palm and all fingers underneath one continuous silhouette.
    // Draw every outline before the inside color, preventing finger joints or
    // the wrist itself from acquiring dark, detached-looking seams.
    stroke(palm,8.3,'#211a2b');
    for(const d of [...digits,thumb])stroke(d,3.8,'#211a2b');
    stroke(upperArm,6.5,'#b9adbc');
    stroke(forearm,5.8,'#b9adbc');
    stroke(upperArm.map(([x,y])=>[x-.25,y-.6]),4.6,'#e8dacb');
    stroke(forearm.map(([x,y])=>[x-.25,y-.6]),4.1,'#e8dacb');
    stroke(palm,6.4,'#c4b7c5');
    for(const d of [...digits,thumb])stroke(d,2.4,'#e8d9ca');
    stroke([pt(-1, -.6),pt(2.2,-.6)],4.6,'#e8dacb');
    // Short curved toe separations give the open paw the same articulated
    // feline hand language as the character atlas.
    creases();
    // The dark shirt sleeve overlaps the upper arm with the original palette.
    const cuffLength=.55-.06*(rig.rest||0);
    const cuff=[shoulder[0]+(rig.elbow[0]-shoulder[0])*cuffLength,shoulder[1]+(rig.elbow[1]-shoulder[1])*cuffLength];
    stroke([[shoulder[0]-2,shoulder[1]-1],cuff],9,'#211a2b');
    stroke([[shoulder[0]-2,shoulder[1]-1],cuff],6.8,'#36313e');
  }
  function renderRig(ctx,rig,{nod=0,blink=false,smile=false,paw}={}){
    const plate=makeCanvas(80,108),p=surface(plate);
    p.imageSmoothingEnabled=false;
    if(!paw)limb(p,rig);
    sample(p,body,0,54,80,54,0,54,80,54);
    if(paw)connectedArm(p,rig,paw);
    const head=makeCanvas(80,56),h=surface(head);
    h.imageSmoothingEnabled=false;sample(h,body,0,0,80,56,0,0,80,56);
    if(blink||smile){
      const closed=record('smile');
      // Keep the original artist-authored smiling/blinking face without replacing the torso or arm.
      h.clearRect(0,0,80,56);
      sample(h,master,closed.bounds[0],closed.bounds[1],80,54,0,0,80,54);
    }
    p.save();p.translate(39,54);p.rotate(nod);p.drawImage(head,-39,-54,80,56);p.restore();
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(plate,rig.x,rig.y,80*rig.size,108*rig.size);ctx.restore();
  }
  function renderArm(ctx,rig){
    ctx.save();ctx.translate(rig.x,rig.y);ctx.scale(rig.size,rig.size);limb(ctx,rig);ctx.restore();
  }
  function renderConnectedArm(ctx,rig,paw,frontOnly=false){
    ctx.save();ctx.translate(rig.x,rig.y);ctx.scale(rig.size,rig.size);
    connectedArm(ctx,rig,paw,frontOnly);ctx.restore();
  }
  function renderHand(ctx,rig,{angle:handAngle,relax=0}={}){
    const angle=handAngle??(Math.atan2(rig.grip[1]-rig.elbow[1],rig.grip[0]-rig.elbow[0])+.85);
    const plate=makeCanvas(20,20),p=surface(plate);
    p.imageSmoothingEnabled=false;p.translate(10,10);p.rotate(angle);
    p.drawImage(hand,-6,-7,13,13);
    if(relax>.01){
      // An open paw silhouette extending away from the wrist as the fruit slips free.
      p.lineCap='round';p.lineWidth=1.8;p.strokeStyle='#211a2b';
      for(let i=0;i<3;i++){
        const x=3-i*2.2,y=2+i*.25;
        p.beginPath();p.moveTo(x,y);p.lineTo(x+.8*relax,y+2.4*relax);p.stroke();
        p.strokeStyle='#e9ddce';p.lineWidth=1.1;p.stroke();
        p.strokeStyle='#211a2b';p.lineWidth=1.8;
      }
    }
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(plate,rig.worldGrip[0]-10*rig.size,rig.worldGrip[1]-10*rig.size,20*rig.size,20*rig.size);ctx.restore();
  }
  window.corruptedBitCharacter={draw,grip,drawGrip,rigPlacement,renderRig,renderArm,renderHand,renderConnectedArm,manifest,poses};
})();


