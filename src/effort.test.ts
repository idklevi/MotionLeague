import {beforeEach,expect,it,vi} from 'vitest';
import {bestAt,effort,readSplits,RepWatch,writeSplits,type Probe} from './effort';
import {JackProbe} from './jumping-jacks';
import {PushupProbe} from './pushups';
import {SquatProbe,type Joint} from './squat';

/** Feeds synthetic landmarks through the real detector. Depth is 0 at rest and 1 at the far point. */
function player(kind:'squat'|'jack'|'pushup') {
  const probe:Probe=kind==='squat' ? new SquatProbe() : kind==='jack' ? new JackProbe() : new PushupProbe(), watch=new RepWatch();
  let id=0,time=0,reps=0;
  const words:string[]=[];
  const joints=(depth:number,jump:boolean)=>{
    const all:Joint[]=Array.from({length:33},()=>({x:.5,y:.5,visibility:.97}));
    const mix=(a:number[],b:number[])=>a.map((v,i)=>v+(b[i]-v)*depth);
    const put=(index:number,[x,y]:number[],w=640,h=480)=>{all[index]={x:x/w,y:y/h,visibility:.97};};
    if (kind==='squat') for (const side of [0,1]) {
      put(11+side,mix([300,96],[268,165]));put(23+side,mix([300,215],[236,292]));put(25+side,mix([300,305],[330,292]));put(27+side,[300,395]);
    } else for (const side of [0,1]) {
      const sign=side ? 1 : -1, rise=jump ? 14*Math.min(1,depth*2) : 0;
      if (kind==='jack') {
        put(11+side,[320+sign*35,150-rise]);put(23+side,[320+sign*24,250-rise]);
        put(15+side,mix([320+sign*45,240],[320+sign*90,65]));put(27+side,mix([320+sign*24,405],[320+sign*68,405]));
      } else {
        const turn=(12+74*depth)/2*Math.PI/180, arm=120;
        put(11+side,[640+sign*144,520-2*arm*Math.cos(turn)],1280,720);put(13+side,[640+sign*(144+arm*Math.sin(turn)),520-arm*Math.cos(turn)],1280,720);
        put(15+side,[640+sign*144,520],1280,720);all[23+side].visibility=.2;
      }
    }
    return all;
  };
  const step=(depth:number,{jump=true}={})=>{
    time+=33;
    const wide=kind==='pushup', rep=probe.observe({id:++id,time,width:wide ? 1280 : 640,height:wide ? 720 : 480,joints:joints(depth,jump)},time);
    if (rep) reps++;
    const word=watch.update(probe,effort(probe),rep);
    if (word) words.push(word);
  };
  const move=(depth:number,options={},frames=28)=>{
    for (let i=1;i<=frames;i++) step(depth*i/frames,options);
    const peak=effort(probe);
    for (let i=0;i<8;i++) step(depth,options);
    const held=effort(probe);
    for (let i=frames-1;i>=0;i--) step(depth*i/frames,options);
    for (let i=0;i<14;i++) step(0,options);
    return {peak,held};
  };
  for (let i=0;i<90;i++) step(0);
  return {move,step,words,effort:()=>effort(probe),reps:()=>reps};
}

it.each(['squat','jack','pushup'] as const)('%s: the bar fills at the counted range and stays quiet about good reps',kind=>{
  const test=player(kind);
  expect(test.effort()!.travel).toBeLessThan(.1);
  for (let i=1;i<=3;i++) {
    const {held}=test.move(1);
    expect(held).toMatchObject({travel:1,reached:true});
    expect(test.reps()).toBe(i);
  }
  expect(test.words).toEqual([]);
});

it.each([['squat',.6],['pushup',.35]] as const)('%s: a half rep is not counted and is explained once',(kind,depth)=>{
  const test=player(kind);
  const {held}=test.move(depth);
  expect(held!.travel).toBeLessThan(1);
  expect(held!.reached).toBe(false);
  expect(test.reps()).toBe(0);
  expect(test.words).toEqual(['Go lower']);
  test.move(1);
  expect(test.reps()).toBe(1);
  expect(test.words).toHaveLength(1);
});

it('explains a jack without a jump',()=>{
  const test=player('jack');
  test.move(1,{jump:false});
  expect(test.reps()).toBe(0);
  expect(test.words).toEqual(['Jump']);
});

it('explains a jack that stays too narrow',()=>{
  const test=player('jack');
  test.move(.4);
  expect(test.reps()).toBe(0);
  expect(test.words).toHaveLength(1);
  test.move(1);
  expect(test.reps()).toBe(1);
  expect(test.words).toHaveLength(1);
});

it('ignores small shifts of weight',()=>{
  const test=player('squat');
  for (let i=0;i<4;i++) test.move(.15);
  expect(test.words).toEqual([]);
});

it('races the stored rep times, or an even pace when there are none',()=>{
  expect(bestAt(3,[1000,2000,9000],2500,45000)).toBe(2);
  expect(bestAt(9,[],15000,45000)).toBe(3);
  expect(bestAt(9,[],-500,45000)).toBe(0);
  expect(bestAt(9,[],60000,45000)).toBe(9);
});

beforeEach(()=>{
  const store=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k) ?? null,setItem:(k:string,v:string)=>void store.set(k,v)});
});
it('uses stored times only when they belong to the current best',()=>{
  writeSplits('game',[1000.4,2500]);
  expect(readSplits('game',2)).toEqual([1000,2500]);
  expect(readSplits('game',5)).toEqual([]);
  localStorage.setItem('game.splits','{broken');
  expect(readSplits('game',2)).toEqual([]);
});
