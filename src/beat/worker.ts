import {analyze} from './analysis';
import {renderSong,renderWarmup,songs} from './synth';

export type Job = {kind:'analyze';channels:Float32Array<ArrayBuffer>[];rate:number;bpm?:number} | {kind:'song';id:string} | {kind:'warmup'};
export function runJob(job:Job) {
  if (job.kind==='analyze') return analyze(job.channels,job.rate,job.bpm ? {bpm:job.bpm} : undefined);
  if (job.kind==='warmup') return renderWarmup();
  const song=songs.find(entry=>entry.id===job.id);
  if (!song) throw Error('Unknown track');
  return renderSong(song);
}
if (typeof WorkerGlobalScope!=='undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage=(event:MessageEvent<Job>)=>{
    try {
      const value=runJob(event.data) as {channels?:Float32Array<ArrayBuffer>[]};
      (self as unknown as Worker).postMessage({value},value.channels?.map(channel=>channel.buffer) ?? []);
    } catch (error) {self.postMessage({error:String(error)});}
  };
}
declare const WorkerGlobalScope:{new():object}|undefined;
