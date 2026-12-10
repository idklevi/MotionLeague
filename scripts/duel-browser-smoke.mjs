import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {admin, fixtureSession, hosted, key, preview, storageKey, url as api} from './duel-test-target.mjs';
import {mkdir, mkdtemp, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';

const origin = hosted ? preview : process.env.MOTIONLEAGUE_DUEL_ORIGIN ?? 'http://127.0.0.1:5175';
if (!hosted) assert.equal(new URL(origin).hostname, '127.0.0.1');
const screenshots = process.env.MOTIONLEAGUE_SCREENSHOTS;
const activity = process.env.MOTIONLEAGUE_DUEL_ACTIVITY ?? (process.env.MOTIONLEAGUE_DUEL_ARCADE === '1' ? 'obstacle' : 'squat');
const settings = {
  squat: ['Squat Duel','fitness-squat-standard-45s-solo-v1',45],
  obstacle: ['Obstacle Duel','obstacle-run-v1',45],
  tactical: ['Tactical Obstacle Duel','obstacle-duel-v1',45],
  pushups: ['Push-up Battle Duel','pushups-v1',45],
  jacks: ['Jumping Jacks Duel','jumping-jacks-v1',30],
  rapid: ['Rapid Dodge Duel','rapid-dodge-v1',30],
}[activity];
assert.ok(settings);
const [title, rule, seconds] = settings;
const solo = process.env.MOTIONLEAGUE_TEST_SOLO === '1';
const offline = process.env.MOTIONLEAGUE_TEST_OFFLINE === '1';
const route = {squat:'squats',obstacle:'obstacles',jacks:'jacks',pushups:'pushups',rapid:'rapid-dodge'}[activity];
assert.ok(!(solo || offline) || !hosted, 'Solo browser fixtures require loopback Supabase');
const tactical = activity === 'tactical';
const rival = process.env.MOTIONLEAGUE_TEST_RIVAL === '1';
assert.ok(!rival || !tactical);
const counterMiss = tactical && process.env.MOTIONLEAGUE_COUNTER_MISS === '1';
const arcade = tactical || activity === 'obstacle' || activity === 'rapid';
if (screenshots) await mkdir(screenshots,{recursive:true});
const fixture = await readFile(new URL('arcade-camera-fixture.mjs',import.meta.url), 'utf8');
const html = hosted ? await (await fetch(origin)).text() : '';
let cameraAsset = '';
let camera = Buffer.from(fixture).toString('base64');
if (hosted) {
  const shell = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(shell, 'Hosted release entrypoint missing');
  const assetsPath=process.env.MOTIONLEAGUE_DUEL_ARTIFACTS??new URL('../dist-private-validation/assets/', import.meta.url).pathname;
  const assets = await readdir(assetsPath);
  cameraAsset = assets.find(file => /^camera-.*\.js$/.test(file)) ??
    assets.find(file => /^arena-audio-.*\.js$/.test(file));
  assert.ok(cameraAsset, 'Build the deployed validation artifact before testing');
  const response = await fetch(origin + '/assets/' + cameraAsset);
  assert.ok(response.ok);
  const deployed = await response.text();
  const local = await readFile(join(assetsPath,cameraAsset), 'utf8');
  assert.equal(deployed, local);
  const cameraClass = deployed.match(/(?:class ([\w$]+)|([\w$]+)=class)\{constructor\([^)]*\)\{this\.video=/)?.slice(1).find(Boolean);
  assert.ok(cameraClass, 'Could not identify the deployed Camera class');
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
let restoreRule = false;

async function auth(name) {
  const client = createClient(api,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const data = await fixtureSession(client,ids);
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
    if (process.env.MOTIONLEAGUE_REDUCED_MOTION === '1') await send('Emulation.setEmulatedMedia', {
      features:[{name:'prefers-reduced-motion',value:'reduce'}],
    });
    await send('Page.addScriptToEvaluateOnNewDocument', {source: `
      window.duelMarks = {};
      window.feedbackEvents = [];
      if (${tactical}) {
        window.runnerArt = {positions:new Set(), crouched:false, incomingCrate:false};
        const drawImage=CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
          if(this.canvas.parentElement?.classList.contains('arcade-stage') && image instanceof HTMLImageElement){
            const [sx,sy,,,x,,width]=args;
            if(sy===160) window.runnerArt.positions.add(Math.round(100*(x+width/2)/this.canvas.width));
            if(sy===320) window.runnerArt.crouched=true;
            if(sx===188 && sy===509) window.runnerArt.incomingCrate=true;
          }
          return drawImage.call(this,image,...args);
        };
      }

      const seenFeedback = new WeakSet();
      const originalFetch = window.fetch;
      window.fetch = function(input, init) {
        const url=String(input?.url ?? input);
        if ((url.endsWith('/rpc/duel_command')||url.endsWith('/rpc/live_rival_duel')) && init?.body) {
          const {p_action,p_data} = JSON.parse(init.body);
          const permitted = ['rules','token','code','ready','round','event','objective','start','end','claims','complete','attack','observed'];
          if (Object.entries(p_data ?? {}).some(([k,v]) => !permitted.includes(k) ||
            !['string','number','boolean'].includes(typeof v))) window.duelMarks.unexpectedPayload = true;
          if (p_action === 'claim') window.duelMarks.claim ??= Date.now();
        }
        const pending = originalFetch.apply(this, arguments);
        if (${tactical} && String(input?.url ?? input).endsWith('/rpc/duel_command')) {
          void pending.then(async response => {
            if (!response.ok) return;
            const data = await response.clone().json();
            if (window.arcadeFixture && data.attacks) {
              window.arcadeFixture.attacks = data.attacks;
              window.duelMarks.last = {state:data.state, mine:data.myScore, other:data.otherScore,
                attacks:data.attacks.map(({slot,state})=>({slot,state}))};
            }
          }).catch(() => {});
        }
        return pending;
      };
      new MutationObserver(() => {
        for (const element of document.querySelectorAll('[data-feedback]')) {
          if (!seenFeedback.has(element)) {
            seenFeedback.add(element);
            window.feedbackEvents.push({kind:element.dataset.feedback,animation:getComputedStyle(element).animationName});
          }
        }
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
      throw Error('Expected UI: '+expression+'; '+await evaluate("JSON.stringify({ui:(document.querySelector('main,.duel-result')?.innerText??'').slice(0,350),state:window.duelMarks?.last})")+'; '+errors.slice(0,2));
    };
    const click=text=>evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==="+JSON.stringify(text)+").click()");
    const available=text=>until("[...document.querySelectorAll('button')].some(b=>b.textContent==="+JSON.stringify(text)+"&&!b.disabled)");
    const go=path=>send('Page.navigate',{url:path});
    const capture=async (name,width,height)=>{
      if(!screenshots)return;
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
      if (name.includes('scored')) assert.equal(await evaluate(`(() => {
        const stage=document.querySelector('.arcade-stage'), controls=document.querySelector('.game-controls');
        return !stage || !controls || stage.getBoundingClientRect().bottom<=controls.getBoundingClientRect().top+1;
      })()`),true,'popup and controls must leave the arcade course visible');
      const {data}=await send('Page.captureScreenshot',{format:'png'});
      await writeFile(join(screenshots,activity+'-'+name+'.png'),Buffer.from(data,'base64'));
    };
    const setOffline = offline => send('Network.emulateNetworkConditions', {
      offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
    });
    return {evaluate,until,click,available,go,capture,setOffline};
  }
  const sessions = await Promise.all([auth('Local test A'),auth('Local test B')]);
  const [host,guest] = await Promise.all(sessions.map(tab));
  if (offline) {
    await host.go(origin+'/#'+route);
    await host.available('Play');
    await host.click('Play');
    await host.until("document.querySelector('.preparation-panel')!==null");
    await host.setOffline(true);
    assert.equal(await host.evaluate('navigator.onLine'),false);
    await host.evaluate("window.arcadeFixture.followCountdown=true");
    await host.until("document.querySelector('.countdown')!==null");
    const score = arcade ? 100 : 1;
    await host.until("window.feedbackEvents?.filter(e=>e.kind==="+JSON.stringify(arcade?'obstacle':'rep')+").length===1",100);
    assert.equal(await host.evaluate("Number(document.querySelector('.game-hud strong')?.textContent)"),score);
    await host.evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Exit'&&b.getBoundingClientRect().height>0).click()");
    await host.until("document.querySelector('.score-ticket .chip')?.textContent==='Cancelled'");
    assert.equal(await host.evaluate('window.arcadeFixture.stops'),1);
    assert.deepEqual(errors,[]);
    console.log('PASS '+activity+' remained playable after network loss once loaded; Stop released the synthetic camera.');
  } else if (solo) {
    admin("do $$ begin update public.competition_rules set enabled=true where id='"+rule+"' and not enabled; if not found then raise exception 'Expected disabled local rule'; end if; end $$;");
    restoreRule = true;
    await guest.go(origin+'/#rankings');
    await guest.until("document.querySelector('.board-paper select') !== null");
    const selectRule = page => page.evaluate(`{ const select = document.querySelector('.board-paper select');
      select.value = ${JSON.stringify(rule)}; select.dispatchEvent(new Event('change',{bubbles:true})); }`);
    await selectRule(guest);
    await guest.until("document.querySelector('.board-paper')?.textContent.includes('Be the first to set a score.')");
    await host.go(origin+'/#'+route);
    await host.available('Play');
    await host.until("document.querySelector('.entry-actions input[type=checkbox]')!==null");
    await host.evaluate("document.querySelector('.entry-actions input[type=checkbox]').click();window.arcadeFixture.followCountdown=true");
    await host.click('Play');
    await host.evaluate("document.body.insertAdjacentHTML('afterbegin','<div style=\"position:fixed;bottom:0;z-index:10;background:white;color:black\">Synthetic camera fixture</div>')");
    await host.until("document.querySelector('.countdown')!==null");
    const score = arcade ? 100 : 1;
    const kind = arcade ? 'obstacle' : 'rep';
    await host.until("document.querySelector('[data-feedback="+kind+"]') !== null");
    await host.capture('solo-scored-390',390,844);
    await host.until("document.querySelector('.score-ticket .chip')?.textContent==='Confirmed'",550);
    await host.until("window.feedbackEvents.some(e=>e.kind==='record')");
    const soloEvents = await host.evaluate('window.feedbackEvents');
    assert.equal(soloEvents.filter(e=>e.kind===kind).length,1);
    assert.equal(soloEvents.filter(e=>e.kind==='record').length,1);
    if (process.env.MOTIONLEAGUE_REDUCED_MOTION === '1') assert.ok(soloEvents.every(e=>e.animation==='none'));
    assert.equal(await host.evaluate("Number(document.querySelector('.result-count').textContent)"),score);
    await guest.until("document.querySelector('.board-rows')?.textContent.includes('Local test A')",70);
    await host.go(origin+'/?history-reload#rankings');
    await host.until("document.querySelector('.board-paper:last-child .board-rows')?.textContent.includes('confirmed')");
    await selectRule(host);
    await host.until("document.body.textContent.includes('Your best in this category: '+ "+score+")");
    assert.deepEqual(errors,[]);
    console.log('PASS local ranked '+activity+': automatic confirmation, live second-client board, saved history and best after reload');
  } else {
    await host.go(origin+(rival?'/#rival':'/#duel'));
    await host.available('Create private room');
    if (activity !== 'squat') await host.evaluate("document.querySelector('.duel-lobby select').value="+JSON.stringify(rule)+";document.querySelector('.duel-lobby select').dispatchEvent(new Event('change',{bubbles:true}))");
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
      await page.available('Play');
      if (tactical) await page.evaluate("window.arcadeFixture.mode='tactical';window.arcadeFixture.sender="+(page===host)+
        ";window.arcadeFixture.skipCounter="+counterMiss+
        ";const quality=document.querySelector('.arcade-quality select');quality.value='high';quality.dispatchEvent(new Event('change',{bubbles:true}))");
      if (!arcade) await page.evaluate("window.arcadeFixture.mode="+JSON.stringify(activity)+
        (activity==='pushups'?";window.arcadeFixture.followCountdown=true":""));
      await page.click('Play');
      if(activity!=='pushups'){
        await page.available('Confirm ready');
        assert.equal(await page.evaluate("document.querySelector('.countdown')===null"),true);
        await page.click('Confirm ready');
      }
    }));
    if (rival) {
      await host.click('Share video with opponent');
      await host.until("document.querySelector('.rival-video').textContent.includes('Waiting')");
      assert.equal(await host.evaluate("document.querySelector('.rival-video video').srcObject"),null);
      assert.equal(await guest.evaluate("document.querySelector('.rival-video video').srcObject"),null);
      await guest.click('Share video with opponent');
      await Promise.all([host,guest].map(page=>page.until("document.querySelector('.rival-video video')?.videoWidth>0",110)));

    }
    if(activity!=='pushups'){
      await host.available('Start duel');
      for(const page of [host,guest])
        assert.equal(await page.evaluate("document.querySelector('.countdown')===null"),true);
      await Promise.all([host,guest].map(page=>page.evaluate("window.arcadeFixture.roundStart=performance.now()+3050")));
      await host.click('Start duel');
    }
    await Promise.all([host,guest].map(page=>page.until("document.querySelector('.countdown')!==null")));
    if (process.env.MOTIONLEAGUE_DUEL_TRACKING_RECOVERY === '1') {
      await guest.evaluate('window.arcadeFixture.occluded = true');
      await guest.until("document.querySelector('.setup-status')?.textContent.includes('feet visible')");
      assert.equal(await guest.evaluate("document.querySelector('.countdown') !== null"),true);
      await guest.evaluate('window.arcadeFixture.occluded = false');
      await Promise.all([host,guest].map(page=>page.until("document.querySelector('.game-hud strong')?.textContent === '0'")));
      console.log('Synthetic duel PASS: brief countdown occlusion recovers without cancelling the synchronized start.');
    }

    await Promise.all([host.capture('duel-game-1440',1440,900),guest.capture('duel-game-390',390,844)]);
    const confirmed = JSON.stringify(arcade ? "100,100" : "1,1");
    await Promise.all([host,guest].map(page=>page.until("[...document.querySelectorAll('.duel-board strong')].map(e=>e.textContent).join(',')==="+confirmed,120)));
    if (rival) {
      await Promise.all([host,guest].map(page=>page.until("document.querySelector('.rival-playing video')?.videoWidth>0")));
      await Promise.all([host.capture('rival-live-1440',1440,900),guest.capture('rival-live-390',390,844)]);
      await guest.evaluate("document.querySelector('.rival-actions details').open=true");
      await guest.click('Hide opponent');
      await guest.until("document.querySelector('.rival-video video').hidden");
      await guest.click('Show opponent');
      await guest.until("!document.querySelector('.rival-video video').hidden");
      await guest.click('Stop sharing video');
      await Promise.all([host,guest].map(page=>page.until("document.querySelector('.rival-video video').srcObject===null")));
      console.log('PASS Live Rival: unilateral opt-in is silent; mutual consent delivers synthetic WebRTC video; hide/show and revocation work.');
    }
    if (hosted) {
      const [a,b] = await Promise.all([host,guest].map(page=>page.evaluate('window.duelMarks')));
      for (const mark of [a,b]) assert.ok(mark.start && mark.claim && mark.opponentScore);
      console.log('Hosted %s: active HUD skew %d ms; score request to opponent HUD %d ms / %d ms',
        title, Math.abs(a.start-b.start),
        b.opponentScore-a.claim, a.opponentScore-b.claim);
    }
    if (!tactical) {
      const kind = arcade ? 'obstacle' : 'rep';
      for (const page of [host,guest])
        await page.until("window.feedbackEvents.filter(e=>e.kind==="+JSON.stringify(kind)+").length===1");
      await Promise.all([host.capture('duel-scored-1440',1440,900),guest.capture('duel-scored-390',390,844)]);
    }
    if (tactical) {
      const state = counterMiss ? 'miss' : 'hit';
      const scoringPage = counterMiss ? host : guest;
      const kind = counterMiss ? 'bonus' : 'counter';
      await scoringPage.until("document.querySelector('[data-feedback="+kind+"]') !== null",300);
      await scoringPage.capture('tactical-scored-390',390,844);
      await host.until("window.arcadeFixture.attacks?.some(a=>a.state==="+JSON.stringify(state)+")",300);
      await Promise.all([host,guest].map((page,i)=>page.until("document.querySelector('.duel-result h2')?.textContent==="+
        JSON.stringify((i===1)!==counterMiss ? 'Victory!' : 'Defeat'),520)));
      for (const page of [host,guest]) assert.equal(await page.evaluate(
        'window.runnerArt.positions.size >= 5 && window.runnerArt.crouched'),true);
      assert.equal(await guest.evaluate('window.runnerArt.incomingCrate'),true);
      console.log('Synthetic tactical renderer PASS: lateral animation, crouch frames, and incoming crate artwork.');
      const scoresByPlayer = counterMiss ? ['1750,1600','1600,1750'] : ['1700,1750','1750,1700'];
      for (const [page,scores] of [[host,scoresByPlayer[0]],[guest,scoresByPlayer[1]]]) {
        assert.equal(await page.evaluate("[...document.querySelectorAll('.duel-result .duel-board strong')].map(e=>e.textContent).join(',')"),scores);
      }
    } else {
      const sustainedLoss = process.env.MOTIONLEAGUE_DUEL_SUSTAINED_LOSS === '1';
      if (sustainedLoss) {
        assert.equal(arcade,true);
        await guest.evaluate('window.arcadeFixture.occluded = true');
        await guest.until("document.querySelector('.setup-status')?.textContent.includes('feet visible')");
        assert.equal(await host.evaluate("!document.querySelector('.duel-result')"),true);
      }
      const result = sustainedLoss ? 'Match cancelled' : 'Draw';
      await Promise.all([host,guest].map(page=>page.until("document.querySelector('.duel-result h2')?.textContent===" + JSON.stringify(result),520)));
      if (sustainedLoss) {
        await guest.evaluate('window.arcadeFixture.occluded = false');
        console.log('Synthetic duel PASS: sustained tracking loss cancels the result for both players.');
      }
    }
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
      console.log('Hosted %s: browser offline-to-rematch snapshot %d ms', title,
        Math.round(performance.now() - restoring));
    }
    await guest.available('Play');
    await guest.click('Play');
    await guest.evaluate('window.arcadeFixture.roundStart=Infinity');
    if(activity!=='pushups'){
      await guest.available('Confirm ready');
      await guest.click('Confirm ready');
    }
    await guest.until("document.querySelector('.duel-players > div p')?.textContent==='Ready'");
    await guest.evaluate("[...document.querySelectorAll('.preparation-panel button')].find(b=>b.textContent==='Back').click()");
    await Promise.all([host,guest].map(page=>page.until("document.querySelector('.duel-result h2')?.textContent==='Match cancelled'")));
    assert.ok(await guest.evaluate('window.arcadeFixture.stops >= 2'));
    assert.deepEqual(errors,[]);
    if (tactical) {
      for(const page of [host,guest]) assert.equal(await page.evaluate('!!window.duelMarks.unexpectedPayload'),false);
      assert.equal(await guest.evaluate("window.feedbackEvents.filter(e=>e.kind==='incoming').length"),1);
      assert.equal(await host.evaluate("window.feedbackEvents.filter(e=>e.kind==='ready').length") >= 1,true);
      assert.equal(await (counterMiss ? host : guest).evaluate("window.feedbackEvents.filter(e=>e.kind==="+
        JSON.stringify(counterMiss ? 'bonus' : 'counter')+").length"),1);
      console.log('PASS tactical '+(counterMiss ? 'miss' : 'hit')+' and score payload schema.');
    }
    console.log('PASS '+(title)+' in separate Chrome contexts: QR and invite join, independent calibration, shared countdown, two confirmed scores, full '+seconds+'-second result, rematch, Stop and consistent cancellation.');
  }
} finally {
  if (restoreRule) admin("update public.competition_rules set enabled=false where id='"+rule+"'");
  if(ids.length)admin("delete from auth.users where id in ("+ids.map(id=>"'"+id+"'").join(',')+")");
  socket?.close();
  chrome.kill();
  await Promise.race([exited, sleep(2000)]);
  chrome.stderr.destroy();
  chrome.stdout.destroy();
  chrome.unref();
  await rm(folder,{recursive:true,force:true});
}
