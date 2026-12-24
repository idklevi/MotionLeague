export type Joint = { x: number; y: number; visibility: number };
export type PoseFrame = { id: number; time: number; width: number; height: number; joints: Joint[]; captured?: number };
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function kneeAngle(a: Point, b: Point, c: Point) {
  const denominator = distance(a, b) * distance(b, c);
  if (!denominator || !Number.isFinite(denominator)) return NaN;
  const cosine = ((a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y)) / denominator;
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
}

export class SquatProbe {
  count = 0;
  completedCycle?: {start: number; end: number};
  cue = 'Stand tall and hold for calibration';
  valid = false;
  angle = NaN;
  private time = -Infinity;
  private id = -1;
  private side?: number;
  private filter?: Point[];
  private samples: { t: number; hip: number; ankle: Point; length: number }[] = [];
  private baseline?: { hip: number; ankle: Point; length: number };
  private start?: { t: number; angle: number; hip: number; ankle: Point };
  private neutral?: { hip: number; ankle: Point };
  private standingAngle = 180;
  private bottom = false;
  private ascending = false;
  private armed = false;
  private dwell?: number;
  private fresh = 0;
  private confidence: number[] = [];

  diagnostics() {
    const base = this.baseline, points = this.filter;
    const origin = this.start ?? this.neutral ?? base;
    return {
      calibration: base ? 'complete' : 'collecting',
      classification: this.start ? this.ascending ? 'ascending' : this.bottom ? 'bottom' : 'descending' :
        this.armed ? 'armed' : 'neutral',
      readiness: this.ready ? 'ready' : this.cue,
      kneeAngles: {visible:this.angle,standing:this.standingAngle},
      normalized: base && origin && points ? {hipDrop:(points[1].y-origin.hip-(points[3].y-origin.ankle.y))/base.length,
        ankleDisplacement:distance(points[3],origin.ankle)/base.length} : null,
      requiredJointConfidence: this.confidence,
      thresholds: {visibility:this.baseline ? .65 : .70,standingKnee:160,departureKnee:145,
        bottomKnee:105,excursion:50,hipDrop:.15,cycleAnkleTravel:.24,ageMs:150},
    };
  }

  /** Share of the standing calibration collected so far. Display only. */
  get progress() {
    if (this.baseline) return 1;
    const first = this.samples[0];
    return first ? Math.min(this.samples.length / 20, (this.time - first.t) / 2000, 1) : 0;
  }

  get ready() {
    return this.valid && this.armed && !this.start && this.angle >= 160 &&
      !!this.baseline;
  }

  lose(reason = 'Tracking lost. Return to standing in frame.') {
    this.valid = false;
    this.cue = reason;
    this.filter = this.start = this.dwell = undefined;
    this.neutral = undefined;
    this.bottom = this.ascending = this.armed = false;
    this.fresh = 0;
    this.angle = NaN;
    this.samples = [];
    if (!this.baseline) this.side = undefined;
  }

  observe(frame: PoseFrame, now: number) {
    this.completedCycle = undefined;
    if (!Number.isFinite(frame.time) || frame.id <= this.id || frame.time <= this.time) return false;
    const gap = frame.time - this.time;
    this.id = frame.id;
    this.time = frame.time;
    if (gap > 150) this.lose();
    if (frame.time > now || now - frame.time > 150 || !(frame.width > 0 && frame.height > 0)) {
      this.lose('Camera observations are delayed. Hold still while tracking recovers.');
      return false;
    }
    if (!frame.joints.length) {
      this.lose('No pose detected. Step back until your head and feet are visible.');
      return false;
    }
    const threshold = this.baseline ? .65 : .70;
    const names = ['shoulder', 'hip', 'knee', 'ankle'];
    const sides = [0, 1].map(side => [11, 23, 25, 27].map(i => frame.joints[i + side]));
    const inFrame = (joint: Joint | undefined) => joint &&
      joint.x >= 0 && joint.x <= 1 && joint.y >= 0 && joint.y <= 1;
    const confidence = sides.map(joints => Math.min(...joints.map(joint =>
      inFrame(joint) && Number.isFinite(joint.visibility) ? joint.visibility : 0)));
    const best = confidence[1] > confidence[0] ? 1 : 0;
    let side = this.side ?? best;
    this.confidence = confidence;
    if (!this.baseline && confidence[side] < threshold && confidence[best] >= threshold) {
      this.lose();
      side = best;
    }
    if (confidence[side] < threshold) {
      const label = side === 0 ? 'left' : 'right';
      const outside = sides[side].findIndex(joint => !inFrame(joint));
      const uncertain = sides[side].findIndex(joint => !(joint.visibility >= threshold));
      this.lose(outside >= 0
        ? 'Keep your ' + label + ' ' + names[outside] + ' in frame.'
        : 'Low visibility at your ' + label + ' ' + names[uncertain] + '. Try better lighting or a slightly different angle.');
      return false;
    }
    this.side = side;
    const alpha = 1 - Math.exp(-gap / 55);
    const points = sides[side].map((j, i) => {
      const x = j.x * frame.width;
      const y = j.y * frame.height;
      const old = this.filter?.[i];
      return old ? {x: old.x + alpha * (x - old.x), y: old.y + alpha * (y - old.y)} : {x, y};
    });
    this.filter = points;
    const [shoulder, hip, knee, ankle] = points;
    const angle = kneeAngle(hip, knee, ankle);
    const length = distance(hip, knee) + distance(knee, ankle);
    if (!Number.isFinite(angle)) {
      this.lose('Cannot measure the knee angle. Keep your hip, knee and ankle visible.');
      return false;
    }
    this.angle = angle;
    this.valid = true;
    this.fresh++;
    if (!this.baseline) {
      this.cue = 'Stand tall and hold for calibration';
      const origin = this.samples[0];
      if (angle < 160 || shoulder.y >= hip.y) {
        this.samples = [];
        this.cue = 'Stand tall to calibrate. Keep your visible leg straight.';
      } else if (origin && (distance(ankle, origin.ankle) > .10 * origin.length)) {
        this.samples = [];
        this.cue = 'Hold still to calibrate. Keep your feet and camera in place.';
      } else {
        this.samples.push({t: frame.time, hip: hip.y, ankle, length});
        this.cue = 'Calibrating. Keep standing still.';
      }
      if (this.samples.length >= 20 && frame.time - this.samples[0].t >= 2000) {
        this.baseline = {hip: median(this.samples.map(s => s.hip)), length: median(this.samples.map(s => s.length)),
          ankle: {x: median(this.samples.map(s => s.ankle.x)), y: median(this.samples.map(s => s.ankle.y))}};
        this.samples = [];
      }
      return false;
    }
    const baseline = this.baseline;
    // Projection changes as the limbs bend. Use the last neutral stance
    // as the cycle origin and keep calibrated scale fixed through the cycle.
    const origin = this.start ?? this.neutral;
    const drop = origin ? (hip.y - origin.hip) / baseline.length - (ankle.y - origin.ankle.y) / baseline.length : 0;
    const top = angle >= 160 && shoulder.y < hip.y && (!this.start || drop <= .10);
    const held = (condition: boolean, ms: number) => {
      this.dwell = condition ? this.dwell ?? frame.time : undefined;
      return this.dwell !== undefined && frame.time - this.dwell >= ms;
    };
    if (!this.armed) {
      this.cue = 'Stand tall to get ready';
      if (this.fresh >= 3 && held(top, 200)) {
        this.armed = true;
        this.standingAngle = angle;
        this.neutral = {hip:hip.y, ankle};
        this.dwell = undefined;
        this.cue = 'Ready. Lower when comfortable.';
      }
      return false;
    }
    if (!this.start) {
      if (top) {
        this.neutral = {hip:hip.y, ankle};
        this.standingAngle = angle;
        if (this.cue !== 'Rep counted' && this.cue !== 'Cycle too short') this.cue = 'Ready. Lower when comfortable.';
      }
      if (this.neutral && !top && (angle < 145 || drop > .08)) {
        this.start = {t: frame.time, angle: this.standingAngle, ...this.neutral};
        this.cue = 'Lower';
      }
      return false;
    }
    const duration = frame.time - this.start.t;
    const traveled = distance(ankle, this.start.ankle) > .24 * baseline.length;
    if (duration > 15000 || traveled || (top && !this.bottom)) {
      this.start = this.dwell = undefined;
      this.bottom = this.ascending = this.armed = false;
      this.cue = traveled ? 'Rep incomplete. Keep your feet in place during the squat.' :
        duration > 15000 ? 'Cycle timed out. Stand tall to retry.' : 'Required range not reached';
      return false;
    }
    if (!this.bottom && held(angle <= 105 && this.start.angle - angle >= 50 && drop >= .15, 120)) {
      this.bottom = true;
      this.dwell = undefined;
      this.cue = 'Return to standing';
    }
    if (this.bottom && angle > 115) this.ascending = true;
    if (this.ascending && held(top, 200)) {
      const startedAt = this.start.t;
      this.start = this.dwell = undefined;
      this.bottom = this.ascending = false;
      this.standingAngle = angle;
      if (duration < 1500) {
        this.cue = 'Cycle too short';
        return false;
      }
      this.completedCycle = {start: startedAt, end: frame.time};
      this.count++;
      this.cue = 'Rep counted';
      return true;
    }
    return false;
  }
}
