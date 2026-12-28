const fs = require('node:fs');
const path = require('node:path');
const {createCanvas,GlobalFonts} = require('@napi-rs/canvas');
const heavyFont = path.join(process.env.WINDIR||'C:\\Windows','Fonts','ariblk.ttf');
const hasHeavyFont = fs.existsSync(heavyFont) && GlobalFonts.registerFromPath(heavyFont,'CorruptedBit Bold');
const INK = [32,24,46], SHADOW = [63,39,60], WHITE = [255,245,222], AMBER = [255,204,112];
function seconds(timestamp) {
  const [hours, minutes, sec, millis] = timestamp.trim().split(/[:,]/u).map(Number);
  return hours*3600+minutes*60+sec+millis/1000;
}
function readWordTimings(srt) {
  return srt.trim().split(/\r?\n\s*\r?\n/u).map(block=>{
    const [, timing, ...spoken] = block.split(/\r?\n/u);
    if(!timing)return null;
    const [from,to]=timing.split(' --> ').map(seconds);
    const word=spoken.join(' ').trim();
    return word ? {from,to,word} : null;
  }).filter(Boolean);
}
function normalize(word){return word.toLowerCase().replace(/[^a-z0-9]/gu,'');}
function groupWords(words, groups) {
  let cursor=0;
  const captions=groups.map(({rows,highlight=[]})=>{
    const lines=rows.map(count=>{
      if(!Number.isInteger(count)||count<1||count>3)throw new Error('Caption rows must contain 1–3 words.');
      const row=words.slice(cursor,cursor+count);cursor+=count;
      if(row.length!==count)throw new Error('Caption group exceeded word timings.');
      return row;
    });
    return {from:lines[0][0].from,to:lines.at(-1).at(-1).to,rows:lines.map(row=>row.map(({word})=>({word,highlight:highlight.includes(normalize(word))})))};
  });
  if(cursor!==words.length)throw new Error('Caption groups do not cover every spoken word.');
  return captions;
}
function timestamp(s){
  const n=Math.round(s*1000),pad=(x,len=2)=>String(x).padStart(len,'0');
  return `${pad(Math.floor(n/3600000))}:${pad(Math.floor(n/60000)%60)}:${pad(Math.floor(n/1000)%60)},${pad(n%1000,3)}`;
}
function writeSrt(file,captions){
  fs.writeFileSync(file,captions.map((c,i)=>`${i+1}\n${timestamp(c.from)} --> ${timestamp(c.to)}\n${c.rows.map(row=>row.map(w=>w.word).join(' ')).join('\n')}`).join('\n\n')+'\n');
}
const cache=new WeakMap();
function paint(ctx,caption,width=180,height=320) {
  if(!cache.has(caption)){
    const canvas=createCanvas(width,height), c=canvas.getContext('2d');
    const lines=caption.rows.map(row=>row.map(word=>word.word).join(' '));
    const pixelScale=width/180;
    let size=16*pixelScale;
    const font=()=>hasHeavyFont?`${size}px "CorruptedBit Bold"`:`bold ${size}px Arial`;
    c.font=font();
    while(size>11*pixelScale&&Math.max(...lines.map(row=>c.measureText(row).width))>width*.81){size--;c.font=font();}
    const centerX=width/2, centerY=height*.78, step=size+pixelScale;
    c.textBaseline='middle';c.textAlign='left';c.lineJoin='round';
    const maskCanvas=createCanvas(width,height), mask=maskCanvas.getContext('2d');
    mask.font=font();mask.textBaseline='middle';mask.textAlign='left';mask.lineJoin='round';
    const pixels=c.createImageData(width,height), output=pixels.data;
    function layer(color,draw){
      mask.clearRect(0,0,width,height);mask.strokeStyle='#fff';mask.fillStyle='#fff';draw(mask);
      const alpha=mask.getImageData(0,0,width,height).data;
      for(let i=0;i<alpha.length;i+=4){
        if(alpha[i+3]<110)continue;
        output[i]=color[0];output[i+1]=color[1];output[i+2]=color[2];output[i+3]=255;
      }
    }
    for(const [i,row] of caption.rows.entries()){
      const line=lines[i], y=Math.round(centerY+(i-(lines.length-1)/2)*step), x=Math.round(centerX-c.measureText(line).width/2);
      layer(SHADOW,m=>{m.lineWidth=2.4*pixelScale;m.strokeText(line,x,y+2*pixelScale);m.fillText(line,x,y+2*pixelScale);});
      layer(INK,m=>{m.lineWidth=2.15*pixelScale;m.strokeText(line,x,y);m.fillText(line,x,y);});
      let cursor=x;
      for(const {word,highlight} of row){
        layer(highlight?AMBER:WHITE,m=>m.fillText(word,cursor,y));
        cursor+=c.measureText(word+' ').width;
      }
    }
    c.putImageData(pixels,0,0);cache.set(caption,canvas);
  }
  ctx.save();ctx.imageSmoothingEnabled=false;ctx.drawImage(cache.get(caption),0,0);ctx.restore();
}
module.exports={readWordTimings,groupWords,writeSrt,paint};
