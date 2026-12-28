(function () {
  const names = ['pencilhook','pencildip','lightspeed','lightbend','pencilimage','pencilout'];
  const episode = {look:'classic',scanlines:false,pixelStep:.5,scenes:names.map(visual=>({visual}))};
  let state, resetPlate;
  window.installVoicePictures((api) => {
    const {context,cat,gaze,rect,oval,poly,path,line,gradient,lightWash}=api;
    const {keyed,host}=window.episodeActing;
    const ink='#241a34', gold='#ffcb70', ice='#ecffff', mint='#96f4e2', blue='#81c9f0', violet='#c9b9ff';
    const clamp=v=>Math.max(0,Math.min(1,v));
    const ease=v=>{v=clamp(v);return v*v*(3-2*v);};
    function glow(x,y,r,rgb,a) {
      const ctx=context();ctx.fillStyle=lightWash(x,y,r,'rgba('+rgb+','+a+')','rgba('+rgb+',0)');ctx.fillRect(0,0,180,320);
    }
    function txt(text,x,y,color=ice,size=8) {
      const ctx=context();ctx.save();ctx.font='bold '+size+'px monospace';ctx.textAlign='center';
      ctx.fillStyle=ink;ctx.fillText(text,x+1,y+1);ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore();
    }
    function spark(x,y,c) {rect(x-3,y,7,1,c);rect(x,y-3,1,7,c);rect(x,y,1,1,ice);}
    function room() {
      rect(0,0,180,320,gradient(0,0,180,300,[[0,'#755872'],[.55,'#484461'],[1,'#292139']]));
      for(let y=34;y<144;y+=22){rect(0,y,180,1,'#8a768c');rect(0,y+1,180,1,'#40364f');
        for(let x=y%3?2:16;x<180;x+=34)rect(x,y+1,1,20,'#51445f');}
      poly([[7,32],[59,29],[59,87],[7,93]],ink);
      poly([[10,35],[56,32],[56,84],[10,90]],gradient(10,35,56,90,[[0,'#ffd6a1'],[1,'#a67c9b']]));
      path([[34,34],[34,87]],'#9c7188',2);path([[10,63],[56,60]],'#9c7188',2);
      line(11,36,55,33,'#ffe0ad',.5);line(11,36,11,88,'#e4b7a1',.5);
      line(34.5,35,34.5,85,'#e8ab9a',.5);
      for(let x=14;x<52;x+=7)line(x,37,x+2,44,'rgba(255,231,181,.26)',.5);
      glow(31,49,110,'255,178,112',.17);
      poly([[0,135],[180,120],[180,235],[0,247]],gradient(10,132,170,251,[[0,'#b98d8a'],[.5,'#78566f'],[1,'#4a394f']]));
      line(0,135,180,120,'#edb8a0',2);
      for(let i=0;i<6;i++)line(0,143+20*i,180,132+20*i,'#795b72');
      poly([[0,247],[180,235],[180,320],[0,320]],'#2b213c');
      line(0,247,180,235,'#af818b',2);
    }
    function diagram() {
      rect(0,0,180,320,gradient(0,0,180,320,[[0,'#58476c'],[.5,'#2d3f5d'],[1,'#251d35']]));
      glow(88,152,100,'81,198,235',.22);
      for(let y=48;y<238;y+=11)for(let x=8;x<180;x+=11)rect(x,y,1,1,'#656681');
    }
    function arrow(x,y,a,b,c=gold) {
      line(x,y,a,b,ink,4);line(x,y,a,b,c,2);
      const angle=Math.atan2(b-y,a-x);
      path([[a-7*Math.cos(angle-.55),b-7*Math.sin(angle-.55)],[a,b],[a-7*Math.cos(angle+.55),b-7*Math.sin(angle+.55)]],c,2);
    }
    function dashed(x,y,a,b,c,w=1) {
      const length=Math.hypot(a-x,b-y);
      for(let s=0;s<length;s+=7){let q=Math.min(1,(s+4)/length);line(x+(a-x)*s/length,y+(b-y)*s/length,x+(a-x)*q,y+(b-y)*q,c,w);}
    }
    function pencilSegment(x,y,a,b,tip=false,eraser=false,submerged=false) {
      const angle=Math.atan2(b-y,a-x),dx=Math.cos(angle),dy=Math.sin(angle);
      line(x,y,a,b,ink,12);line(x,y,a,b,submerged?'#b6b77c':'#eba83f',9);
      line(x+dy*2,y-dx*2,a+dy*2,b-dx*2,submerged?'#d0e0a4':'#ffe09a',2);
      if(eraser){
        line(x,y,x+dx*9,y+dy*9,ink,12);line(x,y,x+dx*8,y+dy*8,'#e3afc7',9);
        line(x+dx*7,y+dy*7,x+dx*14,y+dy*14,'#c4c6d3',9);
        line(x+dx*7,y+dy*7,x+dx*14,y+dy*14,'#f4e8ed',2);
      }
      if(tip){
        poly([[a+dy*5,b-dx*5],[a-dy*5,b+dx*5],[a+dx*11,b+dy*11]],ink);
        poly([[a+dy*3.7,b-dx*3.7],[a-dy*3.7,b+dx*3.7],[a+dx*9,b+dy*9]],'#e9cd99');
        line(a+dx*7,b+dy*7,a+dx*10,b+dy*10,ink,2);
      }
    }
    // The same real shaft is used for entry, immersion and removal.
    function pencilPose(p, sway=0) {
      const angle=keyed(p,[[0,.72],[.35,.85],[1,1.28]])+sway;
      const c=Math.cos(angle),s=Math.sin(angle);
      const grip=[105+10*p,59+49*p];
      const start=[grip[0]-c*14,grip[1]-s*14];
      const tip=[start[0]+c*91,start[1]+s*91];
      return {start,tip,grip,angle};
    }
    function glassBack() {
      const ctx=context();
      oval(120,235,49,8,'#34263e');
      poly([[76,122],[164,122],[155,230],[85,230]],'rgba(156,211,230,.23)');
      oval(120,122,44,12,'#7396b3');
      oval(120,122,42,10,'#c0e3ed');
      oval(120,122,39,7,'#657e9f');
      poly([[81,153],[159,153],[152,225],[88,225]],gradient(85,153,153,230,[[0,'#70d0e0'],[1,'#285f8d']]));
      oval(120,153,39,9,'#83d5df');
      oval(120,225,32,5,'#387ba1');
    }
    function shaft(pose, p) {
      const {start,tip}=pose, water=153;
      const q=clamp((water-start[1])/(tip[1]-start[1]));
      if(q>=1){pencilSegment(...start,...tip,true,true);return;}
      const split=[start[0]+(tip[0]-start[0])*q, water];
      pencilSegment(...start,...split,false,true);
      const ctx=context();ctx.save();
      ctx.beginPath();ctx.moveTo(81,153);ctx.lineTo(159,153);ctx.lineTo(152,225);ctx.lineTo(88,225);ctx.closePath();ctx.clip();
      const depth=tip[1]-water;
      const refracted=[tip[0]+Math.min(12,depth*.28),tip[1]-depth*.16];
      pencilSegment(...split,...refracted,true,false,true);
      ctx.restore();
    }
    function glassFront(u,p) {
      const ctx=context();
      poly([[79,153],[161,153],[153,226],[87,226]],'rgba(98,208,230,.17)');
      path([[76,122],[84,230],[156,230],[164,122]],'#d5edf7',2);
      // Foreground half of each ellipse hides the shaft where it goes through the drink.
      ctx.beginPath();ctx.ellipse(120,122,43,11,0,0,Math.PI);ctx.strokeStyle='#e1f2f7';ctx.lineWidth=2;ctx.stroke();
      ctx.beginPath();ctx.ellipse(120,153,39,9,0,0,Math.PI);ctx.strokeStyle='#b9ebef';ctx.lineWidth=1.3;ctx.stroke();
      rect(84,136,2,45,'rgba(232,250,255,.7)');rect(151,166,2,45,'rgba(184,230,242,.75)');
      if(p>.45){
        for(let i=0;i<3;i++){
          const w=(u*17+i*11)%34;
          ctx.beginPath();ctx.ellipse(130,153,7+w/2,2+w/9,0,0,Math.PI*2);
          ctx.strokeStyle='rgba(224,251,255,'+(.55*(1-w/34))+')';ctx.lineWidth=.8;ctx.stroke();
        }
      }
    }
    function counter() {
      poly([[0,188],[180,183],[180,235],[0,242]],"#93717e");
      poly([[0,188],[180,183],[180,235],[0,242]],gradient(0,190,180,238,[[0,'#bd9694'],[1,'#76536c']]));
      line(0,188,180,183,'#f3c6aa',2);
      line(0,241,180,234,'#d49a8e',2);
      // Fine warm reflections along the polished bench edge.
      line(0,190,180,185,'#b58b85',.5);
      line(0,239,180,232,'#e5ae95',.5);
      for(let i=0;i<10;i++)line(i*18+1,218-(i%3)*3,i*18+7,217-(i%3)*3,'rgba(104,68,87,.18)',.5);
      poly([[0,242],[180,235],[180,320],[0,320]],'#30233f');
      line(18,246,18,320,'#48334d',2);line(155,241,155,320,'#48334d',2);
    }
    function hero(u,mode) {
      const ctx=context();ctx.save();
      const loop=state.loop||0;
      const motion=mode===0?1:mode===1?keyed(u,[[0,1],[.12,1],[.70,0],[.83,0],[1.46,1]]):keyed(u,[[0,1],[.18,1],[1.28,0],[3.2,0]])*(1-loop)+loop;
      const push=1+keyed(u,[[0,0],[1,.025],[3,.025]])*(1-loop);
      ctx.translate(94,128);ctx.scale(push,push);ctx.translate(-94,-128);
      room();
      const character=window.corruptedBitCharacter;
      const placement={feetX:68,feetY:231,scale:.96};
      const wrist=mode===2?[66+5*motion,39+28*motion]:[63+8*motion,55+12*motion];
      const rig=character.rigPlacement(placement,wrist);
      const grip=rig.worldGrip;
      const cupScale=.6,cupX=65,cupY=94;
      const angle=(mode===2?.84:.76)+(1.34-(mode===2?.84:.76))*motion;
      const c=Math.cos(angle),s=Math.sin(angle);
      const localGrip=[(grip[0]-cupX)/cupScale,(grip[1]-cupY)/cupScale];
      const start=[localGrip[0]-c*14,localGrip[1]-s*14];
      const pose={start,tip:[start[0]+c*91,start[1]+s*91],grip:localGrip,angle};
      ctx.save();ctx.beginPath();ctx.rect(0,0,180,188);ctx.clip();
            const nod=mode===0?keyed(u,[[0,0],[.55,.022],[1.5,0]]):mode===1?keyed(u,[[0,0],[.65,-.028],[1.45,.024],[1.8,0]]):keyed(u,[[0,0],[1.35,-.035],[2.1,0]])*(1-loop);
      const blink=(mode===0&&u>.85&&u<.94)||(mode===1&&u>.76&&u<.85)||(mode===2&&u>1.58&&u<1.70);
      character.renderRig(ctx,rig,{nod,blink,smile:mode===2&&u>1.5&&loop<.5});
      ctx.restore();counter();
      ctx.save();ctx.translate(cupX,cupY);ctx.scale(cupScale,cupScale);
      glassBack();shaft(pose,motion);glassFront(u,motion);ctx.restore();
      character.renderHand(ctx,rig);
      if(mode===0 && u<.8) glow(143,186,25,'255,231,139',.13*(1-u/.8));
      ctx.restore();
    }    function speed(u) {
      diagram();
      rect(11,83,158,63,'#413e5e');rect(11,153,158,73,'#255e7e');
      txt('AIR',35,99,violet,12);txt('WATER',42,169,mint,12);
      for(const [y,speed,spacing,color] of [[120,58,20,gold],[197,43,15,mint]]){
        arrow(20,y,160,y,color);
        for(let i=0;i<8;i++){const x=20+((i*spacing+u*speed)%137);rect(x,y-5,2,11,ice);spark(x,y,color);}
      }

    }
    function optics(u,apparent) {
      diagram();
      rect(12,135,156,100,gradient(15,135,165,235,[[0,'#397e9f'],[1,'#28516e']]));
      line(12,135,168,135,'#a8f0ef',2);
      txt('AIR',42,92,violet,12);txt('WATER',46,150,mint,11);
      const tip=[52,199],surface=[103,135],eye=[158,94];
      const virtual=[52,173];
      // Incident and refracted rays follow Snell's law qualitatively: outward bend at water-to-air boundary.
      dashed(surface[0],78,surface[0],225,'#b5afb9',1);

      pencilSegment(15,175,44,195,true,false,true);
      spark(tip[0],tip[1],gold);
      const reveal=apparent?1:ease(u/1.45);
      const progress=reveal*2;
      const first=Math.min(1,progress),second=Math.max(0,progress-1);
      const firstEnd=[tip[0]+(surface[0]-tip[0])*first,tip[1]+(surface[1]-tip[1])*first];
      const lastEnd=[surface[0]+(eye[0]-surface[0])*second,surface[1]+(eye[1]-surface[1])*second];
      const ray=progress<1?[tip,firstEnd]:[tip,surface,lastEnd];path(ray,ink,4);path(ray,gold,2);
      if(reveal>.35)arrow(65,182,85,157,gold);if(reveal>.8)arrow(119,123,140,107,gold);
      oval(158,94,11,7,ink);oval(158,94,9,5,ice);oval(157,94,3,5,'#4e5a70');
      for(let i=0;i<4;i++){
        let p=(u*.6+i*.25)%1;if(p>reveal)continue;let x=p<.5?tip[0]+(surface[0]-tip[0])*p*2:surface[0]+(eye[0]-surface[0])*(p-.5)*2;
        let y=p<.5?tip[1]+(surface[1]-tip[1])*p*2:surface[1]+(eye[1]-surface[1])*(p-.5)*2;
        rect(x-1,y-1,3,3,ice);
      }
      if(apparent){
        const retrace=ease((u-.35)/1.8);dashed(surface[0],surface[1],surface[0]+(virtual[0]-surface[0])*retrace,surface[1]+(virtual[1]-surface[1])*retrace,mint,2);
        if(retrace>.95){spark(virtual[0],virtual[1],mint);dashed(52,178,52,195,'#d4e8ed',1);
        txt('APPARENT',67,163,mint,10);txt('REAL',68,217,gold,10);}

      }else{

        spark(surface[0],surface[1],ice);glow(103,135,32,'255,225,133',.2);
      }

    }
    return {
      [names[0]]:()=>hero(state.local,0), [names[1]]:()=>hero(state.local,1),
      [names[2]]:()=>speed(state.local), [names[3]]:()=>optics(state.local,false),
      [names[4]]:()=>optics(state.local,true), [names[5]]:()=>hero(state.local,2),
    };
  });
  window.drawArt007=(ctx,{scene,local,t,width,height,loop=0})=>{
    state={local,t,loop};window.paint(ctx,episode,scene*5+.14);
  };
})();





















