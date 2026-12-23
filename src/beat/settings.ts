/**
 * Only a local build may store personal songs. Release builds use the `deployment` mode, where added songs live
 * in memory until the page closes and the storage code is removed at build time.
 */
export const LOCAL_BUILD = import.meta.env.MODE!=='deployment';
const KEY='motionleague.beat-strike.settings.v1';
export type BeatSettings = {
  musicOn:boolean; effectsOn:boolean;
  /** Positive when sound reaches the player later than the browser reports, such as Bluetooth speakers. */
  audioDelayMs:number;
  /** Camera delay used when the browser does not report capture times. */
  cameraDelayMs:number;
  comfort:boolean; quality:'auto'|'high'|'lite'; showCamera:boolean; tutorialDone:boolean; keepFiles:boolean;
  input:'camera'|'keyboard'|'touch'; difficulty:'beginner'|'standard'|'advanced'; lastTrack:string;
};
const defaults:BeatSettings = {musicOn:true,effectsOn:true,audioDelayMs:0,cameraDelayMs:60,comfort:false,quality:'auto',
  showCamera:true,tutorialDone:false,keepFiles:false,input:'camera',difficulty:'beginner',lastTrack:''};
const clamp=(value:unknown,low:number,high:number,fallback:number)=>typeof value==='number' && Number.isFinite(value) ?
  Math.max(low,Math.min(high,Math.round(value))) : fallback;
const oneOf=<T extends string>(value:unknown,options:readonly T[],fallback:T)=>options.includes(value as T) ? value as T : fallback;

export function readSettings():BeatSettings {
  let value:Partial<BeatSettings>={};
  try {value=JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};} catch { /* Defaults still work. */ }
  return {
    musicOn:value.musicOn!==false,effectsOn:value.effectsOn!==false,
    audioDelayMs:clamp(value.audioDelayMs,-250,400,0),cameraDelayMs:clamp(value.cameraDelayMs,0,250,defaults.cameraDelayMs),
    comfort:value.comfort===true,quality:oneOf(value.quality,['auto','high','lite'],'auto'),showCamera:value.showCamera!==false,
    tutorialDone:value.tutorialDone===true,keepFiles:value.keepFiles===true,
    input:oneOf(value.input,['camera','keyboard','touch'],'camera'),difficulty:oneOf(value.difficulty,['beginner','standard','advanced'],'beginner'),
    lastTrack:typeof value.lastTrack==='string' ? value.lastTrack : '',
  };
}
export function writeSettings(change:Partial<BeatSettings>):BeatSettings {
  const next={...readSettings(),...change};
  try {localStorage.setItem(KEY,JSON.stringify(next));} catch { /* This visit still works. */ }
  return next;
}
