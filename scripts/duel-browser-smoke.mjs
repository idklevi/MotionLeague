import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';

const origin = process.env.MOTIONLEAGUE_DUEL_ORIGIN ?? 'http://127.0.0.1:5175';
const api = 'http://127.0.0.1:54321';
assert.equal(new URL(origin).hostname, '127.0.0.1');
const key = process.env.MOTIONLEAGUE_TEST_PUBLISHABLE_KEY;
assert.ok(key);
const screenshots = process.env.MOTIONLEAGUE_SCREENSHOTS;
const arcade = process.env.MOTIONLEAGUE_DUEL_ARCADE === '1';
if (screenshots) await mkdir(screenshots,{recursive:true});
const camera = (await readFile(new URL('arcade-camera-fixture.mjs',import.meta.url))).toString('base64');
const folder = await mkdtemp(join(tmpdir(),'motionleague-duel-'));
const chrome = spawn(process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless','--no-first-run','--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--remote-debugging-port=0','--user-data-dir='+folder,'about:blank']);
const exited = new Promise(resolve => chrome.once('close',resolve));
const ids = [];
const errors = [];
let socket;

function admin(sql) {
  execFileSync('docker',['exec','-i','supabase_db_motionleague-local','psql','-Xq','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
    {input:sql,stdio:['pipe','pipe','pipe']});
}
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
    await send('Fetch.enable',{patterns:[{urlPattern:'*/src/camera.ts*'}]});
    await send('Page.addScriptToEvaluateOnNewDocument',{source:
      "if(location.origin==="+JSON.stringify(origin)+")localStorage.setItem('sb-127-auth-token',"+JSON.stringify(JSON.stringify(session))+")"});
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
    return {evaluate,until,click,available,go,capture};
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
  await Promise.all([host,guest].map(page=>page.until("document.querySelector('.duel-result h2')?.textContent==='Draw'",520)));
  await Promise.all([host.capture('duel-result-1440',1440,900),guest.capture('duel-result-390',390,844)]);
  await host.available('Rematch');
  await host.click('Rematch');
  await host.until("document.querySelector('.duel-players')?.textContent.includes('Calibrating')");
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
