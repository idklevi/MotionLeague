import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const chrome = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const origin = process.env.MOTIONLEAGUE_URL ?? 'http://127.0.0.1:5173';
const profile = await mkdtemp(join(tmpdir(), 'motionleague-smoke-'));
const processExited = Promise.withResolvers();
const browser = spawn(chrome, ['--headless', '--no-first-run', '--remote-debugging-port=0',
  '--user-data-dir=' + profile, 'about:blank']);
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
  const pending = new Map();
  const errors = [];
  let id = 0;
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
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
  async function until(expression) {
    for (let i = 0; i < 50; i++) {
      if (await evaluate(expression)) return;
      await delay(100);
    }
    assert.fail('Browser condition timed out: ' + expression);
  }

  await call('Runtime.enable');
  await call('Browser.setPermission', {permission: {name: 'camera'}, setting: 'denied', origin});
  await call('Page.navigate', {url: origin + '/'});
  await until("document.querySelector('h1')?.textContent === 'Squat Challenge'");
  assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Start 45')).disabled"), true);
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Enable')).click()");
  await until("/denied|notallowed/i.test(document.querySelector('[role=status]')?.textContent ?? '')");
  assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  assert.equal(await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent.startsWith('Start 45')).disabled"), true);
  await evaluate("[...document.querySelectorAll('button')].find(b => b.textContent === 'Stop camera').click()");
  await until("document.querySelector('[role=status]')?.textContent === 'Camera off'");
  await call('Page.navigate', {url: origin + '/pose-diagnostic.html'});
  await until("document.querySelector('h1')?.textContent === 'Raw pose diagnostic'");
  assert.equal(await evaluate("document.querySelector('video').srcObject === null"), true);
  assert.deepEqual(errors, []);
  console.log('Headless Chrome PASS: challenge and diagnostic load, opt-in camera, denial and stop, start gate, no uncaught exceptions.');
} finally {
  socket?.close();
  browser.kill();
  await processExited.promise;
  await rm(profile, {recursive: true, force: true});
}
