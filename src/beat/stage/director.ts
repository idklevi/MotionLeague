import {beatAt,beatGrid,sectionAt} from '../chart';
import {basePresets,presetFor,type Preset,type Theme} from '../themes';
import type {SectionKind,Track} from '../types';

export type StageState = Preset & {
  kind:SectionKind; previous:SectionKind; blend:number; progress:number;
  /** Beats since the first downbeat, so whole numbers land on beats and multiples of four on bars. */
  beat:number; pulse:number; bar:number; energy:number; hit:number; seconds:number;
  /** Beats since the last coordinated stage moment, or Infinity before the first. */
  burst:number;
};
const smooth=(t:number)=>{const x=Math.max(0,Math.min(1,t));return x*x*(3-2*x);};
const keys=Object.keys(basePresets.verse) as (keyof Preset)[];

/**
 * Chooses stage state from song time alone. There is no history, so pausing, seeking or a dropped frame
 * always lands on the same picture. It cannot see notes, input or scores.
 */
export class StageDirector {
  private beats:number[];
  constructor(readonly track:Pick<Track,'timing'|'sections'|'curves'|'durationMs'>,readonly theme:Theme) {
    this.beats=beatGrid(track.timing,track.durationMs);
  }
  at(songMs:number):StageState {
    const {sections,curves,timing}=this.track, {theme}=this;
    const section=sectionAt(sections,songMs) ?? {kind:'verse' as const,startMs:0,endMs:1,transitionMs:0};
    const index=sections.indexOf(section as typeof sections[number]), before=sections[index-1];
    const blend=before && section.transitionMs ? smooth((songMs-section.startMs)/section.transitionMs) : 1;
    const to=presetFor(theme,section.kind), from=before ? presetFor(theme,before.kind) : to;
    const progress=Math.max(0,Math.min(1,(songMs-section.startMs)/(section.endMs-section.startMs)));
    const beat=beatAt(this.beats,songMs)-timing.downbeat, phase=((beat%1)+1)%1;
    const read=(curve:Uint8Array)=>(curve[Math.max(0,Math.min(curve.length-1,Math.round(songMs/1000*curves.rate)))] ?? 0)/255;
    const start=beatAt(this.beats,section.startMs)-timing.downbeat;
    const state={kind:section.kind,previous:before?.kind ?? section.kind,blend,progress,beat,bar:((beat%4)+4)%4,
      pulse:songMs<0 ? 0 : Math.exp(-phase*3.6),energy:read(curves.level),hit:read(curves.onset),seconds:songMs/1000,burst:Infinity} as StageState;
    for (const key of keys) state[key]=from[key]+(to[key]-from[key])*blend;
    if (section.kind==='build') {
      // A build keeps rising until the bar it hands over.
      const rise=progress*progress;
      state.lift+=.35*rise;state.glow+=.25*rise;state.beams+=.25*rise;state.push+=.35*rise;state.open+=.12*Math.sin(progress*Math.PI*8)*progress;
    }
    if (section.kind==='chorus' && songMs>=section.startMs) state.burst=(beat-start)%16;
    if (section.kind==='outro' && songMs>=section.startMs) state.burst=beat-start;
    return state;
  }
}
