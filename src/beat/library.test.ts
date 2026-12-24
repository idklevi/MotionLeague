import {readFileSync,readdirSync} from 'node:fs';
import {afterEach,describe,expect,test,vi} from 'vitest';
import {analyze} from './analysis';
import {clipNotes,makeChart,validateChart} from './chart';
import {ClockMap,SongClock} from './clock';
import {applyCharts,chartFor,chartStatus,exportCharts,importSong,originals} from './library';
import {contrast,dominantColors,safePalette,stagePalette} from './palette';
import {deleteScores,localScores,saveScore,scoreKey} from './scores';
import {Session} from './session';
import {nameFromFile,readTags} from './tags';
import {themes} from './themes';
import type {Track} from './types';

const local:Track={...originals[0],id:'local-1',origin:'local',title:'Private title',artist:'Private artist',fileName:'private.mp3'};
afterEach(()=>vi.unstubAllGlobals());

describe('Beat Strike library',()=>{
  test('bad files are refused with a reason before anything is stored',async ()=>{
    const fail=async ()=>{throw Error('decode');};
    const short=async ()=>({duration:5}) as AudioBuffer, long=async ()=>({duration:900}) as AudioBuffer;
    const song=new File([new Uint8Array(100)],'a.mp3');
    await expect(importSong(new File(['x'],'a.txt',{type:'text/plain'}),fail)).rejects.toThrow('not an audio file');
    await expect(importSong(new File([],'a.mp3'),fail)).rejects.toThrow('empty');
    await expect(importSong(song,fail)).rejects.toThrow('could not read');
    await expect(importSong(song,short)).rejects.toThrow('shorter than 12');
    await expect(importSong(song,long)).rejects.toThrow('longer than 12');
  });
  test('file names and ID3 tags give a title and artist, and damaged tags are harmless',()=>{
    expect(nameFromFile('03 Some Artist - A Song - Live.mp3')).toEqual({artist:'Some Artist',title:'A Song - Live'});
    expect(nameFromFile('7_rings.mp3').title).toContain('rings');
    const part=(id:string,value:string)=>[...id].map(c=>c.charCodeAt(0)).concat([0,0,0,value.length+1,0,0,3],[...value].map(c=>c.charCodeAt(0)));
    const body=[...part('TIT2','Tagged'),...part('TPE1','Maker')];
    const bytes=new Uint8Array([73,68,51,3,0,0,0,0,0,body.length,...body,...new Array(20).fill(0)]);
    expect(readTags(bytes.buffer)).toMatchObject({title:'Tagged',artist:'Maker'});
    for (let cut=0;cut<bytes.length;cut+=3) expect(()=>readTags(bytes.slice(0,cut).buffer)).not.toThrow();
  });
  test('chart files carry no personal details and only fit their own recording',()=>{
    const saved=exportCharts({...local,edits:{standard:chartFor(local,'standard').notes}}), text=JSON.stringify(saved);
    for (const secret of ['Private title','Private artist','private.mp3']) expect(text).not.toContain(secret);
    const back=applyCharts(local,JSON.parse(text));
    expect(chartFor(back,'standard')).toEqual(chartFor(local,'standard'));
    expect(()=>applyCharts({...local,fingerprint:'other'},saved)).toThrow('different recording');
    expect(()=>applyCharts(local,{...saved,timing:{...saved.timing,bpm:0}})).toThrow('timing');
    expect(()=>applyCharts(local,{...saved,edits:{standard:[{id:'x'}]}})).toThrow('not playable');
    for (const junk of [null,[],'x',{}]) expect(()=>applyCharts(local,junk)).toThrow();
  });
  test('changing a reviewed chart makes it provisional again',()=>{
    const chart=chartFor(local,'standard'), reviewed={...local,reviewed:{standard:chart.chartVersion}};
    expect(chartStatus(reviewed,chart)).toBe('reviewed');
    const edited={...reviewed,edits:{standard:chart.notes.slice(1)}};
    expect(chartStatus(edited,chartFor(edited,'standard'))).toBe('provisional');
    expect(chartStatus(originals[0],chartFor(originals[0],'standard'))).toBe('original');
  });
  test('an excerpt keeps song times and has its own score table',()=>{
    const full=chartFor(local,'standard'), part=chartFor({...local,excerpt:{startMs:20000,endMs:50000}},'standard');
    expect(part.notes[0].hitTimeMs).toBeGreaterThan(20000);
    expect(part.notes.at(-1)!.hitTimeMs).toBeLessThanOrEqual(49700);
    expect(validateChart(part)).toEqual([]);
    expect(scoreKey(part,'camera')).not.toBe(scoreKey(full,'camera'));
    expect(clipNotes(full.notes,0,1000,1300)).toEqual([]);
  });
  test('tempo analysis finds a click track, and silence gets no confidence',()=>{
    const rate=22050, sound=new Float32Array(rate*20), first=.4, step=60/123;
    for (let beat=0;first+beat*step<19.9;beat++) for (let i=0;i<900 && Math.round((first+beat*step)*rate)+i<sound.length;i++)
      sound[Math.round((first+beat*step)*rate)+i]+=Math.sin(i*.09)*Math.exp(-i/160)*(beat%4 ? .6 : .9);
    const {timing,confidence}=analyze([sound],rate);
    expect(Math.abs(timing.bpm-123)).toBeLessThan(.6);
    const phase=((timing.firstBeatMs-first*1000)%(step*1000)+step*1000)%(step*1000);
    expect(Math.min(phase,step*1000-phase)).toBeLessThan(20);
    expect(analyze([new Float32Array(rate*14)],rate).confidence).toBeLessThan(confidence);
  });
  test('cover colours are repeatable and targets stay readable on any cover',()=>{
    const paint=(...colors:number[][])=>new Uint8ClampedArray(Array.from({length:400},(_,i)=>[...colors[i%colors.length],255]).flat());
    for (const pixels of [paint([10,10,10]),paint([255,255,255]),paint([255,210,230],[250,200,220]),paint([5,60,40],[255,120,0],[30,190,255])]) {
      const colors=dominantColors(pixels);
      expect(dominantColors(pixels)).toEqual(colors);
      const palette=safePalette(stagePalette(colors,themes[0].palette));
      for (const color of [palette.primary,palette.secondary]) expect(contrast(color,palette.base)).toBeGreaterThanOrEqual(3);
      expect(palette.primary).not.toBe(palette.secondary);
    }
  });
  test('the clock follows drift gently, survives a bad output timestamp and does not run while stopped',()=>{
    const map=new ClockMap(), clock=new SongClock(map);
    let previous=-Infinity, last=0;
    clock.start(0,0);
    for (let t=0;t<60000;t+=16) {
      map.sample({currentTime:t*1.0005/1000+(t%7)/2000,outputLatency:0},t);
      const at=clock.at(t);
      if (t) expect(at).toBeGreaterThan(previous);
      previous=at;
      last=t;
    }
    expect(Math.abs(previous-last*1.0005)).toBeLessThan(5);
    const stale=new ClockMap();
    stale.sample({currentTime:5,outputLatency:.05,getOutputTimestamp:()=>({contextTime:.001,performanceTime:10})},9000);
    expect(stale.source).toBe('latency-estimate');
    expect(stale.context(9000)).toBeCloseTo(4950);
  });
  test('nothing from before a pause can score after it',()=>{
    const session=new Session(makeChart('t','f','standard',20000,[{id:'a',hitTimeMs:3000,hand:'L',targetId:'LH',type:'tap'}]),'camera');
    session.enter('L','LH',2700);
    session.resumeAt(2900);
    expect(session.enter('L','LH',2890)).toBeNull();
    expect(session.advance(3600)[0].judgment).toBe('miss');
  });
  test('scores stay separate by input, survive bad storage and delete with their song',()=>{
    const store=new Map<string,string>([['motionleague.beat-strike.scores.v1','{broken']]);
    vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k) ?? null,setItem:(k:string,v:string)=>{store.set(k,v);}});
    const chart=chartFor(local,'standard'), row=(score:number)=>({...new Session(chart,'camera').summary(),score});
    for (const score of [100,900,500,300,700,200]) saveScore(chart,'camera',row(score),score);
    expect(localScores(chart,'camera').map(r=>r.score)).toEqual([900,700,500,300,200]);
    expect(localScores(chart,'keyboard')).toEqual([]);
    deleteScores(local.id);
    expect(localScores(chart,'camera')).toEqual([]);
    vi.stubGlobal('localStorage',{getItem:()=>null,setItem:()=>{throw Error('full');}});
    expect(saveScore(chart,'camera',row(5))).toMatchObject({stored:false,place:1});
  });
  test('on the public site a personal song leaves nothing in browser storage',async ()=>{
    const store=new Map<string,string>();
    vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k) ?? null,setItem:(k:string,v:string)=>{store.set(k,v);}});
    vi.stubEnv('MODE','deployment');
    vi.resetModules();
    const scores=await import('./scores'), library=await import('./library');
    const chart=chartFor(local,'standard'), row=new Session(chart,'camera').summary();
    expect(library.LOCAL_BUILD).toBe(false);
    expect(scores.saveScore(chart,'camera',{...row,score:10})).toMatchObject({stored:true,best:true});
    expect(scores.localScores(chart,'camera')).toHaveLength(1);
    expect(store.size).toBe(0);
    scores.saveScore(chartFor(originals[0],'standard'),'camera',row);
    expect([...store.values()].join()).not.toContain('local-');
    expect(store.size).toBe(1);
    scores.deleteScores(local.id);
    expect(scores.localScores(chart,'camera')).toEqual([]);
    vi.unstubAllEnvs();
    vi.resetModules();
  });
  test('no Beat Strike source can reach a server',()=>{
    const root=new URL('.',import.meta.url);
    const files=readdirSync(root,{recursive:true}).map(String).filter(name=>/\.tsx?$/.test(name) && !name.includes('.test.'));
    expect(files.length).toBeGreaterThan(15);
    for (const name of files) {
      const source=readFileSync(new URL(name,root),'utf8');
      expect(source,name).not.toMatch(/supabase|from '[^']*(?:competition|casual|rankings)'|sendBeacon|XMLHttpRequest|WebSocket|\bfetch\(|https?:\/\/(?!www\.w3\.org)/i);
    }
  });
});
