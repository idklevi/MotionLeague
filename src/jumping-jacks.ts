// Full-body TypeScript port of repsCount's pose_utils.py, config.py and state_machine.py.
// Upstream 47f5c2de20ddcbc2fbe6f455e1ed88a9048156f7 (MIT). See licenses/repscount.txt.
import type {PoseFrame} from './squat';

export const JACKS_RULES = 'jumping-jacks-v2';
export const JACKS_CASUAL = 'casual-jacks-motion-v2';

const indices = [11,12,15,16,23,24,27,28] as const;
const labels = ['left shoulder','right shoulder','left wrist','right wrist','left hip','right hip','left ankle','right ankle'];
const limits = {
  visibility: .5, handsAbove: .05, handsBelow: .10, handsApart: 1.8,
  feetApart: 1.6, feetTogether: 1.2, jumpRise: .035, baselineDeviation: .05,
  baselineAlpha: .06, confirmFrames: 2, frameAgeMs: 150, missingGraceMs: 300, maxCycleMs: 10000,
};

export function jackFrameMetrics(frame: PoseFrame) {
  const joints = indices.map(index=>frame.joints[index]);
  const missing = joints.findIndex(p=>!(p?.visibility >= limits.visibility &&
    p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1));
  if (missing >= 0) return {missing:labels[missing]};
  const [sl,sr,wl,wr,hl,hr,al,ar] = joints.map(p=>({x:p.x*frame.width,y:p.y*frame.height}));
  const distance = (a:typeof sl,b:typeof sl)=>Math.hypot(a.x-b.x,a.y-b.y);
  const shoulderY = (sl.y+sr.y)/2;
  const hipY = (hl.y+hr.y)/2;
  const torso = Math.abs(hipY-shoulderY);
  const shoulders = distance(sl,sr), hips = distance(hl,hr);
  if (Math.min(torso,shoulders,hips) < .001) return {missing:'shoulders and hips'};
  return {torso,hipY,wrists:[wl.y-shoulderY,wr.y-shoulderY],
    hands:distance(wl,wr)/shoulders, feet:distance(al,ar)/hips};
}

export class JackProbe {
  cue = 'Face the camera with both wrists, hips and feet in view.';
  valid = false;
  completedCycle?: {start:number;end:number};
  private state: 'neutral'|'up' = 'neutral';
  private id = -1;
  private time = -Infinity;
  private lastValid = -Infinity;
  private grounded?: number;
  private armed = false;
  private neutral = false;
  private upFrames = 0;
  private handFrames = 0;
  private footFrames = 0;
  private started = 0;
  private handsReturned = false;
  private feetReturned = false;
  private confidence: (number|null)[] = [];
  private normalized?: {wrists:number[];hands:number;feet:number;hipRise:number};
  private rejection?: string;

  get ready() { return this.valid && this.armed && this.neutral && this.state==='neutral'; }

  startRound() {
    this.armed=false;
    this.resetRep();
  }

  private resetRep() {
    this.state='neutral';
    this.upFrames=this.handFrames=this.footFrames=0;
    this.handsReturned=this.feetReturned=false;
    this.completedCycle=undefined;
  }

  lose(message='Tracking lost. Stand with your arms down and feet close.') {
    this.valid=this.armed=this.neutral=false;
    this.grounded=undefined;
    this.normalized=undefined;
    this.resetRep();
    this.cue=message;
  }

  diagnostics() {
    return {calibration:this.grounded===undefined?'waiting for neutral':'ready',classification:this.state,
      readiness:this.cue,normalized:this.normalized,thresholds:limits,
      requiredJointConfidence:Object.fromEntries(labels.map((name,i)=>[name,this.confidence[i]??null])),
      handsReturned:this.handsReturned,feetReturned:this.feetReturned,lastMovementRejection:this.rejection??null};
  }

  observe(frame: PoseFrame, now: number): boolean {
    if (!Number.isFinite(frame.time) || frame.id<=this.id || frame.time<=this.time) return false;
    this.id=frame.id;
    this.time=frame.time;
    this.completedCycle=undefined;
    if (frame.time-this.lastValid>limits.missingGraceMs) this.lose();
    this.confidence=indices.map(i=>frame.joints[i]?.visibility??null);
    if (frame.time>now || now-frame.time>limits.frameAgeMs || !(frame.width>0 && frame.height>0)) {
      this.valid=false;
      this.cue='Camera frame delayed. Stay in view.';
      return false;
    }
    const metrics=jackFrameMetrics(frame);
    if ('missing' in metrics) {
      this.valid=false;
      this.cue=frame.joints.length?'Keep your '+metrics.missing+' in view.':'No pose detected. Step back into view.';
      return false;
    }
    this.lastValid=frame.time;
    this.valid=true;
    const {torso,hipY,wrists,hands,feet}=metrics;
    const handsUp=wrists.every(y=>y < -limits.handsAbove*torso);
    const handsDown=wrists.every(y=>y > limits.handsBelow*torso);
    const feetTogether=feet<limits.feetTogether;
    const rise=this.grounded===undefined?0:(this.grounded-hipY)/torso;
    this.neutral=handsDown && feetTogether;
    this.normalized={wrists:wrists.map(y=>y/torso),hands,feet,hipRise:rise};
    if (this.grounded===undefined) {
      if (this.neutral) this.grounded=hipY;
    } else if (Math.abs(rise)<=limits.baselineDeviation) {
      this.grounded+=limits.baselineAlpha*(hipY-this.grounded);
    }
    if (!this.armed) {
      this.armed=this.neutral;
      this.cue=this.armed?'Raise both arms and jump your feet apart.':'Lower both arms and stand with feet close.';
      return false;
    }

    if (this.state==='neutral') {
      const opening=handsUp && hands>limits.handsApart && feet>limits.feetApart && rise>limits.jumpRise;
      if (opening && this.upFrames===0) this.started=frame.time;
      this.upFrames=opening?this.upFrames+1:0;
      if (this.upFrames>=limits.confirmFrames) {
        this.state='up';
        this.rejection=undefined;
        this.cue='Lower both arms and bring your feet together.';
      } else if (handsUp && !opening) {
        this.rejection=feet<=limits.feetApart?'feet-not-apart':rise<=limits.jumpRise?'no-hip-rise':'hands-not-apart';
        this.cue=this.rejection==='hands-not-apart'?'Spread your arms as you raise them.':'Jump lightly and move both feet apart.';
      } else if (this.neutral) {
        this.cue='Raise both arms and jump your feet apart.';
      }
      return false;
    }

    if (frame.time-this.started>limits.maxCycleMs) {
      this.resetRep();
      this.armed=this.neutral;
      this.rejection='return-timeout';
      this.cue='Return to arms down and feet close.';
      return false;
    }
    // Upstream latches each return independently after two valid observations.
    this.handFrames=handsDown?this.handFrames+1:0;
    this.footFrames=feetTogether?this.footFrames+1:0;
    this.handsReturned ||= this.handFrames>=limits.confirmFrames;
    this.feetReturned ||= this.footFrames>=limits.confirmFrames;
    if (!this.handsReturned || !this.feetReturned) return false;
    const start=this.started;
    this.resetRep();
    this.completedCycle={start,end:frame.time};
    this.cue='Rep counted';
    return true;
  }
}
