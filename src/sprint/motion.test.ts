import {expect,it} from 'vitest';
import type {Joint} from '../squat';
import {SprintMotion,type RunnerAction} from './motion';

function setup(){
  const controller=new SprintMotion();
  let time=0,id=0;
  function feed(count:number,{hip=0,feet=hip,duck=0,raised=false,missing=false,active=true,one=false}:{hip?:number;feet?:number;duck?:number;raised?:boolean;missing?:boolean;active?:boolean;one?:boolean}={}){
    const results:RunnerAction[]=[];
    for(let i=0;i<count;i++){
      const joints:Joint[]=[];
      const point=(j:number,x:number,y:number)=>{joints[j]={x:1-x/640,y:y/480,visibility:.99};};
      for(let side=0;side<2;side++){
        const offset=side?1:-1;
        point(11+side,320+hip+offset*35,100+duck*45);
        point(23+side,320+hip+offset*22,200+duck*32);
        point(25+side,320+(hip+feet)/2+offset*(22+duck*42),290+duck*8);
        point(27+side,320+feet+offset*22,380);
        point(15+side,320+hip+offset*45,raised&&(!one||side===0)?78:190);
      }
      time+=50;
      const action=controller.observe({id:++id,time,width:640,height:480,joints:missing?[]:joints},time,active);
      if(action)results.push(action);
    }
    return results;
  }
  feed(55,{active:false});
  expect(controller.tracker.ready).toBe(true);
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

it('slides once per planted duck and jumps once per deliberate paired raise',()=>{
  const {feed}=setup();
  expect(feed(14,{duck:1})).toEqual(['slide']);
  expect(feed(8,{duck:1})).toEqual([]);
  feed(10);
  expect(feed(12,{raised:true,one:true})).toEqual([]);
  expect(feed(14,{raised:true})).toEqual(['jump']);
  expect(feed(14,{raised:true})).toEqual([]);
});

it('clears held state on pose loss and never dispatches inactive observations',()=>{
  const {feed}=setup();
  feed(8);
  expect(feed(10,{raised:true,active:false})).toEqual([]);
  feed(10,{missing:true});
  expect(feed(12,{raised:true})).toEqual([]);
  feed(10);
  expect(feed(12,{raised:true})).toEqual(['jump']);
});
