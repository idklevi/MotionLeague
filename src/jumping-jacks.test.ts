import {expect, it} from 'vitest';
import {JackProbe} from './jumping-jacks';
import type {Joint} from './squat';
import {SquatRound} from './round';

type Pose = 'closed' | 'open' | 'arms' | 'legs' | 'partial' | 'step' | 'lost';
function fixture(id: number, time: number, pose: Pose) {
  const joints: Joint[] = [];
  const set = (i: number, x: number, y: number, visibility = .99) => {
    joints[i] = {x:x/640,y:y/480,visibility};
  };
  for (let i = 0; i < 2; i++) {
    const side = i === 0 ? -1 : 1;
    const high = pose === 'open' || pose === 'arms' || pose === 'partial' || pose === 'step';
    const offset = pose === 'open' || pose === 'legs' ? 65 : pose === 'partial' ? 46 :
      pose === 'step' && i === 1 ? 108 : 24;
    set(11+i,320+35*side,100);
    set(15+i,320+(high?65:36)*side,high?70:205);
    set(23+i,320+25*side,200);
    set(25+i,320+(25+offset)*side/2,292);
    set(27+i,320+offset*side,384,pose === 'lost' ? .2 : .99);
  }
  return {id,time,width:640,height:480,joints};
}

function sequence(interval = 50, scale = 1, tilt = 0) {
  const probe = new JackProbe();
  let id = 0;
  let time = 0;
  let points = 0;
  function observe(pose: Pose, duration: number, age = 0) {
    const end = time+duration;
    while (time < end) {
      time += interval;
      const frame = fixture(++id,time,pose);
      frame.joints = frame.joints.map(joint=>({...joint,
        x:.54+(joint.x-.5)*scale+(joint.y-.5)*tilt,
        y:.52+(joint.y-.5)*scale+(joint.x-.5)*.04,
      }));
      if (probe.observe(frame,time+age)) points++;
    }
  }
  observe('closed',2500);
  expect(probe.ready).toBe(true);
  return {probe, observe, points: () => points, last: () => fixture(id,time,'closed')};
}

it.each([20,33,66,83])('awards one complete cycle at %d ms inference cadence', interval => {
  const test = sequence(interval);
  test.observe('open',900);
  expect(test.points()).toBe(0);
  test.observe('closed',700);
  expect(test.points()).toBe(1);
  test.observe('closed',1000);
  expect(test.points()).toBe(1);
  test.observe('step',900);
  test.observe('closed',500);
  expect(test.points()).toBe(2);
});

it.each(['arms','legs','partial','closed'] as const)('rejects %s without a qualifying cycle', pose => {
  const test = sequence();
  test.observe(pose,1250);
  test.observe('closed',700);
  expect(test.points()).toBe(0);
});

it('rejects staged arm and leg movement, a one-frame spike, and an incomplete return', () => {
  const test = sequence();
  test.observe('arms',700);
  test.observe('open',900);
  test.observe('closed',500);
  test.observe('open',50);
  test.observe('closed',500);
  expect(test.points()).toBe(0);
  test.observe('open',1800);
  test.observe('legs',1200);
  expect(test.points()).toBe(0);
});

it.each(['lost','stale'] as const)('rejects a cycle spanning %s and permits fresh rearm', invalid => {
  const test = sequence();
  test.observe('open',1000);
  test.observe(invalid === 'lost' ? 'lost' : 'open',200,invalid === 'stale' ? 151 : 0);
  test.observe('closed',650);
  expect(test.points()).toBe(0);
  const last = test.last();
  expect(test.probe.observe(last,last.time)).toBe(false);
  test.observe('open',900);
  test.observe('closed',700);
  expect(test.points()).toBe(1);
});

it('uses a 30-second deadline and ignores awards outside the round', () => {
  const round = new SquatRound(100,30000);
  expect(round.start).toBe(3100);
  expect(round.end).toBe(33100);
  round.award(3099,3100);
  round.award(33000,33000);
  round.award(33100,33100);
  expect(round.score).toBe(1);
});

it.each([[.64,.04],[1.1,-.04]])('keeps complete jacks and rejects arm-only at scale %d and tilt %d',(scale,tilt)=>{
  const test=sequence(33,scale,tilt);
  test.observe('arms',850);
  test.observe('closed',700);
  expect(test.points()).toBe(0);
  test.observe('open',950);
  test.observe('closed',650);
  expect(test.points()).toBe(1);
});

it.each(['open','step'] as const)('retains calibration through a dynamic %s with torso projection change', open => {
  const probe = new JackProbe();
  let id = 0;
  let awarded = 0;
  for (let i = 0; i < 145; i++) {
    const time = ++id * 33;
    const progress = Math.max(0, Math.min(1, (i-80)/12, (130-i)/12));
    const frame = fixture(id,time,'closed');
    const target = fixture(id,time,open);
    frame.joints = frame.joints.map((joint,index) => {
      const end = target.joints[index];
      const torsoShift = index===11 || index===12 ? .075 : 0;
      return {...joint,x:joint.x+(end.x-joint.x)*progress+.002*Math.sin(i+index),
        y:joint.y+(end.y-joint.y+torsoShift)*progress};
    });
    if (probe.observe(frame,time)) awarded++;
    expect(probe.valid).toBe(true);
  }
  expect(awarded).toBe(1);
});

it('captures an incomplete jack without classifying it as tracking loss', () => {
  const test = sequence();
  test.observe('arms', 1000);
  expect(test.probe.valid).toBe(true);
  expect(test.points()).toBe(0);
  expect(test.probe.diagnostics().lastMovementRejection).toMatchObject({
    reason: 'limbs-not-coordinated',
    departureMs: [expect.any(Number), expect.any(Number), null],
  });
  test.observe('lost', 50);
  expect(test.probe.valid).toBe(false);
  expect(test.probe.cue).toContain('left ankle');
});
