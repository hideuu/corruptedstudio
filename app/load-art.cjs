// Loads the cat rig and one episode's art file for the preview and motion check.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createCanvas,loadImage,Path2D,DOMMatrix}=require('@napi-rs/canvas');
require('./episode-captions.cjs'); // registers the caption lettering
module.exports=async art=>{
  const dir=path.join(__dirname,'assets','corruptedbit'),read=f=>JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')),m=read('manifest.json');
  const w=vm.createContext({Path2D,DOMMatrix,corruptedBitAtlas:await loadImage(path.join(dir,m.atlas)),corruptedBitManifest:m,
    corruptedBitPaws:await loadImage(path.join(dir,'paws.png')),corruptedBitPawMeta:read('paws.json'),
    corruptedBitSurprised:await loadImage(path.join(dir,'head-surprised.png')),document:{createElement:()=>createCanvas(1,1)}});w.window=w;
  for(const f of ['cat-rig.js',art])vm.runInContext(fs.readFileSync(path.join(__dirname,f),'utf8'),w,{filename:f});
  return w;
};
