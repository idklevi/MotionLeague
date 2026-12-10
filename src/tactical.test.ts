import {expect,it} from 'vitest';
import {newestSnapshot, type DuelSnapshot} from './duel-client';
import {AttackGesture} from './tactical';
import {ArcadeTracking, ObstacleRun, TACTICAL_PROFILE} from './obstacle-run';
import type {PoseFrame} from './squat';

function pose(id:number,time:number,pose:'down'|'one'|'raised'|'hidden') {
  const joints=Array.from({length:33},()=>({x:.5,y:.65,visibility:.99}));
  [11,12,13,14,15,16].forEach((joint,i)=>{
    const raised=pose==='raised' || pose==='hidden' || (pose==='one' && i%2===0);
    joints[joint]={x:i%2===0?.4:.6,y:i<2?.4:raised?(i<4?.34:.23):.65,
      visibility:pose==='hidden' && joint===15?.4:.99};
  });
  return {id,time,joints,width:640,height:480};
}

it('requires an explicit center hold, neutral rearm and available charge',()=>{
  const gesture=new AttackGesture();
  let time=0;
  let awards=0;
  function feed(kind:'down'|'one'|'raised'|'hidden',count:number,center=true,charge=true,age=0){
    for(let i=0;i<count;i++){
      time+=50;
      awards+=Number(gesture.observe(pose(time,time,kind),time+age,center,charge));
    }
  }
  feed('raised',25);
  feed('down',7);
  feed('one',20);
  feed('raised',25,false);
  feed('down',7);
  feed('raised',25,true,false);
  feed('raised',5,true,true);
  feed('hidden',3);
  feed('raised',20);
  expect(awards).toBe(0);
  feed('down',7);
  feed('raised',30);
  expect(awards).toBe(1);
  feed('down',7);
  feed('raised',30,true,true,151);
  expect(awards).toBe(1);
  feed('down',7);
  feed('raised',30);
  expect(awards).toBe(2);
});

it('limits replacements to a side switch between consecutive center steps',()=>{
  const tracker=new ArcadeTracking();
  function frame(time:number):PoseFrame {
    const joints=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
    for(let i=0;i<2;i++){
      const side=i?1:-1;
      for(const [index,x,y] of [[11,35,100],[23,22,200],[25,22,290],[27,22,380]]) {
        joints[index+i]={x:(320+side*x)/640,y:y/480,visibility:.99};
      }
    }
    return {id:time,time,width:640,height:480,joints};
  }
  for(let time=0;time<=2350;time+=50) tracker.observe(frame(time),time);
  const run=new ObstacleRun(2350,tracker.calibration!,TACTICAL_PROFILE);
  expect(run.installReplacement(4,'valid',1,run.start)).toBe(true);
  expect(run.slotAt(4)?.lane).toBe(1);
  expect(run.installReplacement(4,'duplicate',1,run.start)).toBe(false);
  expect(run.installReplacement(9,'after-duck',1,run.start)).toBe(false);
  expect(run.installReplacement(16,'last-slot',-1,run.start)).toBe(false);
  expect(run.installReplacement(11,'late',-1,run.start+TACTICAL_PROFILE.course[11].cue)).toBe(false);
  expect(run.installReplacement(6,'unchanged',1,run.start)).toBe(false);
});

it('rejects stale attack state after a newer revision or newer same-revision receipt',()=>{
  const snapshot=(revision:number,sent:string,state:'reserved'|'armed') => ({
    room:'room', revision,sent,attacks:[{id:'attack',state}],
  }) as unknown as DuelSnapshot;
  const armed=snapshot(7,'2026-01-01T00:00:01Z','armed');
  expect(newestSnapshot(armed,snapshot(6,'2026-01-01T00:00:02Z','reserved'))).toBe(armed);
  expect(newestSnapshot(armed,snapshot(7,'2026-01-01T00:00:00Z','reserved'))).toBe(armed);
});
