import {expect,it} from 'vitest';
import type {Joint} from '../squat';
import {SprintMotion,type RunnerAction} from './motion';
import {Frame} from './irlsurfer/landmarks';
import {GestureDetector,GestureEvent} from './irlsurfer/detector';

function setup(lowImpact=false){
  const motion=new SprintMotion(lowImpact);
  const reference=new GestureDetector();
  let time=0,id=0;
  function feed(count:number,options:{x?:number;y?:number;hands?:boolean;missing?:boolean;active?:boolean}={}){
    const {x=0,y=0,hands=false,missing=false,active=true}=options;
    const actual:RunnerAction[]=[];
    const expected:GestureEvent[]=[];
    for(let i=0;i<count;i++){
      const joints:Joint[]=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
      if(!missing){
        for(const side of [0,1]){
          const direction=side?1:-1;
          joints[11+side]={x:.5-x/640+direction*.076,y:(112+y)/480,visibility:.97};
          joints[23+side]={x:.5-x/640+direction*.05,y:(237+y)/480,visibility:.97};
          joints[15+side]={x:.5-x/640+direction*.1,y:(hands?54:205)/480,visibility:.97};
        }
      }
      time+=34;
      actual.push(...motion.observe({id:++id,time,width:640,height:480,joints},time,active));
      expected.push(...reference.processFrame(Frame.fromMediaPipe(joints,time/1000)));
    }
    return {actual,expected};
  }
  feed(67,{active:false});
  expect(motion.ready).toBe(true);
  return {motion,feed};
}

it('preserves upstream movement events without standing-exercise qualification',()=>{
  const {feed}=setup();
  for(const options of [{x:-70},{x:70},{x:0},{y:-18},{y:0},{y:30},{y:0}]){
    const {actual,expected}=feed(12,options);
    expect(actual).toEqual(expected.map(event=>({
      LANE_LEFT:'left',LANE_RIGHT:'right',JUMP:'jump',DUCK:'slide',HOVERBOARD:'hoverboard',
    })[event]));
  }
});

it('detects consecutive small hops with the upstream cooldown',()=>{
  const {feed}=setup();
  for(let hop=0;hop<2;hop++){
    const result=[0,-3,-8,-14,-18,-23,-20,-12,-5,0].flatMap(y=>feed(1,{y}).actual);
    expect(result).toEqual(['jump']);
    feed(20);
  }
});

it('rejects hands alone in standard mode and retains the optional alternative',()=>{
  const normal=setup(),alternative=setup(true);
  normal.feed(7);alternative.feed(7);
  expect(normal.feed(12,{hands:true}).actual).toEqual([]);
  expect(alternative.feed(12,{hands:true}).actual).toEqual(['jump']);
  expect(alternative.feed(12,{hands:true}).actual).toEqual([]);
});

it('slides then rearms at neutral, and tolerates mild landmark jitter',()=>{
  const {feed}=setup();
  const duck=[5,11,17,23,32,38,40].flatMap(y=>feed(1,{y}).actual);
  expect(duck).toEqual(['slide']);
  expect([37,29,20,12,3,0].flatMap(y=>feed(1,{y}).actual)).toEqual([]);
  expect([-2,2,1,-1,3,-3,0].flatMap(y=>feed(1,{y}).actual)).toEqual([]);
});

it('recovers with the existing standing calibration after tracking loss',()=>{
  const {motion,feed}=setup();
  expect(feed(30,{missing:true}).actual).toEqual([]);
  motion.reset();
  expect(motion.ready).toBe(false);
  expect(feed(5,{active:false}).actual).toEqual([]);
  expect(motion.ready).toBe(true);
  expect(feed(6,{x:70}).actual).toEqual(['right']);
});
