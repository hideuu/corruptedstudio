// Every expression side by side: node expressions.cjs <art file> <out.png>
const fs=require('node:fs'),{createCanvas}=require('@napi-rs/canvas');
(async()=>{const w=await require('./load-art.cjs')(process.argv[2]),R=w.catRig,n=Object.keys(R.FACES),b=createCanvas(4*480,Math.ceil(n.length/4)*560),x=b.getContext('2d');
x.fillStyle='#5b506e';x.fillRect(0,0,b.width,b.height);x.imageSmoothingEnabled=false;
n.forEach((k,i)=>{x.drawImage(R.paintFace(R.FACES[k],[.7,.35]),50,0,200,222,(i%4)*480,Math.floor(i/4)*560,480,533);x.fillStyle='#fff';x.font='26px sans-serif';x.fillText(k,(i%4)*480+10,Math.floor(i/4)*560+30);});
fs.writeFileSync(process.argv[3],b.toBuffer('image/png'));})().catch(e=>{console.error(e);process.exitCode=1;});
