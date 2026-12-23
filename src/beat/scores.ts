import type {Chart,InputMode} from './types';
import type {Summary} from './session';

/** Beat Strike scores live only here. Nothing in this folder imports the competition or casual clients. */
export const GAME_ID = 'beat-strike', SCORING_VERSION = 'beat-strike-v1';
const KEY = 'motionleague.beat-strike.scores.v1', LIMIT = 5;
export type LocalScore = Summary & {at:number};
type Table = Record<string,LocalScore[]>;

export const scoreKey = (chart:Chart,mode:InputMode) => [SCORING_VERSION,chart.trackId,chart.difficulty,chart.chartVersion,mode].join('|');
function read():Table {
  try {
    const value=JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return value && typeof value==='object' && !Array.isArray(value) ? value : {};
  } catch {return {};}
}
export function localScores(chart:Chart,mode:InputMode):LocalScore[] {
  const rows=read()[scoreKey(chart,mode)];
  return Array.isArray(rows) ? rows.filter(row=>Number.isFinite(row?.score)) : [];
}
export function saveScore(chart:Chart,mode:InputMode,summary:Summary,at=Date.now()) {
  const table=read(), key=scoreKey(chart,mode), before=localScores(chart,mode);
  const row={...summary,at};
  const rows=[...before,row].sort((a,b)=>b.score-a.score || a.at-b.at).slice(0,LIMIT);
  table[key]=rows;
  let stored=true;
  try {localStorage.setItem(KEY,JSON.stringify(table));} catch {stored=false;}
  return {rows,place:rows.indexOf(row)+1,best:summary.score>0 && summary.score>(before[0]?.score ?? 0),stored};
}
export function deleteScores(trackId:string) {
  const table=read();
  for (const key of Object.keys(table)) if (key.split('|')[1]===trackId) delete table[key];
  try {localStorage.setItem(KEY,JSON.stringify(table));} catch { /* Storage is optional. */ }
}
