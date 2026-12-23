export type Stamp = {contextTime?:number; performanceTime?:number};
export type ClockSource = {currentTime:number; outputLatency?:number; baseLatency?:number; getOutputTimestamp?:()=>Stamp};

/**
 * Converts performance.now() times into audio-context times, as heard at the speaker.
 * getOutputTimestamp already describes the sample leaving the device, so latency is subtracted
 * only when that timestamp is missing or implausible.
 */
export class ClockMap {
  source:'output-timestamp'|'latency-estimate'='latency-estimate';
  private offsets:number[]=[];
  private offset=NaN;

  sample(context:ClockSource,nowMs:number) {
    const latency=(context.outputLatency || context.baseLatency || 0)*1000;
    const current=context.currentTime*1000;
    let next=current-latency-nowMs;
    this.source='latency-estimate';
    const stamp=context.getOutputTimestamp?.();
    if (stamp?.contextTime && stamp.performanceTime) {
      const heard=stamp.contextTime*1000+(nowMs-stamp.performanceTime);
      // A stopped or stale stamp drifts away from currentTime. Trust it only while it is close behind.
      if (nowMs-stamp.performanceTime<1000 && heard<=current+60 && heard>=current-700) {
        next=heard-nowMs;
        this.source='output-timestamp';
      }
    }
    if (!Number.isFinite(this.offset) || Math.abs(next-this.offset)>120) {
      this.offsets=[next];
      this.offset=next;
      return;
    }
    this.offsets.push(next);
    if (this.offsets.length>15) this.offsets.shift();
    const middle=[...this.offsets].sort((a,b)=>a-b)[this.offsets.length>>1];
    // Slew in small steps so one noisy reading never makes the song jump.
    this.offset+=Math.max(-2,Math.min(2,middle-this.offset));
  }
  get ready() {return Number.isFinite(this.offset);}
  /** Audio-context milliseconds being heard at a performance.now() time. */
  context(performanceMs:number) {return performanceMs+this.offset;}
  reset() {this.offsets=[];this.offset=NaN;}
}

/** Song position from the context clock. Pausing freezes it, and a resume starts a new anchor. */
export class SongClock {
  private anchor?:{contextMs:number;songMs:number};
  private frozen=0;
  constructor(readonly map=new ClockMap()) {}
  /** `songMs` will be heard when the context reaches `contextMs`. */
  start(contextMs:number,songMs:number) {this.anchor={contextMs,songMs};}
  pause(performanceMs:number) {this.frozen=this.at(performanceMs);this.anchor=undefined;return this.frozen;}
  hold(songMs:number) {this.anchor=undefined;this.frozen=songMs;}
  get running() {return !!this.anchor;}
  at(performanceMs:number) {
    if (!this.anchor || !this.map.ready) return this.frozen;
    return this.anchor.songMs+this.map.context(performanceMs)-this.anchor.contextMs;
  }
}
