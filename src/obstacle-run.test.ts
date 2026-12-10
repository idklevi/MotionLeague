import {expect, it} from 'vitest';
import {ArcadePractice, ArcadeTracking, COURSE, OBSTACLE_PROFILE, RAPID_PROFILE, ObstacleRun, entryLane} from './obstacle-run';
import type {Joint} from './squat';

const leg = 180;
function fixture(time: number, id: number, hip = 0, feet = hip, duck = 0, lean = false, hand = false) {
  const joints: Joint[] = [];
  const point = (i: number, x: number, y: number, visibility = .99) => {
    joints[i] = {x: 1 - x / 640, y: y / 480, visibility};
  };
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1;
    point(11+i, 320 + hip + side*35, 100 + duck*45 + (lean ? 36 : 0));
    point(23+i, 320 + hip + side*22, 200 + duck*32);
    point(25+i, 320 + (hip+feet)/2 + side*(22+duck*42), 290 + duck*8);
    point(27+i, 320 + feet + side*22, 380);
    point(15+i, hand ? 540 : 320 + side*50, hand ? 75 : 200);
  }
  return {id, time, width: 640, height: 480, joints};
}
function setup(profile = OBSTACLE_PROFILE) {
  const tracker = new ArcadeTracking();
  let id = 0;
  for (let t = 0; t <= 2350; t += 50) tracker.observe(fixture(t, ++id), t);
  expect(tracker.ready).toBe(true);
  const run = new ObstacleRun(2350, tracker.calibration!, profile);
  const observe = (elapsed: number, hip = 0, feet = hip, duck = 0, failure?: 'lost'|'stale'|'lean'|'hand') => {
    const t = run.start + elapsed;
    const frame = fixture(t, ++id, hip, feet, duck, failure === 'lean', failure === 'hand');
    if (failure === 'lost') frame.joints[27].visibility = .4;
    const result = tracker.observe(frame, t + (failure === 'stale' ? 151 : 0));
    if (result !== undefined) run.observe(result, t);
  };
  return {tracker, run, observe};
}

it('matches all scheduled impacts and actions, including 13 steps, 4 ducks and max 1700', () => {
  expect(COURSE.map(s => s.impact)).toEqual(Array.from({length:17}, (_,i) => 3000+i*2500));
  expect(COURSE.map(s => [s.lane, s.action === 'duck'])).toEqual([
    [-1,false],[0,false],[1,false],[1,true],[0,false],[-1,false],[-1,true],[0,false],[1,false],
    [0,false],[0,true],[-1,false],[0,false],[1,false],[1,true],[0,false],[-1,false],
  ]);
  expect(COURSE.every(s => s.cue === s.impact - 1500)).toBe(true);
  const {run} = setup();
  expect(run.end - run.start).toBe(45000);
  expect(run.start).toBe(5350);
  expect(run.next?.id).toBe(0);
  run.tick(run.start + 2999);
  expect(run.results).toHaveLength(0);
  run.tick(run.end);
  expect(run.results).toHaveLength(17);
  expect(run.score).toBe(0);
});

it('scores a full fixture course once at different render cadences', () => {
  for (const renderHz of [30, 60, 120]) {
    const {run, observe, tracker} = setup();
    let oldLane = 0, nextRender = -2900;
    for (let t = -2900; t <= 45000; t += 50) {
      while (nextRender < t) {
        run.tick(run.start + nextRender);
        nextRender += 1000/renderHz;
      }
      const slot = COURSE.find(item => t >= item.cue && t <= item.impact);
      const previous = COURSE.filter(item => item.impact <= t).at(-1);
      oldLane = previous?.lane ?? 0;
      const progress = slot ? Math.min(1, Math.max(0, (t - slot.cue - 100)/400)) : 0;
      const x = (slot?.action === 'step' ? oldLane + (slot.lane - oldLane)*progress : oldLane) * .35 * leg;
      observe(t, x, x, slot?.action === 'duck' ? progress : 0);
    }
    expect(run.results.filter(x => !x.success).map(x => x.slot.id)).toEqual([]);
    expect(run.score).toBe(1700);
    expect(tracker.visualLane).toBe(-1);
    run.tick(run.end + 1000);
    expect(run.results).toHaveLength(17);
    expect(run.score).toBe(1700);
    expect(new ObstacleRun(run.end, tracker.calibration!).score).toBe(0);
  }
});

it.each(['stationary','lean','hand','camp','stale','lost','late','gap'] as const)('rejects %s on the first step', mode => {
  const {run, observe} = setup();
  for (let t = -2900; t < 3050; t += 50) {
    if (mode === 'gap' && t >= 2800 && t < 3000) continue;
    const full = mode === 'camp' ? t >= 650 : mode === 'late' ? t >= 3000 : t >= 1800;
    let hip = full ? -.35*leg : 0;
    if (mode === 'stationary' || mode === 'hand') hip = 0;
    const feet = mode === 'lean' ? 0 : hip;
    observe(t, hip, feet, 0, mode === 'hand' ? 'hand' :
      t >= 2800 && (mode === 'lost' || mode === 'stale') ? mode : undefined);
  }
  expect(run.results[0]?.success).toBe(false);
  expect(run.score).toBe(0);
});

it('requires lane entry bounds and rejects direct cross-lane catchup', () => {
  expect([-.56,-.55,-.24,-.23,-.12,.12,.13,.24,.55,.56].map(entryLane))
    .toEqual([null,-1,-1,null,0,0,null,1,1,null]);
  const {run, observe} = setup();
  for (let t = -2900; t <= 3000; t += 50) observe(t, (t < 1650 ? .35 : -.35)*leg);
  expect(run.results[0]?.success).toBe(false);
});

it.each(['head bob','duck early','stand early','shift feet','tracking loss'] as const)('rejects %s at the first overhead slot', mode => {
  const {run, observe} = setup();
  for (let t = -2900; t <= 10500; t += 50) {
    const duck = mode === 'duck early' ? t >= 8400 : t >= 9300 && (mode !== 'stand early' || t < 10150);
    const x = t >= 6800 ? .35*leg : 0;
    observe(t, x, x + (mode === 'shift feet' && duck ? 27 : 0), mode !== 'head bob' && duck ? 1 : 0,
      mode === 'head bob' && duck ? 'lean' : mode === 'tracking loss' && t >= 10200 ? 'lost' : undefined);
  }
  expect(run.results[3]?.success).toBe(false);
});

it('does not award when tracking becomes invalid at impact', () => {
  const {run, observe} = setup();
  for (let t = -2900; t <= 3000; t += 50) {
    const x = t >= 1800 ? -.35*leg : 0;
    observe(t, x, x, 0, t === 3000 ? 'lost' : undefined);
  }
  expect(run.results[0]?.success).toBe(false);
});

it('runs the distinct 30-second Rapid Dodge course with nine awards and a 900-point ceiling', () => {
  const {run, observe} = setup(RAPID_PROFILE);
  const course = RAPID_PROFILE.course;
  expect(course.map(s => s.impact)).toEqual([3000,6000,9000,12000,15000,18000,21000,24000,27000]);
  expect(course.filter(s => s.action === 'duck').map(s => s.id)).toEqual([3,6]);
  expect(run.end-run.start).toBe(30000);
  for (let t = -2900; t <= 30000; t += 50) {
    const slot = course.find(item => t >= item.cue && t <= item.impact);
    const lane = course.filter(item => item.impact <= t).at(-1)?.lane ?? 0;
    const progress = slot ? Math.min(1, Math.max(0, (t-slot.cue-100)/400)) : 0;
    const x = (slot?.action === 'step' ? lane + (slot.lane-lane)*progress : lane) * .35 * leg;
    observe(t,x,x,slot?.action === 'duck' ? progress : 0);
  }
  run.tick(run.end+1000);
  expect(run.results.map(result => result.success)).toEqual(Array(9).fill(true));
  expect(run.score).toBe(900);
});

it('reproduces valid poses with a closed readiness gate and identifies its cause', () => {
  const {tracker} = setup();
  for (let i=0;i<20;i++) expect(tracker.observe(fixture(2400+i*50,100+i,40),2400+i*50)).not.toBeNull();
  expect(tracker.ready).toBe(false);
  expect(tracker.diagnostics().readiness).toBe('right-of-center');
  expect(tracker.message).toContain('Step slightly left');
  for (let i=0;i<20;i++) tracker.observe(fixture(3400+i*50,120+i),3400+i*50);
  expect(tracker.ready).toBe(true);
  const obscured=fixture(4400,140);
  obscured.joints[28].visibility=.5;
  expect(tracker.observe(obscured,4400)).toBeNull();
  expect(tracker.diagnostics().readiness).toBe('visibility-right ankle');
  expect(tracker.ready).toBeFalsy();
});

it.each([.65,1,1.18])('calibrates a planted player at scale %d with slow sway and a tilted projection', scale=>{
  const tracker=new ArcadeTracking();
  let id=0;
  for(let t=0;t<4500;t+=33){
    const shifted = t<2450 ? 0 : Math.min(26,(t-2450)/35);
    const frame=fixture(t,++id,shifted,0);
    frame.joints=frame.joints.map((joint,i)=>({
      x:.58+(joint.x-.5)*scale+(joint.y-.5)*.035,
      y:.54+(joint.y-.5)*scale+(joint.x-.5)*.04+(i===11||i===12?Math.sin(t/300)*.009:0),
      visibility:joint.visibility,
    }));
    tracker.observe(frame,t);
  }
  expect(tracker.ready).toBe(true);
  expect(tracker.diagnostics().readiness).toBe('ready');
});

it('checks practice using scored displacement and rejects leaning, loss and planted feet',()=>{
  const {tracker}=setup();
  const practice=new ArcadePractice();
  let now=2350,id=100;
  function move(hip:number,feet:number,duck=0,lose=false) {
    for(let i=0;i<14;i++){
      now+=50;
      const frame=fixture(now,++id,hip,feet,duck);
      if(lose) frame.joints[28].visibility=.4;
      practice.observe(tracker.observe(frame,now)??null,tracker.calibration);
    }
  }
  move(0,0);
  move(-63,0);
  expect(practice.progress.left).toBe(false);
  move(0,0);
  move(-63,-63);
  expect(practice.progress.left).toBe(true);
  move(0,0);
  move(63,63);
  expect(practice.progress.right).toBe(true);
  move(0,0);
  move(0,0,1,true);
  expect(practice.progress.duck).toBe(false);
  move(0,0);
  move(0,0,1);
  expect(practice.progress.duck).toBe(true);
});

it('keeps the neutral reference through projected shoulder narrowing during a duck',()=>{
  const {tracker}=setup();
  const base=tracker.calibration;
  for(let i=0;i<30;i++){
    const now=2400+i*50;
    const depth=Math.min(1,i/10);
    const frame=fixture(now,100+i,0,0,depth);
    for(const index of [11,12]) frame.joints[index].x=.5+(frame.joints[index].x-.5)*(1-.4*depth);
    expect(tracker.observe(frame,now)).toBeTruthy();
    expect(tracker.calibration).toBe(base);
  }
  expect(tracker.ready).toBe(false);
  expect(tracker.visible).toBe(true);
});

it('recovers arcade practice after a hidden ankle during a gradual step', () => {
  const {tracker} = setup();
  const base = tracker.calibration;
  const practice = new ArcadePractice();
  let time = 2350;
  let id = 100;
  function move(from: number, to: number, occlude = false) {
    for (let i = 0; i < 28; i++) {
      time += 33;
      const hipProgress = Math.min(1, i / 12);
      const footProgress = Math.max(0, Math.min(1, (i - 3) / 14));
      const hip = from + (to - from) * hipProgress + Math.sin(i) * 1.3;
      const feet = from + (to - from) * footProgress;
      const frame = fixture(time, ++id, hip, feet);
      const hidden = occlude && i >= 9 && i <= 11;
      if (hidden) frame.joints[27].visibility = .4;
      const observation = tracker.observe(frame, time);
      expect(tracker.visible).toBe(!hidden);
      expect(tracker.calibration).toBe(base);
      practice.observe(observation ?? null, tracker.calibration);
    }
  }
  move(0, 0);
  move(0, -63, true);
  expect(practice.progress.left).toBe(false);
  move(-63, 0);
  expect(tracker.ready).toBe(true);
  move(0, -63);
  expect(practice.progress.left).toBe(true);
});
