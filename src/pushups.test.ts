import {describe,expect,it} from 'vitest';
import type {Joint} from './squat';
import {PushupProbe} from './pushups';

function fixture(width=1280,height=720) {
  const probe=new PushupProbe();
  let time=0,id=0;
  function feed(angles:number[],{upright=false,hidden=false,counting=true,noise=0,interval=40}={}){
    return angles.map((angle,i)=>{
      const joints:Joint[]=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
      const put=(id:number,x:number,y:number,visibility=.97)=>{joints[id]={x:.5+x/width,y:.55+y/height,visibility};};
      const rotate=(180-angle)/2*Math.PI/180;
      const arm=height*.15;
      for(const side of [0,1]){
        const sign=side?1:-1;
        const hand=sign*height*.2;
        put(11+side,hand,-2*arm*Math.cos(rotate));
        put(13+side,hand+sign*arm*Math.sin(rotate),-arm*Math.cos(rotate)+noise*(i%3-1),hidden?0:.97);
        put(15+side,hand,0);
        put(23+side,hand*.7,upright?height*.25:-1.6*arm*Math.cos(rotate),upright?.97:.25);
      }
      time+=interval;
      return probe.observe({id:++id,time,width,height,joints},time,counting);
    }).filter(Boolean).length;
  }
  return {probe,feed};
}
const hold=(n:number,a=168)=>Array<number>(n).fill(a);
const lower=[165,160,156,149,141,132,124,115,107,102,99,99,99];
const rise=[104,109,119,127,138,146,153,161,168,168,168];

describe('Head-on push-up sequence',()=>{
  it.each([[1280,720],[720,1280]])('counts one controlled cycle for a %i × %i frame', (w,h)=>{
    const {probe,feed}=fixture(w,h);
    expect(feed(hold(17),{counting:false})).toBe(0);
    expect(probe.ready).toBe(true);
    expect(feed([...lower,...rise])).toBe(0);
    feed(hold(14));
    expect(feed([...lower,...rise],{noise:2})).toBe(1);
    expect(feed(hold(20))).toBe(0);
    expect(feed([...lower,...rise])).toBe(1);
  });

  it('never counts upright entry, shallow dips or a bottom hold',()=>{
    const {probe,feed}=fixture();
    feed(hold(17),{upright:true});
    expect(probe.ready).toBe(false);
    expect(feed([...lower,...rise],{upright:true})).toBe(0);
    feed(hold(15));
    expect(feed([163,158,151,147,145,149,155,162,...hold(8)])).toBe(0);
    expect(feed([...lower,...hold(22,100)])).toBe(0);
    expect(feed(rise)).toBe(1);
  });

  it('uses the observed top angle for a user with limited extension',()=>{
    const {feed}=fixture();
    feed(hold(15,146));
    expect(feed([143,137,128,119,112,104,101,101,106,117,125,132,135,139,144,146,146])).toBe(1);
  });

  it('survives a brief obstruction and abandons an incomplete rep after sustained loss',()=>{
    const {feed,probe}=fixture();
    feed(hold(15));
    feed(lower);
    feed(hold(5,99),{hidden:true});
    expect(probe.valid).toBe(true);
    expect(feed(rise)).toBe(1);
    feed([...hold(11),...lower]);
    feed(hold(18,99),{hidden:true});
    expect(probe.valid).toBe(false);
    expect(feed(rise)).toBe(0);
    feed(hold(15));
    expect(feed([...lower,...rise])).toBe(1);
  });

  it('distinguishes the countdown grace from leaving position',()=>{
    const {feed,probe}=fixture();
    feed(hold(17),{counting:false});
    feed(hold(5),{upright:true,counting:false});
    expect(probe.leftPosition).toBe(false);
    feed(hold(20),{upright:true,counting:false});
    expect(probe.leftPosition).toBe(true);
    feed(hold(17),{counting:false});
    expect(probe.ready).toBe(true);
    expect(probe.leftPosition).toBe(false);
  });
  it('rejects a fast pose reversal even when it crosses both angle lines',()=>{
    const {feed,probe}=fixture();
    feed(hold(15));
    expect(feed([101,101,101,101,168,168,168,168],{interval:17})).toBe(0);
    expect(probe.diagnostics().lastRejection).toMatch(/300 ms/);
    expect(feed([...hold(10),...lower,...rise])).toBe(1);
  });

});
