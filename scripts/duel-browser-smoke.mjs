import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {admin, hosted, key, preview, storageKey, url as api} from './duel-test-target.mjs';
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';

const origin = hosted ? preview : process.env.MOTIONLEAGUE_DUEL_ORIGIN ?? 'http://127.0.0.1:5175';
if (!hosted) assert.equal(new URL(origin).hostname, '127.0.0.1');
const screenshots = process.env.MOTIONLEAGUE_SCREENSHOTS;
const arcade = process.env.MOTIONLEAGUE_DUEL_ARCADE === '1';
if (screenshots) await mkdir(screenshots,{recursive:true});
const fixture = await readFile(new URL('arcade-camera-fixture.mjs',import.meta.url), 'utf8');
const html = hosted ? await (await fetch(origin)).text() : '';
let cameraAsset = '';
let camera = Buffer.from(fixture).toString('base64');
if (hosted) {
  const shell = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(shell, 'Hosted release entrypoint missing');
  const assets = await readdir(new URL('../dist-private-validation/assets/', import.meta.url));
  cameraAsset = assets.find(file => file.startsWith('arena-audio-') && file.endsWith('.js'));
  assert.ok(cameraAsset, 'Build the deployed validation artifact before testing');
  const response = await fetch(origin + '/assets/' + cameraAsset);
  assert.ok(response.ok);
  const deployed = await response.text();
  const local = await readFile(new URL('../dist-private-validation/assets/' + cameraAsset, import.meta.url), 'utf8');
  assert.equal(deployed, local);
  const cameraClass = deployed.match(/export\{[^}]*?([\w$]+) as C[,}]/)?.[1];
  assert.ok(cameraClass, 'Could not identify the deployed Camera export');
  camera = Buffer.from(deployed + '\n' + fixture + '\n' +
    cameraClass + '.prototype.start=Camera.prototype.start;' + cameraClass + '.prototype.stop=Camera.prototype.stop;').toString('base64');
}
const folder = await mkdtemp(join(tmpdir(),'motionleague-duel-'));
const chrome = spawn(process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless','--no-first-run','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--remote-debugging-port=0','--user-data-dir='+folder,'about:blank']);
const exited = new Promise(resolve => chrome.once('close',resolve));
const ids = [];
const errors = [];
let socket;

async function auth(name) {
  const client = createClient(api,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error} = await client.auth.signInAnonymously();
  if (error) throw error;
  ids.push(data.user.id);
  const profile = await client.rpc('set_player_name',{p_name:name});
  if (profile.error) throw profile.error;
  admin("insert into public.duel_access values ('"+data.user.id+"')");
  return data.session;
}

try {
  const address = await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Chrome startup timeout')),10000);
    chrome.once('error',reject);
    chrome.stderr.on('data',data=>{
      const match=String(data).match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {clearTimeout(timer);resolve(match[1]);}
    });
  });
  socket=new WebSocket(address);
  await new Promise((resolve,reject)=>{
    socket.addEventListener('open',resolve,{once:true});
    socket.addEventListener('error',reject,{once:true});
  });
  let counter=0;
  const requests=new Map();
  function call(method,params={},sessionId) {
    const id=++counter;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{requests.delete(id);reject(Error(method+' timed out'));},8000);
      requests.set(id,message=>{
        clearTimeout(timer);requests.delete(id);
        if(message.error) reject(Error(message.error.message)); else resolve(message.result);
      });
      socket.send(JSON.stringify({id,method,params,sessionId}));
    });
  }
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    requests.get(message.id)?.(message);
    if (message.method==='Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (message.method==='Fetch.requestPaused') {
      void call('Fetch.fulfillRequest',{requestId:message.params.requestId,responseCode:200,
        responseHeaders:[{name:'content-type',value:'text/javascript'}],body:camera},message.sessionId).catch(e=>errors.push(e.message));
    }
  });
  async function tab(session) {
    const {browserContextId}=await call('Target.createBrowserContext');
    const {targetId}=await call('Target.createTarget',{url:'about:blank',browserContextId});
    const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
    const send=(method,params)=>call(method,params,sessionId);
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Fetch.enable',{patterns:[{urlPattern:hosted ? origin + '/assets/' + cameraAsset : '*/src/camera.ts*'}]});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:
      "if(location.origin==="+JSON.stringify(origin)+")localStorage.setItem("+JSON.stringify(storageKey)+","+JSON.stringify(JSON.stringify(session))+")"});
    if (hosted) await send('Page.addScriptToEvaluateOnNewDocument', {source: `
      window.duelMarks = {};
      const originalFetch = window.fetch;
      window.fetch = function(input, init) {
        if (String(input?.url ?? input).endsWith('/rpc/duel_command') && init?.body) {
          const {p_action} = JSON.parse(init.body);
          if (p_action === 'claim') window.duelMarks.claim ??= Date.now();
        }
        return originalFetch.apply(this, arguments);
      };
      new MutationObserver(() => {
        const marks = window.duelMarks;
        if (document.querySelector('.countdown')) marks.countdown ??= Date.now();
        else if (marks.countdown && document.querySelector('.duel-board')) marks.start ??= Date.now();
        const opponent = document.querySelector('.duel-board > span:last-of-type strong');
        if (Number(opponent?.textContent) > 0) marks.opponentScore ??= Date.now();
      }).observe(document, {subtree:true, childList:true, characterData:true});
    `});
    const evaluate=async expression=>{
      const r=await send('Runtime.evaluate',{expression,returnByValue:true});
      if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);
      return r.result.value;
    };
    const until=async (expression,attempts=90)=>{
      for(let i=0;i<attempts;i++){if(await evaluate(expression))return;await sleep(100);}
      throw Error('Expected UI: '+expression+'; '+await evaluate("document.querySelector('main')?.innerText.slice(0,350)")+'; '+errors.slice(0,2));
    };
    const click=text=>evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==="+JSON.stringify(text)+").click()");
    const available=text=>until("[...document.querySelectorAll('button')].some(b=>b.textContent==="+JSON.stringify(text)+"&&!b.disabled)");
    const go=path=>send('Page.navigate',{url:path});
    const capture=async (name,width,height)=>{
      if(!screenshots)return;
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
      const {data}=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(join(screenshots,(arcade ? 'arcade-' : '')+name+'.png'),Buffer.from(data,'base64'));
    };
    const setOffline = offline => send('Network.emulateNetworkConditions', {
      offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    return {evaluate,until,click,available,go,capture,setOffline};
  }
  const sessions = await Promise.all([auth('Local test A'),auth('Local test B')]);
  const [host,guest] = await Promise.all(sessions.map(tab));
  await host.go(origin+'/#duel');
  await host.available('Create private room');
  if (arcade) await host.evaluate("document.querySelector('.duel-lobby select').value='obstacle-run-v1';document.querySelector('.duel-lobby select').dispatchEvent(new Event('change',{bubbles:true}))");
  await host.click('Create private room');
  await host.until("document.querySelector('.duel-invite input')?.value.length>60");
  await host.until("document.querySelector('.duel-invite img')?.src.startsWith('data:image/png')");
  const link=await host.evaluate("document.querySelector('.duel-invite input').value");
  await guest.go(link);
  await host.until("document.querySelector('.duel-players').textContent.includes('Local test B')");
  await guest.until("document.querySelector('.duel-players')?.textContent.includes('Local test A')");
  await Promise.all([host.capture('duel-lobby-1440',1440,900),guest.capture('duel-lobby-390',390,844)]);
  for(const page of [host,guest]) await page.evaluate("document.body.insertAdjacentHTML('afterbegin','<div style=\"position:fixed;bottom:0;z-index:10;background:white;color:black\">Synthetic camera fixture</div>')");
  await Promise.all([host,guest].map(async page=>{
    await page.available('Enable camera');
    await page.click('Enable camera');
    if (!arcade) await page.evaluate("window.arcadeFixture.mode='squat'");
    await page.available('Confirm ready');
    await page.click('Confirm ready');
  }));
  await host.available('Start duel');
  await Promise.all([host,guest].map(page=>page.evaluate("window.arcadeFixture.roundStart=performance.now()+3050")));
  await host.click('Start duel');
  await Promise.all([host,guest].map(page=>page.until("document.querySelector('.countdown')!==null")));
  await Promise.all([host.capture('duel-game-1440',1440,900),guest.capture('duel-game-390',390,844)]);
  const confirmed = JSON.stringify(arcade ? "100,100" : "1,1");
  await Promise.all([host,guest].map(page=>page.until("[...document.querySelectorAll('.duel-board strong')].map(e=>e.textContent).join(',')==="+confirmed,120)));
  if (hosted) {
    const [a,b] = await Promise.all([host,guest].map(page=>page.evaluate('window.duelMarks')));
    for (const mark of [a,b]) assert.ok(mark.start && mark.claim && mark.opponentScore);
    console.log('Hosted %s: active HUD skew %d ms; score request to opponent HUD %d ms / %d ms',
      arcade ? 'Obstacle Duel' : 'Squat Duel', Math.abs(a.start-b.start),
      b.opponentScore-a.claim, a.opponentScore-b.claim);
  }
  await Promise.all([host,guest].map(page=>page.until("document.querySelector('.duel-result h2')?.textContent==='Draw'",520)));
  await Promise.all([host.capture('duel-result-1440',1440,900),guest.capture('duel-result-390',390,844)]);
  await host.available('Rematch');
  if (hosted) await guest.setOffline(true);
  await host.click('Rematch');
  await host.until("document.querySelector('.duel-players')?.textContent.includes('Calibrating')");
  if (hosted) {
    assert.equal(await guest.evaluate('navigator.onLine'), false);
    const restoring = performance.now();
    await guest.setOffline(false);
    await guest.until("document.querySelector('.duel-players')?.textContent.includes('Calibrating') && !document.querySelector('.duel-result')");
    console.log('Hosted %s: browser offline-to-rematch snapshot %d ms', arcade ? 'Obstacle Duel' : 'Squat Duel',
      Math.round(performance.now() - restoring));
  }
  await guest.available('Enable camera');
  await guest.click('Enable camera');
  await guest.evaluate('window.arcadeFixture.roundStart=Infinity');
  await guest.available('Confirm ready');
  await guest.click('Confirm ready');
  await guest.until("document.querySelector('.duel-players > div p')?.textContent==='Ready'");
  await guest.click('Stop camera');
  await Promise.all([host,guest].map(page=>page.until("document.querySelector('.duel-result h2')?.textContent==='Match cancelled'")));
  assert.ok(await guest.evaluate('window.arcadeFixture.stops >= 2'));
  assert.deepEqual(errors,[]);
  console.log('PASS '+(arcade ? 'Obstacle Duel' : 'Squat Duel')+' in separate Chrome contexts: QR and invite join, independent calibration, shared countdown, two confirmed scores, full 45-second draw, rematch, Stop and consistent cancellation.');
} finally {
  socket?.close();
  chrome.kill();
  await exited;
  await rm(folder,{recursive:true,force:true});
  if(ids.length)admin("delete from auth.users where id in ("+ids.map(id=>"'"+id+"'").join(',')+")");
}
