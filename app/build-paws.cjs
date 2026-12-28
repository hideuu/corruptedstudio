// Cuts the hand-drawn paws out of the character master sheet for cat-rig.js.
// Each paw records its wrist (joint) and the direction it points, in master pixels.
const fs=require('node:fs'),path=require('node:path');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const dir=path.join(__dirname,'assets','corruptedbit');
const paws=[
  {name:'grip', box:[728,692,62,60],  wrist:[738,723],  angle:8},
  {name:'open', box:[1134,288,62,56], wrist:[1149,300], angle:73},
  {name:'fist', box:[328,634,58,58],  wrist:[345,675],  angle:-58},
  {name:'rest', source:'atlas', box:[88,290,40,48], wrist:[113,298], angle:90}
];
async function main(){
  const master=await loadImage(path.join(dir,'character-master-v2.png'));
  const atlas=await loadImage(path.join(dir,'character-atlas-detail.png'));
  const cell=64,out=createCanvas(cell*paws.length,cell),o=out.getContext('2d');
  const meta={};
  paws.forEach((p,i)=>{
    const [bx,by,w,h]=p.box,c=createCanvas(w,h),x=c.getContext('2d');
    x.drawImage(p.source==='atlas'?atlas:master,-bx,-by);
    const im=x.getImageData(0,0,w,h),d=im.data,a=p.angle*Math.PI/180;
    // Keep only what lies past the wrist line, with a hard alpha edge.
    for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){
      const k=(yy*w+xx)*4;
      const along=(xx+bx-p.wrist[0])*Math.cos(a)+(yy+by-p.wrist[1])*Math.sin(a);
      d[k+3]=d[k+3]>150&&along>=-1?255:0;
    }
    // Outline survives only within 5.5px of skin, so neighbouring clothing drops away.
    const skin=[];for(let s=0;s<w*h;s++)if(d[s*4+3]&&d[s*4]+d[s*4+1]+d[s*4+2]>330)skin.push([s%w,(s/w)|0]);
    for(let s=0;s<w*h;s++)if(d[s*4+3]&&!skin.some(([u,v])=>Math.hypot(u-s%w,v-((s/w)|0))<=5.5))d[s*4+3]=0;
    // Largest connected shape only, which drops stray fringe pixels.
    const seen=new Uint8Array(w*h);let best=[];
    for(let s=0;s<w*h;s++){
      if(seen[s]||!d[s*4+3])continue;const q=[s];seen[s]=1;
      for(let n=0;n<q.length;n++){const X=q[n]%w,Y=(q[n]/w)|0;
        for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=X+dx,ny=Y+dy,j=ny*w+nx;
          if(nx<0||ny<0||nx>=w||ny>=h||seen[j]||!d[j*4+3])continue;seen[j]=1;q.push(j);}}
      if(q.length>best.length)best=q;
    }
    const keep=new Set(best);for(let s=0;s<w*h;s++)if(!keep.has(s))d[s*4+3]=0;
    x.putImageData(im,0,0);o.drawImage(c,i*cell,0);
    meta[p.name]={x:i*cell,y:0,w,h,wrist:[p.wrist[0]-bx,p.wrist[1]-by],angle:p.angle};
  });
  // The sheet's surprised face never reached the atlas. Cut it here.
  const H=211,W2=200,hc=createCanvas(W2,H),hx=hc.getContext('2d');hx.drawImage(master,-1002,-4);
  const hi=hx.getImageData(0,0,W2,H),hd=hi.data,hs=new Uint8Array(W2*H);let hb=[];
  for(let i=3;i<hd.length;i+=4)hd[i]=hd[i]>150?255:0;
  for(let s=0;s<W2*H;s++){if(hs[s]||!hd[s*4+3])continue;const q=[s];hs[s]=1;
    for(let n=0;n<q.length;n++){const X=q[n]%W2,Y=(q[n]/W2)|0;for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=X+dx,ny=Y+dy,j=ny*W2+nx;
      if(nx<0||ny<0||nx>=W2||ny>=H||hs[j]||!hd[j*4+3])continue;hs[j]=1;q.push(j);}}
    if(q.length>hb.length)hb=q;}
  const hk=new Set(hb);for(let s=0;s<W2*H;s++)if(!hk.has(s))hd[s*4+3]=0;
  hx.putImageData(hi,0,0);fs.writeFileSync(path.join(dir,'head-surprised.png'),hc.toBuffer('image/png'));
  fs.writeFileSync(path.join(dir,'paws.png'),out.toBuffer('image/png'));
  fs.writeFileSync(path.join(dir,'paws.json'),JSON.stringify(meta,null,2)+'\n');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
