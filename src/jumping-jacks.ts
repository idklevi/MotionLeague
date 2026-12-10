import {kneeAngle, type PoseFrame} from './squat';

export const JACKS_RULES = 'jumping-jacks-v1';
const joints = [11, 12, 15, 16, 23, 24, 25, 26, 27, 28] as const;
const jointLabels = ['left shoulder','right shoulder','left wrist','right wrist','left hip','right hip',
  'left knee','right knee','left ankle','right ankle'];
type Point = {x: number; y: number};
type Measurements = {width: number; torso: number; separation: number; wrists: [number, number]; center: number};
type State = 'unarmed' | 'closed' | 'opening' | 'open' | 'closing';
const FRESH_MS = 150;

function measure(points: Point[]): Measurements {
  const [sl,sr,wl,wr,hl,hr,,,al,ar] = points;
  return {
    width: Math.abs(sl.x - sr.x),
    torso: (hl.y + hr.y - sl.y - sr.y) / 2,
    separation: Math.abs(al.x - ar.x),
    wrists: [wl.y - sl.y, wr.y - sr.y],
    center: (hl.x + hr.x) / 2,
  };
}

export class JackProbe {
  cue = 'Face forward with your arms down and feet close.';
  valid = false;
  completedCycle?: {start: number; end: number};
  private state: State = 'unarmed';
  private id = -1;
  private time = -Infinity;
  private filtered?: Point[];
  private samples: Measurements[] = [];
  private calibrationStart = 0;
  private baseline?: Measurements;
  private closedSeparation = 0;
  private closedWrists: [number, number] = [0, 0];
  private movement: [number?, number?, number?] = [];
  private started = 0;
  private endpoint?: {time: number; count: number};
  private neutral = false;
  private current?: Measurements;
  private knees?: number[];
  private confidence: (number|null)[] = [];
  private rejection?: {
    time: number; reason: string; ankleSpan: number; requiredAnkleSpan: number;
    wrists: number[]; departureMs: (number | null)[];
  };

  diagnostics() {
    const now=this.current, base=this.baseline;
    return {
      calibration:base ? 'complete' : 'collecting',
      classification:this.state,
      readiness:this.ready ? 'ready' : this.cue,
      kneeAngles:this.knees,
      normalized:now && base ? {ankleSeparation:now.separation/base.width, hipX:(now.center-base.center)/base.width,
        wristHeights:now.wrists.map(y=>y/base.torso)} : null,
      requiredJointConfidence:Object.fromEntries(jointLabels.map((label,i)=>[label,this.confidence[i] ?? null])),
      lastMovementRejection:this.rejection ?? null,
      thresholds:{visibility:base ? .65 : .70, closedAnkles:1.1,openAnkles:1.6,
        minimumIncrease:.5,coordinationMs:400,ageMs:FRESH_MS},
    };
  }

  get ready() { return this.valid && this.state === 'closed' && this.neutral; }

  lose(message = 'Tracking lost. Return to arms down and feet close.') {
    this.valid = false;
    this.current = undefined;
    this.knees = undefined;
    this.neutral = false;
    this.filtered = undefined;
    this.samples = [];
    this.resetCycle();
    this.cue = message;
  }

  private resetCycle() {
    this.state = 'unarmed';
    this.movement = [];
    this.endpoint = undefined;
    this.completedCycle = undefined;
  }

  private held(condition: boolean, time: number, duration: number) {
    if (!condition) { this.endpoint = undefined; return false; }
    this.endpoint ??= {time, count: 0};
    this.endpoint.count++;
    return this.endpoint.count >= 3 && time - this.endpoint.time >= duration;
  }

  observe(frame: PoseFrame, now: number): boolean {
    this.completedCycle = undefined;
    if (!Number.isFinite(frame.time) || frame.id <= this.id || frame.time <= this.time) return false;
    const dt = frame.time - this.time;
    this.id = frame.id;
    this.time = frame.time;
    if (dt > FRESH_MS) this.lose();
    const raw = joints.map(index => frame.joints[index]);
    const confidence = this.baseline ? .65 : .70;
    this.confidence = raw.map(joint=>Number.isFinite(joint?.visibility) ? joint.visibility : null);
    if (frame.time > now || now - frame.time > FRESH_MS || !(frame.width > 0 && frame.height > 0)) {
      this.lose('Camera frame is delayed or unusable. Hold still while tracking recovers.');
      return false;
    }
    const missing = raw.findIndex(p => !p || !(p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1));
    const low = raw.findIndex(p => !(p?.visibility >= confidence));
    if (missing >= 0 || low >= 0) {
      this.lose(!frame.joints.length ? 'No pose detected. Step back into view.' : missing >= 0 ?
        'Keep your ' + jointLabels[missing] + ' in frame.' :
        'Low visibility at your ' + jointLabels[low] + '. Improve the lighting or face the camera.');
      return false;
    }
    const points = raw.map(p => ({x: p.x * frame.width, y: p.y * frame.height}));
    const instant = measure(points);
    this.current = instant;
    this.knees = [kneeAngle(points[4],points[6],points[8]),kneeAngle(points[5],points[7],points[9])];
    this.valid = true;
    if (!this.baseline) {
      if (!(instant.torso > 1 && instant.width >= instant.torso * .35)) {
        this.samples = [];
        this.cue = 'Face the camera to calibrate.';
        return false;
      }
      const upright = this.knees.every(angle=>angle>=155);
      if (!upright || instant.separation > instant.width * 1.1 || instant.wrists.some(y => y < instant.torso * .15)) {
        this.samples = [];
        this.cue = !upright ? 'Stand comfortably upright.' : instant.separation > instant.width * 1.1 ?
          'Bring your feet slightly closer together.' : 'Lower both arms beside you.';
        return false;
      }
      const first = this.samples[0];
      if (!first || Math.abs(instant.center - first.center) > .40 * first.width) {
        this.samples = [];
        this.calibrationStart = frame.time;
      }
      this.samples.push(instant);
      this.cue = 'Calibrating. Keep both feet planted briefly.';
      if (this.samples.length < 20 || frame.time - this.calibrationStart < 2000) return false;
      const median = (key: 'width' | 'torso') => this.samples.map(p => p[key]).sort((a,b) => a-b)[Math.floor(this.samples.length/2)];
      this.baseline = {...instant, width: median('width'), torso: median('torso')};
      this.samples = [];
    }
    const base = this.baseline;
    const alpha = this.filtered ? -Math.expm1(-dt / 55) : 1;
    this.filtered = points.map((p,i) => {
      const old = this.filtered?.[i];
      return old ? {x: old.x + alpha * (p.x-old.x), y: old.y + alpha * (p.y-old.y)} : p;
    });
    const pose = measure(this.filtered);
    const closed = (m: Measurements) => m.separation / base.width <= 1.1 &&
      m.wrists.every(y => y >= .15 * base.torso);
    const open = (m: Measurements) => m.separation / base.width >= Math.max(1.6,this.closedSeparation + .5) &&
      m.wrists.every(y => y <= -.05 * base.torso);
    this.valid = true;
    this.neutral = closed(pose) && closed(instant);
    const time = frame.time;
    const reject = (reason: string) => {
      this.rejection = {time,reason,ankleSpan:pose.separation/base.width,
        requiredAnkleSpan:Math.max(1.6,this.closedSeparation+.5),wrists:pose.wrists.map(y=>y/base.torso),
        departureMs:[0,1,2].map(index=>this.movement[index] === undefined ? null : this.movement[index]! - this.started)};
    };
    const rememberClosed = () => {
      this.closedSeparation = pose.separation / base.width;
      this.closedWrists = pose.wrists;
      this.movement = [];
    };
    if (this.state === 'unarmed') {
      this.cue = 'Lower your arms and bring your feet close.';
      if (this.held(this.neutral,time,150)) {
        this.state = 'closed';
        this.endpoint = undefined;
        rememberClosed();
        this.cue = 'Raise both arms and widen your stance.';
      }
    } else if (this.state === 'closed') {
      if (this.neutral) rememberClosed();
      else { this.state = 'opening'; this.started = time; }
    } else if (time - this.started > 10000) {
      reject('cycle-timeout');
      this.resetCycle();
      this.cue = 'Return to the starting position.';
    } else if (this.state === 'opening') {
      if (this.closedWrists[0] - pose.wrists[0] >= .18 * base.torso) this.movement[0] ??= time;
      if (this.closedWrists[1] - pose.wrists[1] >= .18 * base.torso) this.movement[1] ??= time;
      if (pose.separation / base.width - this.closedSeparation >= .22) this.movement[2] ??= time;
      const departures = this.movement.filter((t): t is number => t !== undefined);
      const earliest = Math.min(...departures);
      const coordinated = departures.length === 3 && Math.max(...departures) - earliest <= 400;
      if (!coordinated && time - earliest > 400) {
        reject('limbs-not-coordinated');
        this.resetCycle();
        this.cue = 'Move both arms and legs together.';
      } else if (this.held(coordinated && open(pose) && open(instant),time,100)) {
        this.state = 'open';
        this.endpoint = undefined;
        this.cue = 'Lower both arms and bring your feet together.';
      } else if (this.neutral) {
        reject('returned-before-opening-qualified');
        this.resetCycle();
        this.cue = 'Open both arms and legs together.';
      }
    } else {
      if (this.state === 'open' && (pose.separation / base.width < 1.45 ||
          pose.wrists.some(y => y > .04 * base.torso))) this.state = 'closing';
      if (this.state === 'closing' && this.held(this.neutral,time,150)) {
        this.state = 'closed';
        this.endpoint = undefined;
        if (time - this.started < 800) {
          reject('cycle-too-short');
          rememberClosed();
          this.cue = 'Use a controlled open and close.';
          return false;
        }
        rememberClosed();
        this.completedCycle = {start: this.started, end: time};
        this.cue = 'Rep counted';
        return true;
      }
    }
    return false;
  }
}
