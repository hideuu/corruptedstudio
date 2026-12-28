// Tests an episode's acting at 60 samples a second, before any rendering:
//   node rig-check.cjs <art file>
// Works for any art file that lists its shots in window.episodeShots. Fails on
// elbow or wrist jumps, stretched arms, jerky bodies, frozen poses, and objects
// that teleport or slip out of the paw.
(async()=>{
  const w=await require('./load-art.cjs')(process.argv[2]||'art008-v3.js'),dt=1/60,problems=[],max={wrist:0,elbow:0,lean:0,tilt:0,stretch:0,grip:0};
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  for(const shot of w.episodeShots){
    let prev,quiet=0;
    const bad=(t,m)=>problems.push(`${shot.name} ${(shot.from+t).toFixed(2)}s: ${m}`);
    for(let t=0;t<shot.to-shot.from;t+=dt){
      const s=shot.at(t);
      for(const side of ['right','left']){
        const a=s.pose[side];max.stretch=Math.max(max.stretch,a.stretch);
        if(a.stretch>s.pose.MAX_STRETCH)bad(t,`${side} arm stretched x${a.stretch.toFixed(2)}`);
        if(prev)for(const [joint,limit] of [['elbow',220],['wrist',260]]){const v=dist(a[joint],prev.pose[side][joint])/dt;max[joint]=Math.max(max[joint],v);if(v>limit)bad(t,`${side} ${joint} jumps (${v.toFixed(0)}/s)`);}
      }
      if(s.held){const g=Math.abs(dist(s.orange,s.pose.right.wrist)-s.hold);max.grip=Math.max(max.grip,g);if(g>.5)bad(t,'object leaves the paw');}
      if(prev){
        const lean=Math.abs(s.pose.a-prev.pose.a)*57.3/dt,tilt=Math.abs(s.tilt-prev.tilt)/dt;max.lean=Math.max(max.lean,lean);max.tilt=Math.max(max.tilt,tilt);
        if(lean>40)bad(t,'body snaps');if(tilt>45)bad(t,'head snaps');
        if(dist(s.orange,prev.orange)>5)bad(t,`object jumps ${dist(s.orange,prev.orange).toFixed(1)}`);
        const alive=dist(s.pose.right.shoulder,prev.pose.right.shoulder)+Math.abs(s.tilt-prev.tilt);
        quiet=alive<.0015?quiet+dt:0;if(quiet>.4){bad(t,'cat is frozen');quiet=0;}
      }
      prev=s;
    }
  }
  console.log('Peaks:',Object.entries(max).map(([k,v])=>k+' '+v.toFixed(2)).join(', '));
  if(problems.length){console.error(problems.join('\n'));process.exitCode=1;}else console.log('Motion check passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
