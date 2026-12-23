import {describe,expect,test} from 'vitest';
import type {PoseFrame} from '../squat';
import {Calibrator,HandTracker,readBody,type Body,type HandEvent,type Point} from './hands';

/** Raw camera frame for a player whose body-space wrists are given. The raw picture is not mirrored. */
function frame({L=[-.6,.32],R=[.6,.32],center=.5,scale=.24,width=640,height=480,seen=.9}:{L?:number[];R?:number[];center?:number;scale?:number;width?:number;height?:number;seen?:number}={}):PoseFrame {
  const joints=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
  const put=(index:number,[x,y]:number[],visibility=.95)=>{joints[index]={x:1-(center+x*scale*height/width),y:.42+y*scale,visibility};};
  put(11,[-.5,0]);put(12,[.5,0]);put(15,L,seen);put(16,R,seen);
  return {id:1,time:0,width,height,joints} as PoseFrame;
}
const body=(time:number,L:Point|null,R:Point|null={x:.6,y:.32}):Body=>({time,aspect:4/3,origin:{x:.66,y:.4},width:.24,
  wrists:{L:L && {x:.66+L.x*.24,y:.4+L.y*.24},R:R && {x:.66+R.x*.24,y:.4+R.y*.24}}});
const rest={x:-.6,y:.32}, high={x:-1.02,y:-.5};
function track(rows:[number,Point|null][],tracker=new HandTracker(.24)) {
  const events:HandEvent[]=[];
  for (const [time,point] of rows) events.push(...tracker.update(body(time,point)));
  return events.filter(event=>event.kind==='enter');
}

describe('Beat Strike hands',()=>{
  test('the picture is mirrored once, so the left hand stays on the left',()=>{
    const read=readBody(frame(),0)!;
    expect(read.wrists.L!.x).toBeLessThan(read.origin.x);
    expect(read.wrists.R!.x).toBeGreaterThan(read.origin.x);
  });
  test('body units do not depend on picture shape or distance from the camera',()=>{
    for (const shape of [{width:640,height:480},{width:1280,height:720},{width:480,height:640,scale:.16}]) {
      const read=readBody(frame({...shape,L:[-1.02,-.5]}),0)!;
      expect((read.wrists.L!.x-read.origin.x)/read.width).toBeCloseTo(-1.02);
      expect((read.wrists.L!.y-read.origin.y)/read.width).toBeCloseTo(-.5);
    }
  });
  test('hidden, missing and cropped joints are not guessed',()=>{
    expect(readBody(frame({seen:.2}),0)!.wrists).toEqual({L:null,R:null});
    expect(readBody(frame({L:[-3,0]}),0)!.wrists.L).toBeNull();
    expect(readBody({...frame(),joints:[]},0)).toBeNull();
  });
  test('arrival times are interpolated, so 10 and 60 frames a second agree',()=>{
    const arrive=(fps:number)=>{
      const rows:[number,Point][]=[];
      for (let t=0;t<=1000;t+=1000/fps) {const part=Math.max(0,Math.min(1,(t-300)/300));rows.push([t,{x:rest.x+(high.x-rest.x)*part,y:rest.y+(high.y-rest.y)*part}]);}
      const found=track(rows);
      expect(found).toHaveLength(1);
      expect(found[0].target).toBe('LH');
      return found[0].time;
    };
    expect(Math.abs(arrive(10)-arrive(60))).toBeLessThan(60);
    expect(Math.abs(arrive(30)-arrive(60))).toBeLessThan(25);
  });
  test('old and repeated frames are ignored',()=>{
    const tracker=new HandTracker(.24);
    track([[0,rest],[33,rest],[66,rest]],tracker);
    expect(track([[66,high],[20,high]],tracker)).toEqual([]);
    expect(tracker.bodySeenAt).toBe(66);
  });
  test('one stray frame cannot hit a target, and shaking at the edge arrives once',()=>{
    expect(track([[0,{x:1.4,y:.9}],[33,{x:1.4,y:.9}],[66,high],[100,{x:1.4,y:.9}],[133,{x:1.4,y:.9}]])).toEqual([]);
    const rows:[number,Point][]=[[0,rest]];
    for (let i=1;i<40;i++) rows.push([i*33,{x:-1.02,y:-.17+(i%2 ? .02 : -.02)}]);
    expect(track(rows).filter(event=>event.target==='LH').length).toBeLessThanOrEqual(1);
  });
  test('a hand that reappears inside a target must leave before it can score there',()=>{
    const tracker=new HandTracker(.24);
    expect(track([[0,rest],[33,null],[700,high],[733,high],[766,high]],tracker)).toEqual([]);
    const again=track([800,833,866,900,933,966].map((t,i)=>[t,i<3 ? rest : high]),tracker);
    expect(again.map(event=>event.target)).toContain('LH');
  });
  test('a left hand never triggers right targets',()=>{
    expect(track([0,33,66,100,133,166,200].map((t,i)=>[t,{x:-.6+i*.34,y:.24}]))).toEqual([]);
  });
  test('calibration asks for the correction that is needed and then holds',()=>{
    const cue=(value:Parameters<typeof frame>[0])=>new Calibrator().update(readBody(frame(value),0),0).cue;
    expect(cue({center:.24})).toBe('Move slightly right');
    expect(cue({center:.76})).toBe('Move slightly left');
    expect(cue({scale:.5})).toBe('Step back');
    expect(cue({scale:.07})).toBe('Move a little closer');
    const calibrator=new Calibrator();
    let state=calibrator.update(null,0);
    expect(state).toMatchObject({tracking:false,ready:false});
    for (let t=33;t<=1100;t+=33) state=calibrator.update(readBody(frame(),t),t);
    expect(state.ready).toBe(true);
    expect(calibrator.width).toBeCloseTo(.24);
  });
});
