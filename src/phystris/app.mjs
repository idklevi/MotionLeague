import {Game,dayKey,hash,modes,LINES_PER_LEVEL,SURVIVAL_RISE,WORKOUT_MOVES} from './engine.mjs';
import {renderer,preview} from './render.mjs';
import {Gestures,gestureRules,measure} from './gestures.mjs';
import {Repeater,Swipe} from './controls.mjs';
import {Camera} from './camera.mjs';
import {ArenaAudio} from '../arena-audio';
import {cameraAdvanced} from '../game-entry';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from '../audio-preferences';
import {read,write,defaults} from './storage.mjs';

export function mount(root,ui) {
const $=id=>root.querySelector('#phystris-'+id);
const binding=new AbortController();
const options={signal:binding.signal};
const audio=new ArenaAudio();
const unlock=()=>{if(getAudioPreferences().enabled) void audio.enable();};
const chords={1:[523,659],2:[523,659,784],3:[523,659,784,1047],4:[523,659,784,1047,1319]};
const cues={
  move:()=>audio.play(235,0,{length:.05,level:.045}),
  rotate:()=>audio.play(415,0,{length:.08,level:.07}),
  hold:()=>{audio.play(330,0,{length:.09});audio.play(495,.06,{length:.1});},
  lock:()=>audio.play(150,0,{length:.09,level:.09,to:95}),
  drop:()=>audio.play(210,0,{length:.13,level:.16,to:58}),
  // Each clear in a row starts a little higher.
  clear:(count,combo)=>chords[Math.min(4,count)].forEach((note,i)=>audio.play(note*2**(Math.min(combo,8)/12),i*.055,{length:.2})),
  level:()=>[659,831,988,1319].forEach((note,i)=>audio.play(note,.22+i*.07,{length:.16})),
  rise:()=>audio.play(82,0,{length:.28,level:.15,to:120}),
};
const effect=(event,...details)=>{
  if (cues[event]) cues[event](...details);
  else audio.feedback(({count:'countdown',won:'finish'})[event]??event);
};
const music=playing=>audio.setTheme(playing?'arcade':undefined);
const close=()=>audio.close();
const soundButtons=root.querySelectorAll('[data-sound]');
function renderSound() {
  const {enabled,muted}=getAudioPreferences();
  const on=enabled&&!muted;
  for(const button of soundButtons) {
    if (button.dataset.sound==='icon') button.setAttribute('aria-label','Sound');
    else button.textContent='Sound '+(on?'on':'off');
    button.setAttribute('aria-pressed',String(on));
  }
}
const unsubscribe=subscribeAudioPreferences(renderSound);
for(const button of soundButtons) button.onclick=()=>{
  const {enabled,muted}=getAudioPreferences();
  updateAudioPreferences({enabled:!enabled||muted,muted:false});
  unlock();
};
renderSound();
let animation=0, stopMatch;
let match, matchRound, attackRows=0, preparingMatch=false;
function syncMatch(next, deadline) {
  const previous=match;
  match=next;
  $('opponent-score').textContent=String(next?.otherScore??0);
  $('camera-toggle').hidden=!next || !!next.start && !next.done;
  $('pause').hidden=Boolean(next);$('leave').hidden=!next;
  root.querySelectorAll('[data-dialog="settings"]').forEach(el=>el.disabled=Boolean(next));
  if (!next) {
    if (previous) { matchRound=undefined;preparingMatch=false;ready(); }
    return;
  }
  if (!next.start && (!previous || previous.round!==next.round)) {
    audio.setTheme('lobby');
    mode='classic';
    phase='room';held.clear();music(false);
    return;
  }
  if (next.done) {
    if (!previous?.done) {
      preparingMatch=false;phase='room';held.clear();music(false);stopCamera();
      if (!next.cancelled) {
        effect(next.outcome==='Victory'?'won':'lost');
        if (!matches.some(result=>result.id===next.id && result.round===next.round)) {
          matches=[{id:next.id,round:next.round,outcome:next.outcome,score:next.myScore,opponent:next.otherScore},...matches].slice(0,100);
          write('matches',matches);
        }
      }
    }
    return;
  }
  if (!next.start) return;
  if (matchRound!==next.round) {
    if (!previous || deadline<performance.now()-1000) {
      phase='room';$('room-status').textContent='Match already started. Leave and join a new round to play.';return;
    }
    matchRound=next.round;preparingMatch=false;resetView();
    if (!camera) selected=input=matchMedia('(pointer: coarse)').matches?'touch':'keyboard';
    attackRows=0;
    game=new Game({seed:next.seed});status();
    countdown(1000);countEnd=deadline;
  }
  if (phase==='playing') {
    const owed=Math.floor(next.otherLines/2);
    while (attackRows<owed && game.state==='playing') {
      const pieceSeed=game.seed;
      game.seed=hash(next.seed+':attack:'+attackRows++);
      game.garbage(1);
      game.seed=pieceSeed;
      if (!game.fits(game.piece)) game.state='lost';
    }
    if (game.state==='lost') finish();
  }
}
const advanced=cameraAdvanced();
const reports=[];
let learning=false,lastReport=-Infinity;
function report(points,frame,now,action,result) {
  if (!advanced || (!action && now-lastReport<125)) return;
  lastReport=now;
  reports.push({ms:Math.round(now),phase,...gestures.diagnostics(points,frame),recognized:action||null,
    dispatched:result?.dispatched??false,accepted:result?.accepted??false,engine:result?.reason??null});
  if(reports.length>192)reports.shift();
}
/** Lights the matching control in the on-screen guide, whichever input it came from. */
function light(action,ms=260) {
  for (const el of root.querySelectorAll('[data-control="'+action+'"]')) el.dataset.on='';
  lit.set(action,performance.now()+ms);
}
const lit=new Map();
const prefs={...defaults,...read('settings',{})};
const inputs=[['motion','Camera'],['keyboard','Keyboard'],['touch','Touch']];
let records=read('scores',[]);
let matches=read('matches',[]);
let mode='classic', game, phase='ready', input='keyboard', selected='keyboard';
let camera, gestures, calibrationAt, lastValid, recoverAt, restAt=0, cameraMessage='';
let usedSources=new Set(), countEnd=0, countStep=1000, lastCount=0, clock=performance.now(), debt=0, dirty=true;
// A run survives losing its camera. While this is set, camera setup returns to it instead of starting a new one.
let resuming=false, revealAt=0, overAt=0, panelKey='', meterKey='', beaten=false;
const held=new Repeater(), swipe=new Swipe();
const keys={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowDown:'down',KeyS:'down',ArrowUp:'cw',KeyW:'cw',KeyX:'cw',KeyZ:'ccw',Space:'drop',KeyC:'hold',ShiftLeft:'hold'};
const reduced=()=>prefs.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches;
const timeLabel=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':');
const feedback=message=>{ if (cameraMessage!==message) { cameraMessage=message;$('tracking').textContent=message; } };
const currentRecords=(source=input)=>records.filter(r=>r.mode===mode && r.input===source && (mode!=='daily' || r.day===dayKey()));
const bestScore=source=>Math.max(0,...currentRecords(source).map(r=>r.score));
const inRun=()=>['count','playing','tracking','paused'].includes(phase);
const formatMode=()=>modes[mode].name;

function pips(element,total,on,label) {
  if (element.children.length!==total) element.replaceChildren(...Array.from({length:total},()=>document.createElement('i')));
  [...element.children].forEach((pip,index)=>pip.toggleAttribute('data-on',index<on));
  element.setAttribute('aria-label',label);
}
/** The strip under the board: the next rising row in Survival, or progress to the movement bonus in Workout. */
function meter() {
  const kind=mode==='survival'&&!match ? 'rise' : mode==='workout'&&selected==='motion' ? 'bonus' : '';
  const total=kind==='rise'?SURVIVAL_RISE:WORKOUT_MOVES;
  const on=kind==='rise'?game.placed%SURVIVAL_RISE:Math.min(WORKOUT_MOVES,game.activity);
  const key=kind+on;
  if (key===meterKey) return;
  meterKey=key;
  $('meter').hidden=!kind;$('meter').dataset.kind=kind;
  $('meter').toggleAttribute('data-full',on>=total-(kind==='rise'?1:0));
  if (kind) pips($('meter'),total,on,kind==='rise'?total-on+' pieces until a row rises':on+' of '+total+' moves to the bonus');
}
function status() {
  ui.score(game.score);
  const best=bestScore(), goal=modes[mode].goal;
  $('best').textContent=Math.max(best,game.score).toLocaleString();
  $('best-row').toggleAttribute('data-on',best>0 && game.score>best);
  if ($('level').textContent!==String(game.level)) $('level').textContent=String(game.level);
  pips($('level-pips'),LINES_PER_LEVEL,game.lines%LINES_PER_LEVEL,LINES_PER_LEVEL-game.lines%LINES_PER_LEVEL+' lines to the next level');
  $('lines').textContent=goal&&!match ? Math.min(goal,game.lines)+'/'+goal : String(game.lines);
  $('time').textContent=timeLabel(game.elapsed);
  // The frame turns pink while the stack is close to the top.
  $('frame').toggleAttribute('data-danger',game.state==='playing' && game.board.slice(0,6).some(row=>row.some(Boolean)));
  meter();dirty=true;
}
function previews() {
  const key=[game.held,game.usedHold,...game.queue.slice(0,3),$('hold').clientWidth,root.querySelector('.previews canvas').clientWidth].join();
  if (key===panelKey) return;
  panelKey=key;
  preview($('hold'),game.held);
  $('hold-card').toggleAttribute('data-used',game.usedHold);
  root.querySelectorAll('.previews canvas').forEach((canvas,i)=>preview(canvas,game.queue[i]));
}
function resetView() {
  view.reset();panelKey=meterKey='';overAt=revealAt=0;beaten=false;
  awardMotion?.cancel();$('award').hidden=true;
}
let awardMotion;
const clearNames=['','Line','Double','Triple','Quad'];
/** Names a clear beside the rows it came from. Dropping a piece only moves the score. */
function award({name,points,extra=[],row}) {
  const box=$('award');
  awardMotion?.cancel();
  box.replaceChildren(...[['strong',name],['b',points?'+'+points.toLocaleString():''],...extra.map(text=>['span',text])].filter(([,text])=>text).map(([tag,text])=>{
    const part=document.createElement(tag);part.textContent=text;return part;
  }));
  box.hidden=false;
  box.style.top=Math.max(16,Math.min(78,row/game.height*100))+'%';
  const still=reduced();
  awardMotion=box.animate(still?[{opacity:1},{opacity:1}]:[
    {opacity:0,transform:'translate(-50%,-10%) scale(.7)'},{opacity:1,transform:'translate(-50%,-50%) scale(1.06)',offset:.12},
    {opacity:1,transform:'translate(-50%,-55%)',offset:.2},{opacity:1,transform:'translate(-50%,-75%)',offset:.8},{opacity:0,transform:'translate(-50%,-110%)'}],
    {duration:extra.length?1250:950,easing:'ease-out'});
  awardMotion.onfinish=()=>{box.hidden=true;};
}
function countBadge(text) {
  $('overlay').hidden=false;$('overlay').dataset.kind='count';
  $('menu').hidden=true;$('count').hidden=false;$('count').textContent=text;
}
function pauseMenu(lost=false) {
  $('overlay').hidden=false;$('overlay').dataset.kind=lost?'lost':'menu';
  $('count').hidden=true;$('menu').hidden=false;
  $('overlay-title').textContent=lost?'Where did you go?':'Paused';
  $('overlay-info').textContent=lost?'Step back into view with your hands down.':formatMode();
  $('play').hidden=$('restart').hidden=lost;
  $('menu').querySelector('[data-sound]').hidden=lost;
  $('award').hidden=true;
  $('camera-play').hidden=selected!=='motion';
}
function seed() { return mode==='daily' ? hash(dayKey()) : crypto.getRandomValues(new Uint32Array(1))[0]; }
function ready() {
  usedSources.clear();learning=resuming=false;
  stopCamera();music(false);held.clear();
  phase='ready';mode=prefs.mode;game=new Game({mode,seed:seed()});selected=input=prefs.input;
  resetView();
  $('overlay').hidden=true;
  status();choices();
}
function begin(source=selected) {
  unlock();resetView();resuming=false;
  ui.startCasual(mode==='practice'||match?undefined:mode,source);
  input=source;selected=source;usedSources.clear();
  game=new Game({mode,seed:seed()});status();
  if (source!=='motion') stopCamera();
  countdown();
}
/** Camera players need time to get back in place. Hands already on the controls do not. */
function countdown(step=selected==='motion'?1000:600) {
  gestures?.resetInput();held.clear();
  phase='count';countStep=step;countEnd=performance.now()+3*step;lastCount=0;
  countBadge('3');
}
function pause(auto=false) {
  if (match || !['count','playing'].includes(phase)) return;
  held.clear();swipe.cancel();music(false);phase=auto?'tracking':'paused';recoverAt=0;
  if (auto) effect('lost');
  pauseMenu(auto);
}
function resume() {
  if (phase!=='paused') return;
  unlock();
  if (selected==='motion' && !camera) startCamera({resume:true});
  else countdown();
}
function finish() {
  phase='ended';held.clear();swipe.cancel();music(false);
  if (match) {
    $('overlay').hidden=false;$('overlay').dataset.kind='count';$('menu').hidden=true;$('count').hidden=true;
    return;
  }
  const now=performance.now(), won=game.state==='won', best=bestScore(), record=game.score>best;
  if (won) award({name:'Cleared!',row:game.height*.4});
  else overAt=now;
  revealAt=now+(reduced()?450:1050);
  records=[{score:game.score,lines:game.lines,ms:Math.floor(game.elapsed),mode,input,won,day:dayKey()},...records].slice(0,240);
  write('scores',records);status();stopCamera();
  effect(won?'won':'lost');
  $('result-title').textContent=won?'Challenge cleared':'Stacked out';
  $('result-mode').textContent=formatMode();
  $('result-score').textContent=game.score.toLocaleString();
  $('result-best').textContent=record?'New best!':game.score===best?'Matched your best':(best-game.score).toLocaleString()+' from your best';
  $('result-best').toggleAttribute('data-record',record);
  $('result-note').textContent=input==='mixed'?'You used more than one kind of control, so this score stays on this device.':
    mode==='practice'?'Practice scores stay on this device.':mode==='sprint'&&!won?'Clear all 20 lines to enter the leaderboard.':'';
  $('result-detail').replaceChildren(...[['Lines',game.lines],['Level',game.level],['Time',timeLabel(game.elapsed)],
    ['Best',Math.max(best,game.score).toLocaleString()]].map(([name,value])=>{
    const row=document.createElement('div'),term=document.createElement('dt'),fact=document.createElement('dd');
    term.textContent=name;fact.textContent=String(value);row.append(term,fact);return row;
  }));
  audio.setTheme(won?'victory':'results');
  if(mode!=='practice' && (mode!=='sprint'||won)) ui.finishCasual(mode,input,game.score);
}
/** Runs once when the result ticket replaces the board. */
function reveal() {
  revealAt=0;
  resultView.reset();
  if ($('result-best').hasAttribute('data-record')) effect('record');
  $('results').focus({preventScroll:true});
  scrollTo(0,0);
}
/** Runs one rules step, then shows and sounds whatever it changed. */
function step(run) {
  const {score,level,combo,piece,last:earlier}=game;
  const event=run();
  if (!event) return event;
  const now=performance.now(), {last}=game;
  if (event==='move' && game.piece.x!==piece.x) view.moved(game.piece.x-piece.x,now);
  // A piece that never entered the board leaves no landing to show.
  if (last!==earlier) {
    const best=bestScore();
    const rows=[...game.cleared], dropped=last.cells[0][1]-piece.cells[0][1]-piece.y>1;
    view.locked(last,rows,piece,now,reduced());
    if (last.risen) effect('rise');
    if (rows.length) {
      const extra=[];
      if (game.combo>0) extra.push('Combo ×'+(game.combo+1));
      if (game.level>level) {
        extra.push('Level '+game.level);effect('level');
        if (!reduced()) $('level-card').animate([{transform:'scale(1)'},{transform:'scale(1.12) rotate(-2deg)'},{transform:'scale(1)'}],{duration:420,easing:'ease-out'});
      }
      if (!beaten && best>0 && game.score>best) {beaten=true;extra.push('New best!');}
      award({name:clearNames[rows.length],points:game.score-score,extra,row:rows[0]});
      effect('clear',rows.length,Math.max(0,combo+1));
    } else effect(dropped?'drop':'lock');
  } else if (event!=='lock') effect(event);
  status();
  if (game.state!=='playing') finish();
  return event;
}
function act(action,source='keyboard') {
  if(phase!=='playing')return {dispatched:false,accepted:false,reason:'Round is not playing'};
  if($('dialog').open)return {dispatched:false,accepted:false,reason:'Dialog is open'};
  if(match && source==='motion' && performance.now()-lastValid>900)return {dispatched:false,accepted:false,reason:'Pose observation is stale'};
  usedSources.add(source);
  input=usedSources.size>1?'mixed':source;
  const piece=game.piece.id;
  light(action);
  const event=step(()=>game.action(action,source==='motion'));
  return {dispatched:true,accepted:!!event,reason:event ||
    (['cw','ccw'].includes(action)&&piece===1?'Square piece does not rotate':
      action==='hold'?'Hold already used for this piece':'Movement blocked by board or piece')};
}
function stopCamera() {
  camera?.stop(); camera=null;
  $('video').hidden=true;$('camera-placeholder').hidden=false;
  $('camera-toggle').textContent='Enable camera';
  feedback('Camera off');
}
function startCamera({recalibrate=false,resume=false}={}) {
  unlock();
  if (!recalibrate) stopCamera();
  resuming=resume || recalibrate && inRun();
  selected='motion';if(match)preparingMatch=true;else {phase='calibrate';music(false);}held.clear();
  gestures=new Gestures({...prefs,upper: prefs.upper || mode==='chill'});
  calibrationAt=performance.now();lastValid=0; recoverAt=0;
  $('video').style.transform=prefs.mirrored?'scaleX(-1)':'none';
  $('video').hidden=false;$('camera-placeholder').hidden=true;
  $('camera-toggle').textContent='Stop camera';
  $('overlay').hidden=true;
  $('use-pose').hidden=true;
  if (recalibrate) return;
  feedback('Allow camera access');
  camera=new Camera($('video'),onPose,error=>{
    const running=resuming || inRun(), practice=learning;
    stopCamera();
    preparingMatch=false;
    if (!match) {
      if (running) {resuming=false;held.clear();music(false);phase='paused';pauseMenu();}
      else ready();
    }
    ui.error({message:error.message,retry:()=>{learning=practice;startCamera({resume:running});},back:match?backFromCamera:()=>{}});
  });
  camera.start();
}
function onPose(points=[],now,aspect) {
  points ??= [];
  const frame=measure(points,aspect);
  if (frame) lastValid=now;
  if (match && !gestures.base) {
    if(gestures.calibrate(frame)){preparingMatch=false;feedback('Motion controls ready');}
    else feedback('Show both shoulders and lower your hands.');
    report(points,frame,now);return;
  }
  if (phase==='calibrate') {
    $('use-pose').hidden=now-calibrationAt<8500 || !frame;
    feedback(!frame?'Show both shoulders and improve lighting.':gestures.upper || frame.full?'Hold still with hands lowered.':'Partial view. Upper-body gestures still work.');
    if (gestures.calibrate(frame)) {
      motionReady();
    } else if (frame) gestures.lastFrame=frame;
    report(points,frame,now);return;
  }
  const action=gestures.update(frame,now,aspect,phase==='playing'||phase==='tutorial');
  if (!frame) {
    feedback('Show both shoulders');recoverAt=0;
    report(points,frame,now);return;
  }
  if(phase==='tutorial'){
    if(action){
      const entry=root.querySelector('[data-gesture="'+action+'"]');
      if(entry)entry.dataset.detected='';
      light(action,500);
      $('tutorial-feedback').textContent=root.querySelectorAll('[data-gesture]:not([data-detected])').length?'Lower your hands, then try the next one.':'That is every move. Ready when you are.';
      effect('rotate');
    }
    report(points,frame,now,action);return;
  }
  lean();
  if (phase==='tracking') {
    if (!gestures.neutral || action) recoverAt=0;
    else {
      recoverAt ||= now;
      if(now-recoverAt>700)countdown();
    }
  }
  if (gestures.neutral) restAt=now;
  // Only speak up when a raised hand is blocking the next move.
  feedback(frame.left===null||frame.right===null?'Show both hands':now-restAt>1100?'Lower your hands':'Tracking you');
  report(points,frame,now,action,action && phase==='playing' ? act(action,'motion') : undefined);
}
/** Shows how far the player leans. The marks on the bar are where a lean becomes a move. */
function lean() {
  const amount=(gestures.lean??0)*gestures.sensitivity/.72;
  $('lean').firstElementChild.style.left=50+Math.max(-1,Math.min(1,amount))*50+'%';
  $('lean').toggleAttribute('data-on',Math.abs(amount)>.5);
}
function motionReady(){
  restAt=performance.now();
  if(resuming){resuming=false;countdown();return;}
  if(!learning){begin('motion');return;}
  phase='tutorial';feedback('Try a move');
  $('tutorial-feedback').textContent='Lower both hands between gestures.';
}
const radio=(name,value,label,checked)=>{
  const row=document.createElement('label'),field=document.createElement('input'),text=document.createElement('span');
  field.type='radio';field.name=name;field.value=value;field.checked=checked;text.textContent=label;row.append(field,text);return row;
};
if (!modes[prefs.mode]) prefs.mode='classic';
if (!inputs.some(([id])=>id===prefs.input)) prefs.input='motion';
$('inputs').append(...inputs.map(([id,label])=>radio('phystris-input',id,label,id===prefs.input)));
$('mode-list').append(...Object.entries(modes).map(([id,config])=>radio('phystris-mode',id,config.name,id===prefs.mode)));
/** Reflects the chosen mode and input on the start screen. */
function choices() {
  const best=currentRecords(prefs.input).length ? bestScore(prefs.input) : 0;
  $('mode-detail').textContent=modes[prefs.mode].detail;
  $('mode-best').textContent=best?'Best '+best.toLocaleString():'';
  $('tutorial').hidden=prefs.input!=='motion';
}
$('intro').addEventListener('change',event=>{
  const {name,value}=event.target;
  if (name==='phystris-input') selected=input=prefs.input=value;
  else if (name==='phystris-mode') mode=prefs.mode=value;
  else return;
  write('settings',prefs);choices();
});
function start() {
  learning=false;mode=prefs.mode;
  if(prefs.input==='motion')startCamera();
  else begin(prefs.input);
}
$('start').onclick=start;
$('tutorial').onclick=()=>{
  learning=true;mode=prefs.mode;
  for(const entry of root.querySelectorAll('[data-gesture]')){
    delete entry.dataset.detected;
  }
  startCamera();
};
$('start-round').onclick=()=>{learning=false;begin('motion');};
$('replay').onclick=start;
$('modes').onclick=ready;
function backFromCamera(){
  if(resuming){resuming=false;stopCamera();phase='paused';pauseMenu();return;}
  if(!match){ready();return;}
  preparingMatch=false;selected='keyboard';stopCamera();
}
$('back').onclick=backFromCamera;
$('exit').onclick=ready;
$('leave').onclick=()=>$('room-leave').click();
$('use-pose').onclick=()=>{if(gestures?.lastFrame){gestures.base=gestures.lastFrame;motionReady();}};
$('recalibrate').onclick=()=>startCamera({recalibrate:true});
$('diagnostics').hidden=!advanced;
$('developer').hidden=!advanced;
$('gesture-diagnostics').onclick=()=>dialog('gesture-report');
$('play').onclick=resume;
$('camera-play').onclick=()=>{
  if (!['tracking','paused'].includes(phase)) return;
  stopCamera();
  // The run continues with other controls, so its score is no longer a camera score.
  usedSources.add('motion');input='mixed';
  selected=matchMedia('(pointer: coarse)').matches?'touch':'keyboard';
  countdown();
};
let previewVisible=true;
$('preview').onclick=()=>{
  previewVisible=!previewVisible;
  $('pip-view').hidden=!previewVisible;
  $('preview').textContent=previewVisible?'Hide video':'Show video';
  $('preview').setAttribute('aria-pressed',String(previewVisible));
};
$('camera-toggle').onclick=()=>camera?backFromCamera():startCamera();
$('pause').addEventListener('click',()=>pause());
$('restart').addEventListener('click',()=>{
  if (selected==='motion' && !(camera&&gestures.base)) startCamera();
  else begin(selected);
});
// A clicked icon keeps focus, and Space would then press it again instead of dropping the piece.
root.querySelector('.pt-tools').addEventListener('click',event=>{if(event.detail)event.target.closest('button')?.blur();});

function press(id,action,source) {
  if (phase==='playing' && held.press(id,action,source,performance.now())) return act(action,source);
}
addEventListener('keydown',event=>{
  if ($('dialog').open || document.querySelector('dialog[open]')) return;
  const {target,code}=event;
  if (code==='Enter' && !event.repeat && !target.closest?.('button,a,summary,[type=text],textarea')) {
    if (phase==='ready' && !match) {event.preventDefault();start();}
    else if (phase==='ended' && !match && !revealAt) {event.preventDefault();start();}
    else if (phase==='paused') {event.preventDefault();resume();}
    return;
  }
  if (['INPUT','SELECT','TEXTAREA'].includes(target.tagName)) return;
  if (code==='Escape' || code==='KeyP') {
    if (!event.repeat) phase==='paused'?resume():pause();
    return;
  }
  const action=keys[code];
  if (!action || event.metaKey || event.ctrlKey || event.altKey || code==='Space' && target.tagName==='BUTTON') return;
  if (phase==='playing' || phase==='count' || revealAt) event.preventDefault();
  if (phase==='playing' && !event.repeat) press(code,action,'keyboard');
},options);
addEventListener('keyup',event=>held.release(event.code),options);
addEventListener('blur',()=>{held.clear(); if(phase==='playing')pause();},options);
root.addEventListener('pointerdown',event=>{
  const button=event.target.closest('[data-action]');
  if (!button) return;
  event.preventDefault();button.setPointerCapture(event.pointerId);
  press(event.pointerId,button.dataset.action,'touch');
},options);
for (const type of ['pointerup','pointercancel','lostpointercapture']) root.addEventListener(type,event=>held.release(event.pointerId),options);
root.addEventListener('click',event=>{
  const button=event.target.closest('[data-action]');
  if (button && event.detail===0) act(button.dataset.action,'touch');
},options);
// Gestures on the board and the hold panel belong to touch play, so a stray tap cannot disqualify another input.
const touchPlay=()=>phase==='playing' && selected==='touch';
$('hold-card').addEventListener('pointerdown',()=>{if(touchPlay())act('hold','touch');});
$('board').addEventListener('pointerdown',event=>{
  if (!touchPlay()) return;
  event.preventDefault();$('board').setPointerCapture(event.pointerId);
  swipe.start(event.clientX,event.clientY,$('board').clientWidth/game.width,performance.now());
});
$('board').addEventListener('pointermove',event=>{
  for (const action of swipe.move(event.clientX,event.clientY)) act(action,'touch');
});
$('board').addEventListener('pointerup',event=>{
  const action=swipe.end(event.clientY,performance.now());
  if (action) act(action,'touch');
});
$('board').addEventListener('pointercancel',()=>swipe.cancel());
$('close').addEventListener('click',()=>$('dialog').close());
root.querySelectorAll('[data-dialog]').forEach(button=>button.addEventListener('click',()=>dialog(button.dataset.dialog)));

function dialog(kind) {
  if(kind!=='gesture-report')pause();
  const target=$('dialog-content');
  $('dialog-title').textContent={scores:'Your records',settings:'Options','gesture-report':'Gesture diagnostics'}[kind];
  target.replaceChildren();
  if(kind==='gesture-report'){
    const content=document.createElement('textarea');
    content.className='gesture-report';content.setAttribute('aria-label','Local gesture report');content.readOnly=true;
    const refresh=document.createElement('button');refresh.textContent='Refresh report';
    refresh.onclick=()=>{content.value=JSON.stringify({rules:gestureRules,sensitivity:prefs.sensitivity,
      mirrored:prefs.mirrored,observations:reports},null,2);};
    const copy=document.createElement('button');copy.textContent='Copy report';
    copy.onclick=async()=>{
      refresh.onclick();
      try{await navigator.clipboard.writeText(content.value);copy.textContent='Copied';}
      catch{content.select();copy.textContent='Use your browser’s copy command';}
    };
    refresh.onclick();target.append(content,copy,refresh);
  }
  if(kind==='scores'){
    const chooser=document.createElement('select');
    chooser.setAttribute('aria-label','Score mode');
    for(const [id,config] of Object.entries(modes)) chooser.add(new Option(config.name,id));
    chooser.value=mode;
    const filter=document.createElement('select');
    filter.setAttribute('aria-label','Score input');
    for(const [name,id] of [['Keyboard','keyboard'],['Touch','touch'],['Camera','motion'],['Mixed','mixed']])filter.add(new Option(name,id));
    filter.value=input==='mixed'?prefs.input:input;
    const list=document.createElement('ol');list.className='log';
    function update(){
      list.replaceChildren();
      const ranking=records.filter(r=>r.mode===chooser.value && r.input===filter.value && (r.mode!=='daily'||r.day===dayKey()) && (r.mode!=='sprint'||r.won));
      ranking.sort((a,b)=>chooser.value==='sprint'?a.ms-b.ms:b.score-a.score);
      if(!ranking.length){const item=document.createElement('li');item.textContent='No finished runs yet.';item.style.listStyle='none';list.append(item);}
      for(const r of ranking.slice(0,10)){
        const item=document.createElement('li');
        item.textContent=r.score.toLocaleString()+' points · '+r.lines+' lines · '+timeLabel(r.ms);list.append(item);
      }
    }
    chooser.onchange=filter.onchange=update;update();target.append(chooser,filter,list);
    const achievements=document.createElement('p');
    const badges=[
      [records.some(r=>r.lines>0),'First line clear'],
      [records.some(r=>r.mode==='sprint' && r.won),'Sprint finisher'],
      [records.some(r=>r.mode==='daily' && r.score>=100),'Daily century']
    ].filter(([earned])=>earned).map(([,name])=>name);
    achievements.textContent=badges.length?'Achievements · '+badges.join(' · '):'Clear a line to earn your first achievement.';
    target.append(achievements);
    if (matches.length) {
      const totals=document.createElement('p');
      totals.textContent=['Victory','Defeat','Draw'].map(outcome=>
        outcome+' '+matches.filter(r=>r.outcome===outcome).length).join(' · ');
      const history=document.createElement('ol');
      for (const result of matches.slice(0,10)) {
        const item=document.createElement('li');
        item.textContent=result.outcome+' · '+result.score+'–'+result.opponent;
        history.append(item);
      }
      target.append(totals,history);
    }
  }
  if(kind==='settings'){
    const audioLink=document.createElement('a');
    audioLink.href='#settings';audioLink.textContent='Sound and music settings';
    for(const [key,label,range] of [
      ['sensitivity','Camera sensitivity',[.65,1.6,.05]],['repeat','Time between moves while leaning',[65,260,5]],
      ['upper','Upper body only. Turn off to drop with a jump and speed up with a squat.'],['mirrored','Mirror camera'],['reduced','Reduce motion']
    ]){
      const row=document.createElement('label'), field=document.createElement('input');
      row.className='pref';row.append(label,field);target.append(row);
      field.type=range?'range':'checkbox';
      if(range){[field.min,field.max,field.step]=range;field.value=prefs[key];}
      else field.checked=prefs[key];
      field.oninput=()=>{
        prefs[key]=range?Number(field.value):field.checked;write('settings',prefs);
        if(gestures && ['mirrored','upper','sensitivity','repeat'].includes(key)) gestures[key]=key==='upper'?prefs.upper||mode==='chill':prefs[key];
        $('video').style.transform=prefs.mirrored?'scaleX(-1)':'none';
      };
    }
    if(camera && cameraAdvanced()){const button=document.createElement('button');button.className='secondary';button.textContent='Recalibrate camera';button.onclick=()=>{$('dialog').close();startCamera({recalibrate:true});};target.append(button);}
    target.append(audioLink);
  }
  $('dialog').showModal();
}
const resize=new ResizeObserver(()=>{dirty=true;panelKey='';});
resize.observe($('board'));resize.observe($('hold'));
function background(){
  if (!document.hidden) return;
  if(['calibrate','tutorial'].includes(phase)||preparingMatch){backFromCamera();return;}
  held.clear();pause();
  if (phase==='tracking') {phase='paused';pauseMenu();}
  // Resuming a camera run starts the camera again, so the run keeps its camera score.
  stopCamera();
  if (match && selected==='motion') {selected='keyboard';input='mixed';}
}
document.addEventListener('visibilitychange',background,options);
addEventListener('pagehide',()=>{pause();if(phase==='tracking'){phase='paused';pauseMenu();}stopCamera();close();},options);
let layoutKey='';
function syncLayout() {
  const setup=phase==='calibrate'||phase==='tutorial'||preparingMatch;
  const over=phase==='ended'&&!match&&!!revealAt;
  const active=inRun() || over || !!match && (phase==='ended'||!!match.start);
  const key=[phase,setup,active,over,!!match,!!camera,previewVisible,input,selected,setup?cameraMessage+(performance.now()-lastValid<900):''].join('|');
  if(key===layoutKey)return;
  layoutKey=key;
  ui.playing(active&&!match?.done);
  root.dataset.input=input;root.dataset.controls=selected;root.dataset.phase=phase;
  document.documentElement.classList.toggle('phystris-live',active&&!match);
  if(!setup)ui.setup(undefined);
  root.toggleAttribute('data-solo-active',active&&!match);
  root.toggleAttribute('data-match-active',!!match&&!match.done&&active&&phase!=='ended');
  $('intro').hidden=phase!=='ready'||!!match;
  $('setup').hidden=!setup;
  $('tutorial-panel').hidden=phase!=='tutorial';
  $('start-round').hidden=phase!=='tutorial';
  if(phase==='tutorial')$('use-pose').hidden=true;
  $('station').hidden=!active;
  $('versus').hidden=!match||!active;
  $('results').hidden=phase!=='ended'||!!match||over;
  if(setup) {
    $('camera-detail').textContent=cameraMessage;
    const waiting=cameraMessage==='Allow camera access';
    ui.setup({loaded:!waiting,waiting,tracking:!!lastValid&&performance.now()-lastValid<900,ready:phase==='tutorial',cue:cameraMessage});
  }
  const target=setup ? $('camera-origin') : $('pip-view');
  if ((setup || active) && target!==$('camera').parentNode) {
    if (typeof target.moveBefore==='function') target.moveBefore($('camera'),null);
    else {
      target.append($('camera'));
      if($('video').srcObject) void $('video').play().catch(()=>{});
    }
  }
  $('pip').hidden=!active || !camera;
  dirty=true;panelKey='';
}
const view=renderer($('board')), resultView=renderer($('result-board'));
function frame(now) {
  const delta=Math.min(100,now-clock);clock=now;
  for (const [action,end] of lit) if (now>end) {
    lit.delete(action);
    for (const el of root.querySelectorAll('[data-control="'+action+'"]')) delete el.dataset.on;
  }
  if(camera && selected==='motion' && ['playing','count'].includes(phase) && now-lastValid>900) pause(true);
  if(phase==='count'){
    const left=Math.max(0,Math.ceil((countEnd-now)/countStep));
    if(left!==lastCount){lastCount=left;if(left){effect('count');$('count').textContent=String(left);}}
    if(!left){
      phase='playing';restAt=now;$('overlay').hidden=true;
      if(root.contains(document.activeElement)) document.activeElement.blur();
      debt=0;music(true);effect('start');
    }
  } else if(phase==='playing'){
    for(const [action,source] of held.due(now)) if(phase==='playing') act(action,source);
    debt+=delta;
    while(debt>=1000/60 && phase==='playing'){
      debt-=1000/60;step(()=>game.tick(1000/60));
    }
    const label=timeLabel(game.elapsed);
    if ($('time').textContent!==label) $('time').textContent=label;
    dirty=true;
  }
  if (revealAt && now>=revealAt) {reveal();dirty=true;}
  syncLayout();
  if(dirty || overAt || view.busy(now)) {
    const over=overAt ? Math.min(1,(now-overAt)/650) : 0;
    if (phase==='ended' && !match && !revealAt) {resultView.draw(game,now,{reduced:true});overAt=0;}
    else if (!$('station').hidden) {view.draw(game,now,{reduced:reduced(),over});previews();}
    dirty=false;
  }
  animation=requestAnimationFrame(frame);
}
ready();animation=requestAnimationFrame(frame);
if (import.meta.env.VITE_PRIVATE_DUEL_VALIDATION === 'true') {
  import('./match.mjs').then(({privateMatch})=>{
    if (binding.signal.aborted) return;
    stopMatch=privateMatch(root,options,syncMatch,()=>{
      if (matchRound!==match?.round || !['playing','ended'].includes(phase)) return null;
      const board=game.board.map(row=>row.slice());
      if (game.state==='playing') for (const [x,y] of game.piece.cells) {
        const row=board[game.piece.y+y];
        if (row) row[game.piece.x+x]=game.piece.id+1;
      }
      return {board:board.flat().join(''),score:game.score,lines:game.lines,lost:game.state==='lost'};
    });
  });
}

return ()=>{
  binding.abort();unsubscribe();awardMotion?.cancel();
  document.documentElement.classList.remove('phystris-live');
  stopMatch?.();
  resize.disconnect();
  cancelAnimationFrame(animation);
  held.clear();
  stopCamera();
  close();
};
}
