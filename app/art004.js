(function () {
  const names = ['statichook', 'staticrub', 'staticballoon', 'staticwater', 'staticgather', 'staticend'];
  const episode = {look: 'classic', scenes: names.map(visual => ({visual}))};
  const width = 270;
  const height = 480;
  let state;
  let resetPlate;

  window.installVoicePictures(({context, cat, gaze, rect, oval, poly, path, line, gradient, lightWash, smooth}) => {
    const ink = '#211a34';
    const ice = '#d7fffa';
    const jade = '#84f2d6';
    const gold = '#ffe393';
    const violet = '#c5b3ff';
    const ring = [[-27,-14],[-24,-25],[-16,-32],[-6,-35],[7,-35],[18,-31],[25,-24],
      [29,-14],[29,-4],[25,9],[18,20],[10,27],[4,30],[0,31],[-10,27],[-19,19],[-25,9],[-28,-2]];

    function glow(x, y, radius, rgb, alpha) {
      const ctx = context();
      ctx.fillStyle = lightWash(x, y, radius, `rgba(${rgb},${alpha})`, `rgba(${rgb},0)`);
      ctx.fillRect(0, 0, 180, 320);
    }

    function spark(x, y, color, arm = 3) {
      rect(x-arm, y, 2*arm+1, 1, color);
      rect(x, y-arm, 1, 2*arm+1, color);
      rect(x, y, 1, 1, '#fff7e3');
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

    function sink() {
      poly([[98,166],[158,156],[180,166],[180,184],[116,195],[96,185]], ink);
      poly([[101,168],[158,159],[180,168],[180,181],[117,191],[100,183]], '#a9bbcf');
      poly([[105,170],[158,162],[180,171],[180,179],[118,187],[105,181]], '#343d5c');
      poly([[109,172],[158,164],[178,171],[167,179],[121,185],[110,180]], '#243b56');
      path([[103,178],[118,189],[151,184],[179,180]], '#d4c8d5', 2);
      path([[108,172],[155,164]], '#7293a8');
      oval(136, 177, 6, 2, '#1a304c');
      rect(133, 176, 4, 1, '#5a829b');
    }

    function faucet() {
      const route = [[159,165],[159,90],[156,83],[150,78],[144,77],[138,78],[132,83],[132,94]];
      oval(159, 165, 11, 4, '#38435a');
      oval(159, 164, 8, 3, '#a9bfce');
      path(route, '#273149', 10);
      path(route, '#8294ad', 7);
      path(route.map(([x,y]) => [x-2,y]), '#d2dce5', 2);
      path([[157,149],[157,103]], '#fff1df');
      rect(126, 92, 12, 6, '#303850');
      rect(127, 93, 10, 3, '#a9bfd3');
      rect(129, 96, 6, 1, '#6a99b6');
      rect(155, 151, 15, 3, '#33445f');
      rect(156, 149, 15, 2, '#b5c9dc');
      rect(169, 147, 3, 4, '#f3d4d5');
    }

    function stream(u, pull) {
      function waterX(y) {
        const portion = smooth(104, 170, y);
        return 132 - 22 * portion * pull + Math.sin(y*.23-u*13) * portion * .6;
      }
      for (let y = 98; y <= 176; y++) {
        const x = Math.round(waterX(y));
        const variation = Math.round(Math.sin(y*.42 - u*15)) + 1;
        rect(x-2, y, y > 103 ? 5 : 4, 1, '#4785bc');
        rect(x-1, y, 2+Math.max(0, variation-1), 1, variation ? '#99e6ff' : '#69b5e3');
        if ((y+Math.floor(u*-55)) % 7 > 2) rect(x-1, y, 1, 1, ice);
      }
      const hit = waterX(176);
      for (let k = 0; k < 3; k++) {
        const p = (u*2 + k/3) % 1;
        context().globalAlpha = (1-p)*.8;
        oval(hit, 177+k*.6, 3+p*12, 1+p*2, '#6699c7');
      }
      context().globalAlpha = 1;
      for (let i = 0; i < 7; i++) {
        const p = (u*2.7+i/7)%1;
        rect(hit + (i%2 ? -1 : 1) * (2 + p*(4+i)), 175 - Math.sin(p*Math.PI)*(2+i%4), 1, 1, ice);
      }
    }

    function balloon(x, y, s, u, charged) {
      const ctx = context();
      glow(x, y, 51*s, '255,103,101', .22);
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      ctx.scale(s,s);
      poly(ring, ink);
      poly(ring.map(([px,py]) => [px*.94,py*.95]), gradient(-24,-31,23,27,
        [[0,'#ffbf8a'],[.25,'#ff886c'],[.56,'#f85f75'],[.81,'#ce426d'],[1,'#933866']]));
      poly([[10,-32],[19,-27],[25,-19],[27,-6],[24,7],[18,17],[9,25],[2,28],[11,16],[16,5],[18,-7],[17,-22]], '#c74a70');
      path([[18,-27],[23,-21],[25,-13],[25,-3]], '#fd8b85', 1);
      poly([[-23,-15],[-19,-24],[-12,-29],[-4,-28],[-5,-25],[-12,-22],[-17,-16],[-19,-9],[-22,-8]], '#ffd2a6');
      poly([[-22,-15],[-17,-22],[-12,-25],[-7,-25],[-9,-23],[-14,-21],[-18,-16],[-20,-11]], '#fff2cb');
      rect(-22,-6,2,3,'#ffc590');
      rect(-5,-30,4,1,'#ffdaac');
      poly([[-1,28],[-5,36],[5,36],[2,29]], ink);
      poly([[0,31],[-2,34],[3,34],[2,31]], '#f67882');
      path([[0,36],[2,42],[Math.round(4*Math.sin(u*4)),49],[-1,56]], '#f3c1b5');
      for (const [sx, sy, phase] of [[-10,-10,0],[10,-17,.2],[5,2,.42],[-11,12,.68],[15,12,.85]]) {
        ctx.globalAlpha = charged * (.62+.38*smooth(phase, phase+.18, charged));
        charge(sx, sy, false, 3, '#67365c');
      }
      ctx.restore();
    }

    function charge(x, y, plus, scale, shadow = '#312747') {
      const color = plus ? gold : violet;
      oval(x, y, scale+1, scale+1, shadow);
      oval(x, y, scale, scale, color);
      rect(x-scale+1, y, scale*2-1, 1, shadow);
      if (plus) rect(x, y-scale+1, 1, scale*2-1, shadow);
    }

    function hero(u, ending, reaction = 0) {
      const pull = .58 + .39*smooth(0,.52,u);
      const ctx = context();
      room();
      sink();
      faucet();
      oval(55, 224, 40, 6, '#37263d');
      oval(55, 225, 26, 3, '#2c2136');
      ctx.save();
      ctx.translate(9, 41);
      ctx.scale(.8,.8);
      const flourish = smooth(0, .27, reaction);
      const bounce = Math.sin(u*3.8)*.8 - 5*flourish*Math.sin(reaction*5.3);
      gaze(5-14*flourish, -1-3*flourish);
      const [x,y] = cat(20, 21+bounce, .86, -.10*flourish,
        .18 + .14*Math.sin(u*5) + .24*flourish, u);
      const balloonX = x - 12 - 12*(1-smooth(0,.53,u));
      const balloonY = y - 48;
      path([[balloonX+2,balloonY+43],[x-6,y-3],[x-9,y]], '#f3c1b5');
      balloon(balloonX, balloonY, .91, u, ending ? .82 : 0);
      ctx.restore();
      stream(u, pull);
      if (ending) {
        for (let i = 0; i < 4; i++) {
          const p = (u*1.6+i/4)%1;
          context().globalAlpha = (1-p)*.74;
          spark(111+p*13, 128+i*8, i%2 ? gold : jade, 2);
        }
        context().globalAlpha = 1;
      }
      if (reaction > 0) {
        const scale = 2 + Math.round(2*flourish);
        ctx.globalAlpha = flourish;
        spark(29, 75 + Math.sin(reaction*4)*3, gold, scale);
        spark(82, 64 + Math.cos(reaction*4)*3, ice, scale);
        spark(99, 85, jade, 2);
        ctx.globalAlpha = 1;
      }
    }

    function rubbing(u) {
      const ctx = context();
      room();
      const x = 100 + Math.round(Math.sin(u*9.1)*18);
      const y = 83 + Math.round(Math.cos(u*9.1)*5);
      ctx.save();
      ctx.translate(18, 39);
      ctx.scale(1.08,1.08);
      gaze(3, -7);
      cat(28, 29, .59, .05, .13, u, true);
      ctx.restore();
      // Tail string, raised left paw, then a short burst of transferred electrons.
      path([[122,196],[137,174],[133,143],[x+3,y+48]], '#2a2038', 10);
      path([[122,196],[137,174],[133,143],[x+3,y+48]], '#dac9d4', 6);
      path([[124,195],[136,174],[132,145],[x+3,y+48]], '#f7e5dd', 2);
      balloon(x, y, 1.12, u, smooth(.9,2.2,u));
      oval(x+3, y+56, 6, 5, ink);
      oval(x+3, y+55, 5, 3, '#f9e8db');
      for (let i = 0; i < 6; i++) {
        const p = (u*1.3+i/6)%1;
        const dx = (i%2 ? 1 : -1)*(21+p*16);
        const sy = y+18-p*(13+i*3);
        ctx.globalAlpha = Math.sin(p*Math.PI)*smooth(.16,.63,u);
        if (i < 3) spark(x+dx,sy,gold,2);
        else charge(x+dx,sy,false,2);
      }
      ctx.globalAlpha = 1;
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

    function charged(u) {
      diagram();
      balloon(89,131+Math.sin(u*3)*2,1.64,u,smooth(0,.44,u));
      for (let i = 0; i < 8; i++) {
        const angle = i*Math.PI/4+u*.2;
        const p = (i*.29+u*.85)%1;
        const x = 89+Math.cos(angle)*(49+p*12);
        const y = 131+Math.sin(angle)*(60+p*5);
        context().globalAlpha = Math.sin(Math.PI*p)*smooth(.3,.85,u);
        if (i%3) charge(x,y,false,3);
        else spark(x,y,gold);
      }
      context().globalAlpha = 1;
    }

    function ions(u, polarized) {
      diagram();
      const gather = polarized ? smooth(.05,1.55,u) : 0;
      const left = 44;
      const right = 134;
      const top = 65;
      const bottom = 200;
      if (polarized) balloon(146,124,1.03,u,1);
      poly([[left-6,top],[right-14,top],[right-10,top+7],[right-13,bottom],[left-11,bottom],[left-6,bottom-8]], '#242d4b');
      poly([[left-3,top],[right-17,top],[right-14,top+8],[right-16,bottom],[left-8,bottom],[left-3,bottom-8]],
        gradient(left,top,right,bottom,[[0,'#3d7ca2'],[.43,'#41608f'],[1,'#385275']]));
      path([[left-1,top+4],[left-1,bottom-8],[left-6,bottom]], '#a4e5f5', 2);
      path([[right-18,top+2],[right-16,top+11],[right-18,bottom-1]], '#91d8e9', 2);
      for (let i = 0; i < 20; i++) {
        const py = top+5+((i*29+u*(11+i%3))%126);
        rect(left+5+(i*19)%62,py,1+(i%4),1,'#649fc7');
      }
      for (let i = 0; i < 12; i++) {
        const plus = i%2===0;
        const px = 53+(i*17)%49+Math.sin(u*2.75+i*1.9)*4;
        const x = px+(gather*(plus ? 105-px : 53-px));
        const y = 78+i*10+Math.cos(u*2.4+i)*4;
        if (plus && gather>.38) glow(x,y,12,'255,209,112',.3*gather);
        charge(x,y,plus,4);
      }
      if (polarized && gather>.55) {
        const p = (u*1.8)%1;
        context().globalAlpha = gather*Math.sin(Math.PI*p);
        spark(117,119,ice,2);
        spark(121,150,gold,2);
        context().globalAlpha = 1;
      }
    }

    return {
      [names[0]]: () => hero(state.local, false),
      [names[1]]: () => rubbing(state.local),
      [names[2]]: () => charged(state.local),
      [names[3]]: () => ions(state.local, false),
      [names[4]]: () => ions(state.local, true),
      [names[5]]: () => hero(state.local, true, state.reaction),
    };
  });

  window.drawArt004 = (ctx, {scene, local, width: outputWidth, height: outputHeight, loop = 0, reaction = 0}) => {
    state = {local, reaction};
    if (loop >= 1) {
      state = {local: 0};
      window.paint(ctx, episode, 0);
      return;
    }
    window.paint(ctx, episode, scene*5+.14);
    if (scene !== 5 || loop <= 0) return;
    if (!resetPlate) {
      resetPlate = document.createElement('canvas');
      resetPlate.width = width;
      resetPlate.height = height;
      state = {local: 0};
      window.paint(resetPlate.getContext('2d'), episode, 0);
    }
    ctx.save();
    ctx.globalAlpha = loop*loop*(3-2*loop);
    ctx.drawImage(resetPlate,0,0,outputWidth,outputHeight);
    ctx.restore();
  };
})();
