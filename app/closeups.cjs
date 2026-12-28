// Enlarged stills for judging hands: node closeups.cjs <art file> <out.png> <time> <time> ...
const fs=require('node:fs'),{createCanvas}=require('@napi-rs/canvas');
(async()=>{const [art,out,...T]=process.argv.slice(2),w=await require('./load-art.cjs')(art),b=createCanvas(4*480,Math.ceil(T.length/4)*480),x=b.getContext('2d');x.imageSmoothingEnabled=false;
T.forEach((t,i)=>{const c=createCanvas(360,640);w.drawArt008(c.getContext('2d'),{t:+t,width:360,height:640});x.drawImage(c,20,60,240,240,(i%4)*480,Math.floor(i/4)*480,480,480);x.fillStyle='#fff';x.font='22px sans-serif';x.fillText(t,(i%4)*480+8,Math.floor(i/4)*480+26);});
fs.writeFileSync(out,b.toBuffer('image/png'));})().catch(e=>{console.error(e);process.exitCode=1;});
