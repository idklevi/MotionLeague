import type {Chart,InputMode} from './types';
import type {Summary} from './session';
import {LOCAL_BUILD} from './settings';

/** Beat Strike scores live only here. Nothing in this folder imports the competition or casual clients. */
export const GAME_ID = 'beat-strike', SCORING_VERSION = 'beat-strike-v1';
const KEY = 'motionleague.beat-strike.scores.v1', LIMIT = 5;
export type LocalScore = Summary & {at:number};
type Table = Record<string,LocalScore[]>;

export const scoreKey = (chart:Chart,mode:InputMode) => [SCORING_VERSION,chart.trackId,chart.difficulty,chart.chartVersion,mode].join('|');
/** On the public site a personal song leaves nothing behind, so its scores last as long as the page. */
let temporary:Table = {};
const passing = (trackId:string) => !LOCAL_BUILD && trackId.startsWith('local-');
function read(trackId:string):Table {
  if (passing(trackId)) return temporary;
  try {
    const value=JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value==='object' && !Array.isArray(value) ? value : {};
  } catch {return {};}
}
export function localScores(chart:Chart,mode:InputMode):LocalScore[] {
  const rows=read(chart.trackId)[scoreKey(chart,mode)];
  return Array.isArray(rows) ? rows.filter(row=>Number.isFinite(row?.score)) : [];
}
export function saveScore(chart:Chart,mode:InputMode,summary:Summary,at=Date.now()) {
  const table=read(chart.trackId), key=scoreKey(chart,mode), before=localScores(chart,mode);
  const row={...summary,at};
  const rows=[...before,row].sort((a,b)=>b.score-a.score || a.at-b.at).slice(0,LIMIT);
  table[key]=rows;
  let stored=true;
  if (passing(chart.trackId)) temporary=table;
  else try {localStorage.setItem(KEY,JSON.stringify(table));} catch {stored=false;}
  return {rows,place:rows.indexOf(row)+1,best:summary.score>0 && summary.score>(before[0]?.score ?? 0),stored};
}
export function deleteScores(trackId:string) {
  const table=read(trackId);
  for (const key of Object.keys(table)) if (key.split('|')[1]===trackId) delete table[key];
  if (!passing(trackId)) try {localStorage.setItem(KEY,JSON.stringify(table));} catch { /* Storage is optional. */ }
}
