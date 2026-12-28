(function(){
let WP=0, stride=0, GX=0,GY=0;
let cx;
let activeLook = "classic";
let customLook;
let viralMode;
let cameraMotion = 1;
let pixelStep = 1;
const pixelRound=n=>Math.round(n/pixelStep)*pixelStep;
const plates = new Map();
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,t)=>{const k=clamp((t-a)/(b-a));return k*k*(3-2*k)};
const ink="#151522", pale="#fdf9e8", shade="#b9bad2";
const looks = {
  amber: [[10,14,29], [121,83,57], [255,213,133]],
  neon: [[18,9,38], [117,61,184], [148,255,249]],
};
const colorCache = new Map(Object.keys(looks).map(look => [look, new Map()]));
const customLooks = new Map();
function getCustomLook(style) {
  if (!Array.isArray(style?.colors) || style.colors.length !== 4 ||
      !style.colors.every(color => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color))) return undefined;
  const key = (viralMode||"custom")+":"+style.colors.join("").toLowerCase();
  if (!customLooks.has(key)) {
    if (customLooks.size === 4) {
      const oldest = customLooks.keys().next().value;
      customLooks.delete(oldest);
      plates.delete(oldest);
    }
    const stops = style.colors.map(color => color.slice(1).match(/../g).map(value => parseInt(value,16)));
    customLooks.set(key, { key, stops, cache:new Map() });
  }
  return customLooks.get(key);
}
function sceneColor(color) {
  if (activeLook === "classic" || typeof color !== "string") return color;
  const custom = activeLook === "custom" ? customLook : undefined;
  const cache = custom?.cache || colorCache.get(activeLook);
  if (cache.has(color)) return cache.get(color);
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color);
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(short && custom ? "#" + short.slice(1).map(n=>n+n).join("") : color);
  const rgba = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([.\d]+)\s*\)$/.exec(color);
  if (!hex && !rgba) return color;
  const rgb = hex ? hex[1].match(/../g).map(s => parseInt(s, 16)) : rgba.slice(1, 4).map(Number);
  const alpha = hex ? (hex[2] ? parseInt(hex[2], 16) / 255 : 1) : Number(rgba[4]);
  const brightness = (.26 * rgb[0] + .55 * rgb[1] + .19 * rgb[2]) / 255;
  const stops = custom?.stops || looks[activeLook];
  const tone = viralMode === "sketch" ? Math.min(1, .58 + brightness * .58) : brightness;
  const stop = custom ? Math.min(2, Math.floor(tone * 3)) : brightness < .53 ? 0 : 1;
  const weight = custom ? tone * 3 - stop : stop === 0 ? brightness / .53 : (brightness - .53) / .47;
  const mapped = rgb.map((channel, i) => Math.round(lerp(lerp(stops[stop][i], stops[stop + 1][i], weight), channel, custom ? .05 : .23)));
  const result = `rgba(${mapped.join(",")},${alpha})`;
  if (cache.size < 2048) cache.set(color, result);
  return result;
}
function rect(x,y,w,h,c){cx.fillStyle=sceneColor(c);cx.fillRect(pixelRound(x),pixelRound(y),pixelRound(w),pixelRound(h))}
function poly(p,c){
  cx.fillStyle=sceneColor(c);
  const minY=pixelRound(Math.min(...p.map(q=>q[1]))),maxY=pixelRound(Math.max(...p.map(q=>q[1])));
  for(let y=minY;y<maxY;y+=pixelStep){
    const xs=[];
    for(let i=0;i<p.length;i++){
      const [ax,ay]=p[i],[bx,by]=p[(i+1)%p.length],line=y+pixelStep*.5;
      if((ay<=line&&by>line)||(by<=line&&ay>line))xs.push(ax+(line-ay)*(bx-ax)/(by-ay));
    }
    xs.sort((a,b)=>a-b);
    for(let i=0;i+1<xs.length;i+=2){
      const a=pixelRound(xs[i]),b=pixelRound(xs[i+1]);
      cx.fillRect(a,y,b-a,pixelStep);
    }
  }
}
function oval(x,y,rx,ry,c){
  for(let v=-pixelRound(ry);v<=pixelRound(ry);v+=pixelStep){
    const w=Math.floor(rx*Math.sqrt(Math.max(0,1-(v/ry)**2))/pixelStep)*pixelStep;
    rect(x-w,y+v,2*w+pixelStep,pixelStep,c);
  }
}
function line(x,y,a,b,c,w=1){
  const n=Math.max(1,Math.round(Math.max(Math.abs(a-x),Math.abs(b-y))/pixelStep));
  for(let i=0;i<=n;i++)rect(lerp(x,a,i/n)-Math.floor(w/2),lerp(y,b,i/n)-Math.floor(w/2),w,w,c);
}
function path(p,c,w=1){p.slice(1).forEach((q,i)=>line(...p[i],...q,c,w))}
let seed;
function rng(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function glow(x,y,r){
  cx.globalAlpha=.21;oval(x,y,r,r,"#413ee2");
  cx.globalAlpha=.19;oval(x,y,r*.68,r*.68,"#3f9ef9");
  cx.globalAlpha=.25;oval(x,y,r*.38,r*.38,"#85eaff");
  cx.globalAlpha=1;
}
function nob(x,y,s){
  const o=(u,v,a,b,c)=>oval(x+u*s,y+v*s,a*s,b*s,c);
  const p=(pts,c)=>poly(pts.map(([u,v])=>[x+u*s,y+v*s]),c);
  o(10,3,10,19,"#442642");o(9,1,9,18,"#6d392d");o(8,0,7,16,"#c47945");
  o(8,-2,6,13,"#e6a35b");o(8,2,5,11,"#7d432f");
  p([[-4,-6],[8,-8],[13,-5],[12,4],[-5,8]],"#56303d");
  p([[-3,-6],[8,-8],[13,-5],[10,-2],[-4,1]],"#edb262");
  o(0,0,10,9,"#3d2740");o(-1,-1,9,8,"#a4593f");
  o(-2,-2,8,7,"#eaaa5e");o(-3,-3,7,5,"#ffd686");o(-4,-4,4,2,"#ffedd1");
  p([[-9,2],[-5,4],[3,3],[8,0],[7,4],[4,7],[-4,7]],"#75443d");
  p([[-8,2],[-4,3],[2,2],[4,3],[-3,5]],"#bd754e");
  p([[-6,-6],[-2,-7],[2,-6],[-2,-5],[-6,-4]],"#fff6d4");
}


function gradient(x,y,u,v,stops){
  const g=cx.createLinearGradient(x,y,u,v);
  stops.forEach(([n,c])=>g.addColorStop(n,sceneColor(c)));
  return g;
}
function lightWash(x,y,r,inner,outer){
  const g=cx.createRadialGradient(x,y,1,x,y,r);
  g.addColorStop(0,sceneColor(inner));g.addColorStop(1,sceneColor(outer));
  return g;
}
function room(){
  rect(0,0,180,320,"#b7807c");
  poly([[0,23],[118,1],[116,207],[0,256]],"#d79c82");
  poly([[0,57],[113,26],[112,100],[0,171]],"#edb594");
  poly([[0,79],[113,46],[113,63],[0,120]],"#f3c4a0");
  rect(0,204,180,54,"#9b544f");
  rect(0,209,180,3,"#d98f74");rect(0,216,180,22,"#764751");
  rect(0,238,180,82,"#9e665f");
  poly([[0,269],[134,226],[180,267],[180,320],[0,320]],"#b87869");
  for(let i=-2;i<9;i++)line(i*36,320,100+i*8,231,i%2?"#804658":"#9e5a57");
  rect(0,285,180,2,"#a25e58");rect(0,304,180,2,"#8f5054");
  poly([[0,282],[139,277],[163,320],[0,320]],"#67364f");
  poly([[0,285],[137,280],[159,320],[0,320]],"#af5d67");
  poly([[0,292],[132,286],[148,312],[0,318]],"#d88982");
  poly([[0,295],[131,289],[143,309],[0,315]],"#9e515e");
  for(let i=0;i<9;i++)poly([[i*15,304],[i*15+6,299],[i*15+12,304],[i*15+6,308]],"#e9a18e");
  rect(113,0,67,263,"#563442");
  rect(116,0,5,260,"#e5a573");rect(121,0,4,263,"#a56451");
  rect(125,0,4,262,"#472d40");rect(129,0,51,261,"#ad634c");
  rect(131,0,3,257,"#d38b5d");rect(137,0,43,255,"#a55947");
  for(const y of [17,188]){
    rect(141,y,39,54,"#7b4544");rect(143,y+2,37,50,"#d4895d");
    rect(146,y+5,34,45,"#834644");rect(149,y+7,31,42,"#a65947");
    rect(149,y+7,31,2,"#713c43");rect(149,y+7,2,41,"#93483e");
    rect(149,y+47,31,2,"#bf754f");
  }
  seed=7381;
  for(let i=0;i<265;i++){
    const x=Math.floor(rng()*180),y=Math.floor(rng()*320),n=rng();
    if(x>129&&y<260)rect(x,y,1,2+n*9,n>.56?"#b16649":"#925043");
    else if(x<113&&y<208)rect(x,y,1,1,n>.6?"#edb391":"#cd947c");
    else if(y>240)rect(x,y,1+n*5,1,n>.6?"#b9736c":"#93555c");
  }
  // Broad-leaf plant and ceramic pot against the left wall.
  path([[12,241],[13,209],[3,185]],"#4a514a",2);
  path([[13,229],[18,206],[29,181]],"#4c514b",2);
  path([[12,227],[9,197],[12,170]],"#48564b",2);
  poly([[12,214],[1,205],[0,191],[8,194],[14,204]],"#456356");
  poly([[1,193],[9,199],[12,207],[5,202]],"#78936b");
  poly([[12,200],[6,188],[8,177],[14,168],[17,178],[16,188]],"#4e7360");
  poly([[12,193],[11,183],[14,174],[14,184]],"#98a571");
  poly([[17,210],[18,196],[26,184],[32,181],[31,190],[24,201]],"#416653");
  poly([[20,201],[26,189],[30,184],[27,194]],"#7b9b64");
  poly([[2,233],[26,233],[23,253],[7,253]],"#693e54");
  poly([[4,233],[24,233],[21,251],[8,251]],"#c07770");
  rect(3,232,23,5,"#e69882");rect(5,237,19,2,"#834755");
  rect(9,239,3,11,"#e29481");rect(20,240,2,10,"#9b515a");
}
function prepare(ctx){
  cx=ctx;
  const canvasWidth=ctx.canvas.width,canvasHeight=ctx.canvas.height;
  const scaleX=canvasWidth/180,scaleY=canvasHeight/320;
  cx.setTransform(scaleX,0,0,scaleY,0,0);
  cx.imageSmoothingEnabled=false;
  const plateKey=customLook?.key||activeLook;
  if(!plates.has(plateKey)){
    const plate=document.createElement("canvas");
    plate.width=canvasWidth;plate.height=canvasHeight;
    cx=plate.getContext("2d");
    cx.setTransform(scaleX,0,0,scaleY,0,0);
    room();
    cx=ctx;
    plates.set(plateKey,plate);
  }
}
function backdrop(pan){
  cx.drawImage(plates.get(customLook?.key||activeLook),-5+pan*.40,-3,190,326);
  cx.fillStyle=lightWash(12,13,185,"rgba(255,229,167,.33)","rgba(245,200,153,0)");
  cx.fillRect(0,0,180,320);
  cx.fillStyle=lightWash(81,153,198,"rgba(39,29,61,0)","rgba(39,24,59,.44)");
  cx.fillRect(0,0,180,320);
  cx.globalAlpha=.16;
  poly([[0,47],[62,30],[144,164],[127,165]],"#ffecbc");
  poly([[0,68],[23,60],[97,177],[77,181]],"#ffecbc");
  cx.globalAlpha=1;
  seed=627;
  for(let i=0;i<22;i++){
    const x=rng()*129,y=rng()*199,k=rng();
    cx.globalAlpha=.15+k*.29;
    rect(x+pan*.3,y,k>.8?2:1,1,"#fff2c3");
  }
  cx.globalAlpha=1;
}
function step(side){
  const p=(WP/(Math.PI*2)+(side===1?0:.5))%1;
  if(p<.62)return [lerp(8,-8,p/.62)*stride,0];
  const swing=(p-.62)/.38;
  return [lerp(-8,8,smooth(0,1,swing))*stride,Math.sin(Math.PI*swing)*8*stride];
}
function legs(x,y,stretch,recoil){
  for(const side of [-1,1]){
    const h=x+35+side*7,[travel,lift]=step(side);
    const j=h+side*(side===1?stretch*4:recoil*8)+travel*.45+lift*.35;
    const f=h+side*(2+stretch*4+recoil*3)+travel;
    const k=stride?269-lift:y+205;
    poly([[h-8,y+158],[h+8,y+158],[j+8,y+184-lift*.22],[f+8,k+5],[f-9,k+5],[j-9,y+184-lift*.22]],ink);
    poly([[h-6,y+159],[h+6,y+159],[j+6,y+184-lift*.22],[f+6,k+3],[f-7,k+3],[j-7,y+184-lift*.22]],
      gradient(f-8,k-16,f+10,k-16,[[0,"#383340"],[.29,"#34323c"],[.58,"#282631"],[1,"#171721"]]));
    path([[f-6,k-3],[f-2,k-1],[f+3,k-2]],"#1b1b26");
    oval(f,k+7,11,6,ink);
    oval(f,k+6,8.6,4.1,"#d8cbd6");
    oval(f-1,k+5,7.7,2.8,pale);
    path([[f+1,k+5],[f+1,k+8]],"#6d6376");
    path([[f+5,k+5],[f+5,k+8]],"#6d6376");
  }
}
function paw(x,y,rot,s=1){
  cx.save();cx.translate(x,y);cx.rotate(rot);cx.scale(s,s);
  poly([[-9,-5],[-4,-8],[2,-7],[5,-6],[10,-6],[12,-3],[12,4],[8,7],[-4,8],[-9,5]],ink);
  poly([[-7,-3],[-3,-6],[2,-5],[5,-4],[9,-4],[10,-2],[10,3],[7,5],[-4,6],[-7,4]],
    gradient(0,-6,0,6,[[0,"#fff4d7"],[.52,"#fbf0df"],[1,"#c5b6ce"]]));
  path([[10,-2],[7,-2],[6,-1]],"#8e7e8f");
  path([[10,1],[7,1],[6,2]],"#8e7e8f");
  rect(-3,-4,5,1,"#fff9ea");
  cx.restore();
}
function elbowLimb(a,b,w1,w2){
  const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),n=[-Math.sin(angle),Math.cos(angle)];
  const p=(v,r)=>[v[0]+n[0]*r,v[1]+n[1]*r];
  poly([p(a,w1+1.7),p(b,w2+1.7),p(b,-w2-1.7),p(a,-w1-1.7)],ink);
  const p1=p(b,-w2),p2=p(b,w2);
  poly([p(a,w1),p(b,w2),p(b,-w2),p(a,-w1)],
    gradient(...p1,...p2,[[0,"#fff5db"],[.43,"#f6e8d8"],[1,"#b5a6c1"]]));
}
function contour(points, fill, outline, width=1.7) {
  cx.beginPath();
  cx.moveTo(...points[0]);
  for (const point of points.slice(1)) cx.lineTo(...point);
  cx.closePath();
  if (fill) {
    cx.fillStyle=fill;
    cx.fill();
  }
  if (outline) {
    cx.strokeStyle=outline;
    cx.lineWidth=width;
    cx.lineJoin="round";
    cx.stroke();
  }
}
function stroke(points, color, width=2) {
  cx.beginPath();
  cx.moveTo(...points[0]);
  for (const point of points.slice(1)) cx.lineTo(...point);
  cx.lineWidth=width;
  cx.lineCap="round";
  cx.lineJoin="round";
  cx.strokeStyle=color;
  cx.stroke();
}
function smoothOval(x, y, rx, ry, fill, outline, width=1.7) {
  cx.beginPath();
  cx.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  if (fill) {
    cx.fillStyle=fill;
    cx.fill();
  }
  if (outline) {
    cx.lineWidth=width;
    cx.strokeStyle=outline;
    cx.stroke();
  }
}
function roundedBox(x,y,w,h,r,fill) {
  cx.beginPath();
  cx.roundRect(x,y,w,h,r);
  cx.fillStyle=fill;
  cx.fill();
}
function pixelBox(x,y,w,h,depth,front,side,top) {
  const d=depth*.72;
  contour([[x,y],[x+depth,y-d],[x+w+depth,y-d],[x+w,y]],top);
  contour([[x+w,y],[x+w+depth,y-d],[x+w+depth,y+h-d],[x+w,y+h]],side);
  cx.fillStyle=front;
  cx.fillRect(x,y,w,h);
}
function drawGraphicFace(x,y,t,square=false) {
  cx.save();
  cx.translate(x,y);
  const dark="#272334";
  const blink=Math.abs(t%3.1-2.9)<.065;
  if (blink) {
    stroke([[-32,-9],[-10,-5]],dark,3);
    stroke([[9,-5],[31,-10]],dark,3);
  } else if (square) {
    contour([[-33,-13],[-7,-6],[-10,6],[-30,6]],"#FFFFFF",dark,2);
    contour([[7,-6],[33,-13],[30,6],[10,6]],"#FFFFFF",dark,2);
    rect(-23+GX,-8,6,12,dark);
    rect(18+GX,-8,6,12,dark);
  } else {
    contour([[-34,-13],[-7,-5],[-10,3],[-14,7],[-21,7],[-29,3]],"#FFFDF8",dark,2);
    contour([[7,-5],[34,-13],[29,2],[22,7],[14,7],[10,3]],"#FFFDF8",dark,2);
    smoothOval(-20+GX,-2+GY,3.7,6,dark);
    smoothOval(20+GX,-2+GY,3.7,6,dark);
  }
  contour([[-5,11],[4,11],[0,15]],dark);
  stroke([[-14,23],[-4,20],[4,20],[11,23],[19,21]],dark,2.2);
  contour([[9,22],[16,22],[13,28]],"#FFFDF8",dark,1.25);
  cx.restore();
}
function doodleCat(x,y,centerX,headY,arm,t) {
  const charcoal="#212020", paper="#FFFDF5";
  const lift=Math.sin(WP)*stride*9;
  stroke([[x+29,y+154],[x+26+lift,y+181],[x+25+lift,y+205]],charcoal,6);
  stroke([[x+42,y+154],[x+45-lift,y+183],[x+45-lift,y+205]],charcoal,6);
  stroke([[x+34,y+120],[x+16,y+146],[x+16,y+161]],charcoal,5);
  if (arm) stroke([[x+39,y+123],...arm],charcoal,5);
  smoothOval(x+25+lift,y+208,8,4,paper,charcoal);
  smoothOval(x+45-lift,y+208,8,4,paper,charcoal);
  if (arm) smoothOval(arm[1][0],arm[1][1],5,4,paper,charcoal);
  contour([[x+23,y+115],[x+46,y+115],[x+53,y+130],[x+45,y+139],[x+46,y+162],
           [x+25,y+164],[x+24,y+140],[x+17,y+136]],charcoal);
  smoothOval(x+35,y+116,8,3,paper,charcoal);
  cx.save();
  cx.translate(centerX,headY);
  cx.beginPath();
  cx.moveTo(-36,-18);
  cx.quadraticCurveTo(-44,-56,-43,-65);
  cx.quadraticCurveTo(-34,-65,-14,-39);
  cx.quadraticCurveTo(-1,-44,10,-39);
  cx.quadraticCurveTo(33,-63,40,-68);
  cx.quadraticCurveTo(42,-50,38,-20);
  cx.bezierCurveTo(64,18,34,44,0,42);
  cx.bezierCurveTo(-39,43,-60,13,-36,-18);
  cx.fillStyle=paper;
  cx.fill();
  cx.strokeStyle=charcoal;
  cx.lineWidth=2.8;
  cx.stroke();
  stroke([[-39,-53],[-33,-31],[-23,-39]],"#999186",1.5);
  stroke([[36,-54],[22,-39],[32,-30]],"#999186",1.5);
  stroke([[-42,15],[-36,21]],"#999186",1.3);
  stroke([[-41,19],[-35,25]],"#999186",1.3);
  cx.restore();
  drawGraphicFace(centerX,headY,t);
}
function blockCat(x,y,centerX,headY,arm,t) {
  const cloth="#303542", edge="#21232B", sheen="#505666";
  const lift=Math.round(Math.sin(WP)*stride*8/3)*3;
  pixelBox(x+23+lift,y+154,11,49,4,cloth,edge,sheen);
  pixelBox(x+38-lift,y+154,11,49,4,cloth,edge,sheen);
  pixelBox(x+19+lift,y+201,17,11,4,"#EFE2CD","#BBAE9C","#FFF3DB");
  pixelBox(x+36-lift,y+201,17,11,4,"#EFE2CD","#BBAE9C","#FFF3DB");
  pixelBox(x+11,y+127,12,24,5,cloth,edge,sheen);
  pixelBox(x+11,y+148,10,18,5,"#EDE2CD","#BBAE9C","#FFF3DB");
  if (arm) {
    stroke([[x+49,y+123],...arm],"#9D918F",11);
    stroke([[x+48,y+121],[arm[0][0]-1,arm[0][1]-2],[arm[1][0]-1,arm[1][1]-2]],"#F2E7CE",7);
    pixelBox(arm[1][0]-6,arm[1][1]-5,11,11,4,"#FFEDD7","#B2A69B","#FFF7E5");
  }
  pixelBox(x+21,y+113,30,49,8,cloth,edge,sheen);
  pixelBox(x+34,y+106,9,9,4,"#E1D8D0","#A49BA2","#FAF2DE");
  for (const side of [-1,1]) {
    const ex=centerX+(side<0?-39:20);
    pixelBox(ex,headY-63,18,35,8,"#EEE4D6","#AEA0AE","#FFF2DA");
    rect(ex+4,headY-57,10,23,"#D6A8A8");
  }
  pixelBox(centerX-42,headY-37,84,75,10,"#F5E8D6","#B7ACC2","#FFF3DE");
  rect(centerX-42,headY+23,3,15,"#DCD1E3");
  rect(centerX-42,headY+35,84,3,"#CEC4D3");
  for (const [dx,dy] of [[-36,-32],[-32,-32],[-36,-28],[35,26],[31,30]]) rect(centerX+dx,headY+dy,4,4,"#FFF5E1");
  drawGraphicFace(centerX,headY,t,true);
}
function clayCat(x,y,centerX,headY,arm,t) {
  const shape=(dx,dy,r,c1,c2)=>lightWash(dx,dy,r,c1,c2);
  const cloth=shape(x+27,y+130,50,"#525262","#272337");
  const fur=shape(centerX-21,headY-23,100,"#FFFCED","#AB92AE");
  const lift=Math.round(Math.sin(WP)*stride*6);
  stroke([[x+28,y+156],[x+26+lift,y+180],[x+25+lift,y+204]],cloth,13);
  stroke([[x+43,y+156],[x+45-lift,y+183],[x+46-lift,y+204]],cloth,13);
  smoothOval(x+24+lift,y+207,11,6,fur);
  smoothOval(x+45-lift,y+207,11,6,fur);
  stroke([[x+24,y+124],[x+17,y+148],[x+15,y+159]],fur,11);
  if (arm) stroke([[x+45,y+124],...arm],fur,11);
  roundedBox(x+19,y+112,34,54,12,cloth);
  smoothOval(x+35,y+116,10,4,fur);
  cx.save();
  cx.translate(centerX,headY);
  const ear=shape(-32,-61,80,"#FFF7DE","#B9A2B4");
  for (const side of [-1,1]) {
    cx.beginPath();
    cx.moveTo(side*47,-12);
    cx.quadraticCurveTo(side*43,-66,side*35,-68);
    cx.quadraticCurveTo(side*29,-67,side*7,-23);
    cx.fillStyle=ear;
    cx.fill();
    contour([[side*35,-56],[side*40,-30],[side*19,-32]],"#CA9AAA");
  }
  cx.restore();
  smoothOval(centerX,headY,46,42,fur);
  smoothOval(centerX-6,headY+15,25,17,shape(centerX-14,headY+6,44,"#FFF8EC","#C4A9BA"));
  smoothOval(centerX-25,headY-23,8,3,"rgba(255,255,255,.36)");
  drawGraphicFace(centerX,headY,t);
}
function drawSkeleton(x,y,headX,headY,joint,wrist,t,hideRight) {
  const light="#C8FFF0", middle="#71F6D6", dark="#144F61";
  const sweep=lerp(y+105,y+214,(t*.49)%1);
  cx.save();
  roundedBox(x+10,y+106,52,111,18,"rgba(5,30,43,.87)");
  smoothOval(headX,headY,33,34,"rgba(9,37,60,.53)");
  smoothOval(headX,headY-5,25,24,null,"rgba(130,255,220,.64)",1.7);
  stroke([[headX-15,headY+23],[headX-8,headY+30],[headX+7,headY+30],[headX+14,headY+21]],middle,2);
  stroke([[x+35,y+107],[x+35,y+164]],light,2.3);
  for(let i=0;i<6;i++){
    const yy=y+121+i*4;
    const spread=13-i*.8;
    for(const side of [-1,1]) stroke([[x+35,yy],[x+35+side*spread,yy-3],[x+35+side*(spread+2),yy+2],[x+35+side*7,yy+5]],middle,1.2);
  }
  smoothOval(x+35,y+161,13,5,dark,light,1.3);
  for(const side of [-1,1]){
    const [travel,lift]=step(side);
    const hx=x+35+side*7, knee=hx+side*3+travel*.45, foot=hx+side*2+travel;
    const ankle=stride?269-lift:y+205;
    stroke([[hx,y+163],[knee,y+184-lift*.22],[foot,ankle]],light,1.6);
    smoothOval(knee,y+184-lift*.22,2,2,middle);
  }
  stroke([[x+24,y+126],[x+18,y+149],[x+16,y+164]],middle,1.5);
  if(!hideRight) stroke([[x+49,y+126],joint,wrist],middle,1.5);
  cx.fillStyle=lightWash(x+34,sweep,37,"rgba(128,255,235,.32)","rgba(128,255,235,0)");
  cx.fillRect(x-11,sweep-11,91,22);
  stroke([[x-4,sweep],[x+74,sweep]],light,1);
  cx.restore();
}
function cat(x,y,reach,recoil,shock,t,hideRight=false,acting={}){
  const surroundingLook = activeLook;
  activeLook = "classic";
  const armY=y+129, swing=Math.cos(WP)*stride*(1-reach);
  const handX=lerp(x+55,129,reach)-swing*9,handY=lerp(armY+35,145,reach)-Math.abs(swing)*4;
  const upper=[x+50,y+128];
  const joint=[lerp(x+57,102,reach)+recoil*4-swing*5,lerp(y+148,155,reach)-recoil*9];
  const wrist=[handX,handY];
  const graphic={sketch:doodleCat,blocks:blockCat,clay:clayCat}[viralMode];
  if(graphic) {
    graphic(x,y,x+34+reach*7-recoil*4,y+76-reach*3,hideRight?null:[joint,wrist],t);
    activeLook=surroundingLook;
    return [handX+11,handY-3];
  }
  legs(x,y,reach,recoil);
  const leftElbow=[x+18+swing*4,y+149],leftWrist=[x+16+swing*8,y+164-Math.abs(swing)*5];
  if(!acting.hideLeft){elbowLimb([x+22,y+134],leftElbow,5,4.5);
  elbowLimb(leftElbow,leftWrist,4.5,4);
  paw(leftWrist[0],leftWrist[1]+1,1.39-swing*.34,.77);}
  if(!hideRight){elbowLimb(upper,joint,5.2,4.6);oval(...joint,5.2,4.8,"#ddd0cd");
  elbowLimb(joint,wrist,4.7,4.1);
  paw(handX+1,handY,Math.atan2(handY-joint[1],handX-joint[0]),.9);}
  const at=(p,c)=>poly(p.map(([u,v])=>[x+u,y+v]),c);
  at([[22,117],[29,112],[43,112],[53,116],[61,127],[58,140],[49,142],[50,161],[47,166],[24,166],[21,162],[22,139],[14,137],[11,132],[16,122]],ink);
  at([[23,119],[30,115],[43,115],[51,118],[58,127],[56,137],[48,139],[47,132],[47,160],[45,163],[25,163],[23,160],[24,131],[20,137],[14,135],[14,130],[18,123]],
    gradient(x+16,y+120,x+51,y+155,[[0,"#4a414a"],[.28,"#38313d"],[.65,"#272633"],[1,"#1d1c2a"]]));
  oval(x+36,y+116,9,5,ink);oval(x+36,y+115,6,3,"#d9c8d1");
  path([[x+25,y+157],[x+31,y+159],[x+44,y+158]],"#46404a");
  const xx=x+34+reach*7-recoil*4+(acting.headX||0),yy=y+76-reach*3+(acting.headY||0);
  if(acting.mood){oval(x+36,y+111,11,11,ink);oval(x+36,y+110,8,9,"#e7d8d0");}
  // Ear silhouettes and the shaded, round head.
  const lean=-.025+reach*.09-recoil*.15+(acting.tilt||0);
  const yaw=reach*.125-recoil*.07;
  const world=([u,v])=>[xx+u*(1-Math.abs(yaw)) + Math.cos(u/51*Math.PI/2)*yaw*50-v*lean,
      yy+v+u*lean];
  const q=(p,c)=>poly(p.map(world),c);
  const warmShading=gradient(xx-38,yy-42,xx+38,yy+35,
    [[0,"#fff9e8"],[.40,"#fff4dc"],[.77,"#f1e5d8"],[1,"#d6c7db"]]);
  q([[-37,-20],[-47,-73],[-42,-76],[-13,-49],[9,-48],[34,-78],[39,-77],[44,-22],[48,-8],[47,12],[40,27],[26,39],[10,44],[-16,43],[-36,35],[-48,20],[-52,3],[-49,-12]],ink);
  if(shock>.2)q([[-46,-19],[-62,-24],[-52,-6],[-62,0],[-50,10],[-58,20],[-43,25],[-38,37],[-25,39],[22,40],[38,34],[48,23],[59,19],[49,10],[59,1],[49,-8],[56,-19],[43,-14]],ink);
  q([[-34,-22],[-43,-71],[-17,-46],[11,-45],[35,-73],[40,-21],[45,-7],[44,11],[38,26],[25,36],[9,41],[-15,40],[-34,32],[-45,18],[-49,2],[-45,-12]],shade);
  q([[-33,-24],[-41,-68],[-16,-46],[11,-45],[34,-70],[38,-20],[43,-8],[42,9],[34,23],[24,29],[8,34],[-13,31],[-31,26],[-40,12],[-44,-2],[-42,-13]],warmShading);
  q([[-39,-61],[-34,-27],[-19,-42]],"#dcb5be");
  q([[34,-64],[19,-43],[36,-29]],"#c99da9");
  q([[-35,-51],[-32,-33],[-25,-41]],"#e7c6c9");
  q([[32,-54],[26,-43],[33,-35]],"#e6bdbe");
  q([[-43,13],[-30,23],[-15,28],[1,28],[-6,36],[-21,35],[-36,26]],"#d0c9d7");
  if(shock>.2)q([[-45,-17],[-55,-20],[-49,-7],[-54,0],[-43,10],[-50,18],[-39,22],[-33,32],[-23,33],[28,34],[41,25],[50,20],[45,10],[53,2],[45,-6],[50,-14],[42,-12],[41,12],[31,25],[12,32],[-16,31],[-34,24],[-43,10]],"#e0e3eb");
  q([[-41,-12],[-34,-21],[-27,-28],[-24,-27],[-33,-17],[-41,0],[-43,4]],"#ffefb9");
  q([[40,10],[39,22],[30,30],[21,34],[27,28],[35,23]],"#e4d5ea");
  const eyeBlink=acting.blink ?? ((1-Math.abs((t%3.1)-2.9)/.07)>.1);
  if(shock>.3){
    oval(xx-21,yy-5,13,13,ink);oval(xx+24,yy-5,13,13,ink);
    oval(xx-20,yy-6,10,10,"#fffdf3");oval(xx+24,yy-6,10,10,"#fffdf3");
    rect(xx-17,yy-9,3,6,ink);rect(xx+27,yy-9,3,6,ink);
    if(acting.silent){path([[xx-4,yy+21],[xx+3,yy+19],[xx+10,yy+21]],ink,2);}else{oval(xx+5,yy+22,9,8,ink);rect(xx+9,yy+16,3,3,pale);}
  }else if(acting.mood==='curious' || acting.mood==='pleased' || acting.mood==='thinking'){
    const happy=acting.mood==='pleased';
    for(const side of [-1,1]){
      const ex=xx+side*21;
      const thinking=acting.mood==='thinking';
      oval(ex,yy-5,11,thinking?7.5:10,ink);
      if(!eyeBlink){oval(ex,yy-5,8.5,thinking?5.2:7.8,'#fffdf3');rect(ex-2+GX,yy-8+GY,4,thinking?6:9,ink);if(thinking)path([[ex-9,yy-9],[ex+8,yy-8]],ink,2);}
      else path([[ex-7,yy-3],[ex,yy],[ex+7,yy-3]],'#fdf5e8',2);
      const brow=acting.mood==="thinking"?side*4:side===1?-3:0;path([[ex-8,yy-19+brow],[ex,yy-21+brow*.45],[ex+8,yy-18]],ink,2);
    }
    if(!acting.silent&&acting.talk>.5&&!happy){oval(xx+3,yy+20,7,3+acting.talk*4,ink);rect(xx,yy+20,5,1,"#e0acb7");} else if(happy){path([[xx-12,yy+17],[xx-5,yy+23],[xx+5,yy+24],[xx+14,yy+17]],ink,2);}
    else if(acting.silent){path([[xx-4,yy+21],[xx+3,yy+20],[xx+10,yy+19]],ink,2);}else {oval(xx+6,yy+20,5,4,ink);rect(xx+4,yy+20,4,1,'#d8b2bc');}
  }else{
    q([[-41,-18],[-10,-9],[-13,3],[-20,9],[-31,6],[-39,-2]],ink);
    q([[6,-10],[37,-21],[38,-8],[32,4],[20,9],[11,4]],ink);
    if(!eyeBlink){
      q([[-37,-13],[-13,-7],[-17,4],[-23,6],[-32,3]],"#fffdf3");
      q([[10,-7],[35,-16],[34,-5],[28,3],[20,6],[14,2]],"#fffdf3");
      rect(xx-23+reach*4+GX,yy-8+GY,5,11,ink);
      rect(xx+23+reach*3+GX,yy-11+GY,5,12,ink);
    }
    path([[xx-12,yy+21],[xx-3,yy+17],[xx+8,yy+19],[xx+19,yy+20],[xx+24,yy+17]],ink,2);
    q([[14,20],[22,19],[19,26],[15,26]],ink);
    q([[15,20],[20,20],[18,24]],"#fffef5");
  }
  q([[-5,10],[4,10],[0,14]],ink);
  if(viralMode==="xray") drawSkeleton(x,y,xx,yy,joint,wrist,t,hideRight);
  activeLook = surroundingLook;
  return [handX+11,handY-3];
}
const glyphs={
  S:["111","100","111","001","111"],L:["100","100","100","100","111"],
  O:["111","101","101","101","111"],W:["101","101","101","111","101"],
  R:["110","101","110","101","101"],E:["111","100","110","100","111"],
  I:["111","010","010","010","111"],N:["101","111","111","111","101"],
  D:["110","101","101","101","110"]
};
function label(word,reverse){
  const c="#fff8dc";
  if(reverse){poly([[12,16],[12,23],[7,19]],c);poly([[17,16],[17,23],[12,19]],c)}
  else poly([[9,16],[9,23],[15,19]],c);
  [...word].forEach((ch,i)=>glyphs[ch].forEach((row,j)=>[...row].forEach((b,k)=>{if(b==="1")rect(22+i*4+k,17+j,1,1,c)})));
}
function brackets(x,y){
  for(const sx of [-1,1])for(const sy of [-1,1]){
    const a=x+sx*21,b=y+sy*16;
    path([[a-sx*7,b],[a,b],[a,b-sy*7]],"#163a45",3);
    path([[a-sx*7,b],[a,b],[a,b-sy*7]],"#9af4ce");
  }
}
function spark(x,y,u,v,step,scale=1){
  seed=200+Math.floor(step*29);
  const points=[[x,y]];
  for(let j=1;j<7;j++)points.push([lerp(x,u,j/7),lerp(y,v,j/7)+(rng()-.5)*13*scale]);
  points.push([u,v]);
  glow((x+u)/2,(y+v)/2,23*scale);
  path(points,"#3f57d8",Math.max(2,Math.round(3*scale)));
  path(points,"#6ddafe",Math.max(1,Math.round(2*scale)));
  path(points,"#ecffff");
  for(let j=1;j<6;j+=2){
    const [a,b]=points[j];
    path([[a,b],[a+3*scale,b-5*scale],[a+1*scale,b-8*scale],[a+7*scale,b-11*scale]],"#78cafa");
  }
  for(let i=0;i<24;i++){
    const a=lerp(x,u,rng())+(rng()-.5)*23*scale,b=lerp(y,v,rng())+(rng()-.5)*33*scale;
    rect(a,b,rng()>.82?2:1,1,rng()>.5?"#a3f3fb":"#6884ea");
  }
}
function wide(t,overlays=true){
  const pan=(clamp(t/1.9)*-5+smooth(2.12,2.76,t)*2)*cameraMotion;
  backdrop(pan);
  cx.save();cx.translate(pan,0);
  const approach=smooth(.24,1.81,t);
  const snap=smooth(2.05,2.25,t);
  const settle=smooth(2.40,2.93,t);
  const reach=(.27+.73*approach)*(1-snap*.96)-settle*.03;
  const reco=snap*(1-settle*.68);
  const x=22-13*reco+3*reach;
  const y=69-6*reach-11*reco+2*Math.sin(t*4);
  oval(57,282,43,8,"#793e56");oval(56,282,32,4,"#63384e");
  nob(155,143,1);
  const hand=cat(x,y,reach,reco,snap*(1-settle),t);
  if(overlays&&t>1.63&&t<2.17)brackets(136,141);
  if(t>1.99&&t<2.18)spark(hand[0],hand[1],146,141,t,.65);
  if(t>2.02&&t<2.09){
    cx.globalAlpha=.14;rect(0,0,180,320,"#d7efff");cx.globalAlpha=1;
  }
  if(t>2.14&&t<2.52){
    const k=(t-2.14)*45;
    path([[99+k,95-k],[105+k,89-k]],"#fbeacb",2);
    path([[104+k,107],[111+k,103]],"#fbeacb",2);
    path([[78,73-k],[80,67-k]],"#fbeacb",2);
  }
  cx.restore();
}
function detail(t){
  const e=smooth(3.08,4.28,t), recoil=smooth(5.13,5.86,t);
  const offset=-(1-e)*30-recoil*31;
  rect(0,0,180,320,gradient(0,0,180,320,[[0,"#513344"],[.49,"#312337"],[1,"#14182b"]]));
  poly([[0,0],[87,0],[120,320],[0,320]],"#3b263c");
  poly([[0,0],[64,0],[125,320],[41,320]],"#523344");
  poly([[0,0],[31,0],[99,320],[71,320]],"#613d48");
  rect(135,0,45,320,"#a35a49");rect(138,0,42,320,"#b76c4e");
  rect(143,0,2,320,"#e1945c");rect(147,0,5,320,"#8e483e");
  rect(156,0,24,320,"#a75844");rect(174,0,2,320,"#c47952");
  seed=15913;
  for(let i=0;i<360;i++){
    const x=rng()*180,y=rng()*320,k=rng();
    if(x>=135)rect(x,y,1,1+k*12,k>.56?"#c17852":"#a65d4a");
    else if(x<62)rect(x,y,1+k*3,1,k>.74?"#79464c":"#503242");
  }
  poly([[117,8],[121,8],[147,312],[142,312]],"#55323b");
  nob(142,164,3.15);
  const p=(q,c)=>poly(q.map(([x,y])=>[x+offset,y]),c);
  p([[-20,191],[10,171],[31,159],[43,144],[67,137],[82,140],[91,145],[100,145],[105,150],[104,158],[96,165],[92,176],[79,183],[49,189],[4,224],[-20,227]],ink);
  p([[-20,193],[13,173],[34,160],[48,147],[69,142],[81,145],[86,151],[68,156],[47,164],[22,188],[-2,206],[-20,216]],gradient(0,140,73,210,[[0,"#fcf1da"],[.51,"#f6e5cd"],[1,"#ada4c3"]]));
  p([[43,159],[53,151],[66,147],[79,148],[85,152],[82,155],[69,153],[58,156],[49,162]],gradient(43,145,70,167,[[0,"#fff1b9"],[1,"#ddc2bf"]]));
  p([[78,159],[87,151],[96,148],[101,151],[100,154],[92,159],[89,168],[79,176],[70,176]],gradient(82,148,91,177,[[0,"#fff0d4"],[1,"#beabc1"]]));
  p([[-19,217],[11,196],[31,181],[48,175],[62,179],[78,177],[71,182],[47,187],[4,221],[-19,226]],gradient(0,190,58,220,[[0,"#3b3345"],[.48,"#a28eab"],[1,"#74728e"]]));
  seed=8921;
  for(let i=0;i<35;i++){
    const x=38+rng()*51,y=153+rng()*23;
    if(y>173-x*.15&&x+y<253)rect(x+offset,y,1+rng()*2,1,"#c7aec0");
  }
  if(t>4.1&&t<4.42){
    spark(101+offset,152,113,153,t,1.02);
    if(Math.floor(t*20)%6===0){
      cx.globalAlpha=.11;rect(0,0,180,320,"#70a3ff");cx.globalAlpha=1;
    }
    p([[89,147],[96,146],[101,148],[97,149],[91,150]],"#a4c2f3");
    path([[114,149],[113,153],[115,157]],"#d5f5ff");
  }
  cx.fillStyle=lightWash(102,152,157,"rgba(19,17,29,0)","rgba(17,15,28,.51)");cx.fillRect(0,0,180,320);

}
const K=smooth;
const FT="A:111101111101101,B:110101110101110,C:111100100100111,D:110101101101110,E:111100110100111,F:111100110100100,G:111100101101111,H:101101111101101,I:111010010010111,J:001001001101111,K:101101110101101,L:100100100100111,M:101111111101101,N:110101101101101,O:111101101101111,P:111101111100100,R:110101110101101,S:111100111001111,T:111010010010010,U:101101101101111,V:101101101101010,W:101101111111101,X:101101010101101,Y:101101010010010,Z:111001010100111,+:000010111010000,-:000000111000000,!:010010010000010,1:010110010010111,2:111001111100111,3:111001111001111",F={};
FT.split(",").forEach(p=>F[p[0]]=p.slice(2));
function txt(m,x,y,c,k){[...m].forEach((ch,i)=>{const g=F[ch];if(!g)return;for(let j=0;j<15;j++)if(g[j]==="1")rect(x+i*4*k+(j%3)*k,y+((j/3)|0)*k,k,k,c)})}
function cap(m,y,s=1,c="#fff8dc",x){
  const w=m.length*4*s-s,look=activeLook;
  x=x??Math.round(90-w/2);
  if(look==="custom")activeLook="classic";
  cx.globalAlpha=.8;rect(x-3,y-3,w+6,5*s+6,"#14102a");cx.globalAlpha=1;txt(m,x,y,c,s);
  activeLook=look;
}
function lblWalk(t){const u=t-5,k=K(3.2,4.9,u);if(k<.3)cap("WALKING ON CARPET",36,2);else{cap("FRICTION!",36,2,"#ffd686");cap("FEET RUB THE CARPET",58,1)}}
function lblMicro(u){
  const d=K(.2,.9,u)*(1-K(1.9,2.6,u))+K(2.8,3.2,u)*(1-K(3.5,4,u)),fy=70+114*d,a=K(2.9,3.4,u);
  cap("MICROSCOPIC VIEW",34,2,"#9fe8ff");
  cap("= ELECTRON -",59,1,"#9fe8ff",20);electron(12,62);

  cap(a>.5?"FOOT -":"FOOT",Math.round(fy-4),1,a>.5?"#9fe8ff":"#fff8dc",148);
  cap(a>.5?"CARPET +":"CARPET",244,1,a>.5?"#ff9a9a":"#fff8dc",4)}
function lblCharge(t){
  const u=t-15;
  if(u<3.2){cap("STATIC CHARGE",34,2,"#9fe8ff");cap("BUILDS UP",54,2,"#9fe8ff")}else cap("READY TO SHOCK",34,2,"#ffd686");
  if(u>.8&&u<3.2)cap("- = EXTRA ELECTRONS",78,1,"#9fe8ff");
  if(u>.8){const lv=K(.8,3,u),h=Math.round(100*lv);cap("CHARGE",100,1,"#fff8dc",3);rect(5,112,10,104,ink);rect(6,113,8,102,"#14102a");rect(6,215-h,8,h,lv>.8?"#ff9a5a":"#4fb0ff")}}
function lblDet(t){
  const td=3.08+(t-19)/6*2.94,x0=101-(1-K(3.08,4.28,td))*30;
  cap("EXTREME CLOSE-UP",38,2,"#9fe8ff");
  if(td<4.1){
    rect(x0,130,113-x0,1,"#fff8dc");rect(x0,127,1,7,"#fff8dc");rect(113,127,1,7,"#fff8dc");
    cap("AIR GAP",114,1,"#fff8dc",Math.round((x0+113)/2-13));
    cap("PAW -",134,1,"#9fe8ff",Math.max(4,Math.round(x0-34)));
  }
  if(td>3.5)cap("METAL +",198,1,"#ff9a9a",118);
  if(td>=4.1&&td<4.9)cap("SPARK!",58,3,"#bff6ff");

}
function minus(x,y,c,a=1){cx.globalAlpha=a;rect(x-2,y,5,1,c);cx.globalAlpha=1}
function plus(x,y,c,a=1){cx.globalAlpha=a;rect(x-2,y,5,1,c);rect(x,y-2,1,5,c);cx.globalAlpha=1}
function electron(x,y){glow(x,y,7);oval(x,y,3,3,"#1f4fe0");oval(x,y,2,2,"#7fdcff");rect(x-1,y,3,1,"#fff")}
function hall(t,pan,reach,reco,shock,x,bob,ov,mode){
  backdrop(pan);cx.save();cx.translate(mode?0:pan,0);
  const y=69-6*reach-11*reco+2*Math.sin(t*4)-bob;
  oval(57,282,43,8,"#793e56");oval(56,282,32,4,"#63384e");
  if(stride)for(const side of [-1,1]){
    const [travel,lift]=step(side);
    cx.globalAlpha=.64-lift*.045;
    oval(x+35+side*9+travel,282,11+lift*.4,3+lift*.18,"#3d1f33");
    cx.globalAlpha=1;
  }
  nob(mode?152+pan*.4:155,143,1);
  const h=cat(x,y,reach,reco,shock,t);
  if(ov)ov(x,y);
  cx.restore();return h}
function fg(x){
  poly([[x,320],[x-10,262],[x-30,236],[x-18,270],[x-14,320]],"#1f3b32");
  poly([[x,320],[x+4,250],[x+18,226],[x+16,268]],"#2a4d3c");
  poly([[x-4,320],[x-2,270],[x+8,248],[x+10,300]],"#3a6a4c");
  rect(x-14,296,34,24,"#4a2a3a");rect(x-14,296,34,3,"#8a4a52")}
function cam2(k,z){
  k*=cameraMotion;z=1+(z-1)*cameraMotion;
  cx.save();cx.translate(k*(90-57*z),k*(205-276*z));cx.scale(z,z);rect(-80,-80,340,480,"#b7807c")
}
function walk(t){
  const u=t-5,c=K(0,3.8,u),k=K(3.2,4.9,u);
  WP=u*8;stride=1;cam2(k,1+k*1.45);
  hall(t,(1-c)*55*Math.min(1,cameraMotion),0,0,0,12+10*c,Math.abs(Math.sin(WP))*2.2,null,1);
  fg(210-c*105);cx.restore()}
function micro(u){
  const d=K(.2,.9,u)*(1-K(1.9,2.6,u))+K(2.8,3.2,u)*(1-K(3.5,4,u)),fy=70+114*d;
  rect(-5,-5,200,330,gradient(0,0,0,320,[[0,"#1a1033"],[1,"#07152a"]]));
  cx.globalAlpha=.5;for(let a=0;a<180;a+=12)for(let b=0;b<320;b+=12)rect(a,b,1,1,"#2a3f7a");cx.globalAlpha=1;
  const tp=[];
  cx.fillStyle=lightWash(93,188,119,"rgba(97,77,159,.27)","rgba(47,41,91,0)");
  cx.fillRect(0,66,180,254);
  for(let layer=0;layer<3;layer++){
    for(let i=0;i<18;i++){
      const x=5+i*10+(layer-2)*3,un=x>38&&x<142;
      const root=309+layer*5,t0=214+(i*7%9)+11*(2-layer);
      const tip=un?Math.max(t0,fy+13+layer*2):t0;
      const bd=(un?(i%2?1:-1)*(tip-t0)*.8:0)+Math.sin(u*2+i)*1.5;
      const p=[[x,root],[x+bd*.21,t0+53],[x+bd*.65,(tip+t0)*.5+25],[x+bd,tip]];
      path(p,["#1e1b38","#38203d","#342038"][layer],layer+3);
      path(p,["#484167","#7e445e","#bd6576"][layer],layer+1);
      if(layer===2){
        path([[x-1,root-1],[x+bd*.21-1,t0+53],[x+bd*.65-1,(tip+t0)*.5+25],[x+bd-1,tip]],"#e39891");
        rect(x+bd-1,tip,3,1,"#ffe0b1");
        for(let n=0;n<3;n++)line(x-1+bd*.3,t0+37+n*13,x+2+bd*.3,t0+35+n*13,"#834c68");
        tp.push([x+bd,tip]);
      }
    }
  }
  seed=29173;
  for(let i=0;i<32;i++){
    const x=rng()*180,y=143+rng()*108,drift=3*Math.sin(u*1.9+i);
    cx.globalAlpha=.15+rng()*.25;
    rect(x+drift,y-drift*.6,i%7?1:2,1,i%2?"#e1b5dd":"#86b9fc");
  }
  cx.globalAlpha=1;
  poly([[59,71],[119,71],[119,fy+2],[108,fy+8],[70,fy+7],[58,fy-3]],ink);
  poly([[61,72],[116,72],[116,fy+1],[105,fy+5],[73,fy+5],[61,fy-3]],
    gradient(61,0,117,0,[[0,"#242132"],[.18,"#454158"],[.58,"#353345"],[1,"#191828"]]));
  const compression=Math.max(0,(fy-170)/17), bottom=fy+16-compression*3;
  poly([[53,fy-10],[71,fy-16],[106,fy-16],[126,fy-10],[142,fy],[144,bottom-7],[137,bottom],[117,bottom+2],[66,bottom+2],[45,bottom-1],[37,bottom-7],[37,fy]],ink);
  poly([[55,fy-9],[72,fy-14],[106,fy-14],[126,fy-8],[139,fy],[141,bottom-7],[134,bottom-2],[117,bottom],[66,bottom],[46,bottom-3],[40,bottom-7],[40,fy+1]],
    gradient(72,fy-13,104,bottom,[[0,"#fff7dd"],[.41,"#fbefd8"],[.68,"#e6d6da"],[1,"#a8a6c8"]]));
  path([[50,fy-2],[65,fy-10],[78,fy-11],[93,fy-11]],"#fff8e7",2);
  for(const px of [68,91,115])path([[px-1,bottom-11],[px-3,bottom-6],[px-1,bottom]],"#756a84",2);
  path([[48,bottom-5],[65,bottom-3],[85,bottom-2],[106,bottom-2],[130,bottom-5]],"#c6b6d0");
  for(let e=0;e<14;e++){
    const j=4+e%10,b=e<7?e:e-7,p=e<7?K(2+b*.06,2.9+b*.06,u):K(3.55+b*.06,4.35+b*.06,u);
    const hx=tp[j][0],hy=tp[j][1]-6,dx=52+e*6,dy=fy+12;
    electron(lerp(hx,dx,p),lerp(hy,dy,p)-Math.sin(p*Math.PI)*16)}
  const a=K(2.9,3.4,u);
  for(let k=0;k<5;k++)minus(58+k*17,fy-4,"#2a58ff",a);
  for(let k=0;k<6;k++)plus(50+k*16,253,"#ff9a9a",a);
  cx.fillStyle=lightWash(90,170,190,"rgba(0,0,0,0)","rgba(5,5,20,.55)");cx.fillRect(0,0,180,320)}
function ovl(x,y,a,u){
  cx.globalAlpha=a*.2;oval(x+34,y+76,50,44,"#46a0ff");
  poly([[x+14,y+112],[x+60,y+112],[x+60,y+166],[x+14,y+166]],"#46a0ff");
  poly([[x+20,y+166],[x+54,y+166],[x+54,y+212],[x+20,y+212]],"#46a0ff");cx.globalAlpha=1;
  seed=515;
  for(let i=0;i<34;i++){const r=rng(),q=rng(),k=i<16?[x+34+(r-.5)*80,y+76+(q-.5)*66]:i<26?[x+16+r*44,y+114+q*50]:[x+22+r*30,y+170+q*38];
    minus(Math.round(k[0]),Math.round(k[1]+Math.sin(u*5+i)*1.5),"#9fe8ff",a)}}
function charge(t){
  const u=t-15,zk=1-K(0,1.1,u),walking=u<3.2,a=K(.9,1.5,u)*(1-K(2.6,3.2,u));
  WP=walking?u*6:0;stride=walking?1-K(2.5,3.2,u):0;cam2(zk,1+zk*1.45);
  hall(t,0,K(3,3.9,u)*.55,0,0,22+8*K(0,3.4,u),walking?Math.abs(Math.sin(WP))*1.5:0,a>.01?(x,y)=>ovl(x,y,a,u):null,1);
  cx.restore()}
function det(t){
  const td=3.08+(t-19)/6*2.94;detail(td);
  const off=-(1-K(3.08,4.28,td))*30,a=K(3.3,3.9,td)*(1-K(3.95,4.1,td));
  if(a>.01){
    const x0=101+off;
    for(let i=0;i<6;i++){const ty=140+i*6.5;cx.globalAlpha=a*(.45+.25*Math.sin(td*18+i));
      path([[x0,152],[(x0+113)/2,152+(ty-152)*.3+(ty<152?-3:3)],[113,ty]],"#8fd8ff")}
    cx.globalAlpha=1;
    for(const[px,py]of[[118,144],[121,152],[118,160],[125,166],[123,138],[126,157]])plus(px,py,"#ff9a9a",a)}}
function finale(t){
  const u=t-25,reco=.7*(1-K(0,1.2,u)),sh=.9*(1-K(0,.45,u));
  GY=(u>.6&&u<1.9)?3:0;GX=3*K(2.2,2.8,u)*(1-K(4.45,5,u));
  const reach=.82*K(2.6,4.18,u)-.55*K(4.30,5,u);
  hall(lerp(t,0,K(4.55,5,u)),-3*(1-K(0,5,u)),reach,reco,sh,22-13*reco+3*reach,0,null,0)}

const blue="#9cecff",rose="#ffaeb7";
function atmosphere(a,b,x=90,y=135){
  rect(0,0,180,320,gradient(0,0,160,320,[[0,a],[1,b]]));
  cx.fillStyle=lightWash(x,y,150,"rgba(255,218,220,.19)","rgba(187,160,223,0)");
  cx.fillRect(0,0,180,320);
}
function drifting(u, color="#bbb9ed",top=31,bottom=255){
  seed=81644;
  for(let i=0;i<35;i++){
    const x=4+rng()*172,y=top+rng()*(bottom-top),n=rng(),o=Math.sin(u*1.3+i)*3;
    cx.globalAlpha=.13+n*.32;rect(x+o,y-o,n>.88?2:1,1,color);
  }
  cx.globalAlpha=1;
}
function ice(x,y,s,bitten){
  cx.save();cx.translate(x,y);cx.scale(s,s);
  poly([[-11,0],[11,0],[2,30],[-2,33],[-6,25]],ink);
  poly([[-9,1],[9,1],[0,30]],gradient(-9,0,9,0,[[0,"#d78453"],[.45,"#ffce7a"],[1,"#9b4d46"]]));
  for(let i=0;i<5;i++){
    const y=i*4+2,w=9-y*.28;
    line(-w,y,w*.6,y+4,"#ad654a");
    line(w,y,-w*.7,y+4,"#ef9d5a");
  }
  const outline=bitten?[[-14,1],[-17,-6],[-13,-16],[-7,-20],[0,-20],[3,-14],[11,-13],[14,-7],[12,0],[4,5],[-6,3]]
    :[[-14,1],[-17,-6],[-13,-16],[-7,-20],[4,-21],[12,-16],[16,-8],[13,0],[5,5],[-6,3]];
  const inner=outline.map(([x,y])=>[x*.86,(y+7)*.85-7]);
  poly(outline,ink);
  poly(inner,gradient(-12,-16,16,5,[[0,"#ffe7d5"],[.42,"#ffc1c9"],[.74,"#eb8cae"],[1,"#9f68ad"]]));
  path([[-12,-10],[-8,-16],[-3,-17]],"#fff5d6",2);
  for(const [x,y,c] of [[-7,-9,"#e36597"],[-1,-13,"#d77bb1"],[2,-5,"#fff6e2"],[-8,-3,"#9c76b3"],[6,-8,"#fff6e2"],[0,-1,"#e47190"]])line(x,y,x+2,y+1,c);
  cx.restore();
}
function iceHost(u,retry=false){
  atmosphere("#7869aa","#553957",86,112);
  poly([[0,134],[180,99],[180,246],[0,268]],"#a76d83");
  poly([[0,153],[180,121],[180,176],[0,224]],"#ba8290");
  poly([[0,72],[96,31],[157,97],[0,178]],"#b386a9");
  rect(143,46,27,133,"#5c4069");rect(146,49,21,126,"#d995a2");
  rect(148,54,17,116,"#a36d8c");rect(155,54,2,116,"#d08a99");
  poly([[0,260],[180,242],[180,320],[0,320]],"#654655");
  path([[0,282],[180,265]],"#b07883",2);path([[0,307],[180,296]],"#50384a",2);
  drifting(u,"#ffe5cc");
  const lift=retry?smooth(.28,2.65,u):smooth(.22,1.73,u);
  const bite=retry?3.25:2.0, caught=smooth(bite,bite+.15,u)*(1-smooth(bite+.65,bite+1.8,u));
  const pull=smooth(bite+.04,bite+.37,u), y=69-caught*6+Math.sin(u*3)*1.2;
  const x=34-caught*6, hX=lerp(129,103,lift)+pull*5, hY=lerp(229,156,lift)+pull*15;
  oval(x+35,283,55,12,"#4e324b");oval(x+35,284,34,5,"#432b45");
  cat(x,y,0,caught*.60,caught,u,true);
  elbowLimb([x+53,y+139],[hX-9,hY+12],5.2,4.6);
  elbowLimb([hX-9,hY+12],[hX,hY],4.7,4.1);
  ice(hX,hY-21,1.06,u>bite);
  paw(hX,hY,0,.78);
  if(caught>.10){
    const px=x+32,py=y+41;
    for(const s of [-1,1])path([[px+s*41,py],[px+s*51,py-9],[px+s*57,py+1],[px+s*64,py-8]],blue,2);
    for(let i=0;i<13;i++){
      const a=i*2.399,b=53+(u-bite)*14;
      rect(px+Math.cos(a)*b,py+Math.sin(a)*b,i%3?1:2,2,i%2?blue:"#e6ffff");
    }
  }
}
function palate(u,warm){
  atmosphere("#462d60","#251b42",79,118);
  drifting(u,warm?"#fdb6ad":blue);
  poly([[15,144],[28,116],[53,94],[93,89],[142,101],[167,121],[170,168],[151,198],[131,210],[64,213],[39,195],[22,170]],"#352034");
  poly([[20,145],[34,119],[60,103],[102,97],[139,108],[159,126],[163,163],[145,190],[124,202],[66,205],[44,188],[28,169]],gradient(30,99,140,205,[[0,"#f7a2aa"],[.45,"#b35a85"],[1,"#6a365e"]]));
  poly([[28,149],[48,129],[76,122],[110,122],[145,131],[154,149],[151,167],[136,182],[104,191],[67,186],[47,173]],"#4d284f");
  for(let i=0;i<6;i++){
    const x=45+i*16,y=128-7*Math.sin(i*Math.PI/5);
    poly([[x,y],[x+13,y],[x+12,y+12],[x+9,y+16],[x+3,y+16],[x,y+12]],"#fbe2d5");
    line(x+2,y+3,x+11,y+3,"#fff3df");
  }
  const rise=warm?smooth(.50,2.65,u)*34:0;
  poly([[48,181],[57,165-rise*.55],[74,154-rise],[97,152-rise],[118,157-rise],[131,171-rise*.58],[141,181],[126,192],[83,197],[58,191]],
    gradient(63,153-rise,110,192,[[0,"#f59da7"],[.42,"#e57693"],[1,"#a64b77"]]));
  path([[94,156-rise],[92,168-rise*.6],[95,182-rise*.25]],"#9d4c70");
  if(!warm)ice(103,111+Math.sin(u*2)*2,.82,false);
  const c=warm?"255,164,156":"128,225,255";
  cx.fillStyle=lightWash(100,139,warm?39:58,`rgba(${c},.66)`,`rgba(${c},0)`);
  cx.fillRect(24,76,132,116);
  for(let i=0;i<8;i++){
    const x=72+i*7,y=140+Math.sin(i*.75+u*4)*11;
    if(warm){line(x,y+6,x-2,y,warm?"#ffc4a9":blue);}
    else{line(x-2,y,x+2,y,blue);line(x,y-2,x,y+2,blue);}
  }
}
function vessels(u){
  atmosphere("#542a56","#211d40");
  drifting(u,"#ef90ad");
  const p=smooth(.3,1.35,u), rebound=smooth(2,3.35,u),open=1-p*.56+rebound*.80;
  for(let layer=0;layer<2;layer++){
    const key=layer?1:-1,Y=layer?189:126;
    const sy=x=>Y+Math.sin(x*.027+u*.6+layer)*8;
    const r=x=>11+17*(1-Math.abs(x-90)/96)*open;
    const top=[],bot=[];
    for(let x=-4;x<=184;x+=4){top.push([x,sy(x)-r(x)]);bot.unshift([x,sy(x)+r(x)]);}
    poly(top.concat(bot),layer?"#552248":"#57274f");
    path(top,layer?"#cd6580":"#ad5d88",3);
    path(bot,layer?"#863e64":"#824b76",3);
    path(top.map(([x,y])=>[x,y+4]),"#f3a0ac",1);
    for(let i=0;i<10;i++){
      const x=((i*21+u*(14+rebound*23)*key)%188+188)%188;
      const y=sy(x)+Math.sin(i*2.5+u*2)*r(x)*.55;
      oval(x,y,5.5,3.2,layer?"#eb7991":"#cc749e");
      oval(x-1,y,3.4,1.3,layer?"#9e436d":"#79406d");
      rect(x-3,y-2,3,1,"#ffb2b9");
    }
  }
}
function nerve(u){
  atmosphere("#3f3d72","#25233f");
  drifting(u);
  const outline=[[43,160],[37,144],[40,120],[44,79],[66,103],[97,94],[130,72],[131,117],[143,136],[141,160],[128,179],[136,186],[109,203],[76,203],[56,184]];
  poly(outline,"#232139");
  poly(outline.map(([x,y])=>[90+(x-90)*.93,145+(y-145)*.94]),
    gradient(74,92,117,206,[[0,"#c7bbd6"],[.62,"#817dab"],[1,"#56547d"]]));
  path([[50,134],[65,127],[77,132],[85,143],[94,148],[109,147],[120,141]],"#dcd5e9",3);
  path([[110,179],[93,176],[79,168],[70,152],[67,137],[72,125],[87,132],[96,143],[102,158]],"#463860",4);
  const track=[[115,176],[99,168],[86,154],[83,141],[91,127],[105,117],[121,109]];
  path(track,"#d890d1",2);
  for(let j=0;j<3;j++){
    const q=clamp((u-j*.43-.35)/2.1)*(track.length-1),i=Math.min(track.length-2,Math.floor(q));
    const [x,y]=track[i].map((v,k)=>lerp(v,track[i+1][k],q-i));
    glow(x,y,q>4?17:10);oval(x,y,3,3,"#fff4bf");
  }
  if(u>2.3)for(let i=0;i<5;i++){
    const a=i*.87-2.8,r=15+(u-2.3)*8;
    const x=122+Math.cos(a)*r,y=107+Math.sin(a)*r;
    line(x,y,x+Math.cos(a)*6,y+Math.sin(a)*6,"#ffc1d3",2);
  }
}
function storm(u,v){
  atmosphere("#343760","#151f39");
  const cloudY=93+Math.sin(u*2)*2, flash=v!=="distance"&&(u%2.7>.91&&u%2.7<1.10);
  if(flash){cx.globalAlpha=.4;rect(0,0,180,250,"#c9d0ff");cx.globalAlpha=1;}
  poly([[0,220],[24,193],[44,211],[72,180],[95,212],[122,200],[145,183],[180,213],[180,320],[0,320]],"#303953");
  poly([[0,248],[34,229],[66,244],[111,222],[155,232],[180,215],[180,320],[0,320]],"#222b45");
  for(let j=0;j<9;j++)oval(21+j*18,cloudY+Math.sin(j*2)*10,28,18+j%3*4,j%2?"#565376":"#47486c");
  oval(95,cloudY-17,62,22,"#575477");oval(81,cloudY-24,43,14,"#686084");
  seed=451;
  for(let i=0;i<68;i++){
    const x=rng()*190,y=120+((rng()*160+u*49)%160);
    line(x,y,x-4,y+9,i%4?"#596a8e":"#8b9fcc");
  }
  const surge=smooth(.6,1.0,u);
  if(v==="sound"||v==="race"||v==="thunder"||v==="distance"){
    for(let j=0;j<4;j++){
      const r=(20+u*(v==="race"?22:15)+j*26)%101;
      const pts=[];for(let k=0;k<20;k++){const a=-.27+k*.105;pts.push([65+Math.cos(a)*r,155+Math.sin(a)*r]);}
      if(r>13)path(pts,j%2?"#91b1ff":"#787adb",2);
    }
  }
  if(flash||v==="light"||v==="race"){
    const pts=[[97,106],[89,133],[105,132],[84,171],[95,167],[77,205]];
    path(pts,"#5878eb",6);path(pts,"#c8e4ff",3);path(pts,"#fff8cf");
    path([[96,144],[124,145],[134,161]],"#b8deff",2);
    if(v==="race"){
      path([[100,132],[157,127]],"#fff6b6",2);rect(156,124,5,7,"#ffe4a0");
    }
  }
  if(v==="distance"){
    path([[27,234],[153,234]],"#c5c1ec");rect(27,230,1,9,blue);rect(153,230,1,9,blue);
    rect(52+surge*76,232,4,5,"#ffeebd");
  }
  poly([[138,268],[155,246],[176,263],[176,292],[137,292]],"#1b2439");
  rect(151,269,11,10,"#d2a386");rect(156,269,1,10,"#926a80");
}
function stormHost(u,closing){
  const beat=closing?2.0:1.05;
  const hit=closing?smooth(beat,beat+.12,u)*(1-smooth(beat+.28,beat+1,u)):0;
  const flash=smooth(.88,.93,u)*(1-smooth(.98,1.15,u));
  atmosphere("#544866","#302c47");
  cx.save();cx.beginPath();cx.rect(27,26,126,163);cx.clip();
  cx.translate(23,16);cx.scale(.75,.70);storm(u,closing?"thunder":"storm");
  cx.restore();
  for(const [x,y,w,h] of [[19,22,142,5],[19,188,142,8],[19,21,7,171],[154,21,7,172],[88,27,5,162],[25,104,130,4]]){
    rect(x-2,y-2,w+4,h+4,"#211f34");rect(x,y,w,h,"#786377");
    rect(x+1,y+1,Math.max(1,w-2),1,"#9c7889");
  }
  poly([[0,0],[32,0],[35,46],[26,106],[24,185],[5,197],[0,194]],"#393149");
  poly([[0,0],[12,0],[16,67],[9,142],[0,178]],"#67526d");
  poly([[149,0],[180,0],[180,199],[170,187],[162,132],[154,81]],"#42344e");
  poly([[164,0],[175,0],[172,74],[179,172],[174,185],[163,102]],"#695570");
  rect(0,240,180,80,"#403349");
  poly([[0,274],[180,257],[180,320],[0,320]],"#58435a");
  line(0,276,180,260,"#8a6478");
  cx.globalAlpha=.60;oval(90,282,58,11,"#251e34");cx.globalAlpha=1;
  if(flash>.03){
    cx.globalAlpha=flash*.31;
    poly([[27,192],[149,192],[180,260],[16,278]],"#aab8f2");
    cx.globalAlpha=1;
  }
  const read=smooth(.26,.75,u)*(1-smooth(1.72,2.4,u));
  const x=54+hit*5,y=69-hit*9-1.4*Math.sin(u*2);
  GX=closing?Math.round(-read*2):Math.round(read*3);
  GY=closing?0:Math.round(-2*read);
  cat(x,y,closing?hit*.19:.14*read,hit*.8,hit,u+(closing?.36:0));
  if(hit>.03){
    cx.globalAlpha=hit;
    for(const side of [-1,1]){
      const a=x+35+52*side,b=y+69;
      path([[a,b],[a+6*side,b-8],[a+11*side,b-2],[a+17*side,b-12]],"#dfdcfd",2);
    }
    cx.globalAlpha=1;
  }
}
function host(u,visual){
  atmosphere("#7c699c","#473853");
  poly([[0,121],[180,75],[180,264],[0,243]],"#ab7c97");
  poly([[0,132],[180,82],[180,99],[0,157]],"#bc8ea4");
  rect(0,258,180,62,"#60455f");line(0,278,180,269,"#9b6b8b");
  const wave=visual==="reveal"?smooth(.3,1.55,u)*(1-smooth(4,4.9,u)):.08;
  const x=54,y=64+Math.sin(u*3)*1.3;
  drifting(u);
  oval(88,281,62,9,"#4c344f");
  cat(x,y,wave,0,0,u);
  if(visual==="question"||visual==="reveal"){
    const g=visual==="reveal"?"#fff0c7":"#c4ecff";
    for(let i=0;i<7;i++){
      const a=i*6.283/7,r=45+Math.sin(u*2)*4;
      const x=93+Math.sin(a)*r,y=117+Math.cos(a)*r;
      if(x>125||y<77){line(x-3,y,x+3,y,g);line(x,y-3,x,y+3,g);}
    }
  }
}
function lit(hex,n){
  const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  return "#" + rgb.map(c=>Math.round(n<0?c*(1+n):c+(255-c)*n).toString(16).padStart(2,"0")).join("");
}
function stageBackground(art,u){
  const {palette:p,layout}=art;
  rect(0,0,180,320,gradient(0,0,177,290,[[0,lit(p.sky,-.3)],[.54,p.sky],[1,p.horizon]]));
  cx.fillStyle=lightWash(72+8*Math.sin(u*.5),130,160,p.light+"48",p.light+"00");
  cx.fillRect(0,0,180,320);
  const scroll=Math.sin(u*.65)*4*cameraMotion;
  if(layout==="space"){
    seed=2312;
    for(let i=0;i<88;i++){
      const x=rng()*180,y=rng()*302,size=rng();
      cx.globalAlpha=.12+size*.54+Math.sin(i*2+u)*.09;
      rect(x+scroll*size,y,size>.91?2:1,size>.965?2:1,i%3?p.light:lit(p.horizon,.48));
    }
    cx.globalAlpha=1;
  }else if(layout==="outdoor"){
    for(let j=0;j<3;j++){
      const pts=[[-30,320]];
      for(let x=-30;x<=210;x+=12)pts.push([x,219+j*17+Math.sin(x*.047+j*1.8)*12+Math.cos(x*.08+j)*6+scroll*j]);
      pts.push([210,320]);
      poly(pts,lit(j?p.floor:p.horizon,-j*.12));
    }
  }else if(layout==="cutaway"){
    cx.globalAlpha=.38;
    for(let x=1;x<180;x+=12)for(let y=19;y<260;y+=12)rect(x+scroll,y,1,1,p.light);
    cx.globalAlpha=.22;
    for(let y=91;y<236;y+=36)path([[11,y],[19,y],[19,y-8],[164,y-8],[164,y]],p.horizon);
    cx.globalAlpha=1;
  }else{
    const back=layout==="lab"?p.sky:p.horizon;
    for(let i=-1;i<5;i++){
      const x=i*46+scroll;
      poly([[x,58],[x+39,49],[x+39,214],[x,228]],lit(back,i%2?-.15:-.05));
      path([[x+2,225],[x+2,60],[x+37,52]],lit(back,.20));
      if(layout==="lab"){
        rect(x+7,112,27,75,lit(back,-.38));
        rect(x+8,113,26,2,lit(p.horizon,.12));
        for(let j=0;j<6;j++)rect(x+10,125+j*8,1+j%3,1,lit(p.light,-.28));
      }
    }
    poly([[0,224],[180,205],[180,320],[0,320]],p.floor);
    path([[0,225],[180,207]],lit(p.floor,.26),2);
    for(let i=-2;i<7;i++)line(i*43,320,66+i*12,214,lit(p.floor,-.19));
    cx.globalAlpha=.16;poly([[12,43],[39,37],[139,253],[101,262]],p.light);cx.globalAlpha=1;
  }
  drifting(u,p.light,51,253);
}
function traced(pts,t){
  if(t>=1)return pts;
  const n=pts.slice(1).map(([x,y],i)=>Math.hypot(x-pts[i][0],y-pts[i][1]));
  let d=n.reduce((a,b)=>a+b,0)*t;
  const out=[pts[0]];
  for(let i=0;i<n.length;i++){
    if(d>=n[i]){d-=n[i];out.push(pts[i+1]);}
    else {out.push(pts[i].map((v,j)=>lerp(v,pts[i+1][j],d/n[i])));break;}
  }
  return out;
}
function glint(x,y,w,h,color,accent){
  poly([[x,y-h/2],[x+w*.10,y-h*.13],[x+w/2,y],[x+w*.10,y+h*.13],[x,y+h/2],[x-w*.10,y+h*.13],[x-w/2,y],[x-w*.10,y-h*.13]],color);
  rect(x-1,y-1,2,2,accent);
}
function drawObject(o,u,pan){
  const z=o.depth??0,phase=u*(o.rate||1)*Math.PI*2+(o.phase||0);
  const dx=o.dx||0,dy=o.dy||0;
  let x=o.x+pan*z,y=o.y,w=o.w||16,h=o.h||16;
  const color=o.color||"#AFCDEA",accent=o.accent||color;
  let alpha=1;
  if(o.motion==="float"){x+=Math.sin(phase)*dx;y+=Math.cos(phase)*(dy||3);}
  if(o.motion==="slide"){const p=smooth(.24,Math.min(4.9,.42+2.7/(o.rate||1)),u);x+=p*dx;y+=p*dy;}
  if(o.motion==="orbit"){x+=Math.cos(phase)*(dx||9);y+=Math.sin(phase)*(dy||7);}
  if(o.motion==="pulse"){const p=1+Math.sin(phase)*.17;w*=p;h*=p;}
  if(o.motion==="flicker")alpha=.57+.43*(.5+.5*Math.sin(phase+Math.cos(phase*.49)*1.9));
  cx.globalAlpha=alpha;
  const film=gradient(x-w*.39,y-h*.41,x+w*.37,y+h*.43,
    [[0,lit(accent,.18)],[.42,color],[1,lit(color,-.34)]]);
  if(viralMode==="blocks"&&(o.type==="rect"||o.type==="ellipse")){
    const d=clamp(w*.16,2,12);
    pixelBox(x-w/2,y-h/2,w,h,d,sceneColor(color),sceneColor(lit(color,-.4)),sceneColor(lit(accent,.25)));
  }else if(viralMode==="clay"&&o.type==="rect"){
    roundedBox(x-w/2,y-h/2,w,h,Math.min(w,h)*.25,film);
  }else if(viralMode==="clay"&&o.type==="ellipse"){
    smoothOval(x,y,w/2,h/2,film);
  }else if(viralMode==="sketch"&&(o.type==="rect"||o.type==="ellipse"||o.type==="poly")){
    const outline="#504D47";
    if(o.type==="rect") contour([[x-w/2,y-h/2+1],[x+w/2,y-h/2],[x+w/2+1,y+h/2],[x-w/2,y+h/2-1]],"#FFFDF5",outline,1.55);
    else if(o.type==="ellipse") smoothOval(x,y,w/2,h/2,"#FFFDF5",outline,1.55);
    else if(Array.isArray(o.points)) contour(o.points.map(([a,b])=>[x+a,y+b]),"#FFFDF5",outline,1.55);
  }else if(o.type==="rect"){
    rect(x-w/2-1,y-h/2-1,w+2,h+2,lit(color,-.58));
    rect(x-w/2,y-h/2,w,h,film);
    rect(x-w/2,y-h/2,w,1,lit(accent,.32));
  }else if(o.type==="ellipse"){
    oval(x,y,w/2+.9,h/2+.9,lit(color,-.57));
    oval(x,y,w/2,h/2,film);
    if(w>11&&h>9)oval(x-w*.16,y-h*.22,w*.17,Math.max(1,h*.055),lit(accent,.38));
  }else if(o.type==="poly"&&Array.isArray(o.points)){
    const pts=o.points.map(([a,b])=>[x+a,y+b]);
    poly(pts,film);
    path(pts.concat([pts[0]]),lit(color,-.39),2);
    if(pts.length>2)line(...pts[0],...pts[1],lit(accent,.29));
  }else if((o.type==="line"||o.type==="arrow")&&Array.isArray(o.points)){
    let pts=o.points.map(([a,b])=>[x+a,y+b]);
    if(o.motion==="trace")pts=traced(pts,smooth(.18,Math.min(4.8,.50+2.1/(o.rate||1)),u));
    const thick=clamp(w,1,6);
    if(viralMode==="sketch") stroke(pts,"#504D47",thick);
    else {
      path(pts,lit(color,-.38),thick+2);
      path(pts,color,thick);
    }
    if(o.type==="arrow"&&pts.length>1){
      const a=pts.at(-2),b=pts.at(-1),theta=Math.atan2(b[1]-a[1],b[0]-a[0]),r=5+thick;
      if(Math.hypot(b[0]-a[0],b[1]-a[1])>.3){
        const tip=[b,[b[0]-r*Math.cos(theta-.53),b[1]-r*Math.sin(theta-.53)],[b[0]-r*Math.cos(theta+.53),b[1]-r*Math.sin(theta+.53)]];
        if(viralMode==="sketch") contour(tip,"#504D47");
        else poly(tip,accent);
      }
    }
  }else if(o.type==="sprite"&&o.pixels&&o.colors){
    const a=w/o.pixels[0].length,b=h/o.pixels.length;
    o.pixels.forEach((row,j)=>[...row].forEach((c,i)=>{
      if(c==="."||!o.colors[c])return;
      const l=Math.round(x-w/2+i*a),top=Math.round(y-h/2+j*b);
      const r=Math.round(x-w/2+(i+1)*a),bottom=Math.round(y-h/2+(j+1)*b);
      rect(l,top,r-l,bottom-top,o.colors[c]);
    }));
  }else if(o.type==="star"){
    cx.fillStyle=lightWash(x,y,Math.max(w,h)*1.15,accent+"55",color+"00");cx.fillRect(x-w*2,y-h*2,w*4,h*4);
    glint(x,y,w,h,color,accent);
  }else if(o.type==="pulse"){
    const a=(u*(o.rate||1)*.4+(o.phase||0)/6.283)%1;
    for(let i=0;i<3;i++){
      const r=(a+i/3)%1,pts=[];
      for(let j=0;j<=32;j++){const t=j/32*Math.PI*2;pts.push([x+Math.cos(t)*w*(.16+r*.39),y+Math.sin(t)*h*(.16+r*.39)]);}
      cx.globalAlpha=(1-r)*alpha;path(pts,i%2?color:accent,2);
    }
  }
  cx.globalAlpha=1;
}
function generated(art,u){
  stageBackground(art,u);
  const pan=(art.camera==="pan"?(u/5-.5)*15:art.camera==="drift"?Math.sin(u*1.1)*7:0)*cameraMotion;
  const zoom=art.camera==="push"?1+smooth(0,5,u)*.11*cameraMotion:1;
  const ordered=art.objects.slice().sort((a,b)=>(a.depth||0)-(b.depth||0));
  cx.save();
  cx.translate(-90*(zoom-1),-147*(zoom-1));
  cx.scale(zoom,zoom);
  for(const o of ordered)if((o.depth||0)<=0)drawObject(o,u,pan);
  if(art.cat!=="none"){
    const x=({left:20,center:56,right:102}[art.cat]??56)+pan*.49;
    const shock=art.action==="react"?smooth(2.05,2.25,u)*(1-smooth(3,4,u)):0;
    const pose=smooth(.37,1.55,u)*(1-smooth(4.55,5,u));
    const reach=art.action==="point"?pose*.78:art.action==="look"?pose*.14:.05;
    const y=64+Math.sin(u*3)*1.2-shock*8;
    cx.globalAlpha=.74;oval(x+35,281,43,8,lit(art.palette.floor,-.40));cx.globalAlpha=1;
    GX=art.action==="look"||art.action==="point"?Math.round(pose*3):0;
    GY=art.action==="look"?Math.round(pose*-2):0;
    cat(x,y,reach,shock*.8,shock,u);
  }
  for(const o of ordered)if((o.depth||0)>0)drawObject(o,u,pan);
  cx.restore();
  cx.fillStyle=lightWash(90,143,194,"#16142200","#14102372");cx.fillRect(0,0,180,320);
}
function rainBackdrop(top, bottom, u, specks="#90d4ec"){
  rect(0,0,180,320,gradient(0,35,180,275,[[0,top],[1,bottom]]));
  drifting(u*5,specks,51,242);
}
function waterBands(y,u){
  const waves=offset=>Array.from({length:24},(_,i)=>[i*8,y+offset+Math.sin(i*.63+u*13)*2]);
  poly(waves(0).concat([[184,320],[0,320]]),gradient(0,y,0,286,[[0,"#228da780"],[.33,"#2a648aa8"],[1,"#202d51"]]));
  path(waves(1),"#83e6e9",2);
  path(waves(5),"#407fa8");
  for(let i=0;i<18;i++){
    const x=(i*43+u*29)%180, ny=y+12+(i*13)%111;
    rect(x,ny,5+i%4*5,1,i%3?"#4b8ea6":"#79bec5");
  }
}
function bubble(x,y,r){
  oval(x,y,r,r,"#6cbfcf");
  oval(x+.5,y+.5,Math.max(1,r-1),Math.max(1,r-1),"#386b91");
  rect(x-r*.55,y-r*.55,r>3?2:1,1,"#e3f9ef");
}
function littleCreases(x,y,amount,spread=1){
  if(amount<.01)return;
  cx.globalAlpha=amount;
  for(let i=0;i<4;i++){
    const k=y+i*4*spread,j=i%2?3:0;
    path([[x-9*spread+j,k],[x-5*spread+j,k-1],[x-2*spread,k-1],[x+3*spread,k],[x+6*spread-j,k],[x+8*spread-j,k-1]],"#944e68");
    path([[x-7*spread+j,k+2],[x-4*spread+j,k+1],[x-spread,k+1],[x+2*spread,k+2]],"#ffe0b5");
  }
  cx.globalAlpha=1;
}
function dunkFinger(x,y,length,width,fold){
  const outline=[[x,y],[x+width,y],[x+width+1,y+length-16],[x+width-2,y+length-7],
    [x+width-8,y+length-1],[x+7,y+length],[x+2,y+length-4],[x-1,y+length-12]];
  poly(outline,gradient(x,y,x+width,y+7,[[0,"#994a65"],[.23,"#ed9a86"],[.42,"#ffc9a4"],[.74,"#d27b79"],[1,"#954f69"]]));
  path(outline,"#653957",1);
  path([[x+4,y+8],[x+4,y+length-14],[x+7,y+length-7]],"#ffceac",2);
  path([[x+5,y+length-3],[x+width-9,y+length-2],[x+width-3,y+length-9]],"#c36e7b",2);
  littleCreases(x+width/2,y+length-21,fold,.84);
}
function bath(u){
  rainBackdrop("#28334f","#18263d",u);
  poly([[0,94],[180,78],[180,174],[0,192]],"#2d4c66");
  for(let i=0;i<6;i++)line(i*36,92,i*36,175,"#375872");
  const d=smooth(.04,.39,u)*37, fold=smooth(.45,.88,u);
  const waterY=154;
  poly([[0,152],[21,141],[146,136],[180,142],[180,320],[0,320]],"#16354e");
  path([[0,152],[21,141],[146,136],[180,142]],"#75c4cd",3);
  for(const [x,y,l,w] of [[110,63,85,28],[41,57,83,24],[64,53,101,25],[88,55,98,26]]){
    dunkFinger(x,y+d,l,w,fold);
  }
  const wrist=[[59,-4],[55,23+d],[51,39+d],[43,55+d],[40,67+d],[43,80+d],
    [60,83+d],[75,80+d],[92,85+d],[109,85+d],[125,89+d],[135,82+d],
    [136,64+d],[128,48+d],[116,35+d],[109,21+d],[107,-4]];
  poly(wrist,gradient(41,55+d,136,70+d,[[0,"#b96576"],[.22,"#efa68a"],[.46,"#f9bc98"],[.72,"#e39183"],[1,"#b65f75"]]));
  path(wrist.slice(0,6),"#914e68",2);
  path(wrist.slice(10),"#914e68",2);
  path([[64,14+d],[63,30+d],[59,44+d],[52,58+d],[49,70+d]],"#f7bc9c",2);
  waterBands(waterY,u);
  for(let i=0;i<22;i++){
    const x=14+(i*53)%151,y=157+((i*19+(1-u)*143)%83);
    bubble(x,y,1+i%5);
  }
  for(let i=0;i<6;i++){
    const a=(u*4+i/6)%1, x=43+i*18+a*9;
    if(u>.19)rect(x,147-a*15,2,4,"#a0e1e6");
  }
}
function nerveSkin(u){
  rainBackdrop("#33254d","#182a45",u,"#c692df");
  const silhouette=[[49,228],[50,142],[53,108],[63,81],[81,67],[101,65],[116,71],
    [129,86],[134,108],[130,136],[119,167],[116,228]];
  poly(silhouette,gradient(51,112,129,129,[[0,"#7d4a79"],[.32,"#bd6587"],[.62,"#864872"],[1,"#63375d"]]));
  path(silhouette,"#ffc3a5",3);
  path([[55,220],[56,148],[61,111],[71,88],[84,76],[103,75],[119,87],[126,109]],"#dfa091",2);
  const tracks=[
    [[81,225],[84,187],[81,164],[88,144],[78,126],[72,102],[75,90]],
    [[88,224],[91,187],[89,166],[96,143],[96,114],[102,100],[100,83]],
    [[93,225],[96,185],[96,169],[108,152],[111,128],[121,112],[120,102]]
  ];
  for(let i=0;i<tracks.length;i++){
    const route=tracks[i];
    path(route,"#64366a",9);path(route,"#e3a0df",3);
    for(let j=0;j<2;j++){
      const head=traced(route,(1.96-u*1.67+(i+j*.8)*.15)%1).at(-1);
      glow(...head,13);
      oval(...head,3,3,"#fff1bb");
    }
    glint(...route.at(-1),7,9,"#fac996","#fff5c2");
  }
  for(let i=0;i<7;i++){
    const x=26+(i*23)%127,y=63+(i*13)%31;
    if(x<61||x>118)bubble(x,y+Math.sin(i+u*5)*4,2+i%3);
  }
}
function constrict(u){
  rainBackdrop("#391d42","#211b3c",u,"#d988a5");
  const narrowing=smooth(.12,.74,u), center=x=>148+Math.sin(x*.025+u*3)*12;
  const width=x=>32-24*narrowing*Math.exp(-((x-90)**2)/2150);
  const edge=(side,outer=0)=>Array.from({length:48},(_,i)=>{
    const x=-4+i*4;
    return [x,center(x)+side*(width(x)+outer)];
  });
  const top=edge(-1), bottom=edge(1);
  poly(edge(-1,10).concat(edge(1,10).reverse()),"#853b65");
  poly(top.concat(bottom.slice().reverse()),gradient(0,105,0,190,[[0,"#691f50"],[.52,"#8a365b"],[1,"#4e254b"]]));
  path(top,"#efa0ac",3);path(bottom,"#e07d9b",3);
  path(edge(-1,7),"#cc628a",2);path(edge(1,7),"#a95882",2);
  for(let i=0;i<15;i++){
    const x=((i*23+u*(167-narrowing*32))%198)-9;
    const y=center(x)+Math.sin(i*2.6+u*7)*Math.max(2,width(x)-6)*.78;
    const r=width(x)<12?4.2:5.4;
    oval(x,y,r+1,3.4,"#653151");oval(x-.4,y-.6,r,2.7,"#ec738e");oval(x,y,2.4,1,"#a64b73");
    rect(x-3,y-2,3,1,"#ffd0c4");
  }
  if(narrowing>.03){
    cx.globalAlpha=narrowing;
    for(const side of [-1,1]){
      const a=center(90)+side*(width(90)+18),b=a+side*14;
      path([[90,b],[90,a],[85,a+side*5]],"#f6afac",2);
      line(90,a,95,a+side*5,"#f6afac");
    }
    cx.globalAlpha=1;
  }
}
function wrinkles(u){
  rainBackdrop("#303450","#202c49",u);
  const p=smooth(.11,.85,u), tip=77+p*7;
  const outline=[[41,263],[37,181],[39,134],[45,108],[57,91],[73,tip+1],[92,tip],[110,tip+4],
    [128,tip+15],[139,110],[143,134],[137,166],[128,193],[130,263]];
  poly(outline,gradient(45,103,137,183,[[0,"#ffe0b0"],[.31,"#eda68a"],[.52,"#d88983"],[.79,"#b96678"],[1,"#955775"]]));
  path(outline,"#684360",2);
  path([[42,183],[45,138],[51,115],[63,97],[76,tip+7],[93,tip+7]],"#ffe0b6",3);
  path([[136,132],[131,160],[122,189],[124,223]],"#b6687c",3);
  for(let i=0;i<8;i++){
    const y=99+i*10+p*i*.57, x=63+Math.sin(i*.63)*5, span=54-Math.abs(3-i)*5;
    const fold=Array.from({length:13},(_,j)=>{
      const along=j/12;
      const curve=Math.sin(along*Math.PI)*(-3-p*(2+i%3));
      const uneven=Math.sin(along*Math.PI*2+i*.91)*p*2*Math.sin(along*Math.PI);
      return [x+span*along,y-along*(3+i%4)+curve+uneven];
    });
    path(fold,"#c7797e");
    cx.globalAlpha=p;
    path(fold.map(([a,b])=>[a,b+3]),"#ffcfaa",2);
    path(fold,"#924963",2);
    cx.globalAlpha=1;
  }
  for(let i=0;i<9;i++){
    const x=23+i*17,y=93+(i*37+u*44)%126;
    if(x<39||x>140)bubble(x,y,2+i%4);
  }
}
function wetGrip(u){
  rainBackdrop("#203b52","#1c2943",u);
  const grip=smooth(.26,.65,u), slip=Math.sin(u*23)*(1-grip)*4;
  const body=[[78,98],[92,83],[112,79],[129,89],[138,111],[132,147],[111,166],[93,179],[72,174],[63,154],[66,120]]
    .map(([x,y])=>[x+slip,y+slip*.5]);
  poly(body,gradient(66,90,128,144,[[0,"#b8ebc9"],[.28,"#79aeb4"],[.64,"#456f9b"],[1,"#303855"]]));
  path(body.concat([body[0]]),"#1b283e",3);
  path(body.slice(0,4),"#bbebd8",2);
  for(const [x,y,r] of [[96,102,4],[112,128,3],[101,151,2],[118,105,2],[81,122,2]])bubble(x+slip,y+slip*.5,r);
  const x=grip*29;
  const thumb=[[-4,174],[19,151],[33+x,129],[47+x,126],[54+x,133],[51+x,144],[41+x,156],[38,183],[17,220],[-4,220]];
  const fingers=[[181,207],[152,196],[136,179],[124-x*.65,169],[119-x*.65,159],[121-x*.65,151],[129-x*.65,147],
    [143-x*.53,155],[160-x*.28,140],[181,134]];
  for(const hand of [thumb,fingers]){
    poly(hand,gradient(42,135,101,204,[[0,"#ffd1a6"],[.34,"#edab8f"],[.75,"#bb6579"],[1,"#995878"]]));
    path(hand,"#74415e",2);
  }
  path([[32+x,132],[47+x,128],[51+x,134]],"#ffe5bd",2);
  path([[122-x*.65,152],[130-x*.65,150],[142-x*.53,157]],"#ffe5bd",2);
  littleCreases(44+x,136,grip,.55);littleCreases(129-x*.65,156,grip,.52);
  for(let i=0;i<10;i++){
    const t=(i*.17+u*2.1)%1;
    const dx=(i%2?1:-1)*(9+t*24),dy=t*32;
    if(u>.21)line(102+dx,110+(i*13)%55+dy,104+dx,113+(i*13)%55+dy,"#97e1df");
  }
  if(grip>.84)glint(132,77,16,21,"#b6e8d8","#fff1bb");
}
const rainLetters={
  R:["110","101","110","101","101"], A:["010","101","111","101","101"],
  I:["111","010","010","010","111"], N:["101","111","111","111","101"],
  M:["101","111","111","101","101"], O:["010","101","101","101","010"],
  D:["110","101","101","101","110"], E:["111","100","110","100","111"]
};
function rainMode(u){
  rainBackdrop("#252042","#161d36",u);
  const unlock=smooth(.08,.5,u);
  for(let i=0;i<61;i++){
    const x=(i*43-u*22)%190,y=47+((i*19+u*215)%228);
    line(x,y,x-3,y+7,i%4?"#415990":"#71a7bb");
  }
  const panel=[[19,53],[34,38],[146,38],[161,53],[161,93],[147,107],[33,107],[19,93]];
  poly(panel,"#253450");
  poly([[26,54],[37,44],[144,44],[154,54],[154,91],[144,101],[37,101],[26,91]],"#171d36");
  path(panel.concat([panel[0]]),unlock>.85?"#8cddd2":"#59719c",2);
  path([[36,41],[143,41]],"#bde7d7");
  cx.globalAlpha=.49+unlock*.51;
  for(const [row,word] of ["RAIN","MODE"].entries()){
    [...word].forEach((letter,i)=>rainLetters[letter].forEach((bits,j)=>[...bits].forEach((bit,k)=>{
      if(bit==="1")rect(58+i*17+k*4,50+row*22+j*3,4,3,row?"#f7c79f":"#a8e7d4");
    })));
  }
  cx.globalAlpha=1;
  oval(89,256,57,13,"#263356");oval(88,255,43,3,"#61708d");
  cx.save();
  cx.translate(27,90);
  cx.scale(.70,.67);
  cat(54,32-Math.sin(u*11)*2,unlock*.12,0,0,u*5);
  cx.restore();
  for(let i=0;i<9;i++){
    const x=18+i*18,y=143+(u*151+i*15)%99;
    if(x<53||x>125)glint(x,y,4+i%3*2,7+i%3*3,"#8fb6ce","#c3edf0");
  }
  for(let i=0;i<2;i++){
    const x=28+i*125,y=113+Math.sin(u*11+i)*7;
    glint(x,y,12,16,"#fde6aa","#fff1b8");
  }
}
const sequence={
  freeze:["icecream","palate","vessels","nerve","warm","bite"],
  static:["door","walk","electrons","charge","spark","retry"],
  lightning:["storm","light","sound","race","distance","thunder"],
  custom:["host","question","host","reveal","host","reveal"]
};
const pictures={
  bath:u=>bath(u/5),nerveskin:u=>nerveSkin(u/5),constrict:u=>constrict(u/5),
  wrinkles:u=>wrinkles(u/5),wetgrip:u=>wetGrip(u/5),rainmode:u=>rainMode(u/5),
  icecream:u=>iceHost(u),palate:u=>palate(u,false),vessels,nerve,warm:u=>palate(u,true),bite:u=>iceHost(u,true),
  door:u=>wide(Math.min(u*.69,2.96)),walk:u=>walk(u+5),electrons:micro,charge:u=>charge(15+u*.78),
  spark:u=>det(19+u*1.18),retry:u=>finale(25+u)
};
for(const key of sequence.lightning)pictures[key]=u=>storm(u,key);
pictures.storm=u=>stormHost(u,false);
pictures.thunder=u=>stormHost(u,true);
for(const key of ["host","question","reveal"])pictures[key]=u=>host(u,key);
window.installVoicePictures = function (createPictures) {
  Object.assign(pictures, createPictures({
    context: () => cx, backdrop, cat, paw, elbowLimb, atmosphere, drifting,
    rect, oval, poly, path, line, gradient, lightWash, cap, smooth,
    gaze(x,y) { GX=x; GY=y; },
  }));
};
function boardFinish() {
  cx.strokeStyle="rgba(101,94,79,.15)";
  cx.lineWidth=.55;
  cx.beginPath();
  for(let x=12;x<180;x+=12){
    cx.moveTo(x,0);cx.lineTo(x,320);
  }
  for(let y=12;y<320;y+=12){
    cx.moveTo(0,y);cx.lineTo(180,y);
  }
  cx.stroke();
  stroke([[7,39],[7,16],[26,16]],"#756E60",1);
  stroke([[151,16],[173,16],[173,39]],"#756E60",1);
}
function skeletonFinish(time) {
  cx.fillStyle="rgba(120,252,219,.26)";
  for(let i=0;i<10;i++){
    cx.fillRect(15,61+i*17,9-i%3*2,1);
    cx.fillRect(157,55+i*17,7+i%2*3,1);
  }
  const color="rgba(160,255,239,.72)";
  stroke([[9,78],[9,35],[33,35]],color,1);
  stroke([[149,35],[171,35],[171,78]],color,1);
  stroke([[9,245],[9,269],[33,269]],color,1);
  stroke([[149,269],[171,269],[171,245]],color,1);
  const scanY=37+time*32%230;
  cx.fillStyle="rgba(116,255,227,.19)";
  cx.fillRect(9,scanY,162,2);
}
function comicFinish(u) {
  cx.fillStyle="rgba(48,11,38,.21)";
  cx.beginPath();
  for(let row=0;row<31;row++)for(let col=0;col<9;col++){
    const x=col*6.3+(row%2?3:0);
    const y=37+row*7.1;
    const r=Math.max(.2,2.4-col*.32)*(.65+(row%3)*.15);
    cx.rect(x,y,r,r);
    cx.rect(180-x-r,y+3,r,r);
  }
  cx.fill();
  const push=smooth(.2,.4,u)*(1-smooth(.7,1.3,u));
  for(let i=0;i<18;i++){
    const a=i*Math.PI/9+.095;
    const dx=Math.cos(a),dy=Math.sin(a);
    const out=Math.min(94/Math.abs(dx),155/Math.abs(dy));
    const from=[90+dx*out,153+dy*out];
    const to=[90+dx*(out-13-push*28-(i%4)*2),153+dy*(out-13-push*28-(i%4)*2)];
    contour([from,[from[0]+dy*2.9,from[1]-dx*2.9],to],i%2?"rgba(50,8,32,.48)":"rgba(255,246,230,.8)");
  }
}
function tapeFinish(time) {
  cx.fillStyle=lightWash(89,128,182,"rgba(50,5,17,0)","rgba(18,3,13,.76)");
  cx.fillRect(0,0,180,320);
  const white="rgba(255,216,199,.6)";
  stroke([[12,52],[12,31],[32,31]],white,1);
  stroke([[148,31],[168,31],[168,52]],white,1);
  stroke([[12,267],[12,286],[32,286]],white,1);
  stroke([[148,286],[168,286],[168,267]],white,1);
  smoothOval(18,42,2,2,Math.floor(time*1.5)%2?"#EE3C56":"#913448");
  const trackingY=Math.floor(time*55)%320;
  cx.fillStyle="rgba(236,128,127,.13)";
  cx.fillRect(0,trackingY,180,3);
  cx.fillRect(0,trackingY+4,180,1);
}
function voxelFinish() {
  cx.fillStyle="rgba(20,29,40,.17)";
  for(let x=1;x<180;x+=9){
    cx.fillRect(x,277,1,43);
    if(x%4===1) cx.fillRect(x+3,281,5,5);
  }
  for(let y=283;y<320;y+=9) cx.fillRect(0,y,180,1);
}
function clayFinish() {
  cx.fillStyle=lightWash(77,109,219,"rgba(255,225,213,0)","rgba(40,19,48,.27)");
  cx.fillRect(0,0,180,320);
}
const finishLook={sketch:boardFinish,xray:skeletonFinish,comic:comicFinish,noir:tapeFinish,blocks:voxelFinish,clay:clayFinish};
window.paint=function(ctx,ep,t){
  const time=clamp(t,0,29.999),index=Math.floor(time/5);
  const look=window.viralLooks?.[ep.look];
  viralMode=look&&Object.hasOwn(finishLook,ep.look)?ep.look:undefined;
  const profile=viralMode?look:ep.look==="custom"?ep.style:undefined;
  const beatTime=time-index*5;
  const u=viralMode==="clay"?Math.floor(beatTime*12+.00001)/12:beatTime;
  const scene=ep.scenes&&ep.scenes[index];
  const name=scene&&String(scene.visual||"").trim().toLowerCase();
  const fallback=Object.hasOwn(sequence,ep.theme)?sequence[ep.theme]:sequence.custom;
  const render=Object.hasOwn(pictures,name)?pictures[name]:pictures[fallback[index]];
  ctx.save();
  customLook=getCustomLook(profile);
  activeLook=customLook?"custom":Object.hasOwn(looks,ep.look)?ep.look:"classic";
  cameraMotion=customLook?(profile.motion==="still"?0:profile.motion==="dynamic"?1.45:.65):1;
  pixelStep=ep.pixelStep===.5?.5:1;
  prepare(ctx);
  cx.globalAlpha=1;
  WP=stride=GX=GY=0;
  if(name==="generated"&&scene.art&&Array.isArray(scene.art.objects))generated(scene.art,u);
  else render(u);
  if(viralMode){
    const finish=finishLook[viralMode];
    const surroundings=activeLook;
    activeLook="classic";
    finish(viralMode==="comic"?u:time);
    activeLook=surroundings;
  }
  if(index>0&&u<.11){
    cx.globalAlpha=(1-u/.11)*.33;
    rect(0,0,180,320,"#d5e3ff");
  }
  if(ep.scanlines!==false&&(!customLook||profile.scanlines===true)){
    cx.globalAlpha=customLook?.065:.035;
    for(let y=1;y<320;y+=2)rect(0,y,180,1,"#161324");
  }
  if(customLook&&profile.grain===true){
    seed=1293+Math.floor(time*12);
    cx.globalAlpha=.12;
    for(let i=0;i<300;i++)rect(rng()*180,rng()*320,1,1,i%3?"#171424":"#F8F3E9");
  }
  cx.restore();
};
})();






