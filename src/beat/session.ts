import type {Chart,Hand,InputMode,Note,TargetId} from './types';

export type Judgment = 'perfect'|'great'|'good'|'miss';
export const POINTS:Record<Judgment,number> = {perfect:1000,great:700,good:400,miss:0};
const camera = {perfect:85,great:150,good:220,grace:240}, keys = {perfect:45,great:90,good:140,grace:40};
/** Half-widths in milliseconds. `grace` is how long a late-arriving camera observation may still count. */
export const WINDOWS:Record<InputMode,typeof camera> = {camera,'camera-comfort':camera,keyboard:keys,touch:{...keys,perfect:55,great:100}};
export const COMBO_STEP = 10, COMBO_CAP = 20;

export function judge(deltaMs:number,mode:InputMode):Judgment|null {
  const late=Math.abs(deltaMs), window=WINDOWS[mode];
  return late<=window.perfect ? 'perfect' : late<=window.great ? 'great' : late<=window.good ? 'good' : null;
}
export type Grade = 'S'|'A'|'B'|'C'|'D';
/** S 95, A 88, B 75, C 60, D below. */
export const gradeOf = (accuracy:number):Grade => accuracy>=95 ? 'S' : accuracy>=88 ? 'A' : accuracy>=75 ? 'B' : accuracy>=60 ? 'C' : 'D';

export type Resolved = {note:Note; judgment:Judgment; deltaMs:number; early:boolean; points:number; combo:number; pairDone:boolean};
export type Summary = {score:number;accuracy:number;grade:Grade;maxCombo:number;fullCombo:boolean;total:number;counts:Record<Judgment,number>};

/** The whole scoring state of one round. It knows nothing about pixels, frames, audio nodes or React. */
export class Session {
  score=0; combo=0; maxCombo=0; base=0; resolved=0;
  counts:Record<Judgment,number> = {perfect:0,great:0,good:0,miss:0};
  /** One slot per chart note: null until judged, then never changed. */
  readonly results:(Resolved|null)[];
  private from=0;
  private time=-Infinity;
  private held:Record<Hand,{target:TargetId;at:number}|null> = {L:null,R:null};

  constructor(readonly chart:Chart, readonly mode:InputMode, private floorMs=-Infinity) {
    this.results=chart.notes.map(()=>null);
  }
  get finished() {return this.resolved===this.chart.notes.length;}
  get camera() {return this.mode==='camera' || this.mode==='camera-comfort';}

  /** After a pause, observations from before the resume point can never score. */
  resumeAt(timeMs:number) {this.floorMs=timeMs;this.held={L:null,R:null};}

  private settle(index:number,judgment:Judgment,deltaMs:number,early=false):Resolved {
    const note=this.chart.notes[index];
    const hit=judgment!=='miss';
    this.combo=hit ? this.combo+1 : 0;
    this.maxCombo=Math.max(this.maxCombo,this.combo);
    const points=hit ? POINTS[judgment]+COMBO_STEP*Math.min(COMBO_CAP,this.combo-1) : 0;
    this.score+=points;
    this.base+=POINTS[judgment];
    this.counts[judgment]++;
    this.resolved++;
    const partner=note.pairId ? this.chart.notes.findIndex((other,i)=>i!==index && other.pairId===note.pairId) : -1;
    const other=this.results[partner];
    const result={note,judgment,deltaMs,early,points,combo:this.combo,
      pairDone:hit && !!other && other.judgment!=='miss'};
    this.results[index]=result;
    while (this.results[this.from]) this.from++;
    return result;
  }

  /** A hand arrived in a target at `timeMs`. One arrival resolves at most one note: the closest one. */
  enter(hand:Hand,target:TargetId,timeMs:number):Resolved|null {
    if (timeMs<this.floorMs) return null;
    let best=-1, distance=Infinity;
    const window=WINDOWS[this.mode].good, notes=this.chart.notes;
    for (let i=this.from;i<notes.length && notes[i].hitTimeMs<=timeMs+window;i++) {
      const note=notes[i];
      if (this.results[i] || note.hand!==hand || note.targetId!==target) continue;
      const away=Math.abs(timeMs-note.hitTimeMs);
      if (away<=window && away<distance) {best=i;distance=away;}
    }
    if (best<0) {
      this.held[hand]={target,at:timeMs};
      return null;
    }
    this.held[hand]=null;
    const delta=timeMs-notes[best].hitTimeMs;
    return this.settle(best,judge(delta,this.mode)!,delta);
  }

  leave(hand:Hand) {this.held[hand]=null;}
  /** The cue a waiting hand is already standing in, for display only. */
  waiting(hand:Hand) {return this.held[hand];}

  /**
   * Moves the round forward and returns notes that resolved without an arrival.
   * Early policy: a camera player who moves in after the cue appears, but before the timing window, and
   * stays until the beat earns Good at most, marked early. A hand that was already resting there earns nothing.
   */
  advance(timeMs:number):Resolved[] {
    const out:Resolved[]=[], {good,grace}=WINDOWS[this.mode], notes=this.chart.notes;
    if (!(timeMs>this.time)) return out;
    this.time=timeMs;
    for (let i=this.from;i<notes.length && notes[i].hitTimeMs<=timeMs;i++) {
      if (this.results[i]) continue;
      const note=notes[i], held=this.held[note.hand];
      if (this.camera && held?.target===note.targetId && held.at>=note.hitTimeMs-this.chart.approachMs && held.at<note.hitTimeMs) {
        this.held[note.hand]=null;
        out.push(this.settle(i,'good',held.at-note.hitTimeMs,true));
      } else if (timeMs>note.hitTimeMs+good+grace) out.push(this.settle(i,'miss',good));
    }
    return out;
  }

  summary():Summary {
    const total=this.chart.notes.length;
    const accuracy=total ? 100*this.base/(total*POINTS.perfect) : 0;
    return {score:this.score,accuracy,grade:gradeOf(accuracy),maxCombo:this.maxCombo,
      fullCombo:total>0 && this.maxCombo===total,total,counts:{...this.counts}};
  }
}
