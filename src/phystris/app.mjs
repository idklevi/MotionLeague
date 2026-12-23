import {Game, dayKey, hash, modes} from './engine.mjs';
import {renderer,preview} from './render.mjs';
import {Gestures,gestureRules,measure} from './gestures.mjs';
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
const cues={move:[220],rotate:[400],hold:[330,450],lock:[110],clear:[392,523,659]};
const effect=event=>{
  if(cues[event]) cues[event].forEach((note,index)=>audio.play(note,index*.072));
  else audio.feedback(({count:'countdown',won:'finish',lost:'finish'})[event]??event);
};
const music=playing=>audio.setTheme(playing?'arcade':undefined);
const close=()=>audio.close();
const soundButtons=root.querySelectorAll('[data-sound]');
function renderSound() {
  const {enabled,muted}=getAudioPreferences();
  const on=enabled&&!muted;
  for(const button of soundButtons) {
    button.textContent='Sound '+(on?'on':'off');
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
let animation=0, gestureShownUntil=0, stopMatch;
let match, matchRound, attackRows=0, preparingMatch=false;
function syncMatch(next, deadline) {
  const previous=match;
  match=next;
  $('opponent-score').textContent=String(next?.otherScore??0);
  $('camera-toggle').hidden=!next || !!next.start && !next.done;
  for (const name of ['pause','restart']) $(name).disabled=Boolean(next);
  root.querySelectorAll('[data-dialog="modes"],[data-dialog="settings"]').forEach(el=>el.disabled=Boolean(next));
  if (!next) {
    if (previous) { matchRound=undefined;preparingMatch=false;ready(); }
    return;
  }
  if (!next.start && (!previous || previous.round!==next.round)) {
    audio.setTheme('lobby');
    mode='classic';
    phase='room';held.clear();music(false);
    overlay('Private match','Both players must be ready. Use the room controls to start.','','');
    return;
  }
  if (next.done) {
    if (!previous?.done) {
      preparingMatch=false;phase='room';held.clear();music(false);stopCamera();
      overlay(next.cancelled?'Match cancelled':next.outcome,next.myScore+'–'+next.otherScore,'','');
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
      phase='room';overlay('Match already started','Leave and join a new round to play.','','');return;
    }
    matchRound=next.round;preparingMatch=false;ui.clear();
    attackRows=0;
    game=new Game({seed:next.seed});status();dirty=true;
    countdown();countEnd=deadline;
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
const gestureNames={left:'Left detected',right:'Right detected',cw:'Rotate right',ccw:'Rotate left',down:'Soft drop',drop:'Hard drop',hold:'Hold'};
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
function gestureCue(label,detected=false){
  const field=$('gesture');
  if(field.textContent!==label)field.textContent=label;
  field.toggleAttribute('data-detected',detected);
}
const view=renderer($('board'));
const prefs={...defaults,...read('settings',{})};
let records=read('scores',[]);
let matches=read('matches',[]);
let mode='classic', game, phase='ready', input='keyboard', selected='keyboard';
let camera, gestures, calibrationAt, lastValid, recoverAt, flashAt=-Infinity, cameraMessage='';
let usedSources=new Set(), countEnd=0, lastCount=0, clock=performance.now(), debt=0, dirty=true;
const held=new Map();
const repeatable=new Set(['left','right','down']);
const keys={ArrowLeft:'left',ArrowRight:'right',ArrowDown:'down',ArrowUp:'cw',KeyX:'cw',KeyZ:'ccw',Space:'drop',KeyC:'hold'};
const reduced=()=>prefs.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches;
const timeLabel=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(x=>String(x).padStart(2,'0')).join(':');
const feedback=message=>{ if (cameraMessage!==message) { cameraMessage=message;$('tracking').textContent=message; } };
const currentRecords=()=>records.filter(r=>r.mode===mode && r.input===input && (mode!=='daily' || r.day===dayKey()));
const formatMode=()=>modes[mode].name;

function status() {
  $('score').textContent=String(game.score);ui.score(game.score);
  $('best').textContent=Math.max(0,...currentRecords().map(r=>r.score));
  $('level').textContent=String(game.level).padStart(2,'0');
  $('lines').textContent=String(game.lines).padStart(2,'0');
  $('time').textContent=timeLabel(game.elapsed);
  $('combo').textContent=game.combo>0 ? 'Combo ×'+(game.combo+1) : '';
  preview($('hold'),game.held);
  root.querySelectorAll('.previews canvas').forEach((canvas,i)=>preview(canvas,game.queue[i]));
}
function overlay(title,info,button,alternate='') {
  $('overlay').hidden=false;
  $('overlay-title').classList.remove('countdown');
  $('overlay-label').textContent=formatMode();
  $('overlay-title').textContent=title;
  $('overlay-info').textContent=info;
  $('play').hidden=!button;
  $('play').textContent=button;
  $('camera-play').hidden=!alternate;
  $('camera-play').textContent=alternate;
}
function seed() { return mode==='daily' ? hash(dayKey()) : crypto.getRandomValues(new Uint32Array(1))[0]; }
function ready() {
  usedSources.clear();learning=false;gestureShownUntil=0;
  stopCamera();music(false);held.clear();
  phase='ready';game=new Game({mode,seed:seed()});input=selected='keyboard';
  ui.clear();
  $('overlay').hidden=true;
  flashAt=-Infinity;status();dirty=true;
}
function begin(source=selected) {
  unlock();ui.clear();
  ui.startCasual(mode==='practice'||match?undefined:mode,source);
  input=source;selected=source;usedSources.clear();
  game=new Game({mode,seed:seed()});status();flashAt=-Infinity;dirty=true;
  if (source!=='motion') stopCamera();
  countdown();
}
function countdown() {
  gestures?.resetInput();gestureShownUntil=0;
  phase='count';countEnd=performance.now()+3000;lastCount=0;
  overlay('Get ready','','');$('overlay-title').classList.add('countdown');
}
function pause(auto=false) {
  if (match || !['count','playing'].includes(phase)) return;
  held.clear();music(false);phase=auto?'tracking':'paused';recoverAt=0;
  overlay(auto?'Tracking paused':'Paused',auto?'Return to your neutral pose to resume.':'Take your time.','',auto?'Play without camera':'');
  if (!auto) { $('play').hidden=false;$('play').textContent='Resume'; }
}
function finish() {
  phase='ended';held.clear();music(false);
  if (match) {
    overlay('Waiting for results','Sending your final board.','','');
    return;
  }
  const won=game.state==='won';
  const record=game.score>Math.max(0,...currentRecords().map(result=>result.score));
  records=[{score:game.score,lines:game.lines,ms:Math.floor(game.elapsed),mode,input,won,day:dayKey()},...records].slice(0,240);
  write('scores',records);status();stopCamera();
  effect(won?'won':'lost');
  $('result-title').textContent=won?'Challenge cleared':'Run complete';
  $('result-score').textContent=game.score.toLocaleString();
  $('result-detail').replaceChildren(...[['Mode',formatMode()],['Lines',game.lines],['Time',timeLabel(game.elapsed)],
    ['Best',Math.max(0,...currentRecords().map(result=>result.score)).toLocaleString()]].map(([name,value])=>{
    const row=document.createElement('div'),term=document.createElement('dt'),fact=document.createElement('dd');
    term.textContent=name;fact.textContent=String(value);row.append(term,fact);return row;
  }));
  audio.setTheme(won?'victory':'results');
  if(mode!=='practice' && (mode!=='sprint'||won)) ui.finishCasual(mode,input,game.score);
  if(record){ui.record();effect('record');}

}
function changed(event,now) {
  if (!event) return;
  if (event==='clear') flashAt=now;
  effect(event);
  dirty=true;status();
  if (game.state!=='playing') finish();
}
function act(action,source='keyboard') {
  if(phase!=='playing')return {dispatched:false,accepted:false,reason:'Round is not playing'};
  if($('dialog').open)return {dispatched:false,accepted:false,reason:'Dialog is open'};
  if(match && source==='motion' && performance.now()-lastValid>900)return {dispatched:false,accepted:false,reason:'Pose observation is stale'};
  usedSources.add(source);
  input=usedSources.size>1?'mixed':source;
  const previous=game.score;
  const piece=game.piece.id;
  const event=game.action(action,source==='motion');
  if(game.score>previous)ui.points(game.score-previous);
  changed(event,performance.now());
  return {dispatched:true,accepted:!!event,reason:event ||
    (['cw','ccw'].includes(action)&&piece===1?'Square piece does not rotate':
      action==='hold'?'Hold already used for this piece':'Movement blocked by board or piece')};
}
function stopCamera() {
  camera?.stop(); camera=null;
  $('video').hidden=true;$('camera-placeholder').hidden=false;
  $('camera-toggle').textContent='Enable camera';
  gestureCue('');$('gesture-hint').hidden=true;
  feedback('Camera off');
}
function startCamera(recalibrate=false) {
  unlock();
  if (!recalibrate) stopCamera();
  selected='motion';if(match)preparingMatch=true;else {phase='calibrate';music(false);}held.clear();
  gestures=new Gestures({...prefs,upper: prefs.upper || mode==='chill'});
  calibrationAt=performance.now();lastValid=0; recoverAt=0;
  $('video').style.transform=prefs.mirrored?'scaleX(-1)':'none';
  $('video').hidden=false;$('camera-placeholder').hidden=true;
  $('camera-toggle').textContent='Stop camera';
  if(!match) overlay('Find your neutral pose','Face the camera, keep your shoulders visible and rest your hands.','Play without camera','');
  feedback('Allow camera access');$('use-pose').hidden=true;previewVisible=true;
  if (recalibrate) return;
  camera=new Camera($('video'),onPose,error=>{
    stopCamera();
    feedback(/denied|notallowed|permission/i.test(error.message)?'Camera permission denied.':error.message);
    preparingMatch=false;
    if(!match)phase='error';
    ui.error({message:error.message,retry:()=>startCamera(),back:backFromCamera});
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
    feedback('Looking for your pose…');gestureCue('Show both shoulders');recoverAt=0;
    report(points,frame,now);return;
  }
  if(phase==='tutorial'){
    if(action){
      const entry=root.querySelector('[data-gesture="'+action+'"]');
      if(entry){entry.textContent='Detected';entry.dataset.detected='';}
      $('tutorial-feedback').textContent=gestureNames[action]+' · Lower both hands to reset';
      effect('rotate');
    }else if(!gestures.neutral)$('tutorial-feedback').textContent='Return to neutral';
    report(points,frame,now,action);return;
  }
  feedback('Tracking · '+(frame.full && !gestures.upper?'Full body':'Upper body'));
  if (phase==='tracking') {
    if (!gestures.neutral || action) recoverAt=0;
    else {
      recoverAt ||= now;
      if(now-recoverAt>700)countdown();
    }
  }
  if (action && phase==='playing') {
    const result=act(action,'motion');
    if(phase==='playing'){
      gestureCue(result.accepted?gestureNames[action]:gestureNames[action]+' · '+result.reason,result.accepted);
      gestureShownUntil=now+750;
    }
    report(points,frame,now,action,result);
  }else{
    if(phase==='playing'&&!gestureShownUntil)gestureCue(!gestures.neutral?'Return to neutral':
      frame.left===null||frame.right===null?'Show both wrists for hand controls':'Ready for a gesture');
    report(points,frame,now);
  }
}
function motionReady(){
  if(!learning){feedback('Tracking ready');begin('motion');return;}
  phase='tutorial';feedback('Try a move');
  $('tutorial-feedback').textContent='Lower both hands between gestures.';
}
for(const [id,config] of Object.entries(modes)) $('mode').add(new Option(config.name,id));
function modeDetail(){ $('mode-detail').textContent=modes[$('mode').value].detail; }
$('mode').onchange=modeDetail;modeDetail();
$('input').value='motion';
function start() {
  learning=false;mode=$('mode').value;
  const source=$('input').value;
  if(source==='motion')startCamera();
  else begin(source);
}
$('start').onclick=start;
$('tutorial').onclick=()=>{
  learning=true;mode=$('mode').value;
  for(const entry of root.querySelectorAll('[data-gesture]')){
    entry.textContent='Try it';delete entry.dataset.detected;
  }
  startCamera();
};
$('start-round').onclick=()=>{learning=false;$('input').value='motion';begin('motion');};
$('replay').onclick=start;
$('modes').onclick=ready;
function backFromCamera(){
  if(!match){ready();return;}
  preparingMatch=false;selected='keyboard';stopCamera();
}
$('back').onclick=backFromCamera;
$('exit').onclick=()=>{if(match)$('room-leave').click();else ready();};
$('use-pose').onclick=()=>{if(gestures?.lastFrame){gestures.base=gestures.lastFrame;motionReady();}};
$('recalibrate').onclick=()=>startCamera(true);
$('diagnostics').hidden=!advanced;
$('developer').hidden=!advanced;
$('gesture-diagnostics').onclick=()=>dialog('gesture-report');
$('play').onclick=()=>{if(phase==='paused')countdown();};
$('camera-play').onclick=()=>{
  if(phase==='tracking'){stopCamera();input='mixed';selected='keyboard';countdown();}
};
let previewVisible=true;
$('preview').onclick=()=>{
  previewVisible=!previewVisible;
  $('pip').hidden=!previewVisible;
  $('preview').textContent=previewVisible?'Hide preview':'Show preview';
};
$('camera-toggle').onclick=()=>camera?backFromCamera():startCamera();
$('pause').addEventListener('click',()=>phase==='paused'?countdown():pause());
$('restart').addEventListener('click',()=>selected==='motion'&&camera&&gestures.base?begin('motion'):begin(selected==='touch'?'touch':'keyboard'));

function press(id,action,source) {
  if (held.has(id) || phase!=='playing') return;
  act(action,source);
  if (repeatable.has(action)) held.set(id,{action,source,at:performance.now()+245});
}
addEventListener('keydown',event=>{
  if ($('dialog').open || ['INPUT','SELECT','TEXTAREA'].includes(event.target.tagName)) return;
  if (event.code==='Escape' || event.code==='KeyP') {
    if (!event.repeat) phase==='paused'?countdown():pause();
    return;
  }
  const action=keys[event.code];
  if (!action || event.code==='Space' && event.target.tagName==='BUTTON') return;
  if (phase==='playing') {
    event.preventDefault();
    if (!event.repeat) press(event.code,action,'keyboard');
  }
},options);
addEventListener('keyup',event=>held.delete(event.code),options);
addEventListener('blur',()=>{held.clear(); if(phase==='playing')pause();},options);
root.querySelectorAll('[data-action]').forEach(button=>{
  button.addEventListener('pointerdown',event=>{
    event.preventDefault();button.setPointerCapture(event.pointerId);
    press(event.pointerId,button.dataset.action,'touch');
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(type=>button.addEventListener(type,event=>held.delete(event.pointerId)));
  button.addEventListener('click',event=>{if(event.detail===0)act(button.dataset.action,'touch');});
});
$('close').addEventListener('click',()=>$('dialog').close());
root.querySelectorAll('[data-dialog]').forEach(button=>button.addEventListener('click',()=>dialog(button.dataset.dialog)));

const panels={
  help:['How to play','<p>Fill complete rows to clear them. The outline shows where your piece will land. Hold stores one piece until the next piece locks.</p><p><strong>Keyboard</strong> — arrows to move and soft drop, ↑ or X to rotate clockwise, Z to rotate back, Space to drop, C to hold and P to pause.</p><p><strong>Camera</strong> — lean to move, raise either hand to rotate, raise both hands to drop, cross your wrists to hold and extend both arms sideways to soft drop. Turn off Upper body only to also use a squat or small jump when your legs are visible.</p><p>Use the on-screen controls to play by touch. Practice mode has no automatic gravity.</p>'],
  privacy:['Privacy','<p>The camera is optional. Pose estimation runs in your browser. PhysTris does not request a microphone, record or upload video. Solo scores and settings stay on this device.</p>'],
  credits:['Credits','<p>An independently implemented motion arcade game inspired by the PhysTris project concept. Game visuals, effects and music were created for this build.</p><p>Pose estimation uses Google MediaPipe Tasks Vision. Typefaces include Barlow Condensed, DM Sans and Space Mono.</p>']
};
function dialog(kind) {
  if(kind!=='gesture-report')pause();
  const target=$('dialog-content');
  $('dialog-title').textContent=panels[kind]?.[0] ?? {modes:'Game modes',scores:'Local scores',settings:'Settings','gesture-report':'Gesture diagnostics'}[kind];
  target.replaceChildren();
  if(panels[kind]) target.innerHTML=panels[kind][1];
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
    for(const [name,id] of [['Keyboard','keyboard'],['Touch','touch'],['Motion','motion'],['Mixed','mixed']])filter.add(new Option(name,id));
    filter.value=input;
    const list=document.createElement('ol');list.className='log';
    function update(){
      list.replaceChildren();
      const ranking=records.filter(r=>r.mode===chooser.value && r.input===filter.value && (r.mode!=='daily'||r.day===dayKey()) && (r.mode!=='sprint'||r.won));
      ranking.sort((a,b)=>chooser.value==='sprint'?a.ms-b.ms:b.score-a.score);
      if(!ranking.length){const item=document.createElement('li');item.textContent='No finished runs for this selection.';list.append(item);}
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
    audioLink.href='#settings';audioLink.textContent='MotionLeague audio settings';target.append(audioLink);
    for(const [key,label,range] of [
      ['sensitivity','Motion sensitivity',[.65,1.6,.05]],['repeat','Movement repeat (milliseconds)',[65,260,5]],

      ['upper','Upper body only'],['mirrored','Mirror camera'],['reduced','Reduce motion']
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
    if(camera && cameraAdvanced()){const button=document.createElement('button');button.className='secondary';button.textContent='Recalibrate camera';button.onclick=()=>{$('dialog').close();startCamera(true);};target.append(button);}
  }
  $('dialog').showModal();
}
const resize=new ResizeObserver(()=>{dirty=true;});
resize.observe($('board'));
function background(){
  if (!document.hidden) return;
  if(['calibrate','tutorial'].includes(phase)||preparingMatch){backFromCamera();return;}
  held.clear();pause();stopCamera();
  if(selected==='motion'){
    selected='keyboard'; input='mixed';
    if(phase==='tracking') phase='paused';
  }
}
document.addEventListener('visibilitychange',background,options);
addEventListener('pagehide',()=>{pause();stopCamera();close();},options);
let layoutKey='';
function syncLayout() {
  const setup=phase==='calibrate'||phase==='tutorial'||preparingMatch;
  const active=['count','playing','tracking','paused'].includes(phase) || !!match && (phase==='ended'||!!match.start);
  const key=[phase,setup,active,!!match,!!camera,previewVisible,input,setup?cameraMessage+(performance.now()-lastValid<900):''].join('|');
  if(key===layoutKey)return;
  layoutKey=key;
  ui.playing(active&&!match?.done);
  root.dataset.input=input;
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
  $('points-label').textContent=match?'DETECTED POINTS':'POINTS';
  $('results').hidden=phase!=='ended'||!!match;
  if(setup) {
    $('camera-detail').textContent=cameraMessage;
    const waiting=cameraMessage==='Allow camera access';
    ui.setup({loaded:!waiting,waiting,tracking:!!lastValid&&performance.now()-lastValid<900,ready:phase==='tutorial',cue:cameraMessage});
  }
  const target=setup ? $('camera-origin') : $('pip');
  if ((setup || active) && target!==$('camera').parentNode) {
    if (typeof target.moveBefore==='function') target.moveBefore($('camera'),null);
    else {
      target.append($('camera'));
      if($('video').srcObject) void $('video').play().catch(()=>{});
    }
  }
  $('pip').hidden=!active || !camera || !previewVisible;
  $('preview').hidden=!camera;
}
function frame(now) {
  const delta=Math.min(100,now-clock);clock=now;
  if(gestureShownUntil && now>gestureShownUntil){gestureShownUntil=0;gestureCue(gestures?.neutral?'Ready for a gesture':'Return to neutral');}
  if(camera && selected==='motion' && ['playing','count'].includes(phase) && now-lastValid>900) pause(true);
  if(phase==='count'){
    const left=Math.max(0,Math.ceil((countEnd-now)/1000));
    if(left!==lastCount){lastCount=left;if(left)effect('count');}
    if(left){$('overlay-title').textContent=String(left);}
    else{phase='playing';gestureCue(selected==='motion'?'Ready for a gesture':'Arrows to move · Space to drop');
      $('gesture-hint').hidden=selected!=='motion';$('gesture-hint').textContent='Lean left or right to move · Left hand rotates left · Right hand rotates right · Both hands drop';$('overlay').hidden=true;if(root.contains(document.activeElement)) document.activeElement.blur();debt=0;music(true);effect('start');}
  } else if(phase==='playing'){
    for(const command of held.values()){
      const other=[...held.values()].some(h=>h.action===(command.action==='left'?'right':'left'));
      if(now>=command.at && (command.action==='down'||!other)){act(command.action,command.source);command.at=now+prefs.repeat;}
    }
    debt+=delta;
    while(debt>=1000/60 && phase==='playing'){
      debt-=1000/60;const previous=game.score;const event=game.tick(1000/60);
      if(game.score>previous)ui.points(game.score-previous);changed(event,now);
    }
    $('time').textContent=timeLabel(game.elapsed);
    dirty=true;
  }
  const flash=reduced()?0:Math.max(0,1-(now-flashAt)/260)*.55;
  if(dirty || flash) { view.draw(game,flash);dirty=false; }
  syncLayout();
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
  binding.abort();unsubscribe();
  stopMatch?.();
  resize.disconnect();
  cancelAnimationFrame(animation);
  held.clear();
  stopCamera();
  close();
};
}
