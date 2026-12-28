// Contact sheet straight from the art, no rendering:
//   node preview-motion.cjs <art file> <out.png> <from> <to> <step> [columns]
const fs=require('node:fs'),{createCanvas}=require('@napi-rs/canvas');
(async()=>{
  const [art,out]=process.argv.slice(2),[from,to,step,cols=6]=process.argv.slice(4).map(Number);
  const w=await require('./load-art.cjs')(art),draw=w.drawArt008,n=Math.floor((to-from)/step+1.001);
  const cw=360,ch=500,b=createCanvas(cols*cw,Math.ceil(n/cols)*ch),x=b.getContext('2d');x.imageSmoothingEnabled=false;
  for(let i=0;i<n;i++){const t=from+i*step,c=createCanvas(360,640);draw(c.getContext('2d'),{t,width:360,height:640});
    x.drawImage(c,0,0,360,500,i%cols*cw,Math.floor(i/cols)*ch,cw,ch);x.fillStyle='#fff';x.font='18px sans-serif';x.fillText(t.toFixed(2),i%cols*cw+6,Math.floor(i/cols)*ch+20);}
  fs.writeFileSync(out,b.toBuffer('image/png'));
})().catch(e=>{console.error(e);process.exitCode=1;});
