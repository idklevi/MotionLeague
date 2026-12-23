// Browser checks for Beat Strike. Each scenario is independent and takes under a minute:
//   node scripts/beat-strike-smoke.mjs camera|loss|tutorial|keyboard|rounds|music|routes
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const scenario=process.argv[2] ?? 'keyboard', origin=process.env.MOTIONLEAGUE_URL ?? 'http://127.0.0.1:5173';
const chrome=process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const shots=process.env.MOTIONLEAGUE_SCREENSHOTS;
// A fixed level stops automatic detail changes, which would make graphics memory incomparable between rounds.
const detail=process.env.MOTIONLEAGUE_STAGE_DETAIL;
const [width,height]=(process.env.MOTIONLEAGUE_VIEWPORT ?? '1280x720').split('x').map(Number);
const profile=await mkdtemp(join(tmpdir(),'motionleague-beat-'));
const browser=spawn(chrome,['--headless=new','--no-first-run','--disable-dev-shm-usage','--mute-audio','--autoplay-policy=no-user-gesture-required',
  '--use-fake-device-for-media-stream','--remote-debugging-port=0','--user-data-dir='+profile,...(process.env.MOTIONLEAGUE_CHROME_ARGS?.split(' ') ?? []),'about:blank']);
const errors=[], requests=[], pending=new Map();
let socket, id=0, fixture;
const send=(method,params={})=>new Promise((resolve,reject)=>{
  const request=++id, timer=setTimeout(()=>{pending.delete(request);reject(Error(method+' timed out'));},15000);
  pending.set(request,message=>{clearTimeout(timer);pending.delete(request);message.error ? reject(Error(message.error.message)) : resolve(message.result);});
  socket.send(JSON.stringify({id:request,method,params}));
});
async function run(expression) {
  const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}
async function until(expression,ms=15000) {
  const end=Date.now()+ms;
  while (Date.now()<end) {if (await run('!!('+expression+')')) return;await delay(50);}
  throw Error('Timed out waiting for '+expression+'\n'+await run("document.querySelector('main')?.innerText.slice(0,500)")+'\n'+errors.join('\n'));
}
const press=label=>run(`(()=>{const all=[...document.querySelectorAll('button,a,label')].filter(b=>(b.textContent.trim()===${JSON.stringify(label)}||b.getAttribute('aria-label')===${JSON.stringify(label)})&&b.getBoundingClientRect().height>0);
  const target=all.at(-1);if(!target)throw Error('No control named '+${JSON.stringify(label)});if(target.disabled)throw Error(${JSON.stringify(label)}+' is disabled');target.click();})()`);
async function shot(name) {
  if (!shots) return;
  await mkdir(shots,{recursive:true});
  await writeFile(join(shots,name+'.jpg'),Buffer.from((await send('Page.captureScreenshot',{format:'jpeg',quality:85})).data,'base64'));
}
/** Opens the page with chosen settings. An excerpt keeps rounds short; `hits` plays the keyboard on the beat. */
async function open({settings={},excerpt,track='thorn-parade'}={}) {
  await send('Page.navigate',{url:origin+'/'});
  await until("document.querySelector('.poster')");
  await run(`localStorage.setItem('motionleague.beat-strike.settings.v1',JSON.stringify(${JSON.stringify({input:'keyboard',difficulty:'standard',tutorialDone:true,lastTrack:track,...detail ? {quality:detail} : {},...settings})}))`);
  await run(`(async()=>{
    // Vite may add a version to module addresses, so use the exact ones the page imports.
    window.load=async name=>import((await (await fetch('/src/beat/index.tsx')).text()).match(new RegExp('"(/src/beat/'+name+'[^"]*)"'))?.[1]??'/src/beat/'+name);
    ${excerpt ? `for (const song of (await load('library.ts')).originals) song.excerpt={startMs:${excerpt[0]},endMs:${excerpt[1]}};` : ''}
    const {Show}=await load('show.ts'), set=Show.prototype.setTrack;
    Show.prototype.setTrack=function(track){window.show=this;return set.call(this,track);};
    window.hits=()=>{const done=new WeakMap();window.robot=setInterval(()=>{const round=window.show?.round;if(round?.state!=='play')return;
      const seen=done.get(round.session)??new Set();done.set(round.session,seen);
      round.session.chart.notes.forEach((note,i)=>{if(!seen.has(i)&&note.hitTimeMs<=round.songMs+6){seen.add(i);
        const code={LH:'KeyQ',LM:'KeyA',LL:'KeyZ',RH:'KeyP',RM:'KeyL',RL:'KeyM'}[note.targetId];window.dispatchEvent(new KeyboardEvent('keydown',{code,bubbles:true}));}});},4);};
  })()`);
  await run("location.hash='beat-strike'");
  await until("document.querySelector('.beat-song') && window.show?.view");
}
const counts=()=>run("[...document.querySelectorAll('.beat-result .result-facts dd')].map(x=>Number(x.textContent))");
const store=()=>run("JSON.parse(localStorage.getItem('motionleague.beat-strike.scores.v1')??'{}')");

const scenarios={
  async keyboard() {
    await open({excerpt:[30000,42000]});
    await run("localStorage.setItem('motionleague.rapid-dodge-v1.best','700')");
    await run('hits()');
    await press('Play');
    await until("document.querySelector('.beat-count:not([hidden])')");
    await until('window.show.round?.songMs>33500');
    await press('Pause');
    await until("document.querySelector('.beat-pause')");
    const [at,judged]=await run('[show.round.songMs,show.round.session.resolved]');
    await delay(700);
    assert.deepEqual(await run('[show.round.songMs,show.round.session.resolved,show.audio.sources]'),[at,judged,0],'a pause must freeze the song, chart and sound');
    await shot('keyboard-pause');
    await press('Resume');
    await until("document.querySelector('.beat-count:not([hidden])')");
    assert.equal(await run('show.audio.sources'),1,'one recording after resume');
    await until("document.querySelector('.beat-result')",25000);
    const [perfect,great,good,miss]=await counts();
    assert.ok(perfect+great>=.9*(perfect+great+good+miss) && miss===0,'keyboard hits land on the beat: '+[perfect,great,good,miss]);
    const table=await store(), keys=Object.keys(table);
    assert.equal(keys.length,1);
    assert.match(keys[0],/^beat-strike-v1\|thorn-parade\|standard\|.+\|keyboard$/);
    assert.equal(await run("localStorage.getItem('motionleague.rapid-dodge-v1.best')"),'700','Rapid Dodge history is untouched');
    await shot('keyboard-result');
    // Muted and with reduced motion, timing cues and scoring still work.
    await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await run("(async()=>{const m=await import('/src/audio-preferences.ts');m.updateAudioPreferences({muted:true});})()");
    await press('Play again');
    await until('window.show.round?.songMs>31000');
    assert.equal(await run('show.reduced'),true);
    await until("document.querySelector('.beat-result')",25000);
    assert.equal((await counts())[3],0);
    assert.equal(Object.values(await store())[0].length,2);
    return {counts:[perfect,great,good,miss]};
  },
  async camera() {
    await open({settings:{input:'camera',difficulty:'standard'},excerpt:[30000,48000]});
    await run('beatCamera.absent=true');
    await press('Play');
    await until("document.querySelector('.setup-status')?.textContent.includes('head, shoulders')");
    await run('beatCamera.absent=false;beatCamera.shift=-.27');
    await until("/right/i.test(document.querySelector('.setup-status').textContent)");
    await shot('camera-adjust');
    await run('beatCamera.scale=.5');
    await until("/back/i.test(document.querySelector('.setup-status').textContent)");
    await run('beatCamera.shift=0;beatCamera.scale=.24');
    await until("document.querySelector('.setup-status').dataset.state==='hold'");
    await shot('camera-setup');
    await until('window.show.round?.songMs>38000',25000);
    await shot('camera-play');
    const deltas=await run('show.round.session.results.filter(Boolean).filter(r=>r.judgment!=="miss").map(r=>Math.round(r.deltaMs))');
    await until("document.querySelector('.beat-result')",25000);
    const [perfect,great,good,miss]=await counts(), total=perfect+great+good+miss;
    assert.ok(miss<=total*.05 && perfect+great>=total*.85,'synthetic wrists score on the beat: '+[perfect,great,good,miss]);
    assert.match(Object.keys(await store())[0],/\|camera$/);
    await press('Change song');
    await until("document.querySelector('.beat-song')");
    assert.deepEqual(await run('[beatCamera.starts,beatCamera.stops]'),[1,1],'the camera stops when the player leaves');
    // A refused camera offers a retry and a way back.
    await run("beatCamera.deny='NotAllowedError: Permission denied'");
    await press('Play');
    await until("document.querySelector('.camera-recovery')");
    await shot('camera-denied');
    await run("beatCamera.deny=''");
    await press('Try again');
    await until('window.show.round?.songMs>28000',20000);
    return {counts:[perfect,great,good,miss],medianMs:deltas.sort((a,b)=>a-b)[deltas.length>>1]};
  },
  async loss() {
    await open({settings:{input:'camera',comfort:true},excerpt:[30000,44000]});
    await press('Play');
    await until('window.show.round?.songMs>33000',20000);
    await run('beatCamera.absent=true');
    await until("document.querySelector('.beat-lost:not([hidden])')");
    await until("document.querySelector('.beat-pause')",6000);
    const at=await run('show.round.songMs');
    await shot('camera-lost');
    await delay(500);
    assert.equal(await run('show.round.songMs'),at);
    await run('beatCamera.absent=false');
    await until("window.show.round?.state==='play'",6000);
    assert.equal(await run('show.audio.sources'),1);
    assert.ok(await run('show.round.songMs')<at,'a count-in runs before the song continues');
    // A resting hand that never moves again must not score.
    await run("beatCamera.hide='LR'");
    const before=await run('show.round.session.counts.miss');
    await until("document.querySelector('.beat-result')",25000);
    const [perfect,great,good,miss]=await counts();
    assert.ok(miss>before+3,'hidden hands cannot score');
    assert.match(Object.keys(await store())[0],/\|camera-comfort$/);
    return {counts:[perfect,great,good,miss]};
  },
  async tutorial() {
    await open({settings:{input:'camera',tutorialDone:false},excerpt:[30000,40000]});
    await press('Play');
    await until("document.querySelector('.beat-coach:not([hidden])')?.textContent.includes('Left')",20000);
    await until('window.show.round?.songMs>5200');
    await shot('tutorial-left');
    await until("document.querySelector('.beat-coach').textContent.includes('Both')",30000);
    await delay(900);
    await shot('tutorial-both');
    const hit=await run('show.round.session.summary().counts');
    assert.ok(hit.miss<=1,'the warm-up is playable');
    await until("document.querySelector('.beat-progress span').textContent==='Thorn Parade'",20000);
    assert.equal(await run("JSON.parse(localStorage.getItem('motionleague.beat-strike.settings.v1')).tutorialDone"),true);
    assert.deepEqual(await store(),{},'warm-up is never saved');
    return {warmup:hit};
  },
  async rounds() {
    // Six short rounds with changing songs: nothing may pile up.
    await open({settings:{quality:detail ?? 'high'},excerpt:[34000,42000]});
    await run('hits()');
    const seen=[];
    for (let i=0;i<6;i++) {
      if (i) {
        await press('Change song');
        await until("document.querySelector('.beat-song')");
        await run(`document.querySelectorAll('.beat-songs li button')[${i%3}].click()`);
        await delay(350);
      }
      const title=await run("document.querySelector('.beat-title h1').textContent");
      await press('Play');
      await run("show.audio.clock && 0");
      await until('window.show.round?.songMs>34200',12000);
      assert.equal(await run('show.audio.sources'),1);
      if (i<3) await until("document.querySelector('.beat-result')",14000);
      else {await press('Pause');await until("document.querySelector('.beat-pause')");}
      // The browser reports a stopped recording a moment after the pause.
      await until('show.audio.sources===0',1000);
      seen.push({title,...await run('show.view.memory()'),sources:await run('show.audio.sources'),scenes:await run("document.querySelectorAll('.beat-stage canvas').length"),heap:Math.round(await run('performance.memory.usedJSHeapSize/1048576'))});
    }
    for (let i=0;i<3;i++) {
      assert.equal(seen[i].title,seen[i+3].title);
      // Shapes are counted when first drawn, so totals vary by a few. A stage left behind would add at least 45.
      assert.ok(seen[i+3].geometries<=seen[i].geometries+5 && seen[i+3].textures<=seen[i].textures+1 && seen[i+3].programs<=seen[i].programs+1,'graphics memory is returned: '+JSON.stringify(seen));
    }
    assert.ok(seen.every(row=>row.sources===0 && row.scenes===2),JSON.stringify(seen));
    const stage=await run('(window.old=window.show,1)');
    assert.equal(stage,1);
    await press('Change song');
    await run("location.hash='arcade'");
    await until("document.querySelector('.arcade-hero')");
    assert.deepEqual(await run('[old.view,old.audio.state??null,document.documentElement.className]'),[null,null,''],'leaving releases the stage and audio');
    return {rounds:seen.map(({title,geometries,programs,heap})=>[title,geometries,programs,heap+' MB'])};
  },
  async music() {
    await open();
    const wav=(seconds,bpm,seed)=>`(()=>{const rate=22050,n=rate*${seconds},b=new DataView(new ArrayBuffer(44+n*2)),w=(o,s)=>[...s].forEach((c,i)=>b.setUint8(o+i,c.charCodeAt(0)));
      w(0,'RIFF');b.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,rate,true);b.setUint32(28,rate*2,true);b.setUint16(32,2,true);b.setUint16(34,16,true);w(36,'data');b.setUint32(40,n*2,true);
      const step=60/${bpm};for(let i=0;i<n;i++){const t=i/rate-.31,k=Math.floor(t/step),p=t-k*step;const v=t<0?0:Math.sin(2*Math.PI*(k%4?90:60)*p)*Math.exp(-p*22)*.8+(k%2?(Math.sin(i*${seed}.7)*Math.exp(-p*40)*.4):0)+Math.sin(2*Math.PI*220*2**((k%8)/12)*t)*.12;b.setInt16(44+i*2,v*30000,true);}return b.buffer;})()`;
    const give=(selector,files)=>run(`(()=>{const input=document.querySelectorAll('.beat-dialog input[type=file]')[${selector}],data=new DataTransfer();for(const f of [${files}])data.items.add(f);input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await press('My Music');
    await until("document.querySelector('.beat-dialog input[type=file]')");
    await give(0,`new File([${wav(24,100,3)}],'Test Maker - First Clicks.wav',{type:'audio/wav'}),new File([${wav(24,128,5)}],'Second Clicks.wav',{type:'audio/wav'}),new File([new Uint8Array(5000)],'broken.mp3',{type:'audio/mpeg'}),new File([],'empty.wav',{type:'audio/wav'}),new File(['x'],'notes.txt',{type:'text/plain'})`);
    await until("[...document.querySelectorAll('.beat-jobs li')].length===4 && ![...document.querySelectorAll('.beat-jobs li')].some(x=>/waiting|working/.test(x.dataset.state))",40000);
    const states=await run("[...document.querySelectorAll('.beat-jobs li')].map(x=>x.dataset.state)");
    assert.deepEqual(states,['done','done','failed','failed']);
    await shot('music-import');
    const tempos=await run("[...document.querySelectorAll('.beat-library small')].map(x=>Number(x.textContent.match(/(\\d+) BPM/)[1]))");
    assert.deepEqual(tempos,[100,128]);
    await press('Edit');
    await until("document.querySelector('.beat-venues')");
    // A cover changes the palette without leaving the page.
    await run(`(async()=>{const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');x.fillStyle='#0a3d2e';x.fillRect(0,0,64,64);x.fillStyle='#ff7a00';x.fillRect(8,8,30,30);x.fillStyle='#20c0ff';x.fillRect(38,38,20,20);window.cover=await new Promise(r=>c.toBlob(r));})()`);
    const palette=()=>run("[...document.querySelectorAll('.beat-swatches input')].map(x=>x.value).join()");
    const plain=await palette();
    await give(0,"new File([window.cover],'cover.png',{type:'image/png'})");
    await until("document.querySelector('.beat-cover-edit img')");
    assert.notEqual(await palette(),plain);
    await run("[...document.querySelectorAll('.beat-venues button')].find(x=>x.textContent.includes('Golden Arches')).click()");
    await shot('music-details');
    await press('Beat and chart');
    await until("document.querySelector('.beat-wave')");
    const first=await run("Number(document.querySelectorAll('.beat-timing input')[1].value)");
    await press('10 ms later');
    assert.equal(await run("Number(document.querySelectorAll('.beat-timing input')[1].value)"),first+10);
    await press('10 ms earlier');
    await press('Listen with clicks');
    await until('window.show.audio.sources===1');
    await delay(1500);
    await shot('music-chart');
    await press('Pause');
    await press('left high');
    assert.equal(await run("[...document.querySelectorAll('.beat-dialog button')].find(x=>x.textContent==='Rebuild automatic notes').disabled"),false);
    await press('Rebuild automatic notes');
    await press('Done');
    await until("!document.querySelector('.beat-dialog') && document.querySelector('.beat-title h1').textContent==='Second Clicks'");
    await run('hits()');
    await press('Play');
    await until("document.querySelector('.beat-result')",45000);
    const [perfect,great,good,miss]=await counts();
    assert.equal(miss,0);
    // Without the opt-in, a reload forgets the audio and keeps the details. Adding the same file reconnects it.
    await press('Change song');
    await open();
    await until("document.querySelectorAll('.beat-songs li').length===5");
    await run("document.querySelector('.beat-songs li button').click()");
    await until("document.querySelector('.play-cta').disabled");
    await press('My Music');
    await until("document.querySelector('.beat-dialog input[type=file]')");
    await press('Keep audio files in this browser');
    await give(0,`new File([${wav(24,100,3)}],'renamed.wav',{type:'audio/wav'})`);
    await until("document.querySelector('.beat-jobs')?.textContent.includes('connected again') && document.querySelector('.beat-library').textContent.includes('kept')");
    await press('Close');
    await open({settings:{keepFiles:true}});
    await until("document.querySelectorAll('.beat-songs li').length===5");
    await run("document.querySelector('.beat-songs li button').click()");
    await until("!document.querySelector('.play-cta').disabled");
    await press('My Music');
    await until("document.querySelector('.beat-library')");
    await run("document.querySelector('.beat-library li .quiet').click()");
    await press('Delete song and scores');
    await until("document.querySelectorAll('.beat-library li').length===1");
    return {states,tempos,counts:[perfect,great,good,miss]};
  },
  async routes() {
    await open();
    for (const id of ['volt-harbor','sugar-static','thorn-parade','sugar-static']) {
      await run(`[...document.querySelectorAll('.beat-songs li button')].find(x=>x.textContent.includes(${JSON.stringify({'volt-harbor':'Volt','sugar-static':'Sugar','thorn-parade':'Thorn'}[id])})).click()`);
      await delay(id==='thorn-parade' ? 20 : 250);
    }
    assert.equal(await run("document.querySelector('.beat-facts div:nth-child(3) dd').textContent"),'Candy Riot');
    assert.ok(await run('document.documentElement.scrollWidth<=innerWidth'),'no sideways scrolling');
    // Old links open the replacement, and the retired game is no longer offered.
    await run("location.hash='rapid-dodge'");
    await until("location.hash==='#beat-strike' && document.querySelector('.beat-song')");
    await run("location.hash='arcade'");
    await until("document.querySelector('.arcade-hero')");
    assert.deepEqual(await run("[...document.querySelectorAll('.catalogue h3')].map(x=>x.textContent)"),['Obstacle Run','Beat Strike','PhysTris']);
    await shot('arcade');
    await press('Play Beat Strike');
    await until("document.querySelector('.beat-song')");
    await press('Listen');
    await until('window.show.audio.sources===1',15000);
    await press('Stop');
    await until('window.show.audio.sources===0');
    await press('Options');
    await until("document.querySelector('.beat-dialog')");
    await shot('options');
    return {};
  },
};

try {
  const address=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Chrome did not start')),15000);
    browser.stderr.on('data',chunk=>{const found=String(chunk).match(/DevTools listening on ws:\/\/([^/]+)/);if (found) {clearTimeout(timer);resolve(found[1]);}});
  });
  const page=(await (await fetch('http://'+address+'/json/list')).json()).find(tab=>tab.type==='page');
  socket=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if (message.id) pending.get(message.id)?.(message);
    if (message.method==='Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method==='Runtime.consoleAPICalled' && message.params.type==='error') errors.push(message.params.args.map(arg=>arg.value ?? arg.description).join(' '));
    if (message.method==='Network.requestWillBeSent') requests.push(message.params.request);
    if (message.method==='Fetch.requestPaused') void send('Fetch.fulfillRequest',{requestId:message.params.requestId,responseCode:200,responseHeaders:[{name:'content-type',value:'text/javascript'}],body:fixture});
  });
  for (const domain of ['Runtime','Page','Network']) await send(domain+'.enable');
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  if (['camera','loss','tutorial'].includes(scenario)) {
    fixture=(await readFile(new URL('./beat-camera-fixture.mjs',import.meta.url))).toString('base64');
    await send('Fetch.enable',{patterns:[{urlPattern:'*/src/camera.ts*'}]});
  }
  const started=Date.now();
  if (!scenarios[scenario]) throw Error('Unknown scenario '+scenario);
  const result=await scenarios[scenario]().catch(async error=>{await shot(scenario+'-failed');throw error;});
  // Nothing may leave this computer: no other origin, and nothing but page and module reads.
  const outside=requests.filter(({url,method})=>/^https?:/.test(url) && (new URL(url).origin!==new URL(origin).origin || method!=='GET'));
  assert.deepEqual(outside.map(({url,method})=>method+' '+url),[]);
  assert.deepEqual(errors,[]);
  console.log('PASS',scenario,((Date.now()-started)/1000).toFixed(0)+' s',JSON.stringify(result));
} catch (error) {
  console.error('FAIL',scenario,error.stack ?? error,errors.slice(0,3).join('\n'));
  process.exitCode=1;
} finally {
  socket?.close();
  const ended=new Promise(resolve=>browser.once('exit',resolve));
  browser.kill();
  await Promise.race([ended,delay(4000)]);
  browser.stderr.destroy();
  await rm(profile,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});
  process.exit();
}
