// The CorruptedBit cat as one 3D model, drawn to look like pixel art.
//
// Every frame the whole body is a single solid (a signed-distance shape): the
// sleeves grow out of the shirt, the arms out of the sleeves. Each pixel looks
// straight into that solid, then gets flat light bands and an ink line wherever
// one surface passes in front of another. There are no separate cut-out parts.
//
//   cat3d.draw(ctx, pose, {face, look, turn, tilt}, layer)
//     pose  from catRig.solve;  turn [x,y] is where the head faces, look the eyes
//     ears [left, right] degrees they swing
//     layer 'all', 'over' (head and arms, in front of the counter) or 'paws'
//
// Units are the character's own: 80 x 108, y down, z towards the viewer.
(function(){
  const Math=globalThis.Math,{sqrt,abs,min,max,cos,sin,hypot}=Math,rig=window.catRig,PX=2,rad=Math.PI/180;
  const clamp=(x,a=0,b=1)=>max(a,min(b,x)),hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  const INK=hex('#1f1829'),SKIN=['#f7eee2','#f0e4d5','#d9ccd6','#b6a9c4'].map(hex),PINK=['#eebcc2','#e2abb5','#c795aa','#a97f9b'].map(hex),
    GOLD=['#ffe9b0','#fbdc98','#dcbfa6','#bba3ae'].map(hex),SHIRT=['#443e52','#3a3446','#2d2836','#231d2d'].map(hex),CREASE=hex('#8d7b93');
  const TORSO=1,SLEEVE=2,HEAD=3,ARM=4,HAND=5,INKW=1.3,FAR=-24,NEAR=30;
  const smin=(a,b,k)=>{const h=k-abs(a-b);return h>0?min(a,b)-h*h/(4*k):min(a,b);};
  const ball=(x,y,z,rx,ry,rz)=>{const a=x/rx,b=y/ry,c=z/rz,k=sqrt(a*a+b*b+c*c),e=a/rx,f=b/ry,g=c/rz;return k<1e-6?-min(rx,ry,rz):k*(k-1)/sqrt(e*e+f*f+g*g);};
  let at=0; // how far along the last tube the nearest point was, 0..1
  const tube=(x,y,z,a,b,ra,rb)=>{const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2],px=x-a[0],py=y-a[1],pz=z-a[2];let q=(px*bx+py*by+pz*bz)/(bx*bx+by*by+bz*bz||1);q=q<0?0:q>1?1:q;at=q;
    const u=px-bx*q,v=py-by*q,w=pz-bz*q;return sqrt(u*u+v*v+w*w)-ra-(rb-ra)*q;};
  // Distance to a flat triangle, for the ears (negative inside).
  const edges=T=>{const o=[];for(let i=0;i<3;i++){const a=T[i],b=T[(i+1)%3],ex=b[0]-a[0],ey=b[1]-a[1];o.push(a[0],a[1],ex,ey,1/(ex*ex+ey*ey));}return Float64Array.from(o);};
  const tri=(x,y,E)=>{let d=1e9,s=1;for(let i=0;i<15;i+=5){const ex=E[i+2],ey=E[i+3],wx=x-E[i],wy=y-E[i+1];let q=(wx*ex+wy*ey)*E[i+4];q=q<0?0:q>1?1:q;const u=wx-ex*q,v=wy-ey*q,m=u*u+v*v;if(m<d)d=m;if(ex*wy-ey*wx<0)s=-1;}return s>0?-sqrt(d):sqrt(d);};
  const EAR=[[[20,7.2],[35,20.5],[23.6,28]],[[53.4,6.2],[55,26],[41,20]]],LINING=[[[21.2,11],[30,19],[23.4,27]],[[52.8,10.2],[53.8,24.6],[45,18.4]]],ROOT=[[28.6,24.5],[48.6,23.4]];
  // Ears swing around their roots. ears [left, right] in degrees, + turns clockwise.
  const swing=(T,i,deg)=>{const [x,y]=ROOT[i],a=clamp(deg,-26,26)*rad,c=cos(a),s=sin(a);return edges(T.map(([u,v])=>{const q=clamp((y+2-v)/12),X=u-x,Y=v-y;return [u+(X*c-Y*s-X)*q,v+(X*s+Y*c-Y)*q];}));};
  const NECK=[42,55],MID=39; // the head turns around a post through its middle
  // A see-through face sheet: anything still this colour is plain fur.
  const KEY=[1,2,3],sheet=(()=>{const c=document.createElement('canvas');c.width=320;c.height=432;const x=c.getContext('2d');x.fillStyle='rgb(1,2,3)';x.fillRect(0,0,320,432);
    const im=x.getImageData(0,0,320,432),d=im.data;for(let Y=166;Y<177;Y++)for(let X=170;X<194;X++){const v=(Y-166)/10,h=11.5*(1-v**1.6)+1;if(abs(X-181.5)<h){const n=(Y*320+X)*4;[d[n],d[n+1],d[n+2]]=INK;}}
    x.putImageData(im,0,0);return c;})();

  function build(pose,o){
    // Scene to character units, undoing the lean and squash.
    const ears=o.ears||[0,0],EARS=EAR.map((t,i)=>swing(t,i,ears[i])),INNER=LINING.map((t,i)=>swing(t,i,ears[i]));
    // The pixel grid rides along with the head, so slow sways glide instead of crawling.
    const hc=pose.place([41,38]),slide=hc.map(v=>v-Math.round(v*PX)/PX);
    const S=pose.S,ca=cos(pose.a),sa=sin(pose.a),sx=S*(1+pose.squash*.6),sy=S*(1-pose.squash),ox=pose.x0+42*S,oy=pose.y0+84*S;
    const unit=(X,Y)=>{const u=X-ox,v=Y-oy;return [(u*ca+v*sa)/sx+42,(-u*sa+v*ca-pose.lift)/sy+84];};
    const limbs=['left','right'].filter(s=>pose[s]).map(side=>{
      const h=pose[side],m=side==='left'?-1:1,[wx,wy]=unit(...h.wrist),s=[side==='left'?33.4:48.4,59.6,0];
      // The shoulder goes along with the reach, so the shirt pulls with the arm.
      let dx=wx-s[0],dy=wy-s[1],d=hypot(dx,dy);const pull=clamp((d-9)/14)*3.2;s[0]+=dx/(d||1)*pull;s[1]+=dy/(d||1)*pull*.8;s[2]+=pull*.5;s[1]-=1.9*clamp(h.roll||0); // the shoulder lifts as the palm turns up
      dx=wx-s[0];dy=wy-s[1];d=hypot(dx,dy);
      const full=19.4,z=min(5+6*clamp(1-abs(wx-41)/15),sqrt(max(0,full*full-d*d))),w=[wx,wy,max(1.5,z)],dz=w[2]-s[2],L=sqrt(d*d+dz*dz)||1,n=[dx/L,dy/L,dz/L];
      const k=max(1,L/full),U=10*k,F=9.6*k,al=clamp((U*U-F*F+L*L)/(2*L),L*.2,L*.8),bend=sqrt(max(0,U*U-al*al));
      // Elbows hang: down, a little out from the ribs and a little back.
      const t=[.5*m,1,-.6],q=t[0]*n[0]+t[1]*n[1]+t[2]*n[2];
      for(let i=0;i<3;i++)t[i]-=n[i]*q;const tl=hypot(...t)||1;
      const e=s.map((v,i)=>v+n[i]*al+t[i]/tl*bend),ul=hypot(e[0]-s[0],e[1]-s[1],e[2]-s[2]),ud=e.map((v,i)=>(v-s[i])/ul),hem=s.map((v,i)=>v+ud[i]*6.8);
      // A wrist only bends so far, so the paw stays roughly in line with the forearm.
      let A=h.angle*rad-pose.a;if(!h.held){const fx=w[0]-e[0],fy=w[1]-e[1],flat=clamp((hypot(fx,fy)-3.5)/4),dev=Math.atan2(sin(A-Math.atan2(fy,fx)),cos(A-Math.atan2(fy,fx))),top=.8,over=max(0,abs(dev)-top);A-=Math.sign(dev)*over*flat*clamp((Math.PI-abs(dev))/.7);}
      const cx=cos(A),cy=sin(A),R=clamp(h.roll||0)*Math.PI,cr=cos(R),sr=sin(R), // roll turns the forearm over, back of the hand to palm
        spot=(x,y,z=0)=>{const Y=y*cr-z*sr,Z=y*sr+z*cr;return [w[0]+x*cx-Y*m*cy,w[1]+x*cy+Y*m*cx,w[2]+Z];},hs=h.shape;
      // Each finger has two joints. Straight ones fan out; curled ones close around whatever is in the palm.
      const C=clamp((hs.curl||0)*clamp(h.roll||0)),bent=(p,q)=>spot(...p.map((v,i)=>v+(q[i]-v)*C));
      const digit=(x,y,l,a,z,K,M,T)=>{const c=cos(a*rad)*l,e=sin(a*rad)*l;return [bent([x,y,z],K),bent([x+c/2,y+e/2,z-.25],M),bent([x+c,y+e,z-.5],T)];};
      const palm=[spot(1.4,0),spot(3,0)],fingers=hs.fingers.map(([y,l,a],i)=>{const v=(i-1)*2.35-.9;return digit(3.9,y,l,a,.5,[4.6,v,-.8],[7.3,v,-3.9],[4.1,v,-6.4]);}),thumb=digit(1.9,hs.thumb[0],hs.thumb[1],hs.thumb[2],.9,[1.6,2.6,-1.4],[3.6,4,-4],[6,3.6,-5.8]);
      const pts=[s,e,w,...palm,...fingers.flat(),...thumb];
      return {s,e,w,ud,hem,palm,fingers,thumb,pr:hs.palm,fr:hs.r,cx,cy,m,C,plane:w[2]-4*cr*C-(1-C)*9,cr,sr,tips:hs.fingers.map(([y,l,a])=>[3.9+l*cos(a*rad),y+l*sin(a*rad)]),tip:spot(5,0),box:[min(...pts.map(p=>p[0]))-9,min(...pts.map(p=>p[1]))-9,max(...pts.map(p=>p[0]))+9,max(...pts.map(p=>p[1]))+9]};
    });
    // Head: tilt in the picture, then turn and nod in depth.
    const T=(o.tilt||0)*rad,ct=cos(T),st=sin(T),turn=o.turn||o.look,yaw=clamp(turn[0]-.35,-1.4,.9)*13*rad,nod=clamp(turn[1]-.2,-1,1)*9*rad,cw=cos(yaw),sw=sin(yaw),cn=cos(nod),sn=sin(nod);
    const H=[0,0,0];
    const toHead=(x,y,z)=>{const u=x-NECK[0],v=y-NECK[1],a=u*ct+v*st+NECK[0]-MID,b=-u*st+v*ct+NECK[1]-40;
      const y1=b*cn-z*sn,z1=b*sn+z*cn;H[0]=a*cw-z1*sw+MID;H[1]=y1+40;H[2]=a*sw+z1*cw;};
    const headAt=(x,y,z)=>{toHead(x,y,z);const [u,v,w]=H;
      let d=smin(ball(u-38.6,v-31.4,w,18.6,14.4,15),ball(u-38.7,v-38.4,w-1,21.4,14.2,16.5),4);
      if(v<34)for(let i=0;i<2;i++){const f=tri(u,v,EARS[i])+.9,g=abs(w+1.5)-1.6,e=(f>0?g>0?sqrt(f*f+g*g):f:g>0?g:max(f,g))-1.5;d=smin(d,e,1.4);}
      return d;};
    let part=0,which=null,f0=9,f1=9;
    const on=limbs.map(()=>true);let headOn=true,bodyOn=true;
    function dist(x,y,z){
      let shirt=1e9,skin=1e9,d=1e9;part=0;
      if(bodyOn){
        shirt=smin(ball(x-41,y-71,z,8.6,17,7.2),tube(x,y,z,[34.8,60.4,0],[47.2,60.4,0],4.1,4.1),4);
        shirt=smin(shirt,tube(x,y,z,[41,72,0],[41,96,0],8,8),3);
        d=shirt;part=TORSO;
        const neck=tube(x,y,z,[41.4,50,0],[41.2,56.4,1.6],4.2,4.2);if(neck<d){d=neck;part=ARM;}
      }
      for(let i=0;i<limbs.length;i++)if(on[i]){const l=limbs[i];
        const cut=(x-l.hem[0])*l.ud[0]+(y-l.hem[1])*l.ud[1]+(z-l.hem[2])*l.ud[2],sl=max(tube(x,y,z,l.s,l.hem,3.7,4.15),cut);
        const a=smin(tube(x,y,z,l.s,l.e,2.9,2.65),tube(x,y,z,l.e,l.w,2.65,2.2),2);
        let h=tube(x,y,z,l.palm[0],l.palm[1],l.pr,l.pr),g0=9,g1=9;
        if(h<9){for(const f of l.fingers){const g=min(tube(x,y,z,f[0],f[1],l.fr,l.fr),tube(x,y,z,f[1],f[2],l.fr,l.fr*.94));if(g<g0){g1=g0;g0=g;}else if(g<g1)g1=g;h=smin(h,g,.8);}h=smin(h,min(tube(x,y,z,l.thumb[0],l.thumb[1],1.4,1.4),tube(x,y,z,l.thumb[1],l.thumb[2],1.4,1.3)),1.1);}
        else h-=6; // far off: stay clear of fingers that stick out past the palm
       
        const joined=smin(shirt,sl,3.4);
        if(joined<d){if(joined<shirt-.02||part!==TORSO)part=sl<shirt?SLEEVE:TORSO;d=min(d,joined);}shirt=joined;
        const s=smin(a,h,1.6);if(s<d){d=s;part=h<a+.3?HAND:ARM;which=l;f0=g0;f1=g1;}
      }
      if(headOn){const h=headAt(x,y,z);if(h<d){d=h;part=HEAD;}}
      return d;
    }
    // The part of the picture the cat can cover, in canvas pixels.
    const corners=[[12,0],[66,0],[12,100],[66,100],...limbs.flatMap(l=>[[l.box[0],l.box[1]],[l.box[2],l.box[1]],[l.box[0],l.box[3]],[l.box[2],l.box[3]]])].map(([u,v])=>{const p=(u-42)*sx,q=(v-84)*sy+pose.lift;return [(ox+p*ca-q*sa)*PX,(oy+p*sa+q*ca)*PX];});
    const x0=max(0,Math.floor(min(...corners.map(c=>c[0])))-12),x1=min(360,Math.ceil(max(...corners.map(c=>c[0])))+12),y0=max(0,Math.floor(min(...corners.map(c=>c[1])))-12),y1=min(400,Math.ceil(max(...corners.map(c=>c[1])))+4),W=x1-x0,Hh=y1-y0;
    const zed=new Float32Array(W*Hh).fill(-99),kind=new Uint8Array(W*Hh),rgb=new Uint8Array(W*Hh*3),line=new Uint8Array(W*Hh),above=new Uint8Array(W*Hh);
    const face=rig.paintFace(o.face,o.look,sheet).getContext('2d').getImageData(0,0,320,432).data;
    const LX=-.44,LY=-.62,LZ=.65,set=(n,c)=>{rgb[n*3]=c[0];rgb[n*3+1]=c[1];rgb[n*3+2]=c[2];};
    for(let Y=0;Y<Hh;Y++)for(let X=0;X<W;X++){
      const [u,v]=unit((X+x0+.5)/PX+slide[0],(Y+y0+.5)/PX+slide[1]),n=Y*W+X;
      headOn=v<62&&u>8&&u<70;bodyOn=u>24&&u<58&&v>44;let any=headOn||bodyOn;for(let i=0;i<limbs.length;i++){const b=limbs[i].box;on[i]=u>b[0]&&u<b[2]&&v>b[1]&&v<b[3];any=any||on[i];}
      if(!any)continue;
      let z=headOn?20:15,d=0,near=1e9,np=0,hit=false;
      for(let i=0;i<48&&z>FAR;i++){d=dist(u,v,z);if(d<near){near=d;np=part;}if(d<.04){hit=true;break;}z-=max(.05,d*.96);}
      if(!hit){if(near<INKW){set(n,INK);kind[n]=np;line[n]=1;}continue;}
      const p=part,l=which,g0=f0,g1=f1;zed[n]=z;kind[n]=p;if(p===HAND&&z>l.plane)above[n]=1;
      const e=.35,a=dist(u+e,v-e,z-e),b=dist(u-e,v-e,z+e),c=dist(u-e,v+e,z-e),g=dist(u+e,v+e,z+e);let nx=a-b-c+g,ny=-a-b+c+g,nz=-a+b-c+g;const m=sqrt(nx*nx+ny*ny+nz*nz)||1;nx/=m;ny/=m;nz/=m;
      const open=clamp(dist(u+nx*3,v+ny*3,z+nz*3)/3),q=nx*LX+ny*LY+nz*LZ-(1-open)*.55;
      let col;
      if(p===TORSO||p===SLEEVE)col=SHIRT[q>.97?0:q>.4?1:q>-.1?2:3];
      else{
        let ramp=SKIN,tone=q>.9?0:q>.16?1:q>-.2?2:3;
        if(p===HEAD){toHead(u,v,z);const [hu,hv,hw]=H;
          if(hw>-1&&v<40)for(const t of INNER)if(tri(hu,hv,t)<0&&hu*0===0&&headEar(hu,hv,hw))ramp=PINK;
          if(hw>0){const sx1=clamp(((hu-23.6)*7.4+(hv-31)*-6)/90.8),sd=hypot(hu-23.6-7.4*sx1,hv-31+6*sx1);if(sd<1.5-.5*sx1)ramp=GOLD;}
          if(hw>2){const k=(Math.floor(hv*4)*320+Math.floor(hu*4))*4;if(face[k]!==KEY[0]||face[k+1]!==KEY[1]||face[k+2]!==KEY[2]){set(n,[face[k],face[k+1],face[k+2]]);line[n]=2;continue;}}
        }else if(p===HAND&&((u-l.w[0])*l.cx+(v-l.w[1])*l.cy)>4.2&&g1-g0<.62&&g1<.7){set(n,CREASE);continue;}
        if(p===HAND&&l.cr<.2&&l.C<.5){ // pads on the palm
          const X=u-l.w[0],Yy=v-l.w[1],hx=X*l.cx+Yy*l.cy,Yr=(-X*l.cy+Yy*l.cx)*l.m,zz=z-l.w[2],hy=Yr*l.cr+zz*l.sr,hz=-Yr*l.sr+zz*l.cr;
          if(hz<-.4&&(((hx-2.6)/1.75)**2+(hy/1.95)**2<1||l.tips.some(t=>(hx-t[0]+.1)**2+(hy-t[1])**2<.62)))ramp=PINK;}
        col=ramp[tone];
      }
      set(n,col);
    }
    function headEar(u,v,w){return ball(u-38.6,v-31.4,w,18.6,14.4,15)>.5;}
    // Ink where a nearer surface ends in front of a farther one, and at the hems.
    const cloth=k=>k===TORSO||k===SLEEVE,edge=[];
    for(let Y=2;Y<Hh-2;Y++)for(let X=2;X<W-2;X++){const n=Y*W+X;if(!kind[n]||line[n]===1)continue;let ink=0;
      for(let j=-2;j<=2&&!ink;j++)for(let i=-2;i<=2;i++){if(i*i+j*j>5)continue;const k=n+j*W+i;if(!kind[k]||line[k]===1)continue;
        if(zed[k]-zed[n]>(kind[k]===HEAD&&kind[n]===HEAD?5:(kind[k]===HEAD)!==(kind[n]===HEAD)?.3:2.6)){ink=kind[k];break;}
        if(i*i+j*j<=2&&cloth(kind[n])&&!cloth(kind[k])&&kind[k]!==HEAD){ink=kind[n];break;}}
      if(ink)edge.push([n,ink]);}
    for(const [n,k] of edge){set(n,INK);kind[n]=k;line[n]=1;above[n]=0;}
    // What passes in front of a held object: the fingers around it, with their own outline.
    for(let Y=5;Y<Hh-5;Y++)for(let X=5;X<W-5;X++){const n=Y*W+X;if(line[n]!==1||kind[n]!==HAND)continue;
      for(let j=-4;j<=4&&!above[n];j++)for(let i=-4;i<=4;i++)if(i*i+j*j<=20&&above[n+j*W+i]===1){above[n]=2;break;}}
    const plate=keep=>{const c=document.createElement('canvas');c.width=W;c.height=Hh;const x=c.getContext('2d'),im=x.createImageData(W,Hh),d=im.data;
      for(let n=0;n<W*Hh;n++)if(kind[n]&&keep(kind[n],n)){d[n*4]=rgb[n*3];d[n*4+1]=rgb[n*3+1];d[n*4+2]=rgb[n*3+2];d[n*4+3]=255;}x.putImageData(im,0,0);return c;};
    return {x0:x0+slide[0]*PX,y0:y0+slide[1]*PX,W,Hh,all:plate(()=>true),over:plate(k=>k>TORSO),paws:plate((k,n)=>k===HAND&&above[n]>0)};
  }
  function draw(ctx,pose,o,layer='all'){
    const m=pose.model??=build(pose,o);
    const t=ctx.getTransform(),fine=v=>Math.round(v*t.a)/t.a;
    ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(m[layer],fine(m.x0/PX),fine(m.y0/PX),m.W/PX,m.Hh/PX);ctx.restore();
  }
  window.cat3d={draw};
})();
