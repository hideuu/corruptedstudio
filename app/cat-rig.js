// Two-arm rig for the CorruptedBit cat, shared by every episode.
//
//   const track = catRig.track([[time,value],...])   smooth motion through keys
//   const pose  = catRig.solve({feetX,feetY,scale,lean,breathe,right:{...},left:{...}})
//   catRig.drawTorso / drawArm / drawHead / drawPaw (ctx,pose,...)
//
// A hand is {x,y,angle,paw,pole}. x,y is the wrist in scene units and angle is
// where the paw points, in degrees. pole swings the elbow around the
// shoulder-to-wrist line (-1..1), so an elbow can never jump sides.
(function(){
  const Math=globalThis.Math; // a local copy: global lookups are slow inside the renderer's sandbox
  const atlas=window.corruptedBitAtlas,manifest=window.corruptedBitManifest;
  const D=manifest.atlasPixelsPerUnit||1,PX=2; // PX: canvas pixels per scene unit
  const rad=Math.PI/180,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const poses=new Map(manifest.poses.map(p=>[p.name,p]));
  const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  const SHOULDER={right:[49.5,58.5],left:[31.2,58.5]},UPPER=10,LOWER=9.6,MAX_STRETCH=1.16,NECK=[42,55],HIP=[42,84];

  // Monotone cubic interpolation: passes through moving keys without pausing,
  // settles on repeated keys, and never overshoots them.
  function track(keys){
    const t=keys.map(k=>k[0]),v=keys.map(k=>k[1]),n=keys.length;
    const s=[],m=new Array(n).fill(0);
    for(let i=0;i<n-1;i++)s.push((v[i+1]-v[i])/(t[i+1]-t[i]));
    for(let i=1;i<n-1;i++){
      if(s[i-1]*s[i]<=0)continue;
      const a=t[i]-t[i-1],b=t[i+1]-t[i];
      m[i]=3*(a+b)/((2*b+a)/s[i-1]+(b+2*a)/s[i]);
    }
    return time=>{
      if(time<=t[0])return v[0];if(time>=t[n-1])return v[n-1];
      let i=0;while(time>t[i+1])i++;
      const h=t[i+1]-t[i],q=(time-t[i])/h,q2=q*q,q3=q2*q;
      return (2*q3-3*q2+1)*v[i]+(q3-2*q2+q)*h*m[i]+(3*q2-2*q3)*v[i+1]+(q3-q2)*h*m[i+1];
    };
  }
  // Hand shapes, in character units. Fingers and thumb are [side, length, angle].
  // Changing pose blends the numbers, so fingers open and close smoothly.
  const SHAPES={
    rest:{curl:0,palm:3.2,fingers:[[-1.9,2.0,-4],[0,2.6,0],[1.9,2.0,4]],r:1.5,thumb:[2.6,1.8,42]},
    grip:{curl:1,palm:3.2,fingers:[[-2.0,3.3,4],[0,3.9,3],[1.95,3.2,-2]],r:1.4,thumb:[2.5,2.9,48]},
    open:{curl:0,palm:3.0,fingers:[[-1.9,4.0,-24],[0,4.5,0],[1.9,4.0,22]],r:1.3,thumb:[2.3,3.3,68]},
    // Relaxed, palm up: offering, shrugging, or carrying something on the palm.
    offer:{curl:0,palm:3.0,fingers:[[-2.0,3.9,-23],[0,4.4,0],[2.0,3.9,22]],r:1.3,thumb:[2.4,3.1,64]},
    point:{curl:0,palm:3.1,fingers:[[-1.8,4.9,2],[0.2,1.3,0],[1.9,1.0,0]],r:1.35,thumb:[2.3,1.9,30]},
    fist:{curl:1,palm:3.35,fingers:[[-1.9,1.1,0],[0,1.4,0],[1.9,1.1,0]],r:1.5,thumb:[2.1,2.2,20]}
  };
  const blend=(a,b,q)=>Array.isArray(a)?a.map((v,i)=>blend(v,b[i],q)):a+(b-a)*q;
  function shapeAt(paws,time){
    let i=paws.findLastIndex(p=>p[0]<=time);if(i<0)i=0;
    const now=SHAPES[paws[i][1]],was=SHAPES[paws[Math.max(0,i-1)][1]];
    if(!now||!was)throw new Error('Unknown hand shape');
    let q=i?clamp((time-paws[i][0])/.2):1;q=q*q*(3-2*q);
    return Object.fromEntries(Object.keys(now).map(k=>[k,blend(was[k],now[k],q)]));
  }
  // Rows of [time,x,y,angle] become one hand path. steps picks a paw drawing.
  function handTrack(rows,paws,poles){
    const x=track(rows.map(r=>[r[0],r[1]])),y=track(rows.map(r=>[r[0],r[2]])),a=track(rows.map(r=>[r[0],r[3]]));
    const pole=track(poles),roll=track(rows.map(r=>[r[0],r[4]??0]));
    return time=>({x:x(time),y:y(time),angle:a(time),pole:pole(time),roll:roll(time),
      shape:shapeAt(paws,time)});
  }

  // Head and armless torso, cut once from the authored standing pose.
  function part(name,keep){
    const p=poses.get(name),c=canvas(80*D,108*D),x=c.getContext('2d');
    x.drawImage(atlas,p.bounds[0]*D,p.bounds[1]*D,80*D,108*D,0,0,80*D,108*D);
    const im=x.getImageData(0,0,c.width,c.height),d=im.data;
    for(let yy=0;yy<c.height;yy++)for(let xx=0;xx<c.width;xx++)if(!keep(xx/D,yy/D,d,(yy*c.width+xx)*4))d[(yy*c.width+xx)*4+3]=0;
    // Largest connected shape only, so no scrap of the original arm is left.
    const w=c.width,seen=new Uint8Array(w*c.height);let best=[];
    for(let n=0;n<seen.length;n++){if(seen[n]||d[n*4+3]<150)continue;const q=[n];seen[n]=1;
      for(let i=0;i<q.length;i++)for(const j of [q[i]-1,q[i]+1,q[i]-w,q[i]+w])if(j>=0&&j<seen.length&&!seen[j]&&d[j*4+3]>=150){seen[j]=1;q.push(j);}
      if(q.length>best.length)best=q;}
    const kept=new Set(best);for(let n=0;n<seen.length;n++)d[n*4+3]=kept.has(n)?255:0;
    x.putImageData(im,0,0);return c;
  }
  const torso=part('hold',(x,y,d,k)=>{
    if(y<53||x<33.2||x>49.6)return false;
    // Skin left beside the shirt belongs to the removed arms.
    return !(y>60&&d[k]+d[k+1]+d[k+2]>300);
  });
  const heads={};
  for(const n of ['hold','smile','inspect'])heads[n]=part(n,(x,y)=>y<54.2&&!(n==='hold'&&x>61.5&&y>45));
  if(window.corruptedBitSurprised){const c=canvas(80*D,108*D);c.getContext('2d').drawImage(window.corruptedBitSurprised,60,4);heads.surprised=c;}
  const box=c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let l=1e9,r=-1,b=-1;
    for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++)if(d[(y*c.width+x)*4+3]){if(y>100){l=Math.min(l,x);r=Math.max(r,x);}b=Math.max(b,y);}return {m:(l+r)/2,b};};
  const home=box(heads.hold);
  for(const n of Object.keys(heads)){const o=box(heads[n]),c=canvas(80*D,108*D);c.getContext('2d').drawImage(heads[n],Math.round(home.m-o.m),Math.round(home.b-o.b));heads[n]=c;}
  // Blink: lower the lids over the normal face instead of swapping to a grin.
  {const c=canvas(80*D,108*D),x=c.getContext('2d');x.drawImage(heads.hold,0,0);const im=x.getImageData(0,0,c.width,c.height),d=im.data;
    for(const [x0,x1,y0,y1] of [[99,158,128,176],[186,226,114,166]])for(let xx=x0;xx<x1;xx++){
      const dark=yy=>{const k=(yy*c.width+xx)*4;return d[k]+d[k+1]+d[k+2]<560;};
      let a=y0;while(a<y1&&!dark(a))a++;let b=y1;while(b>a&&!dark(b))b--;
      if(b<=a)continue;const drop=Math.round((b-a)*.55);
      for(let yy=a-2;yy<=b+2;yy++){const k=(yy*c.width+xx)*4,lid=b-a>16&&yy>=a+drop&&yy<a+drop+6;[d[k],d[k+1],d[k+2]]=lid?[32,24,42]:[240,228,214];}
    }
    x.putImageData(im,0,0);heads.blink=c;}

  // --- Face -----------------------------------------------------------------
  // The authored head with its eyes and mouth painted out. The features are
  // redrawn on it every frame in the same ink and line weight, so lids, brows,
  // gaze and mouth can all move. Coordinates are head-sheet pixels.
  const EYES=[{x:128,y:149,rx:29,ry:25,gx:15,gy:9},{x:205.5,y:138,rx:18.5,ry:25,gx:8,gy:10}];
  const blank=(()=>{
    const c=canvas(80*D,108*D),x=c.getContext('2d'),w=c.width;x.drawImage(heads.hold,0,0);
    const im=x.getImageData(0,0,w,c.height),d=im.data,dark=n=>d[n*4+3]>0&&d[n*4]+d[n*4+1]+d[n*4+2]<330;
    // The head outline is one connected dark shape from the chin; keep it.
    const outline=new Uint8Array(w*c.height),q=[];
    for(let y=c.height-1;y>0&&!q.length;y--)for(let xx=120;xx<180;xx++)if(dark(y*w+xx)){q.push(y*w+xx);outline[y*w+xx]=1;break;}
    for(let i=0;i<q.length;i++)for(const j of [q[i]-1,q[i]+1,q[i]-w,q[i]+w])if(!outline[j]&&dark(j)){outline[j]=1;q.push(j);}
    const lost=[];
    const inEye=(X,Y)=>(X>95&&X<162&&Y>127&&Y<177)||(X>184&&X<227&&Y>108&&Y<166&&Y>131-(X-188)*.62-5),inMouth=(X,Y)=>X>148&&X<215&&Y>170.5+(X<192?6:0)&&Y<197;
    for(let y=100;y<200;y++)for(let xx=90;xx<230;xx++)if((inEye(xx,y)||inMouth(xx,y))&&!outline[y*w+xx])lost.push(y*w+xx);
    // Refill from the surrounding fur so its shading carries across.
    let todo=new Set(lost);
    while(todo.size){const ready=[];
      for(const n of todo){let r=0,g=0,b=0,k=0;for(const j of [n-1,n+1,n-w,n+w,n-w-1,n-w+1,n+w-1,n+w+1])if(!todo.has(j)&&d[j*4]+d[j*4+1]+d[j*4+2]>560){r+=d[j*4];g+=d[j*4+1];b+=d[j*4+2];k++;}if(k)ready.push([n,r/k,g/k,b/k]);}
      if(!ready.length)break;
      for(const [n,r,g,b] of ready){d[n*4]=r;d[n*4+1]=g;d[n*4+2]=b;d[n*4+3]=255;todo.delete(n);}}
    const smooth=Float32Array.from(d);
    for(let pass=0;pass<80;pass++)for(const n of lost){const by=[n-1,n+1,n-w,n+w].filter(j=>smooth[j*4]+smooth[j*4+1]+smooth[j*4+2]>560);
      if(by.length)for(let k=0;k<3;k++)smooth[n*4+k]=by.reduce((v,j)=>v+smooth[j*4+k],0)/by.length;}
    for(const n of lost)for(let k=0;k<3;k++)d[n*4+k]=Math.round(smooth[n*4+k]);
    x.putImageData(im,0,0);return c;
  })();
  // open 0..1 per eye, slant (+ is stern), low = raised lower lid, arch = curve
  // of a closed eye, brow = height above the lid, browTilt (+ is stern),
  // pupil size, mouth = five lip points, jaw = how far it drops, tongue 0..1.
  const LIPS=[[152,186],[166,184.5],[181,181],[197,185],[210,174]];
  const FACES={
    focused:{open:[.62,.66],slant:[.10,.55],low:0,arch:0,brow:[0,0],browTilt:0,pupil:1,mouth:LIPS,jaw:0,tongue:0},
    sly:{open:[.56,.64],slant:[.12,.4],low:.05,arch:0,brow:[0,13],browTilt:.1,pupil:1,mouth:[[150,179],[163,185],[181,184],[198,183],[213,169]],jaw:0,tongue:0},
    curious:{open:[.86,.92],slant:[0,.12],low:0,arch:0,brow:[8,15],browTilt:0,pupil:1.06,mouth:[[160,184],[169,184],[181,181.5],[192,184],[202,180]],jaw:0,tongue:0},
    wonder:{open:[1,1],slant:[0,0],low:.05,arch:0,brow:[14,15],browTilt:0,pupil:1.22,mouth:[[158,179],[168,182.5],[181,182],[194,182],[206,176]],jaw:10,tongue:.7},
    effort:{open:[.52,.56],slant:[.2,.46],low:.1,arch:0,brow:[0,0],browTilt:.1,pupil:.9,mouth:[[156,187],[168,182],[181,184.5],[194,181],[207,184]],jaw:0,tongue:1},
    startled:{open:[1.08,1.08],slant:[0,0],low:0,arch:0,brow:[17,17],browTilt:-.12,pupil:.62,mouth:[[171,183],[175,180],[182,179],[189,180],[193,183]],jaw:15,tongue:0},
    worried:{open:[.9,.92],slant:[-.14,-.1],low:0,arch:0,brow:[11,11],browTilt:-.4,pupil:.8,mouth:[[160,189],[169,184],[181,182],[193,184],[203,189]],jaw:0,tongue:0},
    doubtful:{open:[.5,.82],slant:[-.03,.2],low:.06,arch:0,brow:[11,20],browTilt:0,pupil:1,mouth:[[158,181],[169,184],[181,185.5],[194,186],[207,184]],jaw:0,tongue:0},
    deadpan:{open:[.46,.48],slant:[0,.1],low:0,arch:0,brow:[13,13],browTilt:0,pupil:1,mouth:[[158,184],[169,184],[181,183],[193,184],[204,184]],jaw:0,tongue:0},
    pleased:{open:[.72,.76],slant:[-.02,.08],low:.07,arch:.6,brow:[13,14],browTilt:0,pupil:1.12,mouth:[[151,177],[164,184],[181,183],[198,183],[212,171]],jaw:0,tongue:0},
    delight:{open:[0,0],slant:[0,0],low:0,arch:1,brow:[17,17],browTilt:0,pupil:1,mouth:[[150,176],[163,183],[181,182.5],[198,181],[213,170]],jaw:17,tongue:1}
  };
  const spring=q=>q>=1?1:1-Math.exp(-6.5*q)*Math.cos(q*7); // settles with a small overshoot
  // rows: [time, expression, seconds to change]. blinks: times. wink: [from,to].
  function faceTrack(rows,{blinks=[],wink}={}){
    return time=>{
      let f=FACES[rows[0][1]];
      for(const [t,name,secs=.2] of rows){if(!FACES[name])throw new Error('Unknown expression: '+name);if(time>t){const to=FACES[name],q=time>t+secs*1.6?1:spring((time-t)/secs),was=f;f=Object.fromEntries(Object.keys(to).map(k=>[k,blend(was[k],to[k],q)]));}}
      let shut=0;for(const b of blinks){const q=(time-b)/.23,e=x=>x*x*(3-2*x);if(q>0&&q<1)shut=Math.max(shut,q<.32?e(q/.32):q<.45?1:1-e((q-.45)/.55));} // shuts fast, opens slower
      let w=0;if(wink){const up=clamp((time-wink[0])/.09),down=clamp((wink[1]-time)/.12);w=Math.min(up,down);}
      return {...f,open:[f.open[0]*(1-shut),f.open[1]*(1-shut)*(1-w)],arch:w>0?1:f.arch};
    };
  }
  const INKC=[32,24,42],WHITE=[252,250,250],LID=[222,212,228],GUM=[92,32,54],TONGUE=[222,120,138];
  function paintFace(f,look,base=blank){
    const c=canvas(80*D,108*D),x=c.getContext('2d'),w=c.width;x.drawImage(base,0,0);
    const im=x.getImageData(0,0,w,c.height),d=im.data;
    const put=(X,Y,col)=>{const n=(Y*w+X)*4;if(d[n+3]){d[n]=col[0];d[n+1]=col[1];d[n+2]=col[2];}};
    const stroke=(pts,r)=>{ // round line through a list of points
      const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
      for(let Y=Math.floor(Math.min(...ys)-r-1);Y<=Math.max(...ys)+r+1;Y++)for(let X=Math.floor(Math.min(...xs)-r-1);X<=Math.max(...xs)+r+1;X++)
        for(let i=1;i<pts.length;i++)if(seg(X+.5,Y+.5,pts[i-1],pts[i])<(Array.isArray(r)?r[i]:r)){put(X,Y,INKC);break;}
    };
    EYES.forEach((e,i)=>{
      const o=f.open[i],slant=f.slant[i]*(i?-1:1),LW=4.6;
      if(o<.17){ // shut: one lash line, arched up when happy
        const h=f.arch*11-2,y=e.y+6,pts=[];
        for(let k=0;k<=12;k++){const u=k/6-1;pts.push([e.x+u*(e.rx-3),y+h*u*u-h*.6-(i?u*2.5:0)]);}
        stroke(pts,2.7);
      }else{
        const lidY=e.y-e.ry+(1-Math.min(1,o))*e.ry*2,ry=e.ry*Math.max(1,o),base=e.y+e.ry-f.low*e.ry*2;
        const inside=(X,Y,m)=>{const u=(X-e.x)/(e.rx-m),v=(Y-e.y)/(ry-m);
          return Math.abs(u)**2.15+Math.abs(v)**2.15<1&&Y>lidY+(X-e.x)*slant+m&&Y<base+f.low*18*u*u-(f.low>.02?m:0);};
        const g=[e.x+clamp(look[0],-1,1)*e.gx,e.y+clamp(look[1],-1,1)*e.gy+(1-o)*5],pr=(i?7.4:8.6)*f.pupil,ph=12.5*f.pupil;
        for(let Y=Math.floor(e.y-ry-2);Y<e.y+ry+2;Y++)for(let X=Math.floor(e.x-e.rx-2);X<e.x+e.rx+2;X++){
          const a=X+.5,b=Y+.5;if(!inside(a,b,0))continue;
          if(!inside(a,b,LW)){put(X,Y,INKC);continue;}
          const pu=((a-g[0])/pr)**2+((b-g[1])/ph)**2;
          const shine=(a-g[0]+pr*.35)**2+(b-g[1]+ph*.42)**2<(f.pupil>1.1?7.5:3.2);
          put(X,Y,pu<1?(shine?WHITE:INKC):!inside(a,b-4,LW)?LID:WHITE);
        }
      }
      // The brow rests inside the lid line and lifts off it.
      const top=o<.17?e.y-6:e.y-e.ry+(1-Math.min(1,o))*e.ry*2,bh=f.brow[i];
      if(bh>2){const pts=[],bw=i?14:20,tilt=(i?-1:1)*f.browTilt+slant*.8;
        for(let k=0;k<=8;k++){const u=k/4-1;pts.push([e.x+(i?1:2)+u*bw,Math.max(i?96:104,top-bh)+u*bw*tilt+4.5*u*u]);}
        stroke(pts,2.3);}
    });
    // Mouth: upper lip through five points, jaw hanging from its two corners.
    const lip=[],m=f.mouth,cr=(a,b,p,q,t)=>.5*(2*b+(p-a)*t+(2*a-5*b+4*p-q)*t*t+(3*b-a-3*p+q)*t*t*t);
    for(let i=0;i<4;i++)for(let k=0;k<6;k++){const g=j=>m[clamp(j,0,4)];lip.push([0,1].map(a=>cr(g(i-1)[a],g(i)[a],g(i+1)[a],g(i+2)[a],k/6)));}
    lip.push(m[4]);
    const lipY=X=>{for(let i=1;i<lip.length;i++)if(X<=lip[i][0]){const [a,b]=[lip[i-1],lip[i]];return a[1]+(b[1]-a[1])*clamp((X-a[0])/(b[0]-a[0]||1));}return lip.at(-1)[1];};
    const l=m[0][0],r=m[4][0];
    if(f.jaw>2.5){
      const jaw=X=>{const u=(X-l)/(r-l)*2-1,q=Math.sqrt(Math.max(0,1-u*u));return lipY(X)+f.jaw*q;},low=[];
      for(let X=Math.ceil(l);X<r;X++){const a=lipY(X+.5),b=jaw(X+.5),u=(X-(l+r)/2)/((r-l)*.3);
        for(let Y=Math.floor(a);Y<b;Y++)put(X,Y,f.tongue>.3&&Y>b-f.jaw*.42*f.tongue*Math.sqrt(Math.max(0,1-u*u))?TONGUE:GUM);
      }
      for(let k=0;k<=16;k++){const X=l+(r-l)*k/16;low.push([X,jaw(X)]);}
      stroke(low,1.9);
    }
    // One fang, always on the same side.
    const fx=l+(r-l)*.8,fy=lipY(fx),fl=f.jaw>2.5?6.5:8;
    for(let Y=0;Y<fl;Y++)for(let X=-5;X<=5;X++){const hw=4.6*(1-Y/fl);if(Math.abs(X)<hw)put(Math.round(fx+X),Math.round(fy+Y+1),f.jaw<=2.5&&Math.abs(X)>hw-1.7||f.jaw<=2.5&&Y>fl-2.4?INKC:WHITE);}
    if(f.tongue>.4&&f.jaw<=2.5){ // tip of the tongue, for concentration
      const tx=l+(r-l)*.36,ty=lipY(tx),tr=5.6*f.tongue;
      for(let Y=-1;Y<=9;Y++)for(let X=-7;X<=7;X++){const q=Math.hypot(X,Math.max(0,Y-3));if(q<tr+1.6)put(Math.round(tx+X),Math.round(ty+Y),q<tr-.6?TONGUE:INKC);}
    }
    stroke(lip,2.4);
    x.putImageData(im,0,0);return c;
  }
  // rows: [time, target]; a target is a point, 'you' (the viewer) or a function
  // returning a point. Eyes dart to a new target in about a tenth of a second.
  function gazeTrack(rows){
    return (time,pose,scene)=>{
      const aim=to=>to==='you'?[0,.12]:lookAt(pose,typeof to==='function'?to(scene):to);
      const i=Math.max(0,rows.findLastIndex(r=>r[0]<=time)),now=aim(rows[i][1]);
      return i?blend(aim(rows[i-1][1]),now,clamp((time-rows[i][0])/.1)):now;
    };
  }
  // Direction from the eyes to a point in the scene, for the pupils.
  function lookAt(pose,[X,Y]){const [ex,ey]=pose.place([41,36]),dx=X-ex,dy=Y-ey,d=Math.max(26,Math.hypot(dx,dy));return [dx/d*1.15,dy/d*1.25];}

  function solve({feetX,feetY,scale=1,lean=0,breathe=0,squash=0,drop=0,right,left}){
    const S=2*scale,x0=feetX-40*S,y0=feetY-106*S,a=lean*rad;
    const place=([u,v])=>{
      const px=(u-HIP[0])*S*(1+squash*.6),py=(v-HIP[1])*S*(1-squash)-breathe+drop;
      return [x0+HIP[0]*S+px*Math.cos(a)-py*Math.sin(a),y0+HIP[1]*S+px*Math.sin(a)+py*Math.cos(a)];
    };
    const arm=(side,h)=>{
      const s=place(SHOULDER[side]);let dx=h.x-s[0],dy=h.y-s[1];
      const d=Math.max(1,Math.hypot(dx,dy)),reach=(UPPER+LOWER)*S,stretch=Math.max(1,d/(reach*.995));
      const U=UPPER*S*stretch,L=LOWER*S*stretch;
      const along=clamp((U*U-L*L+d*d)/(2*d),d*.2,d*.8);
      const perp=Math.sqrt(Math.max(0,U*U-along*along))*clamp(h.pole??-.7,-1,1)*(side==='left'?-1:1);
      const nx=-dy/d,ny=dx/d;
      return {...h,side,shoulder:s,wrist:[h.x,h.y],stretch,elbow:[s[0]+dx/d*along+nx*perp,s[1]+dy/d*along+ny*perp]};
    };
    return {S,x0,y0,a,squash,lift:drop-breathe,place,right:right&&arm('right',right),left:left&&arm('left',left),MAX_STRETCH};
  }

  function drawPart(ctx,pose,image,pivot,extra=0){
    const [hx,hy]=pose.place(pivot);
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.translate(hx,hy);ctx.rotate(pose.a+extra*rad);ctx.scale(1+pose.squash*.6,1-pose.squash);
    ctx.drawImage(image,-pivot[0]*pose.S,-pivot[1]*pose.S,80*pose.S,108*pose.S);ctx.restore();
  }
  const drawTorso=(ctx,pose)=>drawPart(ctx,pose,torso,[42,70]);
  const drawHead=(ctx,pose,{face='hold',look=[1,.2],tilt=0}={})=>drawPart(ctx,pose,typeof face==='string'?heads[face]:(pose.face??=paintFace(face,look)),NECK,tilt);

  // Sleeve, arm, palm, fingers and thumb are one shape, evaluated pixel by
  // pixel: one silhouette, one outline and one light, with no joint at the wrist.
  const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const INK=hex('#1f1829'),SKIN=hex('#efe3d3'),SHADE=hex('#cdc0d0'),SHIRT=hex('#2d2836'),FOLD=hex('#3b3545'),SEAM=hex('#241e2e'),CREASE=hex('#75647c');
  const smin=(a,b,k)=>{const h=Math.max(0,k-Math.abs(a-b))/k;return Math.min(a,b)-h*h*k*.25;};
  const seg=(X,Y,a,b)=>{const bx=b[0]-a[0],by=b[1]-a[1],q=clamp(((X-a[0])*bx+(Y-a[1])*by)/(bx*bx+by*by||1));const u=X-a[0]-bx*q,v=Y-a[1]-by*q;return Math.sqrt(u*u+v*v);};
  function drawArm(ctx,pose,side,{handOnly=false}={}){
    const arm=pose[side];if(!arm)return;
    const p=arm.shoulder.map(v=>v*PX),e=arm.elbow.map(v=>v*PX),w=arm.wrist.map(v=>v*PX),k=pose.S*PX;
    const pts=[],soft=.42,A=[e[0]+(p[0]-e[0])*soft,e[1]+(p[1]-e[1])*soft],B=[e[0]+(w[0]-e[0])*soft,e[1]+(w[1]-e[1])*soft];
    pts.push(p);
    for(let i=0;i<=10;i++){const q=i/10,r=1-q;pts.push([r*r*A[0]+2*r*q*e[0]+q*q*B[0],r*r*A[1]+2*r*q*e[1]+q*q*B[1]]);}
    pts.push(w);
    const len=[0];for(let i=1;i<pts.length;i++)len.push(len[i-1]+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
    const total=len.at(-1),sleeve=Math.min(6.6*k*arm.stretch,total*.42),ink=1.25*k;
    // Hand geometry. +x points out of the wrist and the thumb is on +y.
    const h=arm.shape,flip=side==='left'?-1:1,ca=Math.cos(arm.angle*rad),sa=Math.sin(arm.angle*rad);
    const at2=(x,y)=>[w[0]+(x*ca-y*flip*sa)*k,w[1]+(x*sa+y*flip*ca)*k];
    const digit=(x,y,l,a)=>[at2(x,y),at2(x+l*Math.cos(a*rad),y+l*Math.sin(a*rad))];
    const palm=[at2(1.5,0),at2(3.0,0)],fingers=h.fingers.map(([y,l,a])=>digit(3.9,y,l,a)),thumb=digit(1.9,h.thumb[0],h.thumb[1],h.thumb[2]);
    const all=[...pts,...palm,...fingers.flat(),...thumb],pad=7*k;
    // Shots draw the same limb more than once, behind and in front of things.
    const made=(pose.plates??={}),key=side+handOnly;
    if(made[key]){const [plate,x,y]=made[key];ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(plate,x/PX,y/PX,plate.width/PX,plate.height/PX);ctx.restore();return;}
    const x0=Math.max(0,Math.floor(Math.min(...all.map(a=>a[0]))-pad)),x1=Math.min(360,Math.ceil(Math.max(...all.map(a=>a[0]))+pad));
    const y0=Math.max(0,Math.floor(Math.min(...all.map(a=>a[1]))-pad)),y1=Math.min(640,Math.ceil(Math.max(...all.map(a=>a[1]))+pad));
    const W=x1-x0,H=y1-y0;if(W<=0||H<=0)return;
    const [hx,hy]=pose.place(HIP),cb=Math.cos(pose.a),sb=Math.sin(pose.a);
    const inShirt=(X,Y)=>{const u=((X-hx)*cb+(Y-hy)*sb)/pose.S+HIP[0],v=(-(X-hx)*sb+(Y-hy)*cb)/pose.S+HIP[1];return u>33.6&&u<49.2&&v>54&&v<79;};
    const near={};
    const tube=(X,Y)=>{let best=1e9;
      for(let i=1;i<pts.length;i++){
        const [ax,ay]=pts[i-1],bx=pts[i][0]-ax,by=pts[i][1]-ay,l2=bx*bx+by*by||1;
        const q=clamp(((X-ax)*bx+(Y-ay)*by)/l2),u=X-ax-bx*q,v=Y-ay-by*q,m=Math.sqrt(u*u+v*v);
        if(m<best){best=m;near.at=len[i-1]+Math.sqrt(l2)*q;near.x=u;near.y=v;}
      }return best;};
    const fd=[0,0,0];
    const hand=(X,Y)=>{
      let d=seg(X,Y,...palm)-h.palm*k;
      for(let i=0;i<3;i++){fd[i]=seg(X,Y,...fingers[i])-h.r*k;d=smin(d,fd[i],.9*k);}
      return smin(d,seg(X,Y,...thumb)-1.35*k,1.1*k);};
    const skin=(X,Y)=>{const m=tube(X,Y);return smin(m-(2.9-.85*near.at/total)*k,hand(X,Y),1.1*k);};
    const plate=canvas(W,H),pctx=plate.getContext('2d'),im=pctx.createImageData(W,H),d=im.data;
    for(let yy=0;yy<H;yy++)for(let xx=0;xx<W;xx++){
      const X=xx+x0+.5,Y=yy+y0+.5;
      if(handOnly){const lx=((X-w[0])*ca+(Y-w[1])*sa)/k;if(lx<-1.2&&tube(X,Y)>=0&&near.at<total*.72)continue;}
      const D=skin(X,Y),best=Math.hypot(near.x,near.y),at=near.at,SR=(3.0+.95*at/sleeve)*k;let col=null;
      if(at<=sleeve&&best<SR+ink&&!handOnly){ // short sleeve, cut straight across at the hem
        if(best<SR)col=at>sleeve-ink*.8?INK:(near.x*-.6+near.y*-.8)>SR*.4?FOLD:SHIRT;
        else col=INK;
        // No outline where the sleeve grows out of the shirt, only a soft fold.
        if(at<sleeve*.8&&inShirt(X/PX,Y/PX))col=best<SR-ink*.5?SHIRT:SEAM;
      }
      // Skin behind the hem stays behind it; a folded hand passes in front.
      const own=at>sleeve||hand(X,Y)<ink;
      if(own&&(!col||hand(X,Y)<ink)){
        if(D<0){
          col=D>-3*k&&skin(X+.5*1.7*k,Y+.87*1.7*k)>0?SHADE:SKIN;
          hand(X,Y);const o=[...fd].sort((a,b)=>a-b),lx=((X-w[0])*ca+(Y-w[1])*sa)/k;
          if(lx>4.3&&o[1]-o[0]<.75*k&&o[1]<.35*k)col=CREASE;
        }else if(D<ink)col=INK;
      }
      if(!col)continue;
      const n=(yy*W+xx)*4;d[n]=col[0];d[n+1]=col[1];d[n+2]=col[2];d[n+3]=255;
    }
    pctx.putImageData(im,0,0);made[key]=[plate,x0,y0];
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(plate,x0/PX,y0/PX,W/PX,H/PX);ctx.restore();
  }
  // The same limb again from mid-forearm on, for passing in front of a held object.
  const drawPaw=(ctx,pose,side)=>drawArm(ctx,pose,side,{handOnly:true});
  // Point in front of the wrist, where a held object sits.
  const ahead=(hand,distance)=>[hand.x+Math.cos(hand.angle*rad)*distance,hand.y+Math.sin(hand.angle*rad)*distance];
  window.catRig={faceTrack,gazeTrack,lookAt,FACES,paintFace,track,handTrack,solve,drawTorso,drawHead,drawArm,drawPaw,ahead};
})();
