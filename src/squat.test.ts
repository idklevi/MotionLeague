import {expect, it} from 'vitest';
import {kneeAngle, SquatProbe, type Joint} from './squat';

function setup(scale = 1, tilt = 0) {
  const probe = new SquatProbe();
  let time = 0;
  let id = 0;
  function hold(ms: number, pose: 'top' | 'bottom' | 'partial' | 'lost' | 'lean', stale = false, offset = 0) {
    const coords = {
      top: [[200, 80], [200, 180], [200, 280], [200, 380]],
      bottom: [[150, 160], [140, 290], [235, 290], [200, 380]],
      partial: [[165, 120], [165, 220], [223, 285], [200, 380]],
      lean: [[95, 130], [200, 180], [200, 280], [200, 380]],
      lost: [],
    }[pose];
    for (let elapsed = 0; elapsed < ms; elapsed += 50) {
      time += 50;
      const joints: Joint[] = [];
      coords.forEach(([x, y], i) => { joints[[11, 23, 25, 27][i]] = {x: .47 + ((x + offset) / 640 - .31) * scale + (y / 480 - .5) * tilt, y: .5 + (y / 480 - .5) * scale, visibility: .99}; });
      probe.observe({id: ++id, time, joints, width: 640, height: 480}, time + (stale ? 151 : 0));
    }
  }
  return {probe, hold};
}

it('rejects degenerate angles', () => {
  expect(kneeAngle({x: 0, y: 0}, {x: 0, y: 0}, {x: 1, y: 1})).toBeNaN();
});

it('counts one full rep and no duplicates at the top', () => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  hold(1700, 'bottom');
  expect(probe.count).toBe(0);
  hold(1400, 'top');
  expect(probe.count).toBe(1);
});

it.each(['partial', 'lean', 'top'] as const)('rejects %s', pose => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  hold(1700, pose);
  hold(1000, 'top');
  expect(probe.count).toBe(0);
});

it('rejects starting at the bottom', () => {
  const {probe, hold} = setup();
  hold(1700, 'bottom');
  hold(2700, 'top');
  expect(probe.count).toBe(0);
});

it.each(['lost', 'stale'] as const)('discards a pending rep on %s observations and rearms', invalid => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  hold(1700, 'bottom');
  hold(250, invalid === 'lost' ? 'lost' : 'bottom', invalid === 'stale');
  hold(1200, 'top');
  expect(probe.count).toBe(0);
  hold(1700, 'bottom');
  hold(900, 'top');
  expect(probe.count).toBe(1);
});

it('requires a return and treats a bottom bounce as part of the same cycle', () => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  hold(1100, 'bottom');
  hold(300, 'partial');
  hold(500, 'bottom');
  expect(probe.count).toBe(0);
  hold(800, 'top');
  expect(probe.count).toBe(1);
});

it('requires a fresh standing dwell at the round boundary', () => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  expect(probe.ready).toBe(true);
  hold(1700, 'bottom');
  probe.lose();
  hold(800, 'top');
  expect(probe.ready).toBe(true);
  expect(probe.count).toBe(0);
  hold(1700, 'bottom');
  hold(800, 'top');
  expect(probe.count).toBe(1);
});

it('reports pose, framing and visibility failures separately', () => {
  const probe = new SquatProbe();
  const frame = {id: 1, time: 50, width: 640, height: 480, joints: [] as Joint[]};
  const observe = () => {
    probe.observe(frame, frame.time);
    frame.id++;
    frame.time += 50;
  };
  observe();
  expect(probe.cue).toContain('No pose');
  for (const [i, index] of [11, 23, 25, 27].entries()) {
    frame.joints[index] = {x: .5, y: .2 * (i + 1), visibility: .99};
  }
  observe();
  frame.joints[27].visibility = .69;
  observe();
  expect(probe.cue).toContain('Low visibility at your left ankle');
  frame.joints[27].y = 1.1;
  observe();
  expect(probe.cue).toContain('left ankle in frame');
});

it('can move calibration to a reliable side while retaining the strict visibility gate', () => {
  const probe = new SquatProbe();
  const joints: Joint[] = [];
  for (const [i, index] of [11, 23, 25, 27].entries()) {
    joints[index] = {x: .5, y: .2 * (i + 1), visibility: .99};
    joints[index + 1] = {x: .6, y: .2 * (i + 1), visibility: .94};
  }
  probe.observe({id: 1, time: 50, width: 640, height: 480, joints}, 50);
  joints[27].visibility = .69;
  for (let id = 2; id <= 50; id++) {
    probe.observe({id, time: id * 50, width: 640, height: 480, joints}, id * 50);
  }
  expect(probe.ready).toBe(true);
  joints[28].visibility = .64;
  probe.observe({id: 51, time: 2550, width: 640, height: 480, joints}, 2550);
  expect(probe.ready).toBe(false);
  expect(probe.cue).toContain('right ankle');
});

it('expires a bottom hold and requires a new complete cycle', () => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  hold(15100, 'bottom');
  hold(1000, 'top');
  expect(probe.count).toBe(0);
  hold(1700, 'bottom');
  hold(1000, 'top');
  expect(probe.count).toBe(1);
});

it('rejects a fast cycle even when it reaches both endpoints', () => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  hold(500, 'bottom');
  hold(800, 'top');
  expect(probe.count).toBe(0);
  expect(probe.cue).toBe('Cycle too short');
});

it('rejects repeated and out-of-order observations without advancing calibration', () => {
  const probe = new SquatProbe();
  const joints: Joint[] = [];
  for (const [i, index] of [11, 23, 25, 27].entries()) {
    joints[index] = {x: .5, y: .2 * (i + 1), visibility: .99};
  }
  const frame = {id: 2, time: 50, width: 640, height: 480, joints};
  probe.observe(frame, 50);
  for (let i = 1; i <= 60; i++) {
    expect(probe.observe({...frame, time: 50 + i * 50}, 50 + i * 50)).toBe(false);
    expect(probe.observe({...frame, id: 2 + i, time: 49}, 50 + i * 50)).toBe(false);
  }
  expect(probe.ready).toBe(false);
  expect(probe.count).toBe(0);
});

it.each([[.65,.06],[1.13,-.06]])('keeps full-cycle scoring at scale %d and camera tilt %d',(scale,tilt)=>{
  const {probe,hold}=setup(scale,tilt);
  hold(2700,'top');
  expect(probe.ready).toBe(true);
  hold(1300,'partial');
  hold(900,'top');
  expect(probe.count).toBe(0);
  hold(1700,'bottom');
  hold(1200,'top');
  expect(probe.count).toBe(1);
});

it('tracks a dynamic diagonal squat through projection changes and modest foot drift', () => {
  const probe = new SquatProbe();
  let time = 0;
  function frames(count: number, depth: (i: number) => number, occluded = false) {
    for (let i = 0; i < count; i++) {
      time += 33;
      const d = depth(i);
      const jitter = Math.sin(time / 23) * 1.4;
      const joints: Joint[] = [];
      [[200-50*d,80+80*d],[200-60*d,180+110*d],
        [200+35*d,280+10*d],[200+34*d,380]].forEach(([x,y], j) => {
        joints[[11,23,25,27][j]] = {x:(x+.09*(y-240)+jitter)/640,y:y/480,visibility:occluded && j===2 ? .3 : .95};
      });
      probe.observe({id:time,time,joints,width:640,height:480},time);
      expect(probe.valid).toBe(!occluded);
    }
  }
  const lower = (i: number) => Math.min(1, i / 20);
  const rise = (i: number) => Math.max(0, 1-i / 25);
  frames(80, () => 0);
  expect(probe.ready).toBe(true);
  frames(32, lower);
  frames(2, () => 1, true);
  frames(45, rise);
  expect(probe.count).toBe(0);
  frames(35, lower);
  frames(40, rise);
  expect(probe.count).toBe(1);
});

it('rejects excessive foot travel without losing a visible pose or neutral calibration', () => {
  const {probe, hold} = setup();
  hold(2700, 'top');
  hold(800, 'bottom');
  hold(200, 'bottom', false, 80);
  expect(probe.valid).toBe(true);
  expect(probe.cue).toMatch(/stand tall|feet in place/i);
  expect(probe.diagnostics().calibration).toBe('complete');
  hold(800, 'top', false, 80);
  expect(probe.count).toBe(0);
  expect(probe.ready).toBe(true);
  hold(1700, 'bottom', false, 80);
  hold(1400, 'top', false, 80);
  expect(probe.count).toBe(1);
});
