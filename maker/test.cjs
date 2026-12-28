// Feeds the maker good and broken episodes and checks what it says about them.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const good=fs.readFileSync(path.join(__dirname,'free-plan','example-episode.js'),'utf8'),swap=(a,b)=>{if(!good.includes(a))throw new Error('test is out of date: '+a);return good.replace(a,b);};
const cases=[
  ['the example, no voice',good,/No problems found/],
  ['pasted with code fences','```js\n'+good+'\n```\n',/No problems found/],
  ['misspelt expression',swap("'startled'","'startld'"),/Did you mean "startled"/],
  ['misspelt move',swap("'orange', 'drop'","'orange', 'dorp'"),/Did you mean "drop"/],
  ['word not in the shot',swap("'suddenly+0.55'","'buoyancy'"),/"buoyancy" is not spoken in this shot/],
  ['shot starts on a missing word',swap("from: 'Remove'","from: 'Banana'"),/"Banana" is not spoken/],
  ['unknown prop',swap("['tiny', 'zoom', 'show']","['tiny', 'zoomer', 'show']"),/no prop "zoomer"/],
  ['unknown kind',swap("kind: 'lens'","kind: 'lense'"),/Did you mean "lens"/],
  ['out of reach',swap("'point:slice'","'grab:slice'"),/too far for the right hand/],
  ['held but never grabbed',swap("['float+0.55', 'grab:orange']","['float+0.55', 'rest']"),/grab:orange/],
  ['broken code',good.replace('shots: [','shots: ['+'{,'),/could not be read at line/],
  ['drawing that fails',good.replace("script:","props:{orange:{r:14,draw(p,k){k.nothing()}}},script:"),/nothing/]
];
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'maker-test-'));let failed=0;
  const run=([name,code,want],i)=>new Promise(ok=>{const d=path.join(root,String(i));fs.mkdirSync(d);fs.writeFileSync(path.join(d,'episode.js'),code);
    const p=spawn(process.execPath,[path.join(__dirname,'make.cjs'),d,'--check'],{windowsHide:true});p.stdout.resume();p.stderr.resume();p.on('exit',()=>{const r=fs.readFileSync(path.join(d,'report.txt'),'utf8'),pass=want.test(r);if(!pass)failed++;console.log(`${pass?'ok  ':'FAIL'} ${name}${pass?'':'\n'+r}`);ok();});});
  for(let i=0;i<cases.length;i+=4)await Promise.all(cases.slice(i,i+4).map((c,j)=>run(c,i+j)));
  fs.rmSync(root,{recursive:true,force:true});console.log(failed?failed+' failed':'All passed');process.exitCode=failed?1:0;})();
