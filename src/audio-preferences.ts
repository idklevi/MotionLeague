export type AudioPreferences = {enabled:boolean; muted:boolean; music:number; effects:number};
const defaults:AudioPreferences = {enabled:false,muted:false,music:.45,effects:.7};
const key = 'motionleague.audio.v1';
const level = (value:unknown,fallback:number) => typeof value==='number' && Number.isFinite(value) ?
  Math.min(1,Math.max(0,value)) : fallback;

function load(): AudioPreferences {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return {enabled:value?.enabled===true,muted:value?.muted===true,
      music:level(value?.music,defaults.music),effects:level(value?.effects,defaults.effects)};
  } catch { return defaults; }
}

let preferences = load();
const listeners = new Set<()=>void>();

export const getAudioPreferences = () => preferences;
export function subscribeAudioPreferences(listener:()=>void) {
  listeners.add(listener);
  return () => {listeners.delete(listener);};
}
export function updateAudioPreferences(change:Partial<AudioPreferences>) {
  preferences = {...preferences,...change};
  try {localStorage.setItem(key,JSON.stringify(preferences));} catch { /* Current tab still works. */ }
  listeners.forEach(listener=>listener());
}
