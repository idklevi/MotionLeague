import {afterEach, expect, it, vi} from 'vitest';
import {ArenaAudio} from './arena-audio';
import {musicBuffer} from './arena-music';
import {updateAudioPreferences} from './audio-preferences';

afterEach(()=>vi.unstubAllGlobals());

it('starts on opt-in, deduplicates rewards and stops scheduled audio on mute',async ()=>{
  const frequencies:number[]=[];
  const stop=vi.fn();
  const gain=()=>({value:0,setTargetAtTime:vi.fn(),setValueAtTime:vi.fn(),linearRampToValueAtTime:vi.fn(),
    exponentialRampToValueAtTime:vi.fn(),cancelScheduledValues:vi.fn()});
  class TestContext {
    state='running';
    currentTime=1;
    destination={};
    resume=vi.fn().mockResolvedValue(undefined);
    close=vi.fn().mockResolvedValue(undefined);
    createOscillator() {
      const frequency={value:0};
      return {frequency,connect:vi.fn(),disconnect:vi.fn(),start:()=>frequencies.push(frequency.value),stop};
    }
    createGain() {
      return {gain:gain(),connect:vi.fn(),disconnect:vi.fn()};
    }
    createDynamicsCompressor() {
      return {threshold:{value:0},ratio:{value:0},connect:vi.fn()};
    }
  }
  vi.stubGlobal('AudioContext',TestContext);
  vi.stubGlobal('document',{hidden:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
  const audio=new ArenaAudio();
  audio.feedback('rep');
  expect(frequencies).toEqual([]);
  updateAudioPreferences({enabled:true,muted:false});
  expect(await audio.enable()).toBe(true);
  audio.feedback('rep',0,'rep-1');
  audio.feedback('rep',0,'rep-1');
  audio.feedback('obstacle');
  expect(frequencies).toEqual([620,830,420,630]);
  updateAudioPreferences({muted:true});
  expect(stop).toHaveBeenCalledTimes(8);
  audio.feedback('incoming');
  expect(frequencies).toHaveLength(4);
  audio.close();
  updateAudioPreferences({enabled:false,muted:false});
});

it('generates bounded, zero-ended loops and finite result themes',()=>{
  const context={createBuffer:(_channels:number,size:number)=>{
    const samples=new Float32Array(size);
    return {getChannelData:()=>samples};
  }} as unknown as AudioContext;
  const arcade=musicBuffer(context,'arcade');
  const fitness=musicBuffer(context,'fitness');
  const victory=musicBuffer(context,'victory');
  expect([arcade.loop,fitness.loop,victory.loop]).toEqual([true,true,false]);
  expect(arcade.buffer.getChannelData(0).length).not.toBe(fitness.buffer.getChannelData(0).length);
  for(const cue of [arcade,fitness,victory]){
    const signal=cue.buffer.getChannelData(0);
    expect(signal[0]).toBeCloseTo(0);
    expect(signal.at(-1)).toBeCloseTo(0);
    expect(signal.every(value=>Number.isFinite(value)&&Math.abs(value)<1)).toBe(true);
  }
});
