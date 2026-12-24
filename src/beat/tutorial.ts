import {originals} from './library';
import {makeChart} from './chart';
import {TUTORIAL_BEATS,TUTORIAL_END} from './show';
import {WARMUP} from './synth';
import {targets} from './targets';
import type {Note,Track} from './types';

const beat=60000/WARMUP.bpm;
export function tutorialTrack(themeFrom:Track):Track {
  const durationMs=Math.round(WARMUP.bars*4*beat), at=(beats:number)=>Math.round(beats*beat);
  return {...originals[0],id:'tutorial',fingerprint:'tutorial-1',title:'Warm-up',durationMs,themeId:themeFrom.themeId,palette:themeFrom.palette,
    timing:{bpm:WARMUP.bpm,firstBeatMs:0,downbeat:0},sections:[
      {kind:'intro',startMs:0,endMs:at(4),transitionMs:0},{kind:'verse',startMs:at(4),endMs:at(24),transitionMs:at(2)},
      {kind:'build',startMs:at(24),endMs:at(34),transitionMs:at(1)},{kind:'chorus',startMs:at(34),endMs:durationMs,transitionMs:at(1)}]};
}
export function tutorialChart() {
  const notes:Note[]=TUTORIAL_BEATS.flatMap(([at,...ids],i)=>ids.map((targetId,k)=>({id:'t'+i+'-'+k,hitTimeMs:Math.round(at*beat),hand:targets[targetId].hand,targetId,
    type:ids.length>1 ? 'double' as const : 'tap' as const,...ids.length>1 ? {pairId:'t'+i} : {}})));
  return makeChart('tutorial','tutorial-1','beginner',Math.round(WARMUP.bars*4*beat),notes);
}
export const tutorialEndMs=Math.round(TUTORIAL_END*beat);
