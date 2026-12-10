import {expect,it} from 'vitest';
import {Game,hash,dayKey,modes} from './engine.mjs';
import {Gestures,measure} from './gestures.mjs';

it('preserves all solo modes, deterministic bags and one hold per piece',()=>{
  expect(Object.keys(modes)).toHaveLength(7);
  const seed=hash(dayKey()), first=new Game({mode:'daily',seed}), second=new Game({mode:'daily',seed});
  for(let i=0;i<18;i++) {
    expect(first.queue).toEqual(second.queue);
    expect(first.piece.id).toBe(second.piece.id);
    first.spawn();second.spawn();
  }
  expect(first.action('hold')).toBe('hold');
  expect(first.action('hold')).toBe('');
  expect(first.action('drop')).not.toBe('');
});

it('clears a prepared row, updates score and ends sprint at its original goal',()=>{
  const game=new Game({mode:'sprint',seed:7});
  game.lines=19;
  game.board[19].fill(1);
  game.board[19].fill(0,3,7);
  game.piece={id:0,x:3,y:18,cells:[[0,1],[1,1],[2,1],[3,1]]};
  expect(game.lock()).toBe('clear');
  expect(game.lines).toBe(20);
  expect(game.state).toBe('won');
  expect(game.score).toBe(100);
});

function frame({x=.5,left=.64,right=.64,visibility=.9}={}) {
  const joints=[];
  for(const [id,px,y] of [[11,x-.1,.42],[12,x+.1,.42],[15,x-.16,left],[16,x+.16,right]]) {
    joints[id]={x:px,y,visibility};
  }
  return measure(joints,4/3);
}

function detector(upper=true) {
  const engine=new Gestures({upper});
  for(let i=0;i<12;i++) engine.calibrate(frame());
  expect(engine.base).not.toBeNull();
  let time=0;
  const run=(sample,length=12)=>{
    const actions=[];
    for(let i=0;i<length;i++) {
      time+=50;
      const action=engine.update(sample,time,4/3);
      if(action) actions.push(action);
    }
    return actions;
  };
  return {engine,run};
}

it('allows seated calibration, suppresses held rotations and needs neutral after lost tracking',()=>{
  const {run}=detector();
  expect(run(frame({left:.18}))).toEqual(['ccw']);
  expect(run(frame({left:.18}))).toEqual([]);
  expect(run(null)).toEqual([]);
  expect(run(frame({left:.18}))).toEqual([]);
  expect(run(frame())).toEqual([]);
  expect(run(frame({left:.18}))).toEqual(['ccw']);
  expect(frame({visibility:.4})).toBeNull();
});

it('repeats a lean, leaves the opposite command inactive and emits one deliberate hard drop',()=>{
  const {run}=detector();
  const actions=run(frame({x:.66}));
  expect(actions.length).toBeGreaterThan(1);
  expect(actions.every(action=>action==='left')).toBe(true);
  run(frame());
  expect(run(frame({left:.1,right:.1}))).toEqual(['drop']);
  expect(run(frame({left:.1,right:.1}))).toEqual([]);
});

it('recognizes full-body squat and jump through the authorized optional posture path',()=>{
  const {engine,run}=detector(false);
  engine.base.hip=.58;
  const squat={...frame(),y:.58,full:true,hip:.76};
  const jump={...frame(),y:.25,full:true,hip:.4};
  expect(run(squat)).toContain('down');
  run({...frame(),full:true,hip:.58});
  expect(run(jump)).toEqual(['drop']);
});
