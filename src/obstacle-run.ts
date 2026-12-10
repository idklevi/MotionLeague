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
const JOINTS = [11, 12, 23, 24, 25, 26, 27, 28] as const;
type Point = {x: number; y: number};
type Pose = {
  hip: Point; shoulder: Point; ankles: [number, number]; feet: number;
  knee: [number, number]; length: number; width: number;
};
type Observation = Pose & {time: number; lane: Lane | null; upright: boolean; settled: boolean};
const mean = (a: number, b: number) => (a + b) / 2;
const middle = (a: Point, b: Point) => ({x: mean(a.x, b.x), y: mean(a.y, b.y)});
const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const median = (values: number[]) => [...values].sort((a,b) => a-b)[Math.floor(values.length / 2)];

export function entryLane(x: number): Lane | null {
  if (Math.abs(x) <= .12) return 0;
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

  get ready() { return this.latest?.lane === 0 && this.latest.settled && this.latest.upright; }

  lose(message = 'Tracking lost. Stand upright when you are back in view.') {
    this.latest = null;
    this.visualLane = null;
    this.filtered = undefined;
    this.neutral = [];
    this.stableOrigin = undefined;
    this.uprightSince = undefined;
    this.message = message;
  }

  observe(frame: PoseFrame, now: number): Observation | null | undefined {
    if (frame.id <= this.previousId || frame.time <= this.previousTime) return undefined;
    const elapsed = frame.time - this.previousTime;
    this.previousId = frame.id;
    this.previousTime = frame.time;
    if (elapsed > FRESH_MS) this.lose();
    const confidence = this.calibration ? .65 : .70;
    const points = JOINTS.map(id => frame.joints[id]);
    if (now - frame.time > FRESH_MS || frame.time > now || frame.width <= 0 || frame.height <= 0 ||
      points.some(joint => !joint || joint.x < 0 || joint.x > 1 || joint.y < 0 || joint.y > 1 ||
        !Number.isFinite(joint.x) || !Number.isFinite(joint.y) || !(joint.visibility >= confidence))) {
      this.lose('Show both shoulders, hips, knees and feet. Step back or improve lighting.');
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
    if (!pose.knee.every(Number.isFinite) || pose.length < 1 || pose.width < 1 || pose.shoulder.y >= pose.hip.y) {
      this.lose('Face the camera and keep your whole body in view.');
      return null;
    }
    const time = frame.time;
    if (!this.calibration) {
      this.message = 'Stand upright, facing forward, and hold still.';
      const first = this.neutral[0];
      if (Math.min(...pose.knee) < 155 || pose.width < .16 * pose.length) {
        this.neutral = [];
        return null;
      }
      if (first && (length(first.hip, pose.hip) > .04 * first.length ||
        Math.max(...pose.ankles.map((x, i) => Math.abs(x - first.ankles[i]))) > .04 * first.length ||
        Math.abs(pose.width / first.width - 1) > .12)) this.neutral = [];
      this.neutral.push({...pose, time});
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
    if (Math.abs(pose.width / base.width - 1) > .26 || Math.abs(pose.length / base.length - 1) > .28) {
      this.lose('Framing changed. Face forward or reset the camera to recalibrate.');
      return null;
    }
    const x = (pose.hip.x - base.hip.x) / base.length;
    const lane = entryLane(x);
    if (lane !== null) this.visualLane = lane;
    else if ((this.visualLane === -1 && x > -.16) || (this.visualLane === 1 && x < .16) ||
      (this.visualLane === 0 && Math.abs(x) >= .20) || Math.abs(x) > .65) this.visualLane = null;

    const neutral = Math.abs(pose.hip.y - base.hip.y) <= .07 * base.length &&
      Math.abs(pose.shoulder.y - base.shoulder.y) <= .10 * base.length;
    this.uprightSince = neutral ? this.uprightSince ?? time : undefined;
    if (!this.stableOrigin || lane !== this.latest?.lane || lane === null ||
      Math.abs(pose.hip.x - this.stableOrigin.hip.x) > .05 * base.length ||
      Math.max(...pose.ankles.map((x, i) => Math.abs(x - this.stableOrigin!.ankles[i]))) > .05 * base.length) {
      this.stableSince = time;
      this.stableOrigin = pose;
    }
    this.latest = {...pose, time, lane,
      settled: lane !== null && time - this.stableSince >= 150,
      upright: this.uprightSince !== undefined && time - this.uprightSince >= 150};
    this.message = this.ready ? 'Ready in center.' : 'Return to center and stand upright to get ready.';
    return this.latest;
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
    const s = (now.shoulder.y - base.shoulder.y) / scale;
    const dx = (now.hip.x - origin.hip.x) / scale;
    const feet = (now.feet - origin.feet) / scale;
    let qualifies = false;
    if (slot.action === 'step') {
      const direction = slot.lane - origin.lane!;
      if (Math.abs(direction) === 1 && dx * direction > .05) this.began ??= time;
      qualifies = Math.abs(direction) === 1 && now.lane === slot.lane &&
        dx * direction >= .20 && feet * direction >= .14 &&
        now.ankles.some((ankle, i) => (ankle - origin.ankles[i]) / scale * direction >= .16) &&
        Math.abs((now.feet - base.feet) / scale - slot.lane * .35) <= .20 &&
        Math.abs(now.hip.x - now.feet) <= .25 * scale;
    } else {
      if (h > .08) this.began ??= time;
      qualifies = now.lane === slot.lane && h >= .15 && s >= .18 && Math.abs(feet) < .12 &&
        now.knee.some((angle, i) => base.knee[i] - angle >= 25);
    }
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
      this.heldSince = this.began = undefined;
      this.qualified = this.opened = false;
    }
  }
}
