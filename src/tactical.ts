import type {PoseFrame} from './squat';

export const TACTICAL_RULES = 'obstacle-duel-v1';

export class AttackGesture {
  private raisedAt?: number;
  private releasedAt?: number;
  private previous = -Infinity;
  private armed = false;

  observe(frame: PoseFrame, now: number, centered: boolean, available: boolean) {
    if (frame.time <= this.previous) return false;
    if (frame.time - this.previous > 150) this.reset();
    this.previous = frame.time;
    const points = [11,12,13,14,15,16].map(i => frame.joints[i]);
    if (now-frame.time > 150 || frame.time>now || !centered ||
      points.some(p => !p || !(p.visibility>=.7 && p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1))) {
      this.reset();
      return false;
    }
    const [left,right,le,re,lw,rw] = points;
    const down = lw.y > left.y+.04 && rw.y > right.y+.04;
    if (down) {
      this.releasedAt ??= frame.time;
      if (frame.time-this.releasedAt >= 200) this.armed = true;
    } else this.releasedAt = undefined;
    const raised = lw.y < left.y-.09 && rw.y < right.y-.09 &&
      le.y < left.y-.025 && re.y < right.y-.025;
    if (!raised || !this.armed || !available) {
      this.raisedAt = undefined;
      return false;
    }
    this.raisedAt ??= frame.time;
    if (frame.time-this.raisedAt < 650) return false;
    this.armed = false;
    this.raisedAt = undefined;
    return true;
  }

  reset() {
    this.armed = false;
    this.releasedAt = this.raisedAt = undefined;
  }
}
