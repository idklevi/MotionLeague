// Browser checks for the three Fitness Arena games. Each scenario is independent and takes about a minute or less:
//   node scripts/fitness-smoke.mjs squats|jacks|pushups|practice|failures|leave
// Set BROWSER=firefox to run the same checks in Firefox. Every scenario uses synthetic landmarks.
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {browserName,openBrowser} from './smoke-browser.mjs';

const scenario=process.argv[2] ?? 'squats';
const keys={squats:'fitness-squat-standard-45s-solo-v1',jacks:'jumping-jacks-v2',pushups:'pushups-v1'};
const {run,until,navigate,shot,close,errors}=await openBrowser({fixture:new URL('./fitness-camera-fixture.mjs',import.meta.url)});

const press=name=>run(`([...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label') ?? b.textContent)===${JSON.stringify(name)}).click(),1)`);
const key=name=>run(`((document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(name)},bubbles:true,cancelable:true})),1)`);
const reps=async()=>Number(await run("document.querySelector('.fit-reps strong')?.textContent ?? -1"));
const live=()=>until("document.querySelector('.fit-live') && !document.querySelector('.countdown')");
/** Opens a game with a previous best of two reps, and keeps hold of any audio the page creates. */
async function open(game,best=2) {
  await navigate('/?setup');
  await until("location.search==='?setup' && document.querySelector('.poster')");
  await run(`(localStorage.setItem('motionleague.audio.v1',JSON.stringify({enabled:true,muted:false,music:.2,effects:.4})),
    localStorage.setItem('motionleague.${keys[game]}.best','${best}'),localStorage.setItem('motionleague.${keys[game]}.best.splits','[20000,25000]'),1)`);
  await navigate('/?play');
  await until("location.search==='?play' && document.querySelector('.poster')");
  await run(`(()=>{window.contexts=[];const Native=window.AudioContext;window.AudioContext=class extends Native{constructor(...a){super(...a);contexts.push(this);}};return 1;})()`);
  await run(`(location.hash='${game}',1)`);
  await until("document.querySelector('.challenge-intro .move-figure') && window.fitCamera");
  await run(`(fitCamera.exercise='${game}',1)`);
}
const pace={squats:[900,260,900],jacks:[380,110,380],pushups:[700,200,700]};
const move=(game,reach=1)=>run(`(fitCamera.reach=${reach},fitCamera.rep(${pace[game]}))`);
/** A busy computer can drop frames, and a rep with dropped frames rightly does not count. So this keeps going. */
async function reach(game,target,tries=target*3+4) {
  for (let i=0;i<tries && await reps()<target;i++) {await move(game);await delay(game==='jacks' ? 60 : 320);}
  assert.ok(await reps()>=target,`${target} full reps count, got ${await reps()}`);
}

async function round(game,{whole=false}={}) {
  await open(game);
  assert.match(await run("document.querySelector('.intro-facts').textContent"),/Your best 2/);
  await press('Play');
  await until("document.querySelector('.fit-live .countdown')");
  assert.equal(await run("document.querySelector('.preparation-panel')===null"),true,'the countdown is on the play screen');
  const place=await run("(r=>[r.x,r.y,r.width].map(Math.round))(document.querySelector('.squat-preview').getBoundingClientRect())");
  await live();
  assert.deepEqual(await run("(r=>[r.x,r.y,r.width].map(Math.round))(document.querySelector('.squat-preview').getBoundingClientRect())"),place,'the picture stays put at the start');
  assert.equal(await run('document.documentElement.scrollHeight<=innerHeight+1'),true,'no scrolling during play');

  // A half rep fills part of the bar, says why, and does not count.
  await delay(500);
  let word='';
  for (let i=0;i<5 && !word;i++) {
    await move(game,({squats:.6,jacks:.4,pushups:.35})[game]);
    for (let j=0;j<12 && !word;j++) {word=await run("document.querySelector('.move-word')?.textContent ?? ''");await delay(30);}
  }
  assert.ok(word,'a half rep is explained');
  assert.equal(await reps(),0);
  await shot(game+'-half');

  await run("(window.marks=[],new MutationObserver(()=>{if(document.querySelector('[data-reached]'))marks.push('reached');if(document.querySelector('.score-popup-record'))marks.push('record');}).observe(document.body,{subtree:true,childList:true,attributes:true}),1)");
  await reach(game,1);
  assert.equal(await run("document.querySelector('.fit-pace').dataset.lead"),'1','ahead of the stored round');
  await reach(game,3);
  assert.deepEqual(await run('[...new Set(marks)].sort()'),['reached','record'],'the bar turns green and the old best is passed live');
  await shot(game+'-play');

  await run('(fitCamera.absent=true,1)');
  await until("document.querySelector('.fit-lost')");
  await run('(fitCamera.absent=false,1)');
  await until("!document.querySelector('.fit-lost')");
  const score=await reps();
  assert.ok(score>=3,'losing sight of the player keeps the score');

  if (!whole) {
    await key('Escape');
    await until("document.querySelector('.result-count')");
    assert.equal(await run("document.querySelector('.score-ticket h1').textContent"),'Round stopped');
    assert.equal(await run(`localStorage.getItem('motionleague.${keys[game]}.best')`),'2','a stopped round is not a record');
  } else {
    await until("document.querySelector('.result-count')",50000);
    assert.equal(Number(await run("document.querySelector('.result-count').textContent")),score);
    await delay(1200);
    assert.equal(await run("document.querySelector('.fit-stamp')?.textContent"),'New best!','the new best stays on the result');
    assert.equal(await run(`JSON.parse(localStorage.getItem('motionleague.${keys[game]}.best.splits')).length`),score);
    assert.equal(Number(await run(`localStorage.getItem('motionleague.${keys[game]}.best')`)),score);
    assert.equal(await run("document.querySelectorAll('.rep-chart rect').length"),score+2,'both rounds are charted');
    await shot(game+'-result');
    await run('(document.activeElement?.blur(),1)');
    await key('Enter');
    await until("document.querySelector('.fit-live .countdown')");
    assert.match(await run("document.querySelector('.fit-pace h2').textContent"),new RegExp('Best '+score));
    assert.equal(await reps(),0);
    await press('Exit');
    await until("document.querySelector('.result-count')");
  }
  assert.equal(await run('fitCamera.starts===fitCamera.stops'),true,'the camera is off on the result');
  return {word,score};
}

const scenarios={
  squats:()=>round('squats'),
  jacks:()=>round('jacks',{whole:true}),
  pushups:()=>round('pushups'),
  async practice() {
    await open('jacks');
    await press('Practice');
    await until("document.querySelector('.practice-count') && document.querySelector('.move-gauge')");
    for (let i=0;i<10 && !Number(await run("document.querySelector('.practice-count strong').textContent"));i++) await move('jacks');
    assert.ok(Number(await run("document.querySelector('.practice-count strong').textContent"))>0,'practice counts reps');
    await delay(400);await shot('practice');
    await press('Start a round');
    await until("document.querySelector('.fit-live .countdown')");await live();
    assert.equal(await run('fitCamera.starts'),1,'the same camera session carries on');
    await press('Exit');
    await until("document.querySelector('.result-count')");
    return {};
  },
  async failures() {
    await open('squats');
    await run("(fitCamera.deny='NotAllowedError: Permission denied',1)");
    await press('Play');
    await until("document.querySelector('.camera-recovery[open]')");
    assert.equal(await run("document.querySelector('#camera-issue').textContent"),'Camera permission denied');
    await run("(fitCamera.deny='',1)");
    await press('Try again');
    await until("!document.querySelector('.camera-recovery')");
    await live();
    await run("(fitCamera.fail('Camera disconnected'),1)");
    await until("document.querySelector('.camera-recovery[open]')");
    assert.equal(await run("document.querySelector('.fit-live')===null"),true);
    await shot('failure');
    await press('Back');
    await until("document.querySelector('.challenge-intro')");
    return {};
  },
  async leave() {
    let starts=0;
    for (const game of ['squats','jacks','pushups']) {
      await open(game);
      await press('Play');await live();
      await run("(location.hash='fitness',1)");
      await until("document.querySelector('.branch-hero')");
      await delay(400);
      assert.equal(await run('fitCamera.starts===fitCamera.stops && fitCamera.starts>0'),true,'no camera is left on');
      assert.deepEqual(await run('[...new Set(contexts.map(c=>c.state))]'),['closed'],'no audio is left open');
      starts+=await run('fitCamera.starts');
    }
    return {starts};
  },
};
try {
  const result=await scenarios[scenario]();
  assert.deepEqual(errors,[],'no page errors');
  console.log(JSON.stringify({scenario,browser:browserName,passed:true,...result}));
} finally {await close();}
