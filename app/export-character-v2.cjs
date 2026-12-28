const fs=require('node:fs'),path=require('node:path');
const {createCanvas,loadImage}=require('@napi-rs/canvas');
async function main(){
const dir=path.join(__dirname,'assets','corruptedbit');
const source=await loadImage(path.join(dir,'character-master-v2.png'));
const c=createCanvas(source.width,source.height),ctx=c.getContext('2d');ctx.drawImage(source,0,0);const pixels=ctx.getImageData(0,0,c.width,c.height).data;
const frames=[{name:'neutral'},{name:'lean'},{name:'surprised'},{name:'smile'},{name:'hold',grip:[354,665]},{name:'dip',grip:[759,719]},{name:'lift',grip:[1218,598]},{name:'inspect'}];
const w=80,h=108,atlas=createCanvas(w*4,h*2),actx=atlas.getContext('2d');actx.imageSmoothingEnabled=false;
for(let i=0;i<frames.length;i++){
const f=frames[i],x0=Math.floor(i%4*c.width/4),x1=Math.floor((i%4+1)*c.width/4),y0=Math.floor(Math.floor(i/4)*c.height/2),y1=Math.floor((Math.floor(i/4)+1)*c.height/2),cw=x1-x0,ch=y1-y0;
const mask=new Uint8Array(cw*ch);for(let y=0;y<ch;y++)for(let x=0;x<cw;x++)mask[y*cw+x]=pixels[((y+y0)*c.width+x+x0)*4+3]>120?1:0;
let max=[];for(let k=0;k<mask.length;k++){if(mask[k]!==1)continue;const q=[k];mask[k]=2;for(let n=0;n<q.length;n++){const p=q[n],xx=p%cw,yy=Math.floor(p/cw);for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){const a=xx+dx,b=yy+dy,r=b*cw+a;if(a>=0&&a<cw&&b>=0&&b<ch&&mask[r]===1){mask[r]=2;q.push(r);}}}if(q.length>max.length)max=q;}
const keep=new Uint8Array(cw*ch);max.forEach(k=>keep[k]=1);
let ax=cw,ay=ch,bx=0,by=0;for(const k of max){let x=k%cw,y=Math.floor(k/cw);ax=Math.min(ax,x);ay=Math.min(ay,y);bx=Math.max(bx,x);by=Math.max(by,y);}
let fx=cw,fx1=0;for(const k of max){let x=k%cw,y=Math.floor(k/cw);if(y>by-22){fx=Math.min(fx,x);fx1=Math.max(fx1,x);}}
const foot=(fx+fx1)/2,scale=104/(by-ay+1);const offsetX=40-(foot-ax)*scale,offsetY=106-(by-ay+1)*scale;
const cropped=createCanvas(bx-ax+1,by-ay+1),cropCtx=cropped.getContext('2d'),img=cropCtx.createImageData(cropped.width,cropped.height);
for(let y=ay;y<=by;y++)for(let x=ax;x<=bx;x++){if(!keep[y*cw+x])continue;const src=((y+y0)*c.width+x+x0)*4,dst=((y-ay)*cropped.width+x-ax)*4;img.data[dst]=pixels[src];img.data[dst+1]=pixels[src+1];img.data[dst+2]=pixels[src+2];img.data[dst+3]=255;}
cropCtx.putImageData(img,0,0);const sx=(i%4)*w,sy=Math.floor(i/4)*h;actx.drawImage(cropped,sx+Math.round(offsetX),sy+Math.round(offsetY),Math.round(cropped.width*scale),104);
f.bounds=[sx,sy,w,h];f.sourceBounds=[ax+x0,ay+y0,bx-ax+1,by-ay+1];f.foot=[40,106];if(f.grip)f.grip=[Math.round(offsetX+(f.grip[0]-x0-ax)*scale),Math.round(offsetY+(f.grip[1]-y0-ay)*scale)];
}
fs.writeFileSync(path.join(dir,'character-atlas-v2.png'),atlas.toBuffer('image/png'));
fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify({name:'CorruptedBit Cat',version:2,source:'character-master-v2.png',atlas:'character-atlas-v2.png',grid:2,frame:{width:w,height:h},foot:[40,106],poses:frames},null,2)+'\n');
const p=createCanvas(atlas.width*4,atlas.height*4),pc=p.getContext('2d');pc.imageSmoothingEnabled=false;pc.fillStyle='#605573';pc.fillRect(0,0,p.width,p.height);pc.drawImage(atlas,0,0,p.width,p.height);fs.writeFileSync(path.join(dir,'preview.png'),p.toBuffer('image/png'));
console.log(frames);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
