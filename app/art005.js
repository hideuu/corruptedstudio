(function () {
  const names = ['foilhook','foilwaves','foiledges','foilair','foilarc','foilend'];
  const episode = {look:'classic',scenes:names.map(visual=>({visual}))};
  const width=270, height=480;
  let state, resetPlate;
  window.installVoicePictures(({context,cat,gaze,rect,oval,poly,path,line,gradient,lightWash,smooth}) => {
    const ink='#211a34', gold='#ffcc78', ice='#ecffff', jade='#8bf0de', violet='#c2a9ff';
    function glow(x,y,radius,rgb,alpha) {
      const ctx=context();
      ctx.fillStyle=lightWash(x,y,radius,`rgba(${rgb},${alpha})`,`rgba(${rgb},0)`);
      ctx.fillRect(0,0,180,320);
    }
    function spark(x,y,color,arm=3) {
      rect(x-arm,y,2*arm+1,1,color); rect(x,y-arm,1,2*arm+1,color);
      rect(x,y,1,1,ice);
    }
    function room() {
      rect(0, 0, 180, 320, gradient(11, 29, 153, 290,
        [[0, '#4d465c'], [.48, '#34364f'], [1, '#1e1d35']]));
      for (let y = 29; y < 174; y += 22) {
        rect(0, y, 180, 1, '#232b46');
        rect(0, y+1, 180, 1, '#666079');
        for (let x = y % 4 === 1 ? -14 : 9; x < 180; x += 32) {
          rect(x, y+2, 1, 20, '#2b304b');
          rect(x+1, y+2, 1, 19, '#5a5670');
          rect(x+4, y+4, 18, 1, '#625b74');
          rect(x+24, y+4, 2, 1, '#625b74');
        }
      }
      // A warm window and a ruled steel backsplash sit behind the sink.
      poly([[7,44],[66,38],[66,109],[7,119]], '#28233d');
      poly([[11,47],[62,42],[62,105],[11,115]], '#9b6876');
      poly([[15,51],[58,47],[58,102],[15,110]], gradient(20, 49, 47, 115,
        [[0, '#f9b98b'], [.55, '#ae7494'], [1, '#63516f']]));
      path([[36,49],[36,104],[15,108]], '#c48691', 2);
      path([[14,80],[58,74]], '#7c506c', 2);
      path([[18,61],[29,58],[33,58]], '#ffcd9b');
      path([[44,87],[55,84]], '#b47c98');
      glow(27, 61, 104, '255,176,123', .26);
      glow(146, 117, 86, '117,218,255', .13);
      poly([[0,171],[180,149],[180,227],[0,240]], '#292438');
      poly([[0,176],[180,154],[180,186],[0,210]], gradient(50, 168, 100, 219,
        [[0, '#bd8075'], [.35, '#815764'], [1, '#544355']]));
      line(0, 176, 180, 154, '#d6957c', 2);
      poly([[0,211],[180,189],[180,320],[0,320]], gradient(8, 213, 135, 308,
        [[0, '#674b59'], [.39, '#402e46'], [1, '#231b32']]));
      line(0, 211, 180, 189, '#54394e', 3);
      for (let x = 9; x < 180; x += 48) {
        line(x, 219-x*.112, x, 320, '#31263e', 2);
        line(x+2, 219-x*.112, x+2, 320, '#61445a');
        rect(x+8, 229-x*.1, 12, 2, '#956876');
        rect(x+8, 231-x*.1, 12, 2, '#332841');
      }
    }


    function diagram() {
      rect(0, 0, 180, 320, gradient(34,48,139,270,[[0,'#514561'],[.42,'#343953'],[1,'#221d35']]));
      glow(84,134,120,'135,169,236',.16);
      for (let y = 44; y < 221; y += 10) {
        for (let x = 10; x < 180; x += 10) rect(x, y, 1, 1, '#68647e');
      }
      for (const [direction,x] of [[1,13],[-1,166]]) {
        path([[x,60],[x,51],[x+direction*11,51]], '#ad89a3');
        path([[x,207],[x,216],[x+direction*11,216]], '#ad89a3');
      }
    }


    function txt(text,x,y,color=ice,size=6) {
      const ctx=context(); ctx.save(); ctx.font=`bold ${size}px monospace`; ctx.textAlign='center';
      ctx.fillStyle=color; ctx.fillText(text,x,y); ctx.restore();
    }
    function warning() {
      rect(14,35,152,14,'#3b263f');
      rect(14,35,152,1,'#a85e72'); rect(14,48,152,1,'#a85e72');
      txt('ANIMATION • DO NOT TRY',90,45,gold,7);
    }
    function foil(x,y,s=1) {
      const ctx=context(); ctx.save(); ctx.translate(x,y); ctx.scale(s,s);
      poly([[-41,6],[-29,-7],[-24,-22],[-11,-15],[5,-23],[14,-9],[33,-17],[43,1],[29,13],[16,20],[-10,17],[-28,23]],ink);
      poly([[-38,6],[-25,-7],[-23,-19],[-10,-12],[5,-20],[14,-6],[31,-14],[39,1],[27,11],[15,17],[-10,14],[-28,20]],'#99a9be');
      poly([[-38,6],[-10,-12],[-2,1],[-14,13],[-28,20]],'#c3d2df');
      poly([[-23,-19],[-10,-12],[-38,6],[-25,-7]],'#f2f7f5');
      poly([[5,-20],[-10,-12],[-2,1],[14,-6]],'#eaf6f5');
      poly([[-2,1],[14,-6],[31,-14],[21,0],[10,8]],'#66758f');
      poly([[21,0],[39,1],[27,11],[15,17],[10,8]],'#dbe5e9');
      poly([[-14,13],[-2,1],[10,8],[15,17],[-10,14]],'#74829b');
      path([[-32,8],[-11,-7],[-4,1],[-11,9]],'#f7fffb',2);
      path([[5,-17],[13,-6],[29,-12]],'#f3fffb'); path([[23,2],[34,0],[26,8]],'#fbfffc');
      path([[-28,17],[-10,11],[10,13],[16,16]],'#c4dae8');
      ctx.restore();
    }
    function electrons(u,x,y,space=11) {
      for(let i=0;i<7;i++) {
        const px=x+(i-3)*space+Math.sin(u*7+i*.28)*6;
        const py=y+Math.sin(i*1.5+u*3)*7;
        oval(px,py,4,4,ink); oval(px,py,3,3,jade); rect(px-2,py,4,1,ink);
      }
    }
    function bolt(x1,y1,x2,y2,u,thickness=2) {
      const points=[[x1,y1]];
      for(let i=1;i<6;i++) {
        const f=i/6;
        points.push([x1+(x2-x1)*f+Math.sin(i*4.7+u*18)*3,y1+(y2-y1)*f+Math.cos(i*4+u*14)*5]);
      }
      points.push([x2,y2]);
      glow((x1+x2)/2,(y1+y2)/2,50,'151,203,255',.28);
      path(points,'#9479e9',thickness+4); path(points,'#6fdefa',thickness+2); path(points,'#fff9d2',thickness);
      spark(x1,y1,gold,3); spark(x2,y2,ice,3);
    }
    function microwave(u) {
      poly([[77,75],[166,67],[177,79],[177,164],[78,173]],ink);
      poly([[80,78],[164,71],[174,81],[174,161],[80,169]],'#858aa5');
      poly([[84,84],[160,79],[160,160],[84,166]],'#d0d4df');
      rect(85,86,62,73,'#20263d'); rect(88,89,56,66,'#4e5771');
      rect(91,92,50,59,'#242039');
      poly([[92,93],[139,93],[139,150],[92,150]],gradient(94,94,137,149,[[0,'#715c66'],[1,'#262335']]));
      for(let y=96;y<150;y+=6) line(93,y,139,y,'#756773');
      oval(117,139,22,5,'#a698a6'); oval(117,138,21,4,'#64586e');
      foil(117,132,.50);
      bolt(121,124,138,105,u,1);
      for(let y=95;y<151;y+=3) for(let x=94;x<140;x+=3) rect(x,y,1,1,'#514861');
      rect(148,89,10,65,'#51566d'); rect(150,94,7,14,'#1b3440');
      rect(151,99,5,1,jade); rect(151,103,4,1,jade);
      for(let i=0;i<4;i++) rect(151,113+i*7,5,3,'#b8b6c5');
      oval(154,147,5,4,'#302b42'); oval(153,146,4,3,'#d8ccd9');
      rect(143,102,3,38,'#b4b6c8'); rect(143,103,1,35,ice);
      line(83,83,161,78,'#f0dce4');
      glow(121,128,42,'168,172,255',.17);
    }
    function pizza(x,y) {
      oval(x,y+3,24,7,'#27243f'); oval(x,y,25,7,'#a1b2ca'); oval(x,y,21,5,'#e0e1e5');
      poly([[x-16,y-1],[x-10,y-15],[x+16,y-12],[x+2,y+2]],'#6d3b42');
      poly([[x-14,y-2],[x-10,y-13],[x+14,y-11],[x+1,y+0]],'#ffcf72');
      path([[x-10,y-13],[x+2,y-14],[x+14,y-11]],'#d59a51',3);
      for(const [a,b] of [[-6,-9],[4,-8],[-2,-3]]) oval(x+a,y+b,2.5,1.5,'#b34c53');
    }
    function hero(u,ending) {
      room();
      microwave(u);
      const ctx=context(); ctx.save(); ctx.translate(0,65); ctx.scale(.74,.74);
      gaze(8,-1);
      cat(26,12+Math.sin(u*3)*.9,.35,.04,.32+Math.sin(u*3)*.08,u);
      ctx.restore();
      if (ending) {pizza(110,197); foil(150,189,.45); txt('COLD',109,215,ice,7);}
      else { spark(57,72+Math.sin(u*2)*2,gold,3); spark(66,84,ice,2);}
      warning();
    }
    function waves(u) {
      diagram();
      for(let k=0;k<3;k++) {
        const points=[];
        for(let x=14;x<=166;x+=2) points.push([x,76+k*23+Math.sin(x*.10-u*6+k*.75)*9]);
        path(points,'#695797',4); path(points,violet,2);
      }
      foil(90,160,1.54);
      electrons(u,90,160,16);
      txt('OSCILLATING FIELD',90,54,violet,8);
      txt('MOBILE ELECTRONS',90,211,jade,8);
    }
    function edge(u,air) {
      diagram();
      poly([[10,80],[65,91],[107,131],[66,161],[10,176]],ink);
      poly([[12,83],[64,94],[103,131],[65,157],[12,172]],'#a8bad0');
      poly([[12,83],[64,94],[103,131],[56,116],[12,117]],'#e3eaf0');
      poly([[12,117],[56,116],[103,131],[65,157],[12,172]],'#657992');
      path([[17,88],[62,99],[98,131]],ice,2);
      poly([[178,85],[147,109],[136,131],[150,155],[179,172]],ink);
      poly([[178,88],[150,112],[140,131],[152,153],[178,169]],'#acbbcc');
      poly([[178,88],[150,112],[140,131],[164,121]],'#dde8ee');
      for(let i=0;i<6;i++) {
        const p=(u*.9+i/6)%1;
        const r=4+i*4;
        const from=[103,131];
        const hue=air?jade:gold;
        const points=[[103,131],[107+r*.28,131-14*Math.sin(p*3.14)-r*.38],[135-r*.26,131-r*.27],[140,131]];
        context().globalAlpha=.2+p*.65; path(points,hue,1);
        context().globalAlpha=1;
      }
      for(let i=0;i<5;i++) {
        const p=(u*2+i/5)%1;
        const x=87+16*p,y=128+Math.sin(i*2)*7*(1-p);
        oval(x,y,2,2,jade);
      }
      if (air) {
        for(let i=0;i<9;i++) {
          const x=111+(i*13)%24,y=98+(i*17)%65;
          const dy=Math.sin(u*5+i)*3; oval(x,y+dy,2,2,'#c9d2ff');
          if(i%2) rect(x-1,y+dy,3,1,ink);
        }
        if (u>.4) bolt(103,131,140,131,u,1);
        txt('IONIZED AIR',122,188,jade,8);
      } else {
        glow(104,131,30,'255,198,110',.35);
        txt('STRONG FIELD',121,192,gold,8);
        path([[122,180],[109,144]],gold,1);
      }
      txt('FOIL',39,143,ink,8);
    }
    function arc(u) {
      microwave(u);
      diagram();
      foil(44,142,1.3); foil(145,142,1.1);
      bolt(84,121,109,124,u,2);
      for(let i=0;i<8;i++) {
        const p=(u*1.4+i/8)%1;
        const a=i*2.4;
        context().globalAlpha=1-p;
        spark(96+Math.cos(a)*(12+p*41),124+Math.sin(a)*(12+p*42),i%2?gold:ice,2);
      }
      context().globalAlpha=1;
      txt('ELECTRIC ARC',90,199,gold,8);
      warning();
    }
    return {
      [names[0]]:()=>hero(state.local,false),
      [names[1]]:()=>waves(state.local),
      [names[2]]:()=>edge(state.local,false),
      [names[3]]:()=>edge(state.local,true),
      [names[4]]:()=>arc(state.local),
      [names[5]]:()=>hero(state.local,true),
    };
  });
  window.drawArt005=(ctx,{scene,local,width:outputWidth,height:outputHeight,loop=0})=>{
    state={local};
    if(loop>=1){state={local:0};window.paint(ctx,episode,0);return;}
    window.paint(ctx,episode,scene*5+.14);
    if(scene!==5||loop<=0)return;
    if(!resetPlate) {
      resetPlate=document.createElement('canvas'); resetPlate.width=width; resetPlate.height=height;
      state={local:0};window.paint(resetPlate.getContext('2d'),episode,0);
    }
    ctx.save();ctx.globalAlpha=loop*loop*(3-2*loop);
    ctx.drawImage(resetPlate,0,0,outputWidth,outputHeight);ctx.restore();
  };
})();
