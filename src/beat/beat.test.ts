import {describe,expect,test} from 'vitest';
import {generateNotes,makeChart,validateChart} from './chart';
import {ClockMap,SongClock} from './clock';
import {originals,chartFor} from './library';
import {Session,gradeOf,judge} from './session';
import {themes,validateTheme} from './themes';
import {StageDirector} from './stage/director';
import {difficulties,type Note} from './types';

const tap=(id:string,hitTimeMs:number,targetId:Note['targetId']='LH'):Note=>({id,hitTimeMs,hand:targetId[0] as 'L',targetId,type:'tap'});
const chart=(notes:Note[])=>makeChart('t','f','standard',20000,notes);

describe('Beat Strike engine',()=>{
  test('timing windows are symmetric at every boundary',()=>{
    for (const sign of [1,-1]) expect([85,86,150,151,220,221].map(ms=>judge(sign*ms,'camera'))).toEqual(['perfect','great','great','good','good',null]);
    expect([95,88,75,60,59.9].map(gradeOf)).toEqual(['S','A','B','C','D']);
  });
  test('one arrival resolves one note, once, and takes the closest',()=>{
    const session=new Session(chart([tap('a',3000),tap('b',3300)]),'camera');
    expect(session.enter('L','LH',3200)?.note.id).toBe('b');
    expect(session.enter('L','LH',3010)?.judgment).toBe('perfect');
    expect(session.enter('L','LH',3010)).toBeNull();
    expect(session.summary().total).toBe(2);
  });
  test('early arrivals earn Good at most, and a resting hand earns nothing',()=>{
    const session=new Session(chart([tap('a',3000),tap('b',6000,'LL')]),'camera');
    session.enter('L','LH',2500);
    expect(session.advance(3000)[0]).toMatchObject({judgment:'good',early:true});
    session.enter('L','LL',3500);
    expect(session.advance(7000)[0].judgment).toBe('miss');
  });
  test('scores do not depend on frame rate',()=>{
    const run=(fps:number)=>{
      const track=originals[0], round=new Session(chartFor(track,'standard'),'keyboard'), notes=round.chart.notes;
      let next=0;
      for (let t=0;t<=track.durationMs;t+=1000/fps) {
        for (;next<notes.length && notes[next].hitTimeMs+next%5*20<=t;next++) round.enter(notes[next].hand,notes[next].targetId,notes[next].hitTimeMs+next%5*20);
        round.advance(t);
      }
      return round.summary();
    };
    for (const fps of [15,30,120]) expect(run(fps)).toEqual(run(60));
  });
  test('generated charts are deterministic and playable, and bad ones are rejected',()=>{
    for (const track of originals) for (const difficulty of difficulties) {
      expect(validateChart(chartFor(track,difficulty))).toEqual([]);
      expect(generateNotes(track,difficulty)).toEqual(generateNotes(track,difficulty));
    }
    for (const notes of [[],[tap('a',1000),tap('a',3000,'LL')],[tap('a',1000),tap('b',1100,'LL')],[tap('a',90000)],[{...tap('a',1000),hand:'R' as const}]])
      expect(validateChart(chart(notes)).length).toBeGreaterThan(0);
  });
  test('the clock uses the output timestamp without subtracting latency twice, and pausing freezes it',()=>{
    const map=new ClockMap();
    map.sample({currentTime:2,outputLatency:.1,getOutputTimestamp:()=>({contextTime:1.9,performanceTime:5000})},5000);
    expect(map.context(5000)).toBeCloseTo(1900);
    const clock=new SongClock(map);
    clock.start(1900,0);
    expect(clock.at(6000)).toBeCloseTo(1000);
    clock.pause(6000);
    expect(clock.at(9000)).toBeCloseTo(1000);
  });
  test('themes are valid and stage state depends only on song time',()=>{
    for (const theme of themes) expect(validateTheme(theme)).toEqual([]);
    const director=new StageDirector(originals[0],themes[0]), before=director.at(40000);
    director.at(90000);
    expect(director.at(40000)).toEqual(before);
  });
});
