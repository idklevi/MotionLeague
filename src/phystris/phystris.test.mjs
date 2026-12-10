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

function upperPose({size=.22,x=.5,y=.43,l=-.47,r=-.47,left=.88,right=.88,seated=false}={}) {
  const width=size/(4/3);
  const points=[];
  const joints=[
    [0,x,y-size*.58,.87],
    [11,x-width/2,y,.93],[12,x+width/2,y,.96],
    [13,x-width*.78,y+size*.38,.79],[14,x+width*.78,y+size*.38,.83],
    [15,x-width*.69,y-l*size,left],[16,x+width*.69,y-r*size,right],
  ];
  if(!seated)joints.push([23,x-.06,y+.22,.8],[24,x+.06,y+.22,.8]);
  for(const [index,px,py,visibility] of joints)points[index]={x:px,y:py,visibility};
  return points;
}

function controlledRound(options={}) {
  const gestures=new Gestures(options);
  const game=new Game({mode:'practice',seed:19});
  game.piece={id:2,x:3,y:7,cells:[[1,0],[0,1],[1,1],[2,1]]};
  let now=0;
  const actions=[];
  const feed=(duration,pose,enabled=true)=>{
    for(let step=0;step<duration;step+=25){
      now+=25;
      const points=typeof pose==='function'?pose(step):pose;
      const action=gestures.update(measure(points,4/3),now,4/3,enabled);
      if(action)actions.push([action,game.action(action,true)]);
    }
  };
  const calibrate=pose=>{
    for(let step=0;step<12;step++)gestures.calibrate(measure(pose(),4/3));
    expect(gestures.base).not.toBeNull();
    feed(150,pose);
  };
  return {gestures,game,feed,actions,calibrate};
}

it.each([['seated, narrow',true,.14],['standing, broad',false,.29]])(
  'applies bent-elbow wrist raises to actual clockwise and counterclockwise rotation for %s',
  (_label,seated,size)=>{
    const round=controlledRound();
    const pose=motion=>upperPose({seated,size,...motion});
    round.calibrate(()=>pose());
    const original=round.game.piece.cells;
    round.feed(550,t=>pose({l:Math.min(.22,-.47+t*.007),y:.43+Math.sin(t/35)*.013}));
    expect(round.actions).toEqual([['ccw','rotate']]);
    expect(round.game.piece.cells).not.toEqual(original);
    round.feed(350,pose({l:.24}));
    expect(round.actions).toHaveLength(1);
    round.feed(175,pose());
    round.feed(550,t=>pose({r:Math.min(.22,-.47+t*.007)}));
    expect(round.actions.at(-1)).toEqual(['cw','rotate']);
    expect(round.game.piece.cells).toEqual(original);
  });

it('arbitrates staggered hand raises as one hard drop that locks a piece',()=>{
  const round=controlledRound();
  round.calibrate(()=>upperPose());
  round.feed(600,t=>upperPose({l:Math.min(.28,-.47+t*.012),r:Math.min(.26,-.47+Math.max(0,t-150)*.009)}));
  expect(round.actions).toEqual([['drop','lock']]);
  expect(round.game.placed).toBe(1);
  expect(round.game.board.flat().filter(Boolean)).toHaveLength(4);
  expect(round.game.score).toBeGreaterThan(0);
  round.feed(450,upperPose({l:.27,r:.24}));
  expect(round.game.placed).toBe(1);
});

it.each([true,false])('moves the piece with controlled held lean and consistent preview mirroring (%s)',mirrored=>{
  const round=controlledRound({mirrored});
  round.calibrate(()=>upperPose());
  const direction=mirrored?1:-1;
  round.feed(550,t=>upperPose({x:.5+direction*Math.min(.095,t*.0007),l:-.39+Math.sin(t/32)*.03}));
  expect(round.actions.length).toBeGreaterThan(1);
  expect(round.actions.every(([action])=>action==='left')).toBe(true);
  expect(round.game.piece.x).toBeLessThan(3);
  round.feed(175,t=>upperPose({x:.5+direction*Math.max(0,.095-t*.001)}));
  round.feed(350,t=>upperPose({x:.5-direction*Math.min(.095,t*.0007)}));
  expect(round.actions.slice(-2)).toContainEqual(['right','move']);
});

it('blocks an occluded opposing wrist and prevents a pose switch or loss from dispatching a held gesture',()=>{
  const round=controlledRound();
  round.calibrate(()=>upperPose());
  round.feed(600,upperPose({l:.25,right:.17}));
  expect(round.actions).toEqual([]);
  expect(round.gestures.reason).toBe('Show both wrists for hand gestures');
  round.feed(300,upperPose({x:.76,size:.108,r:.3}));
  expect(round.actions).toEqual([]);
  round.feed(500,[]);
  round.feed(450,upperPose({l:.25,r:.25}));
  expect(round.game.placed).toBe(0);
  round.feed(250,upperPose());
  round.feed(475,upperPose({l:.25,r:.25}));
  expect(round.actions).toEqual([['drop','lock']]);
});

it('keeps countdown gestures from mutating the board or consuming a play gesture',()=>{
  const round=controlledRound();
  round.calibrate(()=>upperPose());
  round.gestures.resetInput();
  round.feed(500,upperPose({l:.25}),false);
  round.feed(475,upperPose({l:.25}));
  expect(round.actions).toEqual([]);
  round.feed(200,upperPose());
  round.feed(475,upperPose({l:.25}));
  expect(round.actions).toEqual([['ccw','rotate']]);
});
