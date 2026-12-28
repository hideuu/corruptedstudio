(function () {
  const clamp = t => Math.max(0, Math.min(1,t));
  const smooth = t => {t=clamp(t);return t*t*(3-2*t);};
  function keyed(time, frames) {
    const stop=frames.findIndex(k=>k[0]>time);
    if(stop<0) return frames.at(-1)[1];
    if(stop===0) return frames[0][1];
    const [a,first]=frames[stop-1], [b,last]=frames[stop];
    return first+(last-first)*smooth((time-a)/(b-a));
  }
  function host(api,{x,y,scale=1,reach=.2,recoil=0,shock=0,mood='curious',t=0,gazeX=2,gazeY=1,headX=0,headY=0,tilt=0,hand,leftHand,point=false,talk=0,silent=true,grounded=false}) {
    const {context,cat,gaze,paw,elbowLimb,oval}=api;
    if(window.corruptedBitCharacter && silent){
      const actor=window.corruptedBitCharacter;
      const name=hand?'hold':shock>.35?'surprised':mood==='pleased'?'smile':mood==='thinking'?'inspect':'neutral';
      const placement={feetX:x+34*scale,feetY:y+212*scale,scale};
      if(hand){const grip=actor.grip(name,placement);placement.feetX+=hand[0]-grip[0];placement.feetY+=hand[1]-grip[1];}
      actor.draw(context(),name,placement);return;
    }
    const ctx=context();
    const bob=grounded?0:Math.sin(t*4)*.85;
    const blink=Math.abs((t%2.7)-2.35)<.09;
    ctx.save();ctx.translate(x,y+bob);ctx.scale(scale,scale);
    gaze(gazeX,gazeY);
    function arm(target,side){
      if(!target)return;
      const wrist=[(target[0]-x)/scale,(target[1]-y-bob)/scale];
      const shoulder=[side===1?50:22,127];
      const delta=[wrist[0]-shoulder[0],wrist[1]-shoulder[1]];
      const length=Math.max(1,Math.hypot(...delta));
      const bend=Math.min(19,Math.sqrt(Math.max(0,32*32-length*length/4)));
      const elbow=[shoulder[0]+delta[0]*.5-delta[1]/length*bend*side,shoulder[1]+delta[1]*.5+delta[0]/length*bend*side];
      elbowLimb(shoulder,elbow,6,5.2);
      oval(elbow[0],elbow[1],5.8,5.8,'#241a34');
      oval(elbow[0],elbow[1],4.5,4.5,'#f4e6d5');
      elbowLimb(elbow,wrist,5.1,4.4);
      paw(wrist[0],wrist[1],Math.atan2(wrist[1]-elbow[1],wrist[0]-elbow[0]),point?.85:.98);
    }
    arm(leftHand,-1);arm(hand,1);
    cat(0,0,reach,recoil,shock,t,Boolean(hand),{mood,headX:headX+(grounded?0:Math.sin(t*3)*.7),headY,tilt,blink,talk:silent?0:talk,silent,hideLeft:Boolean(leftHand)});
    ctx.restore();
  }
  window.episodeActing={keyed,host,smooth};
})();


