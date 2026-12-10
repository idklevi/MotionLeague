import {getAudioPreferences,subscribeAudioPreferences} from '../audio-preferences';

export function audioSession() {
let context, loop, step = 0, musicOn=false;
const active=new Set();
const pattern = [130.81,0,196,0,155.56,0,174.61,196,130.81,0,233.08,0,196,174.61,155.56,0];
function unlock() {
  const prefs=getAudioPreferences();
  if (!prefs.enabled || prefs.muted) return;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    context ??= new Audio();
    context.resume().catch(()=>{});
  } catch { /* Audio is optional. */ }
}
function tone(f,volume,length,delay=0,type='triangle') {
  const prefs=getAudioPreferences();
  if (!prefs.enabled || prefs.muted || document.hidden || !f || !context || context.state!=='running' || !volume || active.size>=12) return;
  const now=context.currentTime+delay, oscillator=context.createOscillator(), gain=context.createGain();
  oscillator.type=type;oscillator.frequency.value=f;
  gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),now+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,now+length);
  active.add(oscillator);
  oscillator.onended=()=>{active.delete(oscillator);oscillator.disconnect();gain.disconnect();};
  oscillator.connect(gain).connect(context.destination);oscillator.start(now);oscillator.stop(now+length);
}
function effect(event) {
  const volume=getAudioPreferences().effects;
  const notes={move:[220],rotate:[400],hold:[330,450],lock:[110],clear:[392,523,659],count:[330],start:[523,659],won:[523,659,784,1047],lost:[330,247,165]}[event];
  notes?.forEach((f,i)=>tone(f,volume*(event==='move'?.025:.095),event==='move'?.06:.18,i*.072));
}
function refresh() {
  clearInterval(loop);
  const prefs=getAudioPreferences();
  if(musicOn && prefs.enabled && !prefs.muted && !document.hidden && prefs.music)
    loop=setInterval(()=>tone(pattern[step++%pattern.length],getAudioPreferences().music*.045,.22),185);
}
const unsubscribe=subscribeAudioPreferences(()=>{
  const prefs=getAudioPreferences();
  if(!prefs.enabled || prefs.muted) for(const oscillator of active) oscillator.stop();
  refresh();
});
return {
  unlock,effect,
  music(enabled){musicOn=enabled;refresh();},
  close(){
    musicOn=false;
    refresh();
    unsubscribe();
    for(const oscillator of active) oscillator.stop();
    if(context && context.state!=='closed') void context.close().catch(()=>{});
  },
};
}
