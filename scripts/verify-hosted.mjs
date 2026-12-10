import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';

const [url, output] = process.argv.slice(2);
assert.match(url, /^https:\/\/motionleague(?:-duel-validation)?\.motionleague\.workers\.dev$/);
const entry = await readFile(output + '/index.html', 'utf8');
const expected = await readFile(output + '/build-info.json', 'utf8');
const module = entry.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert.ok(module);
async function read(path, type) {
  const response=await fetch(url+path+'?verify='+Date.now(), {signal:AbortSignal.timeout(15000)});
  assert.ok(response.ok, path+' returned '+response.status);
  assert.match(response.headers.get('content-type')??'',type);
  return response;
}
for(let attempt=0;;attempt++){
  try{
    assert.equal(await (await read('/',/text\/html/)).text(),entry);
    assert.equal(await (await read('/build-info.json',/application\/json/)).text(),expected);
    break;
  }catch(error){if(attempt>=7)throw error;await delay(3000);}
}
assert.equal(await (await read(module,/javascript/)).text(),await readFile(output+module,'utf8'));
await (await read('/pose/lite-v1.task',/application\/octet-stream/)).body.cancel();
if (JSON.parse(expected).environment==='validation') {
  const result=await fetch(url+'/sprint/');
  if(result.ok && (await result.text()).includes('Saurabh')) assert.equal(result.headers.get('x-frame-options'),'SAMEORIGIN');
}
const chrome=process.env.CHROME_BIN || 'google-chrome';
for (const [route,title] of [['','Feeling lazy today'],['arcade','Arcade challenges'],['fitness','Fitness challenges']]) {
  const result=spawnSync(chrome,['--headless','--disable-dev-shm-usage','--disable-gpu','--dump-dom','--timeout=12000',url+'/#'+route],
    {encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
  assert.equal(result.status,0,result.error?.message || 'Chrome failed for '+route);
  assert.ok(result.stdout.toLowerCase().includes(title.toLowerCase()),'Hosted browser did not render '+route);
}
console.log('Hosted entry, commit metadata, JS, model and Chrome routes verified.');
