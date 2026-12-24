// Browser checks for PhysTris. Each scenario is independent and takes under half a minute:
//   node scripts/phystris-smoke.mjs keyboard|touch|camera|failures|leave
// Set BROWSER=firefox to run the same checks in Firefox. Camera scenarios use synthetic landmarks.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const scenario=process.argv[2] ?? 'keyboard', origin=process.env.MOTIONLEAGUE_URL ?? 'http://127.0.0.1:5173';
const firefox=process.env.BROWSER==='firefox', shots=process.env.MOTIONLEAGUE_SCREENSHOTS;
const program=firefox ? process.env.FIREFOX_BIN ?? '/Applications/Firefox.app/Contents/MacOS/firefox'
  : process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const size=scenario==='touch' ? [390,844] : [1280,800];
const profile=await mkdtemp(join(tmpdir(),'motionleague-phystris-'));
const browser=spawn(program,firefox ? ['--headless','--no-remote','--profile',profile,'--remote-debugging-port','0','about:blank']
  : ['--headless=new','--no-first-run','--disable-dev-shm-usage','--mute-audio','--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0','--user-data-dir='+profile,...(process.env.MOTIONLEAGUE_CHROME_ARGS?.split(' ') ?? []),'about:blank']);
const errors=[], pending=new Map();
let socket, id=0, tab, fixture;
const send=(method,params={})=>new Promise((resolve,reject)=>{
  const request=++id, timer=setTimeout(()=>{pending.delete(request);reject(Error(method+' timed out'));},15000);
  pending.set(request,message=>{clearTimeout(timer);pending.delete(request);
    message.error ? reject(Error(message.error.message ?? message.message)) : resolve(message.result);});
  socket.send(JSON.stringify({id:request,method,params}));
});
/** Every expression returns JSON, which both browser protocols pass back the same way. */
async function run(expression) {
  const code=`(async()=>JSON.stringify(await (${expression})))()`;
  if (firefox) {
    const reply=await send('script.evaluate',{expression:code,target:{context:tab},awaitPromise:true,userActivation:true});
    if (reply.type==='exception') throw Error(reply.exceptionDetails.text);
    return reply.result.value===undefined ? undefined : JSON.parse(reply.result.value);
  }
  const {result,exceptionDetails}=await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true,userGesture:true});
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value===undefined ? undefined : JSON.parse(result.value);
}
async function until(expression,ms=12000) {
  const end=Date.now()+ms;
  while (Date.now()<end) {if (await run('!!('+expression+')')) return;await delay(40);}
  throw Error('Timed out waiting for '+expression+'\n'+await run("document.querySelector('main')?.innerText.slice(0,400)")+'\n'+errors.join('\n'));
}
const $=name=>`document.querySelector('#phystris-${name}')`;
const click=name=>run(`(${$(name)}.click(),1)`);
/** Dispatches at the focused element, so focus mistakes show up as they would for a player. */
const key=(code,hold=0)=>run(`(async()=>{const at=document.activeElement??document.body,key=${JSON.stringify(code)};
  const say=type=>at.dispatchEvent(new KeyboardEvent(type,{code:key,key,bubbles:true,cancelable:true}));
  say('keydown');if(${hold})await new Promise(r=>setTimeout(r,${hold}));say('keyup');return 1;})()`);
async function shot(name) {
  if (!shots) return;
  await mkdir(shots,{recursive:true});
  const {data}=firefox ? await send('browsingContext.captureScreenshot',{context:tab}) : await send('Page.captureScreenshot',{format:'png'});
  await writeFile(join(shots,name+'.png'),Buffer.from(data,'base64'));
}
/** Opens the start screen and keeps hold of the live game and any audio the page creates. */
async function open() {
  for (const page of ['/?setup','/']) {
    // The first visit stores settings, because the app reads them once as it loads.
    if (firefox) await send('browsingContext.navigate',{context:tab,url:origin+page,wait:'complete'});
    else await send('Page.navigate',{url:origin+page});
    await until(`location.search===${JSON.stringify(page.slice(1))} && document.querySelector('.poster')`);
    await run(`(localStorage.setItem('motionleague.audio.v1',JSON.stringify({enabled:true,muted:false,music:.2,effects:.4})),
      localStorage.setItem('phystris.scores',JSON.stringify([{score:90,lines:0,ms:4000,mode:'classic',input:'keyboard',won:false,day:'2026-01-01'}])),1)`);
  }
  await run(`(async()=>{
    // Vite may add a version to module addresses, so use the exact one the page imports.
    const text=await (await fetch('/src/phystris/app.mjs')).text(), {Game}=await import(text.match(new RegExp('"(/src/phystris/engine[^"]*)"'))[1]);
    const fill=Game.prototype.fill;Game.prototype.fill=function(){window.game=this;return fill.call(this);};
    window.contexts=[];const Native=window.AudioContext;window.AudioContext=class extends Native{constructor(...a){super(...a);contexts.push(this);}};
    window.frames=0;const next=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=run=>next(time=>{window.frames++;run(time);});
    return 1;})()`);
  await run("(location.hash='phystris',1)");
  await until("document.querySelector('.pt-poses')");
}
const begin=async(input,mode='classic')=>{
  await run(`(document.querySelector('[name=phystris-input][value=${input}]').click(),document.querySelector('[name=phystris-mode][value=${mode}]').click(),1)`);
  await click('start');
};
const playing=()=>until("document.querySelector('.phystris').dataset.phase==='playing'");
const phase=name=>until(`document.querySelector('.phystris').dataset.phase==='${name}'`);
/** Sets up a board that is one long piece away from clearing four rows. */
const readyQuad=()=>run(`(()=>{for(let y=16;y<20;y++)game.board[y]=Array.from({length:10},(_,x)=>x?1+(x+y)%7:0);
  game.lines=5;game.piece={...game.piece,id:0,x:0,y:3,cells:[[0,0],[0,1],[0,2],[0,3]]};return 1;})()`);
const stackOut=async press=>{for (let i=0;i<30 && await run("game.state==='playing'");i++) await press();};
const records=()=>run("JSON.parse(localStorage.getItem('phystris.scores'))");

const scenarios={
  async keyboard() {
    await open();
    await begin('keyboard');
    await phase('count');await playing();
    // A clicked icon must not swallow the drop key.
    await run(`(()=>{const b=document.querySelector('[data-sound=icon]');b.focus();b.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));return 1;})()`);
    const x=await run('game.piece.x');
    await key('ArrowLeft');assert.equal(await run('game.piece.x'),x-1);
    await key('KeyD',420);
    const held=await run('game.piece.x');
    assert.ok(held>=x+3,'a held key keeps moving: '+held);
    await key('KeyC');assert.notEqual(await run('game.held'),null);
    await until($('hold-card')+".hasAttribute('data-used')");
    const placed=await run('game.placed');
    await key('Space');assert.equal(await run('game.placed'),placed+1);
    await until('!'+$('hold-card')+".hasAttribute('data-used')");
    await key('Escape');await phase('paused');
    const frozen=await run('[game.elapsed,game.piece.y,game.score]');
    await delay(500);await key('ArrowLeft');
    assert.deepEqual(await run('[game.elapsed,game.piece.y,game.score]'),frozen,'a pause freezes the game');
    await key('Escape');await phase('count');await playing();
    await readyQuad();
    const before=await run('game.score');
    await key('Space');
    assert.equal(await run('game.lines'),9);
    assert.equal(await run($('level')+'.textContent'),'2');
    const text=await run($('award')+'.innerText');
    assert.match(text,/Quad/);assert.match(text,/Level 2/);
    assert.match(text,new RegExp('\\+'+(await run('game.score')-before).toLocaleString('en-US')));
    await delay(120);await shot('keyboard-clear');
    await stackOut(()=>key('Space'));
    await until($('results')+'.hidden===false',4000);
    const score=await run('game.score'), saved=await records();
    assert.equal(saved.length,2,'the older record is kept');
    assert.deepEqual([saved[0].score,saved[0].mode,saved[0].input,saved[1].score],[score,'classic','keyboard',90]);
    assert.match(await run($('result-best')+'.textContent'),/New best/);
    await shot('keyboard-result');
    // Space mashed at the end must not skip the result. Enter plays again.
    await key('Space');await delay(100);assert.equal(await run($('results')+'.hidden'),false);
    await key('Enter');await playing();
    assert.equal(await run('game.placed'),0);
    return {score};
  },
  async touch() {
    await open();
    await begin('touch');await playing();
    assert.ok(await run("[...document.querySelectorAll('.pt-pads button')].every(b=>{const r=b.getBoundingClientRect();return r.height>=44&&r.width>=44&&r.bottom<=innerHeight&&r.right<=innerWidth;})"),'every control fits the screen');
    assert.ok(await run('document.documentElement.scrollWidth<=innerWidth'),'no sideways scrolling');
    const point=`(el,type,x,y)=>el.dispatchEvent(new PointerEvent(type,{pointerId:1,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true}))`;
    // Synthetic pointers cannot be captured, so capture is replaced for this check only.
    await run('(Element.prototype.setPointerCapture=()=>{},1)');
    const x=await run('game.piece.x');
    await run(`(async()=>{const say=${point},b=document.querySelector('[data-action=left]');say(b,'pointerdown',5,5);await new Promise(r=>setTimeout(r,330));say(b,'pointerup',5,5);return 1;})()`);
    assert.ok(await run('game.piece.x')<=Math.max(0,x-3),'a held button keeps moving');
    await run(`(()=>{const say=${point},b=${$('board')},r=b.getBoundingClientRect(),u=r.width/10,X=r.x+50,Y=r.y+60;
      say(b,'pointerdown',X,Y);say(b,'pointermove',X+u*2,Y);say(b,'pointerup',X+u*2,Y);window.after=[game.piece.x,game.placed];
      say(b,'pointerdown',X,Y);say(b,'pointermove',X,Y+u*3);say(b,'pointerup',X,Y+u*4);return 1;})()`);
    assert.equal(await run('game.placed-after[1]'),1,'a flick drops the piece');
    await run(`(()=>{${$('hold-card')}.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return 1;})()`);
    assert.notEqual(await run('game.held'),null,'tapping the hold card holds');
    await shot('touch-play');
    await stackOut(()=>run(`(()=>{const say=${point},b=document.querySelector('[data-action=drop]');say(b,'pointerdown',5,5);say(b,'pointerup',5,5);return 1;})()`));
    await until($('results')+'.hidden===false',4000);
    assert.equal((await records())[0].input,'touch');
    return {score:await run('game.score')};
  },
  async camera() {
    await open();
    await begin('motion');
    await playing();
    const x=await run('game.piece.x');
    await run('(ptCamera.lean=.6,1)');await delay(550);
    assert.ok(await run("document.querySelectorAll('[data-control=right][data-on]').length>0"),'the guide shows the recognized move');
    await run('(ptCamera.lean=0,1)');
    assert.ok(await run('game.piece.x')>x,'leaning right moves right');
    await delay(300);
    await run('(ptCamera.left=ptCamera.right=true,1)');
    await until('game.placed===1',3000);
    await delay(500);assert.equal(await run('game.placed'),1,'held hands drop once');
    await run('(ptCamera.left=ptCamera.right=false,1)');
    // Losing sight of the player pauses by itself and comes back by itself.
    await run('(ptCamera.absent=true,1)');await phase('tracking');await shot('camera-lost');
    const at=await run('game.elapsed');await delay(300);assert.equal(await run('game.elapsed'),at);
    await run('(ptCamera.absent=false,1)');await playing();
    assert.equal(await run('game.placed'),1,'the same run continues');
    // A hidden tab releases the camera. Resuming starts it again and keeps the run.
    await run(`(()=>{Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));delete document.hidden;return 1;})()`);
    await phase('paused');
    assert.deepEqual(await run('[ptCamera.starts,ptCamera.stops]'),[1,1]);
    await click('play');await playing();
    assert.deepEqual(await run('[ptCamera.starts,game.placed]'),[2,1]);
    await run('(ptCamera.left=ptCamera.right=true,1)');await until('game.placed===2',3000);
    await run(`(game.board=game.board.map(row=>row.map((_,x)=>x<9?8:0)),ptCamera.left=ptCamera.right=false,1)`);
    await delay(400);await run('(ptCamera.left=ptCamera.right=true,1)');
    await until($('results')+'.hidden===false',6000);
    assert.equal((await records())[0].input,'motion','an interrupted camera run is still a camera run');
    assert.deepEqual(await run('[ptCamera.starts,ptCamera.stops]'),[2,2],'the camera stops with the run');
    return {starts:2,stops:2};
  },
  async failures() {
    await open();
    await run("(ptCamera.deny='NotAllowedError: Permission denied',1)");
    await begin('motion');
    await until("document.querySelector('.camera-recovery[open]')?.innerText.includes('permission denied')");
    await shot('camera-denied');
    await run("([...document.querySelectorAll('.camera-recovery[open] button')].find(b=>b.textContent==='Back').click(),1)");
    await phase('ready');
    await run("(ptCamera.deny='',1)");
    await click('start');await playing();
    await run('(game.score=1234,1)');
    // Unplugging the camera keeps the run, with a way on that does not need it.
    await run("(ptCamera.fail('Camera disconnected'),1)");
    await until("document.querySelector('.camera-recovery[open]')");
    await run("([...document.querySelectorAll('.camera-recovery[open] button')].find(b=>b.textContent==='Try again').click(),1)");
    await playing();assert.equal(await run('game.score>=1234'),true,'the score survives');
    await run("(ptCamera.fail('Camera disconnected'),1)");
    await until("document.querySelector('.camera-recovery[open]')");
    await run("([...document.querySelectorAll('.camera-recovery[open] button')].find(b=>b.textContent==='Back').click(),1)");
    await phase('paused');await click('camera-play');await playing();
    await stackOut(()=>key('Space'));
    await until($('results')+'.hidden===false',4000);
    assert.equal((await records())[0].input,'mixed','a run finished on the keyboard is not a camera score');
    assert.match(await run($('result-note')+'.textContent'),/stays on this device/);
    return {};
  },
  async leave() {
    for (let i=0;i<3;i++) {
      if (!i) await open(); else {await run("(location.hash='phystris',1)");await until("document.querySelector('.pt-poses')");}
      await begin('motion');await playing();
      await run("(location.hash='arcade',1)");await until("document.querySelector('.arcade-hero')");
    }
    await delay(300);
    assert.deepEqual(await run('[ptCamera.starts,ptCamera.stops]'),[3,3],'no camera is left on');
    assert.deepEqual(await run('[...new Set(contexts.map(c=>c.state))]'),['closed'],'no audio is left open');
    assert.equal(await run("document.documentElement.className.includes('phystris-live')"),false);
    const drawn=await run('frames');await delay(400);
    assert.equal(await run('frames'),drawn,'no drawing loop is left running');
    // Keys on other pages do nothing.
    const placed=await run('game.placed');await key('Space');assert.equal(await run('game.placed'),placed);
    return {visits:3};
  },
};

try {
  const address=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('The browser did not start')),20000);
    browser.stderr.on('data',chunk=>{const found=String(chunk).match(/(?:DevTools|WebDriver BiDi) listening on ws:\/\/([^/\s]+)/);if (found) {clearTimeout(timer);resolve(found[1]);}});
  });
  const target=firefox ? 'ws://'+address+'/session' : (await (await fetch('http://'+address+'/json/list')).json()).find(page=>page.type==='page').webSocketDebuggerUrl;
  socket=new WebSocket(target);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  const needsCamera=['camera','failures','leave'].includes(scenario);
  if (needsCamera) fixture=(await readFile(new URL('./phystris-camera-fixture.mjs',import.meta.url))).toString('base64');
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if (message.id) pending.get(message.id)?.(message);
    if (message.method==='Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method==='Runtime.consoleAPICalled' && message.params.type==='error') errors.push(message.params.args.map(arg=>arg.value ?? arg.description).join(' '));
    if (message.method==='log.entryAdded' && message.params.level==='error') errors.push(message.params.text);
    if (message.method==='Fetch.requestPaused') void send('Fetch.fulfillRequest',{requestId:message.params.requestId,responseCode:200,responseHeaders:[{name:'content-type',value:'text/javascript'}],body:fixture});
    if (message.method==='network.beforeRequestSent' && message.params.isBlocked) void send('network.provideResponse',{request:message.params.request.request,statusCode:200,reasonPhrase:'OK',
      headers:[{name:'content-type',value:{type:'string',value:'text/javascript'}}],body:{type:'base64',value:fixture}});
  });
  if (firefox) {
    await send('session.new',{capabilities:{}});
    tab=(await send('browsingContext.getTree')).contexts[0].context;
    await send('session.subscribe',{events:['log.entryAdded',...needsCamera ? ['network.beforeRequestSent'] : []]});
    await send('browsingContext.setViewport',{context:tab,viewport:{width:size[0],height:size[1]}});
    if (needsCamera) {
      const {protocol,hostname,port}=new URL(origin);
      await send('network.addIntercept',{phases:['beforeRequestSent'],urlPatterns:[{type:'pattern',protocol:protocol.slice(0,-1),hostname,port,pathname:'/src/camera.ts'}]});
    }
  } else {
    for (const domain of ['Runtime','Page','Network']) await send(domain+'.enable');
    await send('Emulation.setDeviceMetricsOverride',{width:size[0],height:size[1],deviceScaleFactor:1,mobile:false});
    if (needsCamera) await send('Fetch.enable',{patterns:[{urlPattern:'*/src/camera.ts*'}]});
  }
  const result=await scenarios[scenario]();
  assert.deepEqual(errors,[],'no page errors');
  console.log(JSON.stringify({scenario,browser:firefox?'firefox':'chrome',passed:true,...result}));
} finally {
  const gone=new Promise(resolve=>browser.once('exit',resolve));
  socket?.close();browser.kill();
  await Promise.race([gone,delay(4000)]);
  await rm(profile,{recursive:true,force:true}).catch(()=>{});
}
