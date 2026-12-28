// Makes voice.wav for an episode with Google's Puck voice and voice-style.txt.
//   node voice.cjs [folder]     no folder: the episode changed most recently
//   node voice.cjs --key        enter a different Gemini API key
// The key is asked for once. Windows encrypts it for this user account, and it
// is kept outside the project folder.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const VOICE='Puck',MODEL=process.env.GEMINI_TTS_MODEL||'gemini-3.8-flash-tts',ENDPOINT=process.env.GEMINI_TTS_URL||'https://generativelanguage.googleapis.com/v1beta/interactions';
const KEY=path.join(process.env.APPDATA||os.homedir(),'CorruptedBit','gemini-key.txt'),args=process.argv.slice(2);
const shell=(script,opts)=>spawnSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-Command',script],{env:{...process.env,CB_KEY_FILE:KEY},encoding:'utf8',...opts});
function askKey(){
  console.log('\nOne-time setup: get a free Gemini API key at https://aistudio.google.com/apikey\nPaste it here and press Enter. It stays hidden while you paste.\n');
  fs.mkdirSync(path.dirname(KEY),{recursive:true});
  const r=shell("$k=Read-Host 'Gemini API key' -AsSecureString; if($k.Length -lt 10){exit 1}; $k | ConvertFrom-SecureString | Set-Content -LiteralPath $env:CB_KEY_FILE",{stdio:'inherit'});
  if(r.error||r.status!==0)throw new Error('No key was saved. Run this again and paste the key.');
}
function readKey(){
  if(process.env.GEMINI_API_KEY)return process.env.GEMINI_API_KEY.trim();
  if(!fs.existsSync(KEY)){if(!process.stdin.isTTY)throw new Error('No Gemini API key is saved yet. Double-click Make Voice.bat once and paste it there.');askKey();}
  const r=shell("$s=(Get-Content -Raw -LiteralPath $env:CB_KEY_FILE).Trim() | ConvertTo-SecureString; [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))");
  const k=(r.stdout||'').trim();if(r.error||r.status!==0||!k)throw new Error('The saved key could not be read. Delete '+KEY+' and run this again.');return k;
}
function newest(){
  const root=path.join(__dirname,'..','..','episodes'),list=fs.readdirSync(root).map(n=>path.join(root,n)).filter(d=>fs.existsSync(path.join(d,'episode.js'))).map(d=>[fs.statSync(path.join(d,'episode.js')).mtimeMs,d]).sort((a,b)=>b[0]-a[0]);
  if(!list.length)throw new Error('There is no episode in '+root);return list[0][1];
}
function wav(result){
  const parts=(result.steps||[]).filter(s=>s?.type==='model_output').flatMap(s=>s.content||[]).filter(c=>c?.type==='audio'&&c.data);
  if(!parts.length)throw new Error('Google sent back no audio. Try again.');
  const all=parts.map(c=>Buffer.from(c.data,'base64')),whole=all.findLast(b=>b.length>44&&b.toString('ascii',0,4)==='RIFF');if(whole)return whole;
  const pcm=Buffer.concat(all),rate=Number(parts[0].sample_rate||/rate=(\d+)/i.exec(parts[0].mime_type||'')?.[1]||24000),h=Buffer.alloc(44);
  h.write('RIFF',0);h.writeUInt32LE(36+pcm.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(rate,24);h.writeUInt32LE(rate*2,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(pcm.length,40);
  return Buffer.concat([h,pcm]);
}
const seconds=b=>{let i=12;while(i+8<=b.length){const n=b.readUInt32LE(i+4);if(b.toString('ascii',i,i+4)==='data')return Math.min(n,b.length-i-8)/b.readUInt32LE(28);i+=8+n+n%2;}return 0;};
async function main(){
  if(args.includes('--key')){askKey();console.log('Key saved.');return;}
  const given=args.find(a=>!a.startsWith('--')),folder=given?path.resolve(given):newest(),ep=require('./load.cjs').readEpisode(path.join(folder,'episode.js'));
  const text=ep.script.replace(/\*/g,'').replace(/\s+/g,' ').trim(),style=fs.readFileSync(path.join(__dirname,'voice-style.txt'),'utf8').trim(),key=readKey();
  console.log(`\nEpisode: ${ep.title||path.basename(folder)}\nVoice:   ${VOICE}\n\n${text}\n\nRecording...`);
  const r=await fetch(ENDPOINT,{method:'POST',redirect:'error',signal:AbortSignal.timeout(180000),headers:{'Content-Type':'application/json','x-goog-api-key':key},body:JSON.stringify({model:MODEL,store:false,
    input:[{type:'user_input',content:[{type:'text',text,annotations:[{type:'speech_metadata',style}]}]}],response_format:{type:'audio'},generation_config:{speech_config:[{voice:VOICE}]}})});
  if([401,403].includes(r.status)&&!process.env.GEMINI_API_KEY)fs.rmSync(KEY,{force:true}); // ask again next time
  if(!r.ok){const m=(await r.json().catch(()=>null))?.error?.message||'';throw new Error(({401:'Google did not accept the key. Run this again and paste a new one.',403:'Google did not accept the key. Run this again and paste a new one.',429:'The free limit is used up for now. Try again later.'}[r.status]||`Google answered with error ${r.status}.`)+(m?`\n${m}`:''));}
  const sound=wav(await r.json()),out=path.join(folder,'voice.wav');
  if(fs.existsSync(out)){const old=path.join(folder,'old-takes');fs.mkdirSync(old,{recursive:true});let n=1;while(fs.existsSync(path.join(old,`voice-${n}.wav`)))n++;fs.renameSync(out,path.join(old,`voice-${n}.wav`));console.log(`Your earlier take is kept as old-takes\\voice-${n}.wav`);}
  fs.writeFileSync(out,sound);console.log(`\nSaved ${out}\nLength: ${seconds(sound).toFixed(1)} seconds`);
  if(process.platform==='win32'&&process.stdin.isTTY)spawnSync('cmd.exe',['/c','start','""',`"${out}"`],{windowsVerbatimArguments:true});
}
main().catch(e=>{console.log('\nCould not make the voice: '+e.message);process.exitCode=1;});
