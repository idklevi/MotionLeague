import {expect,it} from 'vitest';
import type {Joint} from '../squat';
import {SprintMotion,type RunnerAction} from './motion';

function setup(lowImpact=false,scale=1){
  const controller=new SprintMotion(lowImpact);
  let time=0,id=0;
  function feed(count:number,{hip=0,feet=hip,duck=0,raised=false,missing=false,active=true,one=false,lift=0,tip=0,dt=33,width=1}:{hip?:number;feet?:number;duck?:number;raised?:boolean;missing?:boolean;active?:boolean;one?:boolean;lift?:number;tip?:number;dt?:number;width?:number}={}){
    const results:RunnerAction[]=[];
    for(let i=0;i<count;i++){
      const joints:Joint[]=[];
      const point=(j:number,x:number,y:number)=>{joints[j]={x:1-x/640,y:(380+(y-380)*scale)/480,visibility:.99};};
      point(0,320,88-lift);
      for(let side=0;side<2;side++){
        const offset=side?1:-1;
        point(11+side,320+hip+offset*35*width,100+duck*45-lift-tip);
        point(23+side,320+hip+offset*22,200+duck*32-lift-tip);
        point(25+side,320+(hip+feet)/2+offset*(22+duck*42),290+duck*8-lift-tip);
        point(27+side,320+feet+offset*22,380-lift-tip);
        point(31+side,320+feet+offset*24,386-lift);
        point(15+side,320+hip+offset*45,raised&&(!one||side===0)?78:190);
      }
      time+=dt;
      const action=controller.observe({id:++id,time,width:640,height:480,joints:missing?[]:joints},time,active);
      if(action)results.push(action);
    }
    return results;
  }
  feed(90,{active:false});
  expect(controller.ready).toBe(true);
  return {controller,feed};
}

it('dispatches one lateral action per qualifying body and foot step',()=>{
  const {feed}=setup();
  expect(feed(12,{hip:-63,feet:0})).toEqual([]);
  expect(feed(14,{hip:-63})).toEqual(['left']);
  expect(feed(12,{hip:-63})).toEqual([]);
  expect(feed(14)).toEqual(['right']);
  expect(feed(14,{hip:63})).toEqual(['right']);
});

const takeoff=[0,3,7,12,18,22,24,20,15,9,3,0];

it.each([.72,1,1.12])('detects small hops once before landing and rearms (%s body scale)',scale=>{
  const {feed}=setup(false,scale);
  for(let hop=0;hop<2;hop++){
    const results=takeoff.map(lift=>feed(1,{lift}));
    expect(results.flat()).toEqual(['jump']);
    expect(results.findIndex(actions=>actions.length)).toBeLessThan(7);
    feed(7);
  }
});

it('recognizes planted crouch and standing without turning either into a jump',()=>{
  const {feed}=setup();
  feed(6);
  expect(feed(14,{duck:1})).toEqual(['slide']);
  expect(feed(8,{duck:1})).toEqual([]);
  expect(feed(12)).toEqual(['stand']);
  expect(feed(12,{raised:true})).toEqual([]);
});

it('rejects tiptoes, noise, and camera changes',()=>{
  const {feed}=setup();
  expect(takeoff.flatMap(tip=>feed(1,{tip}))).toEqual([]);
  expect([2,-2,1,-1,0,3,-3].flatMap(lift=>feed(1,{lift}))).toEqual([]);
  expect(feed(1,{lift:32})).toEqual([]);
  feed(7);
  expect(takeoff.flatMap(lift=>feed(1,{lift,width:1+lift/30}))).toEqual([]);
});

it('cancels takeoff across tracking loss or delayed observations',()=>{
  const {feed}=setup();
  [0,3,7].forEach(lift=>feed(1,{lift}));
  expect(feed(1,{lift:16,dt:200})).toEqual([]);
  feed(7);
  [0,3,7].forEach(lift=>feed(1,{lift}));
  expect(feed(1,{missing:true})).toEqual([]);
  expect([14,22,18,10,0].flatMap(lift=>feed(1,{lift}))).toEqual([]);
  feed(15);
  expect(takeoff.flatMap(lift=>feed(1,{lift}))).toEqual(['jump']);
});

it('accepts a paired-hand jump only in explicitly selected low-impact mode',()=>{
  const {feed}=setup(true);
  feed(8);
  expect(feed(8,{raised:true,one:true})).toEqual([]);
  expect(feed(8,{raised:true})).toEqual(['jump']);
  expect(feed(8,{raised:true})).toEqual([]);
});
