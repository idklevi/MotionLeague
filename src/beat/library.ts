import {analyzeBuffer} from './jobs';
import {coverColors,isHex,safePalette,stagePalette} from './palette';
import {nameFromFile,readTags} from './tags';
import {suggestTheme,themes,themeOf} from './themes';
import {songPlan,songs} from './synth';
import {generateNotes,makeChart,clipNotes,validateChart,validateSections} from './chart';
import {deleteScores} from './scores';
import {LOCAL_BUILD} from './settings';
import type {Chart,Curves,Difficulty,Note,Track} from './types';
import storedCurves from './originals';

export {LOCAL_BUILD};
/** Songs added since the page opened. They survive moving between games and vanish with the page. */
export const session:{tracks:Track[];files:Map<string,Blob>} = {tracks:[],files:new Map()};
/** Personal songs are written to this browser only in a local build opened on this computer. */
export const storesSongs = () => LOCAL_BUILD && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);

const DB='motionleague-beat-strike', TRACKS='tracks', FILES='files';
export const MAX_FILE = 150*1024*1024, MAX_MINUTES = 12;
const accepted=/\.(mp3|m4a|aac|mp4|wav|flac|ogg|oga|opus)$/i;

function open():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore(TRACKS,{keyPath:'id'});
      request.result.createObjectStore(FILES);
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function within<T>(store:string,mode:IDBTransactionMode,work:(store:IDBObjectStore)=>IDBRequest<T>|void):Promise<T|undefined> {
  const db=await open();
  try {
    return await new Promise((resolve,reject)=>{
      const transaction=db.transaction(store,mode), request=work(transaction.objectStore(store));
      transaction.oncomplete=()=>resolve(request?.result);
      transaction.onerror=transaction.onabort=()=>reject(transaction.error ?? Error('Storage failed'));
    });
  } finally {db.close();}
}
export const savedTracks = async () => (await within<Track[]>(TRACKS,'readonly',store=>store.getAll()) ?? []).sort((a,b)=>a.addedAt-b.addedAt);
export const saveTrack = (track:Track) => within(TRACKS,'readwrite',store=>{store.put(track);});
export const saveFile = (id:string,file:Blob) => within(FILES,'readwrite',store=>{store.put(file,id);});
export const readFile = (id:string) => within<Blob>(FILES,'readonly',store=>store.get(id));
export const keptFiles = async () => new Set((await within<IDBValidKey[]>(FILES,'readonly',store=>store.getAllKeys()) ?? []).map(String));
export const forgetFile = (id:string) => within(FILES,'readwrite',store=>{store.delete(id);});
export const forgetAllFiles = () => within(FILES,'readwrite',store=>{store.clear();});
export async function deleteTrack(id:string) {
  await within(TRACKS,'readwrite',store=>{store.delete(id);});
  await forgetFile(id);
  deleteScores(id);
}
export async function roomFor(bytes:number) {
  const estimate=await navigator.storage?.estimate?.().catch(()=>undefined);
  return !estimate?.quota || (estimate.usage ?? 0)+bytes<estimate.quota*.9;
}
export async function fingerprintOf(data:ArrayBuffer) {
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
  return Array.from(digest,byte=>byte.toString(16).padStart(2,'0')).join('');
}

export class ImportError extends Error {}
/** Reads, checks, decodes and analyses one file. Throws an ImportError with a sentence the player can act on. */
export async function importSong(file:File,decode:(data:ArrayBuffer)=>Promise<AudioBuffer>):Promise<{track:Track;buffer:AudioBuffer}> {
  if (!accepted.test(file.name) && !file.type.startsWith('audio/')) throw new ImportError('This is not an audio file.');
  if (!file.size) throw new ImportError('This file is empty.');
  if (file.size>MAX_FILE) throw new ImportError('This file is larger than 150 MB.');
  const data=await file.arrayBuffer(), fingerprint=await fingerprintOf(data), tags=readTags(data);
  let buffer:AudioBuffer;
  try {buffer=await decode(data);} catch {
    throw new ImportError('This browser could not read the file. It may be damaged, copy-protected or in an unsupported format. MP3, M4A and WAV work most widely.');
  }
  if (buffer.duration<12) throw new ImportError('This recording is shorter than 12 seconds.');
  if (buffer.duration>MAX_MINUTES*60) throw new ImportError('This recording is longer than 12 minutes.');
  const result=await analyzeBuffer(buffer), named=nameFromFile(file.name);
  const title=tags.title || named.title || 'Untitled', artist=tags.artist || named.artist || '';
  const themeId=suggestTheme(title,artist,fingerprint);
  let palette;
  if (tags.cover) palette=await coverColors(tags.cover).then(colors=>stagePalette(colors,themeOf(themeId).palette)).catch(()=>undefined);
  return {buffer,track:{id:'local-'+fingerprint.slice(0,20),fingerprint,title,artist,album:tags.album ?? '',cover:palette ? tags.cover : undefined,
    durationMs:result.durationMs,origin:'local',timing:result.timing,sections:result.sections,curves:result.curves,confidence:result.confidence,
    themeId,edits:{},reviewed:{},addedAt:Date.now(),fileName:file.name,bytes:file.size,...palette ? {palette} : {}}};
}

const unpack=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export const originals:Track[] = songs.map(song=>{
  const plan=songPlan(song), stored=storedCurves[song.id];
  const curves:Curves={rate:stored.rate,onset:unpack(stored.onset),low:unpack(stored.low),peaks:unpack(stored.peaks),level:unpack(stored.level)};
  return {id:song.id,fingerprint:'original-'+song.id+'-1',title:song.title,artist:'MotionLeague test track',album:'',durationMs:plan.durationMs,
    origin:'original',timing:plan.timing,sections:plan.sections,curves,themeId:song.themeId,edits:{},reviewed:{},confidence:1,addedAt:0};
});

export function chartFor(track:Track,difficulty:Difficulty):Chart {
  const notes=track.edits[difficulty] ?? generateNotes(track,difficulty);
  const chart=makeChart(track.id,track.fingerprint,difficulty,track.durationMs,notes);
  return track.excerpt ? makeChart(track.id,track.fingerprint,difficulty,track.durationMs,clipNotes(notes,track.excerpt.startMs,track.excerpt.endMs,chart.approachMs)) : chart;
}
/** A review covers one exact chart. Any later change to its notes makes it provisional again. */
export function chartStatus(track:Track,chart:Chart):'original'|'reviewed'|'provisional' {
  return track.origin==='original' ? 'original' : track.reviewed[chart.difficulty]===chart.chartVersion ? 'reviewed' : 'provisional';
}
export const paletteOf = (track:Track) => safePalette(track.palette ?? themeOf(track.themeId).palette);

export type ChartFile = {format:'beat-strike-chart';version:1;fingerprint:string;durationMs:number;timing:Track['timing'];
  sections:Track['sections'];edits:Track['edits'];themeId:string;palette?:Track['palette'];excerpt?:Track['excerpt']};
/** Exports timing and notes only: no audio, cover, title, artist or file name. */
export const exportCharts = (track:Track):ChartFile => ({format:'beat-strike-chart',version:1,fingerprint:track.fingerprint,durationMs:track.durationMs,
  timing:track.timing,sections:track.sections,edits:track.edits,themeId:track.themeId,palette:track.palette,excerpt:track.excerpt});
export function applyCharts(track:Track,value:unknown):Track {
  const file=value as Partial<ChartFile>|null;
  if (file?.format!=='beat-strike-chart' || file.version!==1) throw new ImportError('This is not a Beat Strike chart file.');
  if (file.fingerprint!==track.fingerprint) throw new ImportError('This chart belongs to a different recording.');
  const {timing,sections}=file;
  const beats=timing?.beats;
  if (!timing || !(timing.bpm>=40 && timing.bpm<=260) || !Number.isFinite(timing.firstBeatMs) || !Number.isInteger(timing.downbeat) ||
      beats && !(Array.isArray(beats) && beats.length>1 && beats.length<9000 && beats.every((t,i)=>Number.isFinite(t) && (!i || t>beats[i-1]))))
    throw new ImportError('The chart file has damaged timing.');
  if (!Array.isArray(sections) || validateSections(sections,track.durationMs).length) throw new ImportError('The chart file has damaged sections.');
  const edits:Track['edits']={};
  for (const difficulty of ['beginner','standard','advanced'] as const) {
    const notes=file.edits?.[difficulty];
    if (!notes) continue;
    if (!Array.isArray(notes) || notes.length>4000) throw new ImportError('The chart file has damaged notes.');
    const clean:Note[]=notes.map(n=>({id:String(n?.id),hitTimeMs:n?.hitTimeMs,hand:n?.hand,targetId:n?.targetId,type:n?.type,...n?.pairId ? {pairId:String(n.pairId)} : {}}));
    const errors=validateChart(makeChart(track.id,track.fingerprint,difficulty,track.durationMs,clean));
    if (errors.length) throw new ImportError('The '+difficulty+' chart is not playable. '+errors[0]);
    edits[difficulty]=clean;
  }
  const palette=file.palette && Object.values(file.palette).length===6 && Object.values(file.palette).every(isHex) ? file.palette : undefined;
  const excerpt=file.excerpt && file.excerpt.startMs>=0 && file.excerpt.endMs<=track.durationMs && file.excerpt.endMs-file.excerpt.startMs>=8000 ? file.excerpt : undefined;
  return {...track,timing,sections,edits,reviewed:{},palette,excerpt,themeId:themes.some(theme=>theme.id===file.themeId) ? file.themeId! : track.themeId};
}
