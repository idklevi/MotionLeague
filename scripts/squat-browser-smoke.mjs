import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const chrome = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const origin = process.env.MOTIONLEAGUE_URL ?? 'http://127.0.0.1:5173';
const release = process.env.MOTIONLEAGUE_RELEASE === '1';
const localTls = /^https:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin);
const profile = await mkdtemp(join(tmpdir(), 'motionleague-smoke-'));
const processExited = Promise.withResolvers();
const browser = spawn(chrome, ['--headless', '--no-first-run', '--remote-debugging-port=0',
  ...localTls ? ['--ignore-certificate-errors'] : [], '--user-data-dir=' + profile, 'about:blank']);
browser.once('close', processExited.resolve);
let socket;
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Chrome startup timed out')), 10000);
    browser.once('error', error => { clearTimeout(timer); reject(error); });
    browser.stderr.on('data', chunk => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); resolve(new URL(match[1])); }
    });
  });
  const tabs = await (await fetch('http://' + endpoint.host + '/json/list')).json();
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, {once: true});
    socket.addEventListener('error', reject, {once: true});
  });
  const screenshots = process.env.MOTIONLEAGUE_SCREENSHOTS;
  if (screenshots) await mkdir(screenshots, {recursive: true});
  const pending = new Map();
  const errors = [];
  const requests = [];
  let id = 0;
  let fixtureModule;
  let blockedSprites = 0;
  const missingSprite = process.env.MOTIONLEAGUE_GRAPHICS_FIXTURE === 'missing-sprite';
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Fetch.requestPaused' && fixtureModule) {
      const {requestId,request} = message.params;
      if (missingSprite && new URL(request.url).pathname.endsWith('.webp')) {
        blockedSprites++;
        void call('Fetch.failRequest', {requestId, errorReason: 'Failed'}).catch(error => errors.push(String(error)));
      } else {
        void call('Fetch.fulfillRequest', {requestId, responseCode: 200,
          responseHeaders: [{name: 'content-type', value: 'text/javascript'}], body: fixtureModule})
          .catch(error => errors.push(String(error)));
      }
    }
    if (message.method === 'Network.requestWillBeSent') {
      const request = message.params.request;
      if (/^https?:/.test(request.url)) {
        const url = new URL(request.url);
        requests.push({origin: url.origin, path: url.pathname, method: request.method, body: !!request.hasPostData});
      }
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    pending.get(message.id)?.(message);
  });
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const request = ++id;
      const timer = setTimeout(() => { pending.delete(request); reject(Error(method + ' timed out')); }, 5000);
      pending.set(request, message => {
        clearTimeout(timer);
        pending.delete(request);
        if (message.error) reject(Error(message.error.message));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({id: request, method, params}));
    });
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', {expression, returnByValue: true});
    assert.equal(result.exceptionDetails, undefined, expression);
    return result.result.value;
  }
  async function until(expression, attempts = 50) {
    for (let i = 0; i < attempts; i++) {
      if (await evaluate(expression)) return;
      await delay(100);
    }
    assert.fail('Browser condition timed out: ' + expression + '; ' + await evaluate("JSON.stringify({status:document.querySelector('.setup-status')?.textContent, fixture:window.arcadeFixture})") + '; ' + [...new Set(errors)].slice(0, 3).join(', '));
  }

  await call('Runtime.enable');
  if (release) await call('Network.enable');
  await call('Browser.setPermission', {permission: {name: 'camera'}, setting: 'denied', origin});
  await call('Page.navigate', {url: origin + '/'});
  await until("document.querySelector('h1')?.getAttribute('aria-label') === 'Feeling lazy today?'");
  assert.equal(await evaluate("document.querySelector('video') === null"), true);
  assert.equal(await evaluate("document.querySelectorAll('.choices a').length"),2);
  assert.equal(await evaluate("document.querySelector('.catalogue')===null"),true);
  await evaluate("document.querySelector('.choice-fitness').focus()");
  await call('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
  await call('Input.dispatchKeyEvent', {type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13});
  await until("document.querySelector('.branch-hero h1') !== null");
  assert.equal(await evaluate("document.activeElement?.tagName === 'MAIN'"), true);
  await evaluate("document.querySelector('.activity-card a').click()");
  await until("document.querySelector('h1')?.textContent === 'Squat Challenge'");
  assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Start 45')).disabled"), true);
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Enable camera').click()");
  await until("/denied|notallowed/i.test(document.querySelector('[role=status]')?.textContent ?? '')");
  assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Start 45')).disabled"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].some(b => b.textContent === 'Retry camera')"), true);
  if (screenshots) {
    await call('Emulation.setDeviceMetricsOverride', {width: 390, height: 844, deviceScaleFactor: 1, mobile: false});
    await evaluate("document.querySelector('.setup-panel').scrollIntoView({block:'center'})");
    const capture = await call('Page.captureScreenshot', {format: 'png'});
    await writeFile(join(screenshots, 'permission-denied-390.png'), Buffer.from(capture.data, 'base64'));
  }
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Stop camera').click()");
  await until("document.querySelector('[role=status]')?.textContent === 'Camera off'");
  await evaluate("document.querySelector('.brand').click()");
  await until("document.querySelector('.choices a[href=\"#arcade\"]')!==null");
  await evaluate("document.querySelector('.choices a[href=\"#arcade\"]').click()");
  await until("document.querySelector('.arcade-hero h1')?.textContent === 'You are the controller.'");
  await evaluate("document.querySelector('.activity-card a').click()");
  await until("document.querySelector('h1')?.textContent === 'Obstacle Run'");
  assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Start unranked run').disabled"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].some(b => b.textContent === 'Start ranked run')"), false);
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Enable camera').click()");
  await until("document.querySelector('.setup-status').textContent.includes('permission denied')");
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Stop camera').click()");
  await until("document.querySelector('.setup-status').textContent === 'Camera off'");
  assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  await evaluate("document.querySelector('nav a[href=\"#rankings\"]').click()");
  await until("document.querySelector('h1')?.textContent === 'Hall of Fame'");
  await until("document.querySelector('main').textContent.includes(" +
    JSON.stringify(process.env.MOTIONLEAGUE_CONNECTED ? 'Ranked categories are not enabled yet' : 'Online rankings are unavailable') + ")");
  if (process.env.MOTIONLEAGUE_CONNECTED) {
    assert.equal(await evaluate("document.querySelector('.profile-form input') !== null"), true);
  }
  if (!release) {
    await call('Page.navigate', {url: origin + '/pose-diagnostic.html'});
    await until("document.querySelector('h1')?.textContent === 'Raw pose diagnostic'");
    assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  } else {
    await call('Page.navigate', {url: origin + '/invite/smoke'});
    await until("location.pathname === '/invite/smoke' && document.querySelector('.poster') !== null");
    assert.equal(await evaluate("isSecureContext && !!navigator.mediaDevices?.getUserMedia"), true);
    if (process.env.MOTIONLEAGUE_MODEL_BOOT) {
      await call('Page.navigate', {url: origin + '/#squats'});
      await until("document.querySelector('h1')?.textContent === 'Squat Challenge'");
      const gpu = process.env.MOTIONLEAGUE_MODEL_BOOT === 'gpu';
      await evaluate(`navigator.mediaDevices.getUserMedia = async opts => {
        if (opts.audio !== false) throw Error('Unexpected microphone request');
        const stream = new MediaStream();
        Object.defineProperty(stream, 'getVideoTracks', {value: () => [{}]});
        return stream;
      };
      HTMLMediaElement.prototype.play = async () => {};
      if (!${gpu}) document.querySelector('.diagnostics input').click();
      [...document.querySelectorAll('button')].find(b => b.textContent === 'Enable camera').click()`);
      await until(gpu ? "/· (GPU|CPU)/.test(document.querySelector('.setup-status')?.textContent ?? '')" : "document.querySelector('.setup-status')?.textContent.includes('· CPU')", 120);
      const delegate = await evaluate("document.querySelector('.setup-status').textContent.split(' · ').at(-1)");
      assert.equal(await evaluate("document.querySelector('video').srcObject.getTracks().length"), 0);
      assert.ok(requests.some(r => r.path === '/pose/lite-v1.task'));
      assert.ok(requests.some(r => r.path.startsWith('/pose/wasm-') && r.path.endsWith('.wasm')));
      await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Stop camera').click()");
      await until("document.querySelector('.setup-status')?.textContent === 'Camera off'");
      console.log('HTTPS release PASS: '+delegate+' model and WASM initialized with zero camera tracks.');
    }
  }
  if (process.env.MOTIONLEAGUE_FOUR_ACTIVITIES) {
    if (process.env.MOTIONLEAGUE_MODEL_BOOT) await call('Page.navigate', {url: origin + '/?verify-permissions#home'});
    for (const [route,title] of [['jacks','Jumping Jacks'],['rapid-dodge','Rapid Dodge'],['squats','Squat Challenge'],['obstacles','Obstacle Run']]) {
      await call('Page.navigate', {url: origin + '/#' + route});
      await until("document.querySelector('h1')?.textContent === "+JSON.stringify(title));
      assert.equal(await evaluate("document.querySelector('video')?.srcObject === null"),true);
      await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Enable camera').click()");
      await until("/permission denied/i.test(document.querySelector('.setup-status')?.textContent ?? '')");
      assert.equal(await evaluate("document.querySelector('video')?.srcObject === null"),true);
    }
    console.log('PASS all four activity routes and camera denial without leaked streams.');
  }
  if (screenshots) {
    await call('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'reduce'}]});
    for (const [width, height] of [[1440, 900], [1280, 800], [768, 900], [390, 844], [320, 760], [844, 390]]) {
      await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
      for (const [route, selector] of [['home', '.poster'], ['fitness', '.branch-hero'], ['squats', '.challenge-intro'], ['rankings', '.board'], ['arcade', '.arcade-hero'], ['obstacles', '.arcade-intro'], ...(process.env.MOTIONLEAGUE_FOUR_ACTIVITIES
        ? [['jacks','.challenge-intro'],['rapid-dodge','.arcade-intro']] : [])]) {
        await call('Page.navigate', {url: origin + '/#' + route});
        await until("document.querySelector(" + JSON.stringify(selector) + ") !== null");
        assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, route + ' at ' + width);
        assert.equal(await evaluate("[...document.querySelectorAll('button, .button, nav a')].every(el => el.getBoundingClientRect().height >= 44)"), true, 'touch targets: ' + route + ' at ' + width);
        assert.equal(await evaluate("getComputedStyle(document.querySelector('button, .button')).transitionDuration === '0s'"), true);
        const capture = await call('Page.captureScreenshot', {format: 'png'});
        await writeFile(join(screenshots, route + '-' + width + '.png'), Buffer.from(capture.data, 'base64'));
      }
    }
  }
  if (process.env.MOTIONLEAGUE_ARCADE_FIXTURE) {
    fixtureModule = (await readFile(new URL('./arcade-camera-fixture.mjs', import.meta.url))).toString('base64');
    await call('Network.enable');
    await call('Network.setCacheDisabled', {cacheDisabled: true});
    await call('Fetch.enable', {patterns: [{urlPattern: '*/src/camera.ts*'},
      ...(missingSprite ? [{urlPattern: '*/src/art/kenney-oopi.webp'}] : [])]});
    const rapid = process.env.MOTIONLEAGUE_ARCADE_FIXTURE === 'rapid';
    const arcadeRoute = rapid ? 'rapid-dodge' : 'obstacles';
    const arcadeTitle = rapid ? 'Rapid Dodge' : 'Obstacle Run';
    await call('Page.navigate', {url: origin + '/?arcade-fixture-preview#' + arcadeRoute});
    await until(`location.search === '?arcade-fixture-preview' && !!window.arcadeFixture && document.querySelector('h1')?.textContent === ${JSON.stringify(arcadeTitle)}`);
    await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Enable camera').click()");
    await until("[...document.querySelectorAll('button')].find(b => b.textContent === 'Start unranked run')?.disabled === false");
    if (rapid) {
      await evaluate("[...document.querySelectorAll('summary')].find(s => s.textContent === 'Developer movement diagnostics').click()");
      await until("document.querySelector('textarea[aria-label=\"Movement diagnostics report\"]') !== null");
      const report = JSON.parse(await evaluate("document.querySelector('textarea[aria-label=\"Movement diagnostics report\"]').value"));
      assert.equal(report.activity, 'rapid-dodge-v1');
    }
    const graphics = process.env.MOTIONLEAGUE_GRAPHICS_FIXTURE;
    if (graphics) await call('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: 'no-preference'}]});
    if (graphics) await evaluate(`(() => {
      const select = document.querySelector('.arcade-quality select');
      select.value = ${JSON.stringify(missingSprite ? 'high' : graphics)};
      select.dispatchEvent(new Event('change', {bubbles:true}));
      window.stageSamples = [];
      window.spriteFrames = new Set();
      window.propDraws = 0;
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
        if (this.canvas.parentElement?.classList.contains('arcade-stage') && source instanceof HTMLImageElement) {
          if (args[1] < 480) window.spriteFrames.add(args[0]);
          else window.propDraws++;
        }
        return draw.call(this,source,...args);
      };
      const raf = window.requestAnimationFrame;
      window.requestAnimationFrame = function(cb) {
        return raf.call(window,time=>{
          const start=performance.now();
          cb(time);
          if (document.querySelector('.arcade-stage')) window.stageSamples.push(performance.now()-start);
        });
      };
    })()`);
    await evaluate("window.arcadeFixture.roundStart = performance.now() + 3000; [...document.querySelectorAll('button')].find(b => b.textContent === 'Start unranked run').click()");
    await until("document.querySelector('.countdown') !== null");
    await until("document.querySelector('.game-controls p')?.textContent.includes('Step left')");
    if (screenshots) {
      await evaluate("document.body.insertAdjacentHTML('afterbegin', '<div style=\"position:fixed;z-index:9;bottom:0;left:0;background:#fff9ed;color:#18151b;padding:4px\">Synthetic browser fixture</div>')");
      for (const [width, height] of [[1440,900],[390,844]]) {
        await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
        assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
        await until(`(() => {
          const canvas = document.querySelector('.arcade-stage canvas');
          return !!canvas && Math.abs(canvas.width - canvas.getBoundingClientRect().width) <= 1;
        })()`);
        const capture = await call('Page.captureScreenshot', {format: 'png'});
        await writeFile(join(screenshots, 'game-fixture-' + width + '.png'), Buffer.from(capture.data, 'base64'));
      }
    }
    await until("document.querySelector('.game-hud strong')?.textContent === '100'");
    if (graphics) {
      if (graphics === 'high') {
        await until('window.spriteFrames.size >= 3');
        if (!rapid) assert.ok(await evaluate('window.propDraws > 0'));
      }
      else {
        assert.equal(await evaluate('window.spriteFrames.size'),0);
        if (missingSprite) {
          assert.equal(blockedSprites,1);
          assert.equal(await evaluate('window.propDraws'),0);
          const capsule = await evaluate(`(() => {
            const canvas = document.querySelector('.arcade-stage canvas');
            const ctx = canvas.getContext('2d');
            const pixels = ctx.getImageData(0,Math.floor(canvas.height * .78),canvas.width,
              Math.floor(canvas.height * .2)).data;
            for(let i=0;i<pixels.length;i+=4){
              if(pixels[i]===255 && pixels[i+1]===217 && pixels[i+2]===0 && pixels[i+3]===255) return true;
            }
            return false;
          })()`);
          assert.equal(capsule,true);
          console.log('Synthetic asset failure PASS: blocked atlas, fallback avatar and scored obstacle.');
        }
      }
      await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Hide preview').click()");
      await until("document.querySelector('.arcade-live').hidden && window.arcadeFixture.stops === 0");
      await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent==='Show preview').click()");
      await until("!document.querySelector('.arcade-live').hidden && window.arcadeFixture.starts === 1");
      const timings = await evaluate("window.stageSamples.filter(ms=>ms>.03).sort((a,b)=>a-b)");
      assert.ok(timings.length >= 10);
      console.log('Synthetic graphics %s: %d sampled RAF callbacks, p95 %d ms; camera hide/show kept tracker running.',
        graphics,timings.length,Math.round(timings[Math.floor(timings.length*.95)]*100)/100);
    }
    if (process.env.MOTIONLEAGUE_FULL_ARCADE) {
      await until("document.querySelector('h1')?.textContent === 'Run complete'", 470);
      assert.equal(await evaluate("document.querySelector('.result-count').textContent"), '100');
      assert.equal(await evaluate("localStorage.getItem(" + JSON.stringify('motionleague.' + (rapid ? 'rapid-dodge-v1' : 'obstacle-run-v1') + '.best') + ")"), '100');
      if (screenshots) for (const [width, height] of [[1440, 900], [390, 844]]) {
        await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
        const resultCapture = await call('Page.captureScreenshot', {format: 'png'});
        await writeFile(join(screenshots, 'arcade-results-fixture-' + width + '.png'), Buffer.from(resultCapture.data, 'base64'));
      }
      console.log('Synthetic full arcade browser PASS: actual round expiry, result and local personal best.');
    } else {
      await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Stop camera' && b.getBoundingClientRect().height > 0).click()");
      await until("document.querySelector('h1')?.textContent === 'Run stopped'");
    }
    assert.equal(await evaluate("window.arcadeFixture.stops"), 1);
    await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Play again').click()");
    await until("window.arcadeFixture.starts === 2");
    assert.equal(await evaluate("document.querySelector('.result-count') === null"), true);
    await until("[...document.querySelectorAll('button')].find(b => b.textContent === 'Start unranked run')?.disabled === false");
    await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Start unranked run').click()");
    await until("document.querySelector('.game-hud strong')?.textContent === '0'");
    await call('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await until("document.querySelector('h1')?.textContent === 'Run stopped'");
    assert.equal(await evaluate("window.arcadeFixture.stops"), 2);
    console.log('Synthetic ' + arcadeTitle + ' browser PASS: countdown, step cue, +100, stop, replay reset and Escape cleanup.');
    if (rapid) {
      await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Play again').click()");
      await until("window.arcadeFixture.starts === 3");
      await until("[...document.querySelectorAll('button')].find(b => b.textContent === 'Start unranked run')?.disabled === false");
      await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Start unranked run').click()");
      await until("document.querySelector('.countdown') === null && document.querySelector('.game-hud strong')?.textContent === '0'");
      await evaluate("window.arcadeFixture.width = 800");
      await until("document.querySelector('h1')?.textContent === 'Run stopped'");
      assert.equal(await evaluate("window.arcadeFixture.stops"), 3);
      console.log('Synthetic Rapid Dodge browser PASS: a live frame-size change stops the round.');
    }


    await call('Page.navigate', {url: origin + '/?fitness-fixture-preview#squats'});
    await until("!!window.arcadeFixture && location.search === '?fitness-fixture-preview' && document.querySelector('h1')?.textContent === 'Squat Challenge'");
    await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Enable camera').click()");
    await until("[...document.querySelectorAll('button')].find(b => b.textContent === 'Start 45-second challenge')?.disabled === false");
    await evaluate(`document.querySelector('.diagnostics').open = true;
      [...document.querySelectorAll('button')].find(b => b.textContent === 'Measure validation run').click();
      window.arcadeFixture.roundStart = performance.now() + 3000;
      [...document.querySelectorAll('button')].find(b => b.textContent === 'Start 45-second challenge').click()`);
    await until("document.querySelector('.countdown') !== null");
    await until("document.querySelector('.game-hud strong')?.textContent === '1'", 90);
    if (screenshots) await evaluate("document.body.insertAdjacentHTML('afterbegin', '<div style=\"position:fixed;z-index:9;bottom:0;left:0;background:#fff9ed;color:#18151b;padding:4px\">Synthetic browser fixture</div>')");
    async function captureFitness(name) {
      if (!screenshots) return;
      for (const [width, height] of [[1440, 900], [390, 844]]) {
        await call('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
        assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
        const capture = await call('Page.captureScreenshot', {format: 'png'});
        await writeFile(join(screenshots, name + '-' + width + '.png'), Buffer.from(capture.data, 'base64'));
      }
    }
    await captureFitness('fitness-game-fixture');
    await call('Input.dispatchKeyEvent', {type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27});
    await until("document.querySelector('h1')?.textContent === 'Round stopped'");
    const evidence = await evaluate("JSON.parse(document.querySelector('.validation-controls textarea').value)");
    assert.equal(evidence.localScore, 1);
    assert.ok(evidence.samples > 0 && evidence.delegates.includes('GPU'));
    assert.equal(await evaluate("window.arcadeFixture.stops"), 1);
    await captureFitness('fitness-results-fixture');
    console.log('Synthetic fitness browser PASS: countdown, valid rep, stop, results and local validation report.');
  }
  if (release) {
    const remote = process.env.MOTIONLEAGUE_SUPABASE_ORIGIN;
    assert.ok(requests.length > 0 && requests.every(request => !request.body &&
      (request.origin === new URL(origin).origin && request.method === 'GET' ||
        remote && request.origin === remote && request.path.startsWith('/rest/v1/') &&
        ['GET', 'OPTIONS'].includes(request.method))));
    console.log('Release request audit PASS: expected asset and read-only API requests, no request bodies in the exercised flow.');
  }
  assert.deepEqual(errors, []);
  console.log('Headless Chrome PASS: challenge and diagnostic load, opt-in camera, denial and stop, start gate, no uncaught exceptions.');
} finally {
  socket?.close();
  browser.kill();
  await processExited.promise;
  await rm(profile, {recursive: true, force: true});
}
