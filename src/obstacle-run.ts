import {COUNTDOWN_MS, ROUND_MS} from './round';
import {TACTICAL_RULES} from './tactical';
import {kneeAngle, type PoseFrame} from './squat';

export const ARCADE_RULES = 'obstacle-run-v1';
export type Lane = -1 | 0 | 1;
type Action = 'step' | 'duck';
export type Slot = {id: number; lane: Lane; action: Action; cue: number; impact: number};
const route: readonly Lane[] = [-1, 0, 1, 1, 0, -1, -1, 0, 1, 0, 0, -1, 0, 1, 1, 0, -1];
export const COURSE: readonly Slot[] = route.map((lane, id) => ({
  id, lane, action: [3, 6, 10, 14].includes(id) ? 'duck' : 'step',
  cue: 1500 + id * 2500, impact: 3000 + id * 2500,
}));
export const RAPID_RULES = 'rapid-dodge-v1';
const rapidRoute: readonly Lane[] = [-1, 0, 1, 1, 0, -1, -1, 0, 1];
export const RAPID_COURSE: readonly Slot[] = rapidRoute.map((lane, id) => ({
  id, lane, action: id === 3 || id === 6 ? 'duck' : 'step',
  cue: 1500 + id * 3000, impact: 3000 + id * 3000,
}));
export const OBSTACLE_PROFILE = {id: ARCADE_RULES, duration: ROUND_MS, course: COURSE};
export const RAPID_PROFILE = {id: RAPID_RULES, duration: 30000, course: RAPID_COURSE};
const tacticalRoute: readonly Lane[] = [-1,0,1,0,-1,0,1,0,0,-1,0,1,0,0,-1,0,1];
export const TACTICAL_PROFILE = {id: TACTICAL_RULES, duration: ROUND_MS, course: tacticalRoute.map((lane,id): Slot => ({
  id,lane,action:id===8 || id===13 ? 'duck' : 'step',cue:1500+2500*id,impact:3000+2500*id,
}))};
export const SLOT_POINTS = 100;
const FRESH_MS = 150;
const SETTLE_MS = 150;
const CENTER = .12;
const PLANTED_CENTER_HIP = .16;
const PLANTED_CENTER_FEET = .08;
const STANCE_DRIFT = .06;
const UPRIGHT_HIP = .09;
const UPRIGHT_SHOULDER = .12;
const STANDING_KNEE_CHANGE = 15;
const jointNames = ['left shoulder','right shoulder','left hip','right hip','left knee','right knee','left ankle','right ankle'];
const JOINTS = [11, 12, 23, 24, 25, 26, 27, 28] as const;
type Point = {x: number; y: number};
type Pose = {
  hip: Point; shoulder: Point; ankles: [number, number]; feet: number;
  knee: [number, number]; length: number; width: number;
};
export type Observation = Pose & {time: number; lane: Lane | null; upright: boolean; settled: boolean};
const mean = (a: number, b: number) => (a + b) / 2;
const middle = (a: Point, b: Point) => ({x: mean(a.x, b.x), y: mean(a.y, b.y)});
const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const median = (values: number[]) => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)];

export function entryLane(x: number): Lane | null {
  if (Math.abs(x) <= CENTER) return 0;
  if (Math.abs(x) >= .24 && Math.abs(x) <= .55) return x < 0 ? -1 : 1;
  return null;
}

function measure(points: Point[]): Pose {
  const [sl, sr, hl, hr, kl, kr, al, ar] = points;
  return {
    hip: middle(hl, hr), shoulder: middle(sl, sr), ankles: [al.x, ar.x], feet: mean(al.x, ar.x),
    knee: [kneeAngle(hl, kl, al), kneeAngle(hr, kr, ar)],
    length: mean(length(hl, kl) + length(kl, al), length(hr, kr) + length(kr, ar)),
    width: length(sl, sr),
  };
}

export class ArcadeTracking {
  calibration: Pose | null = null;
  visible = false;
  latest: Observation | null = null;
  visualLane: Lane | null = null;
  message = 'Face the camera with both feet visible.';
  private previousId = -1;
  private previousTime = -Infinity;
  private filtered?: Point[];
  private neutral: (Pose & {time: number})[] = [];
  private stableSince = 0;
  private stableOrigin?: Pose;
  private uprightSince?: number;
  private confidence: Record<string,number | null> = {};
  private reading: Record<string,unknown> = {};
  private gate = 'waiting';
  private transitions: {time:number; from:string; to:string; checks:Record<string,unknown>}[] = [];

  private setGate(gate: string, message: string) {
    if (this.gate !== gate) {
      this.transitions = [...this.transitions.slice(-23), {time:this.previousTime,from:this.gate,to:gate,checks:this.reading}];
      this.gate = gate;
    }
    this.message = message;
  }

  diagnostics() {
    return {
      calibration: this.calibration ? 'complete' : 'collecting',
      readiness: this.gate,
      instruction: this.message,
      requiredJointConfidence: this.confidence,
      normalized: this.reading,
      thresholds: {centerHip: CENTER, plantedCenterHip: PLANTED_CENTER_HIP, plantedCenterFeet: PLANTED_CENTER_FEET, plantedAnkleDrift: STANCE_DRIFT, uprightHip: UPRIGHT_HIP,
        uprightShoulder: UPRIGHT_SHOULDER, standingKneeChange: STANDING_KNEE_CHANGE, settleMs: SETTLE_MS,
        observationAgeMs: FRESH_MS, calibrationVisibility: .70, liveVisibility: .65,
        stepHip: .20, stepFeet: .14, stepAnkle: .16, duckHip: .15, duckShoulder: .18, duckKneeChange: 25},
      transitions: this.transitions,
    };
  }

  /** Share of the standing calibration collected so far. Display only. */
  get progress() {
    if (this.calibration) return 1;
    const first = this.neutral[0];
    return first ? Math.min(this.neutral.length / 20, (this.previousTime - first.time) / 2000, 1) : 0;
  }

  get ready() { return this.latest?.lane === 0 && this.latest.settled && this.latest.upright; }

  lose(message = 'Tracking lost. Stand upright when you are back in view.') {
    this.visible = false;
    this.latest = null;
    this.visualLane = null;
    this.filtered = undefined;
    this.neutral = [];
    this.stableOrigin = undefined;
    this.uprightSince = undefined;
    this.reading = {};
    this.setGate('tracking-unavailable', message);
  }

  observe(frame: PoseFrame, now: number): Observation | null | undefined {
    if (frame.id <= this.previousId || frame.time <= this.previousTime) return undefined;
    const elapsed = frame.time - this.previousTime;
    this.previousId = frame.id;
    this.previousTime = frame.time;
    if (elapsed > FRESH_MS) this.lose();
    const confidence = this.calibration ? .65 : .70;
    const points = JOINTS.map(id => frame.joints[id]);
    this.confidence = Object.fromEntries(points.map((joint,i) =>
      [jointNames[i], Number.isFinite(joint?.visibility) ? joint.visibility : null]));
    if (now - frame.time > FRESH_MS || frame.time > now || frame.width <= 0 || frame.height <= 0) {
      this.lose('Camera frames are delayed. Hold still while tracking recovers.');
      return null;
    }
    const missing = points.findIndex(joint => !joint || !(joint.x >= 0 && joint.x <= 1 &&
      joint.y >= 0 && joint.y <= 1 && joint.visibility >= confidence));
    if (missing >= 0) {
      this.lose(missing >= 6 ? 'Keep both feet visible. Step back or tilt the camera down slightly.' :
        'Keep your ' + jointNames[missing] + ' visible. Face the camera and improve the light if needed.');
      this.setGate('visibility-' + jointNames[missing],this.message);
      return null;
    }
    const alpha = this.filtered ? -Math.expm1(-elapsed / 55) : 1;
    this.filtered = points.map((joint, i) => {
      const x = (1 - joint.x) * frame.width;
      const y = joint.y * frame.height;
      const old = this.filtered?.[i];
      return old ? {x: old.x + alpha * (x - old.x), y: old.y + alpha * (y - old.y)} : {x, y};
    });
    const pose = measure(this.filtered);
    if (!pose.knee.every(Number.isFinite) || pose.length < 1) {
      this.lose('Face the camera and keep your whole body in view.');
      return null;
    }
    this.visible = true;
    const time = frame.time;
    if (!this.calibration) {
      this.setGate('calibrating','Calibrating. Face forward and hold briefly.');
      const first = this.neutral[0];
      if (Math.min(...pose.knee) < 150 || pose.width < .16 * pose.length || pose.shoulder.y >= pose.hip.y) {
        this.neutral = [];
        this.setGate(Math.min(...pose.knee)<150 ? 'calibration-knee' : 'calibration-facing',
          Math.min(...pose.knee)<150 ? 'Stand comfortably upright to calibrate.' : 'Face the camera squarely.');
        this.reading = {kneeAngles:pose.knee,shoulderWidth:pose.width/pose.length};
        return null;
      }
      if (first && Math.max(...pose.ankles.map((x, i) => Math.abs(x - first.ankles[i]))) > .12 * first.length) {
        this.neutral = [];
        this.setGate('calibration-stillness','Keep both feet planted and hold briefly.');
      }
      this.neutral.push({...pose, time});
      this.reading = {kneeAngles:pose.knee,standingSamples:this.neutral.length,standingMs:time-this.neutral[0].time};
      if (this.neutral.length < 20 || time - this.neutral[0].time < 2000) return null;
      const samples = this.neutral;
      this.calibration = {
        hip: {x: median(samples.map(p => p.hip.x)), y: median(samples.map(p => p.hip.y))},
        shoulder: {x: median(samples.map(p => p.shoulder.x)), y: median(samples.map(p => p.shoulder.y))},
        ankles: [median(samples.map(p => p.ankles[0])), median(samples.map(p => p.ankles[1]))],
        feet: median(samples.map(p => p.feet)), knee: [median(samples.map(p => p.knee[0])), median(samples.map(p => p.knee[1]))],
        length: median(samples.map(p => p.length)), width: median(samples.map(p => p.width)),
      };
      this.neutral = [];
    }
    const base = this.calibration;
    const x = (pose.hip.x - base.hip.x) / base.length;
    const feet = (pose.feet-base.feet)/base.length;
    const lane = Math.abs(x)<=PLANTED_CENTER_HIP && Math.abs(feet)<=PLANTED_CENTER_FEET ? 0 : entryLane(x);
    if (lane !== null) this.visualLane = lane;
    else if ((this.visualLane === -1 && x > -.16) || (this.visualLane === 1 && x < .16) ||
      (this.visualLane === 0 && Math.abs(x) >= .20) || Math.abs(x) > .65) this.visualLane = null;

    const hipDrop = (pose.hip.y-base.hip.y)/base.length;
    const shoulderDrop = (pose.shoulder.y-base.shoulder.y)/base.length;
    const ankles = pose.ankles.map((ankle,i)=>(ankle-base.ankles[i])/base.length);
    const neutral = Math.abs(hipDrop)<=UPRIGHT_HIP && Math.abs(shoulderDrop)<=UPRIGHT_SHOULDER &&
      pose.knee.every((angle,i)=>angle>=base.knee[i]-STANDING_KNEE_CHANGE);
    this.uprightSince = neutral ? this.uprightSince ?? time : undefined;
    if (!this.stableOrigin || lane !== this.latest?.lane || lane === null ||
      Math.max(...pose.ankles.map((ankle,i)=>Math.abs(ankle-this.stableOrigin!.ankles[i]))) > STANCE_DRIFT*base.length) {
      this.stableSince = time;
      this.stableOrigin = pose;
    }
    const settled = lane !== null && time-this.stableSince>=SETTLE_MS;
    const upright = this.uprightSince !== undefined && time-this.uprightSince>=SETTLE_MS;
    this.latest = {...pose,time,lane,settled,upright};
    this.reading = {classification:lane===null?'between lanes':lane===-1?'left':lane===1?'right':'center',
      hipX:x,hipDrop,shoulderDrop,feetX:feet,ankles,kneeAngles:pose.knee,baselineKneeAngles:base.knee,settled,upright};
    if (lane!==0) this.setGate(x<0?'left-of-center':'right-of-center',
      x<0?'Step slightly right toward your starting spot.':'Step slightly left toward your starting spot.');
    else if (!neutral) this.setGate('not-upright','Stand up comfortably with your shoulders above your hips.');
    else if (!this.ready) this.setGate('settling','Keep both feet planted and hold briefly.');
    else this.setGate('ready','Calibration complete. Ready in center.');
    return this.latest;
  }
}

export function stepChecks(now: Observation, origin: Observation, base: Pose, lane: Lane) {
  const scale = base.length;
  const direction = lane-origin.lane!;
  return {
    adjacent: Math.abs(direction)===1 && now.lane===lane,
    hipRelocated: (now.hip.x-origin.hip.x)/scale*direction>=.20,
    feetRelocated: (now.feet-origin.feet)/scale*direction>=.14,
    ankleRelocated: now.ankles.some((ankle,i)=>(ankle-origin.ankles[i])/scale*direction>=.16),
    feetInLane: Math.abs((now.feet-base.feet)/scale-lane*.35)<=.20,
    balanced: Math.abs(now.hip.x-now.feet)<=.25*scale,
  };
}

export function duckChecks(now: Observation, origin: Observation, base: Pose, lane: Lane) {
  return {
    inLane: now.lane===lane,
    hipLowered: (now.hip.y-base.hip.y)/base.length>=.15,
    shouldersLowered: (now.shoulder.y-base.shoulder.y)/base.length>=.18,
    feetPlanted: Math.abs(now.feet-origin.feet)/base.length<.12,
    kneeBent: now.knee.some((angle,i)=>base.knee[i]-angle>=25),
  };
}

export class ArcadePractice {
  progress = {left:false,right:false,duck:false};
  private origin?: Observation;
  private hold?: {movement:keyof ArcadePractice['progress']; since:number};
  private last = -Infinity;
  diagnostic: Record<string,unknown> = {movement:'waiting for center'};

  observe(now: Observation | null, base: Pose | null) {
    if (!now || !base || now.time-this.last>FRESH_MS) {
      this.origin = this.hold = undefined;
      this.diagnostic = {movement:'waiting for a fresh centered stance'};
    }
    if (!now || !base) return;
    this.last = now.time;
    if (now.lane===0 && now.settled && now.upright) {
      this.origin = now;
      this.hold = undefined;
      this.diagnostic = {movement:'ready in center'};
      return;
    }
    if (!this.origin) return;
    const movement = now.lane===-1 ? 'left' : now.lane===1 ? 'right' : 'duck';
    const checks = movement==='duck' ? duckChecks(now,this.origin,base,0) :
      stepChecks(now,this.origin,base,movement==='left'?-1:1);
    this.diagnostic = {movement,checks};
    if (!Object.values(checks).every(Boolean)) {
      this.hold = undefined;
      return;
    }
    if (this.hold?.movement!==movement) this.hold = {movement,since:now.time};
    if (now.time-this.hold.since<100) return;
    if (!this.progress[movement]) this.progress = {...this.progress,[movement]:true};
    this.origin = this.hold = undefined;
    this.diagnostic = {movement:'accepted '+movement};
  }
}

export type SlotResult = {slot: Slot; success: boolean; startedAt?: number; attack?: string; observed: boolean};
export class ObstacleRun {
  readonly start: number;
  readonly end: number;
  readonly results: SlotResult[] = [];
  score = 0;
  private origin?: Observation;
  private last?: Observation;
  private heldSince?: number;
  private began?: number;
  private qualified = false;
  private opened = false;
  private windowObserved = false;
  private movement?: {action:Action;lane:Lane;checks:Record<string,boolean>};
  diagnostics() { return {slot:this.next?.id ?? null, movement:this.movement, heldSince:this.heldSince ?? null, qualified:this.qualified}; }
  private replacements = new Map<number,{id:string; lane:Lane}>();

  constructor(now: number, private base: Pose, readonly profile = OBSTACLE_PROFILE) {
    this.start = now + COUNTDOWN_MS;
    this.end = this.start + profile.duration;
  }

  slotAt(index: number): Slot | undefined {
    const slot = this.profile.course[index];
    const attack = this.replacements.get(index);
    return slot && attack ? {...slot,lane:attack.lane} : slot;
  }

  get next() { return this.slotAt(this.results.length); }

  hasReplacement(index: number) { return this.replacements.has(index); }

  installReplacement(index: number, id: string, lane: Lane, now: number) {
    const existing = this.replacements.get(index);
    if (existing) return existing.id===id && existing.lane===lane;
    const slot = this.profile.course[index];
    const before = this.profile.course[index-1], after = this.profile.course[index+1];
    if (this.profile.id!==TACTICAL_RULES || !slot || slot.action!=='step' || slot.lane===0 || lane!==-slot.lane ||
        before?.lane!==0 || before.action!=='step' || after?.lane!==0 || after.action!=='step' ||
        now>=this.start+slot.cue || index<this.results.length) return false;
    this.replacements.set(index,{id,lane});
    return true;
  }

  observe(observation: Observation | null, time: number) {
    this.advance(time, false);
    if (!observation) {
      this.windowObserved = false;
      this.movement = undefined;
      this.last = undefined;
      this.origin = undefined;
      this.qualified = false;
      this.tick(time);
      return;
    }
    if (this.last && time - this.last.time > FRESH_MS) {
      this.windowObserved = false;
      this.origin = undefined;
      this.qualified = false;
    }
    this.last = observation;
    const slot = this.next;
    const origin = this.origin;
    if (!slot || !origin || time < this.start + slot.cue || time > this.start + slot.impact) {
      this.tick(time);
      return;
    }
    const now = observation;
    const base = this.base;
    const scale = base.length;
    const h = (now.hip.y - base.hip.y) / scale;
    const dx = (now.hip.x - origin.hip.x) / scale;
    if (slot.action === 'step') {
      const direction = slot.lane - origin.lane!;
      if (Math.abs(direction) === 1 && dx * direction > .05) this.began ??= time;
    } else if (h > .08) this.began ??= time;
    const checks = slot.action === 'step' ? stepChecks(now,origin,base,slot.lane) : duckChecks(now,origin,base,slot.lane);
    const qualifies = Object.values(checks).every(Boolean);
    this.movement = {action:slot.action,lane:slot.lane,checks};
    if (qualifies && this.began !== undefined) {
      this.heldSince ??= time;
      this.qualified = time - this.heldSince >= 100;
    } else {
      this.heldSince = undefined;
      this.qualified = false;
    }
    this.tick(time);
  }

  tick(time: number) { this.advance(time, true); }

  private advance(time: number, inclusive: boolean) {
    while (this.next) {
      const slot = this.next;
      const impact = this.start + slot.impact;
      const cue = this.start + slot.cue;
      if (time < cue) return;
      if (!this.opened) {
        this.opened = true;
        const last = this.last;
        this.windowObserved = !!last && last.time<=cue && cue-last.time<=FRESH_MS;
        if (last && last.time <= cue && cue - last.time <= FRESH_MS && last.settled && last.upright &&
          (slot.action === 'step' ? last.lane !== slot.lane : last.lane === slot.lane)) this.origin = last;
      }
      if (time < impact || (!inclusive && time === impact)) return;
      const success = this.qualified && !!this.last && this.last.time <= impact && impact - this.last.time <= FRESH_MS;
      const attack = this.replacements.get(slot.id)?.id;
      const observed = this.windowObserved && (!attack || this.origin?.lane===0) && !!this.last && this.last.time<=impact && impact-this.last.time<=FRESH_MS;
      this.results.push({slot, success, startedAt: success ? this.began : undefined, attack, observed});
      if (success) this.score += attack ? 150 : SLOT_POINTS;
      this.origin = undefined;
      this.movement = undefined;
      this.heldSince = this.began = undefined;
      this.qualified = this.opened = false;
    }
  }
}
