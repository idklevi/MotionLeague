import type {Analysis} from './analysis';
import type {Job} from './worker';

type Rendered = {channels:Float32Array<ArrayBuffer>[];rate:number};
/** Heavy audio work runs in a short-lived worker, so the page stays responsive and memory is returned. */
function run<T>(job:Job,signal?:AbortSignal):Promise<T> {
  return new Promise((resolve,reject)=>{
    if (signal?.aborted) {reject(signal.reason);return;}
    const worker=new Worker(new URL('./worker.ts',import.meta.url),{type:'module'});
    const end=()=>{worker.terminate();signal?.removeEventListener('abort',abort);};
    const abort=()=>{end();reject(signal!.reason);};
    signal?.addEventListener('abort',abort);
    worker.onmessage=event=>{end();if (event.data.error) reject(Error(event.data.error));else resolve(event.data.value);};
    worker.onerror=()=>{end();reject(Error('Audio processing could not start.'));};
    worker.postMessage(job,job.kind==='analyze' ? job.channels.map(channel=>channel.buffer) : []);
  });
}
export const renderOriginal = (id:string,signal?:AbortSignal) => run<Rendered>({kind:'song',id},signal);
export const renderTutorial = (signal?:AbortSignal) => run<Rendered>({kind:'warmup'},signal);
export function analyzeBuffer(buffer:AudioBuffer,bpm?:number) {
  const channels=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i).slice());
  return run<Analysis>({kind:'analyze',channels,rate:buffer.sampleRate,bpm});
}
