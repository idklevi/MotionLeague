import {afterEach, expect, it, vi} from 'vitest';
import {ArenaAudio} from './arena-audio';

afterEach(()=>vi.unstubAllGlobals());

it('stays silent before opt-in and schedules distinct bounded feedback sounds',async ()=>{
  const frequencies:number[]=[];
  const times:number[]=[];
  class TestContext {
    state='running';
    currentTime=1;
    destination={};
    resume=vi.fn().mockResolvedValue(undefined);
    close=vi.fn().mockResolvedValue(undefined);
    createOscillator() {
      const frequency={value:0};
      return {frequency,connect:(gain: unknown)=>gain,disconnect:vi.fn(),start:(time:number)=>{
        frequencies.push(frequency.value); times.push(time);
      },stop:vi.fn()};
    }
    createGain() {
      return {gain:{setValueAtTime:vi.fn(),exponentialRampToValueAtTime:vi.fn()},connect:vi.fn(),disconnect:vi.fn()};
    }
  }
  vi.stubGlobal('AudioContext',TestContext);
  const audio=new ArenaAudio();
  audio.feedback('rep');
  expect(frequencies).toEqual([]);
  expect(await audio.enable()).toBe(true);
  audio.feedback('rep');
  audio.feedback('obstacle');
  audio.feedback('counter');
  audio.feedback('record',.23);
  expect(frequencies).toEqual([620,420,630,440,660,880,660,880,1170]);
  expect(times.at(-1)).toBeCloseTo(1.38);
  audio.close();
  audio.feedback('incoming');
  expect(frequencies).toHaveLength(9);
});
