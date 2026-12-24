import {JackProbe} from './jumping-jacks';
import {PushupProbe} from './pushups';
import {SquatProbe} from './squat';

/** How far the player is into the current movement. Display only: detectors alone decide what counts.
 *  `travel` reaches 1 at the range the detector asks for, `attempt` follows the most active limb. */
export type Effort = {travel:number; attempt:number; reached:boolean};
export type Probe = SquatProbe|JackProbe|PushupProbe;
const share = (value:number) => Number.isFinite(value) ? Math.min(1,Math.max(0,value)) : 0;

export function effort(probe:Probe): Effort|null {
  if (!probe.valid) return null;
  if (probe instanceof SquatProbe) {
    const {classification,kneeAngles:{visible,standing},normalized,thresholds} = probe.diagnostics();
    if (!normalized) return null;
    const travel=share(Math.min((standing-visible)/Math.max(thresholds.excursion,standing-thresholds.bottomKnee),
      normalized.hipDrop/thresholds.hipDrop));
    return {travel,attempt:travel,reached:classification==='bottom' || classification==='ascending'};
  }
  if (probe instanceof JackProbe) {
    const {classification,normalized,thresholds} = probe.diagnostics();
    if (!normalized) return null;
    // Hanging arms put the wrists about one torso length below the shoulders.
    const arms=share(Math.min(...normalized.wrists.map(y=>(.8-y)/(.8+thresholds.handsAbove))));
    const feet=share((normalized.feet-thresholds.feetTogether)/(thresholds.feetApart-thresholds.feetTogether));
    return {travel:Math.min(arms,feet),attempt:Math.max(arms,feet),reached:classification==='up'};
  }
  const {angle,top,armed,phase} = probe.diagnostics();
  if (angle===undefined) return null;
  const travel=armed ? share((top-angle)/(top-Math.min(130,top-30))) : 0;
  return {travel,attempt:travel,reached:armed && phase==='returning'};
}

/** Notices a movement that turned back too early, so the player is told once instead of being ignored. */
export class RepWatch {
  private best = 0;
  private tried = 0;
  private passed = false;
  private rested = false;
  private reason = '';

  reset() {this.best=this.tried=0;this.passed=this.rested=false;this.reason='';}

  /** Returns one or two words to show, or an empty string. */
  update(probe:Probe,now:Effort|null,rep:boolean) {
    if (rep || !now) {this.reset();return '';}
    if (/too short|controlled/i.test(probe.cue)) {
      const fresh=this.passed;
      this.reset();
      return fresh ? 'Slower' : '';
    }
    // A counted rep ends before the limbs are fully home, so wait for rest before judging the next one.
    if (!this.rested) {this.rested=now.attempt<=.2 && !now.reached;return '';}
    if (now.reached) this.passed=true;
    this.tried=Math.max(this.tried,now.attempt);
    if (now.travel>=this.best) {
      this.best=now.travel;
      this.reason=probe instanceof JackProbe ? {'no-hip-rise':'Jump','hands-not-apart':'Arms wider'}[
        String(probe.diagnostics().lastMovementRejection)] ?? (now.travel<now.attempt ? 'Arms and feet' : 'Wider') : 'Go lower';
    }
    if (now.attempt>.2) return '';
    const miss=!this.passed && this.tried>=.45 ? this.reason : '';
    this.reset();
    this.rested=true;
    return miss;
  }
}

/** Times of each rep in the best round, in milliseconds from its start. */
export function readSplits(key:string,best:number): number[] {
  try {
    const times=JSON.parse(localStorage.getItem(key+'.splits') ?? '[]');
    return Array.isArray(times) && times.length===best && times.every(t=>Number.isFinite(t) && t>=0) ? times : [];
  } catch {return [];}
}
export function writeSplits(key:string,times:number[]) {
  try {localStorage.setItem(key+'.splits',JSON.stringify(times.map(Math.round)));} catch { /* The race uses an even pace instead. */ }
}
/** Reps the best round had at this moment. Rounds saved before times were kept use an even pace. */
export function bestAt(best:number,splits:number[],elapsed:number,duration:number) {
  return splits.length ? splits.filter(time=>time<=elapsed).length : Math.min(best,Math.floor(best*Math.max(0,elapsed)/duration));
}
