(function () {
  const names = ['pepperhook','pepperwater','peppersoap','pepperpull','pepperflow','pepperride'];
  const episode = {look:'classic',scenes:names.map(visual=>({visual}))};
  let state, resetPlate;
  window.installVoicePictures(({context,cat,gaze,rect,oval,poly,path,line,gradient,lightWash}) => {
    const ink='#211a34', gold='#ffcc78', ice='#ecffff', jade='#8bf0de', violet='#c2a9ff';
    const clamp=v=>Math.max(0,Math.min(1,v));
    const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
    function glow(x,y,r,rgb,a) {
      const ctx=context();
      ctx.fillStyle=lightWash(x,y,r,`rgba(${rgb},${a})`,`rgba(${rgb},0)`);
      ctx.fillRect(0,0,180,320);
    }
    function txt(text,x,y,color=ice,size=7) {
      const ctx=context();ctx.save();ctx.font=`bold ${size}px monospace`;ctx.textAlign='center';
      ctx.fillStyle=ink;ctx.fillText(text,x+1,y+1);ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore();
    }
    function spark(x,y,c) {
      rect(x-3,y,7,1,c);rect(x,y-3,1,7,c);rect(x,y,1,1,ice);
    }
    function room() {
      rect(0,0,180,320,gradient(10,20,170,300,[[0,'#685370'],[.48,'#3d415d'],[1,'#211d34']]));
      for(let y=31;y<143;y+=21){
        rect(0,y,180,1,'#88748c');rect(0,y+1,180,1,'#332a4a');
        for(let x=y%2?0:16;x<180;x+=30) rect(x,y+1,1,19,'#51445f');
      }
      poly([[9,38],[55,33],[55,94],[9,99]],ink);
      poly([[12,41],[52,36],[52,91],[12,96]],gradient(15,40,45,92,[[0,'#ffd197'],[1,'#ad8198']]));
      path([[32,40],[32,93]],'#b16d7e',2);path([[12,69],[52,64]],'#b16d7e',2);
      glow(32,54,100,'255,188,120',.18);
      poly([[0,133],[180,122],[180,226],[0,249]],gradient(20,132,150,255,[[0,'#bd8a87'],[.45,'#785869'],[1,'#4c394f']]));
      line(0,133,180,122,'#e0a79d',2);
      for(let i=0;i<5;i++) line(0,147+i*20,180,136+i*20,'#795669');
      poly([[0,249],[180,226],[180,320],[0,320]],gradient(20,247,150,310,[[0,'#3c314b'],[1,'#20182f']]));
      line(0,249,180,226,'#a0747d',2);
    }
    function diagram() {
      rect(0,0,180,320,gradient(15,31,159,290,[[0,'#514565'],[.5,'#343e58'],[1,'#251e38']]));
      glow(90,134,100,'92,196,235',.2);
      for(let y=43;y<228;y+=10) for(let x=10;x<180;x+=10) rect(x,y,1,1,'#726782');
      for(const [x,dir] of [[10,1],[169,-1]]) {
        path([[x,61],[x,52],[x+dir*9,52]],'#ad89a3');
        path([[x,213],[x,222],[x+dir*9,222]],'#ad89a3');
      }
    }
    function dish(x,y,rx,ry,cleared,u,arrows=false) {
      oval(x,y+10,rx+6,ry+5,'#30263b');
      oval(x,y+4,rx+5,ry+4,ink);
      oval(x,y,rx+4,ry+4,'#d9d3ef');
      oval(x,y,rx+1,ry+1,'#a6a4c9');
      oval(x,y,rx-2,ry-2,'#e7eff5');
      oval(x,y,rx-6,ry-6,'#477a9e');
      oval(x,y-1,rx-7,ry-7,gradient(x-rx,y-ry,x+rx,y+ry,[[0,'#9de8e6'],[.45,'#6bbbcf'],[1,'#3d86aa']]));
      line(x-rx*.75,y-ry*.25,x-rx*.45,y-ry*.75,'#d9ffff',2);
      for(let i=0;i<108;i++){
        const a=i*2.39996323, base=Math.sqrt((i+.5)/108)*.91;
        const r=base+(1-base)*cleared*.88;
        const px=x+Math.cos(a)*(rx-9)*r;
        const py=y+Math.sin(a)*(ry-9)*r;
        rect(px,py,2+(i%5===0),1+(i%3===0),i%7===0?'#60403e':'#302838');
        if(i%4===0) rect(px,py,1,1,'#997066');
      }
      for(let i=0;i<3;i++){
        const p=(u*.55+i/3)%1;
        if(cleared>.05){
          const r=.12+p*.76;
          const ctx=context();ctx.globalAlpha=(1-p)*cleared*.68;
          for(let a=0;a<Math.PI*2;a+=.09)
            rect(x+Math.cos(a)*(rx-9)*r,y+Math.sin(a)*(ry-9)*r,1,1,'#d5ffff');
          ctx.globalAlpha=1;
        }
      }
      if(arrows) for(let i=0;i<8;i++){
        const theta=i*Math.PI/4;
        arrow(x+Math.cos(theta)*rx*.29,y+Math.sin(theta)*ry*.29,x+Math.cos(theta)*rx*.72,y+Math.sin(theta)*ry*.72,ice);
      }
    }
    function arrow(x,y,a,b,c=gold) {
      line(x,y,a,b,ink,4);line(x,y,a,b,c,2);
      const angle=Math.atan2(b-y,a-x);
      const left=[a-7*Math.cos(angle-.55),b-7*Math.sin(angle-.55)];
      const right=[a-7*Math.cos(angle+.55),b-7*Math.sin(angle+.55)];
      path([left,[a,b],right],ink,4);path([left,[a,b],right],c,2);
    }
    function finger(x,y,p) {
      const d=18*(1-p);y-=d;
      poly([[x+32,y-87],[x+60,y-73],[x+33,y-38],[x+27,y-26],[x+10,y-5],[x+3,y+1],[x-4,y+1],[x-9,y-4],[x-9,y-11],[x-5,y-19],[x+11,y-45]],ink);
      poly([[x+33,y-84],[x+57,y-73],[x+30,y-39],[x+24,y-26],[x+8,y-6],[x+2,y-2],[x-3,y-2],[x-6,y-6],[x-6,y-11],[x-2,y-18],[x+14,y-44]],'#ce8f8d');
      path([[x+33,y-82],[x+16,y-44],[x+2,y-17]],'#ffd2ae',3); path([[x+22,y-38],[x+29,y-34]],'#ad737c',2); path([[x+20,y-35],[x+26,y-32]],'#ad737c'); oval(x,y-7,3,5,'#f6bcb1');
      path([[x-2,y-9],[x+1,y-6],[x+6,y-8]],'#bfecef',2);
      if(p>.78) {spark(x-8,y+3,ice);spark(x+10,y+5,jade);}
    }
    function bottle(x,y) {
      oval(x,y+5,15,4,'#392d48');rect(x-12,y-31,24,35,ink);
      rect(x-10,y-29,20,31,'#59b3ab');rect(x-10,y-29,4,31,'#85ded0');
      rect(x-7,y-41,14,10,ink);rect(x-5,y-39,10,8,'#e8dce3');
      rect(x-5,y-46,20,6,ink);rect(x-3,y-44,16,2,ice);
      rect(x-8,y-23,16,16,'#e3e9ee');txt('SOAP',x,y-12,'#387879',5);
    }
    function hero(u,ending) {
      room();
      const p=ending?1:ease((u-.06)/.28);
      const cleared=ending?1:ease((u-.22)/.64);
      const ctx=context();ctx.save();ctx.translate(9,76);ctx.scale(.48,.48);
      gaze(8,4);cat(18,3+Math.sin(u*3)*.6,.22,.01,.28+cleared*.2,u);ctx.restore();
      bottle(151,127);
      dish(91,178,78,43,cleared,u);
      finger(91,178,p);
      if(ending){
        txt('PEPPER',141,220,gold,8);
        arrow(139,213,151,194,jade);
        spark(53,70,gold);
      } else if(cleared>.4) {
        txt('WHOOSH!',92,231,gold,9);
      }
    }
    function molecule(x,y,scale=1) {
      oval(x,y,8*scale,7*scale,ink);oval(x,y,7*scale,6*scale,'#61b6da');
      oval(x-2*scale,y-2*scale,3*scale,2*scale,'#b8f3f7');
      for(const d of [-1,1]) {
        oval(x+d*7*scale,y+5*scale,4*scale,4*scale,ink);
        oval(x+d*7*scale,y+5*scale,3*scale,3*scale,ice);
      }
    }
    function molecules(u,soap) {
      diagram();
      txt(soap?'SOAP AT THE SURFACE':'WATER MOLECULES',90,69,ice,8);
      rect(14,120,152,83,'#326484');rect(14,120,152,2,'#8de3e3');
      for(let j=0;j<3;j++) for(let i=0;i<6;i++){
        const x=25+i*26,y=133+j*26+Math.sin(u*3+i+j)*1.7;
        if(i<5) for(let k=0;k<3;k++) rect(x+11+k*2,y,1,1,'#a7f0ec');
        molecule(x,y,.75);
      }
      if(soap) {
        for(let i=0;i<5;i++) {
          const x=58+i*16,y=117+Math.sin(u*2+i)*2;
          path([[x,y],[x-2,y-12],[x+4,y-21]],gold,2);
          oval(x,y,4,4,ink);oval(x,y,3,3,jade);
        }
        glow(90,118,37,'130,255,218',.2);
        txt('LOWER TENSION',90,219,jade,8);
      } else{
        for(let i=0;i<3;i++) { arrow(25+i*51,102,35+i*51,102,gold); arrow(49+i*51,102,39+i*51,102,gold); }
        txt('MOLECULES PULL TOGETHER',90,218,gold,7);
      }
      txt('AIR',26,96,violet,6);
      txt('WATER',135,194,ice,6);
    }
    function pull(u,flow) {
      diagram();
      dish(90,141,72,58,flow?.95:.3+ease(u*.42)*.6,u,true);
      oval(90,141,7,7,'#378f9f');oval(90,141,5,5,jade);
      spark(90,141,ice);
      txt(flow?'OUTWARD WATER FLOW':'HIGHER TENSION AT EDGES',90,68,gold,8);
      txt(flow?'PEPPER MOVES WITH THE WATER':'LOWER TENSION AT SOAP',90,217,jade,7);
      path([[90,206],[90,183],[90,150]],'#b6f2ed',1);
    }
    return {
      [names[0]]:()=>hero(state.local,false),
      [names[1]]:()=>molecules(state.local,false),
      [names[2]]:()=>molecules(state.local,true),
      [names[3]]:()=>pull(state.local,false),
      [names[4]]:()=>pull(state.local,true),
      [names[5]]:()=>hero(state.local,true),
    };
  });
  window.drawArt006=(ctx,{scene,local,width,height,loop=0})=>{
    state={local};
    window.paint(ctx,episode,scene*5+.14);
    if(scene!==5||loop<=0)return;
    if(!resetPlate) {
      resetPlate=document.createElement('canvas');resetPlate.width=width;resetPlate.height=height;
      state={local:0};window.paint(resetPlate.getContext('2d'),episode,0);
    }
    ctx.save();ctx.globalAlpha=loop*loop*(3-2*loop);
    ctx.drawImage(resetPlate,0,0,width,height);ctx.restore();
  };
})();


