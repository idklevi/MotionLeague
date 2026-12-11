import {expect,it} from 'vitest';
import {JackProbe} from './jumping-jacks';
import type {Joint} from './squat';
import {SquatRound} from './round';

type Pose = 'closed'|'open'|'arms'|'legs'|'no-jump'|'lost'|'feet-return'|'arms-return';
function sequence(interval=33, scale=1, proportion=1, hipRise=8) {
  const probe=new JackProbe();
  let id=0, time=0, count=0;
  function observe(pose:Pose, frames=2) {
    for(let n=0;n<frames;n++){
      time+=interval;
      const joints:Joint[]=[];
      const arms=pose==='open'||pose==='arms'||pose==='feet-return'||pose==='no-jump';
      const feet=pose==='open'||pose==='legs'||pose==='arms-return'||pose==='no-jump';
      const rise=pose==='open'||pose==='legs'?hipRise:0;
      for(let i=0;i<2;i++){
        const side=i===0?-1:1;
        for(const [index,x,y] of [[11,35,100],[15,arms?69:39,arms?73:183],[23,25*proportion,200],
          [27,feet?53*proportion:24*proportion,380]]){
          joints[index+i]={x:(320+x*side*scale)/640,
            y:(240+(y-240-rise)*scale)/480,visibility:pose==='lost'&&index===27?.1:.95};
        }
      }
      if(probe.observe({id:++id,time,width:640,height:480,joints},time))count++;
    }
  }
  observe('closed',4);
  expect(probe.ready).toBe(true);
  return {probe,observe,count:()=>count};
}

it.each([20,33,55,83])('counts fast continuous jacks at %d ms cadence without holding endpoints', cadence=>{
  const test=sequence(cadence);
  for(let i=0;i<5;i++){
    test.observe('open');
    expect(test.count()).toBe(i);
    test.observe('closed');
  }
  test.observe('closed',60);
  expect(test.count()).toBe(5);
});

it.each(['arms-return','feet-return'] as const)('latches independent return: %s', returned=>{
  const test=sequence();
  test.observe('open');
  test.observe(returned,3);
  expect(test.count()).toBe(0);
  test.observe(returned==='arms-return'?'feet-return':'arms-return',2);
  expect(test.count()).toBe(1);
});

it.each([[.55,.8],[1,1],[1.17,1.25]])('counts a small hip rise with scale %f and hip proportion %f',(scale,proportion)=>{
  const test=sequence(50,scale,proportion,4);
  test.observe('open');
  test.observe('closed');
  expect(test.count()).toBe(1);
});

it.each(['arms','legs','no-jump','lost','closed'] as const)('rejects %s without a full jump', pose=>{
  const test=sequence();
  test.observe(pose,10);
  test.observe('closed');
  expect(test.count()).toBe(0);
});

it('requires independent debouncing and a complete return',()=>{
  const test=sequence();
  test.observe('open',1);
  test.observe('closed',4);
  test.observe('open',14);
  test.observe('arms-return',12);
  expect(test.count()).toBe(0);
  test.observe('closed');
  expect(test.count()).toBe(1);
});

it('preserves qualified motion through a short occlusion but clears stale motion',()=>{
  const test=sequence(50);
  test.observe('open');
  test.observe('lost',3);
  expect(test.probe.valid).toBe(false);
  expect(test.probe.cue).toContain('ankle');
  test.observe('closed');
  expect(test.count()).toBe(1);
  test.observe('open');
  test.observe('lost',8);
  test.observe('closed',4);
  expect(test.count()).toBe(1);
  test.observe('open');
  test.observe('closed');
  expect(test.count()).toBe(2);
});

it('requires fresh neutral at the countdown boundary',()=>{
  const test=sequence();
  test.observe('open');
  test.probe.startRound();
  test.observe('open',3);
  test.observe('closed',3);
  expect(test.count()).toBe(0);
  test.observe('open');
  test.observe('closed');
  expect(test.count()).toBe(1);
});

it('rejects duplicate frames and counts only inside the timed round',()=>{
  const probe=new JackProbe();
  expect(probe.observe({id:1,time:1,width:640,height:480,joints:[]},1)).toBe(false);
  expect(probe.observe({id:1,time:1,width:640,height:480,joints:[]},1)).toBe(false);
  const round=new SquatRound(100,30000);
  round.award(3099,3100);
  round.award(33000,33000);
  round.award(33100,33100);
  expect(round.score).toBe(1);
});
