import type {Section,SectionKind,Timing} from './types';

/**
 * Original test tracks, composed for MotionLeague and rendered from the scores below.
 * They contain no samples, recordings or melodies from any other song.
 */
type Part = [SectionKind,number];
type Song = {
  id:string; title:string; themeId:string; bpm:number; root:number; scale:number[]; swing:number; parts:Part[];
  chords:number[][]; bassLine:string; hook:(number|null)[]; verse:(number|null)[]; kick:Partial<Record<SectionKind,string>>;
  snare:string; hats:string; lead:'pluck'|'saw'|'bell'; gain:number;
};
const minor=[0,2,3,5,7,8,10], major=[0,2,4,5,7,9,11], _=null;
export const songs:Song[] = [
  {id:'thorn-parade',title:'Thorn Parade',themeId:'crimson-rose',bpm:104,root:40,scale:minor,swing:0,gain:.9,
    parts:[['intro',4],['verse',8],['build',4],['chorus',8],['bridge',4],['build',2],['chorus',8],['outro',2]],
    chords:[[0,2,4],[5,7,9],[3,5,7],[4,6,8]],bassLine:'x..x..x...x.x...',
    hook:[7,_,7,8,_,7,_,4, 5,_,4,_,2,_,_,_, 7,_,7,8,_,9,_,11, 9,_,8,_,7,_,_,_],
    verse:[_,_,4,_,_,2,_,_, 4,_,_,5,_,4,_,_],kick:{verse:'x.....x.x.......',build:'x...x...x...x...',chorus:'x.....x.x..x....',bridge:'x...............'},
    snare:'....x.......x...',hats:'x.x.x.xxx.x.x.x.',lead:'saw'},
  {id:'volt-harbor',title:'Volt Harbor',themeId:'chrome-current',bpm:128,root:45,scale:minor,swing:0,gain:.85,
    parts:[['intro',4],['verse',8],['build',4],['chorus',12],['bridge',6],['build',4],['chorus',8],['outro',2]],
    chords:[[0,2,4],[3,5,7],[5,7,9],[6,8,10]],bassLine:'..x...x...x...x.',
    hook:[7,_,_,9,_,_,11,_, 9,_,7,_,8,_,7,_, 4,_,_,7,_,_,9,_, 8,_,7,_,6,_,4,_],
    verse:[0,_,4,_,7,_,4,_, 0,_,4,_,8,_,7,_],kick:{verse:'x...x...x...x...',build:'x...x...x...x...',chorus:'x...x...x...x...',bridge:''},
    snare:'....x.......x...',hats:'..x...x...x...x.',lead:'pluck'},
  {id:'sugar-static',title:'Sugar Static',themeId:'candy-riot',bpm:118,root:43,scale:major,swing:.12,gain:.9,
    parts:[['intro',4],['verse',8],['build',4],['chorus',8],['verse',4],['build',4],['chorus',8],['outro',4]],
    chords:[[0,2,4],[4,6,8],[5,7,9],[3,5,7]],bassLine:'x..x..x.x..x..x.',
    hook:[4,_,5,_,7,_,_,7, _,8,_,7,_,4,_,_, 4,_,5,_,7,_,_,9, _,8,_,7,_,_,_,_],
    verse:[2,_,_,4,_,_,2,_, 0,_,_,1,_,2,_,_],kick:{verse:'x.......x.x.....',build:'x...x...x...x...',chorus:'x...x...x...x.x.',bridge:'x...............'},
    snare:'....x.......x..x',hats:'x.xxx.x.x.xxx.x.',lead:'bell'},
];
export const songPlan = (song:Song) => {
  const barMs=240000/song.bpm, bars=song.parts.reduce((sum,part)=>sum+part[1],0);
  let bar=0;
  const sections:Section[]=song.parts.map(([kind,length])=>{
    const startMs=Math.round(bar*barMs);
    bar+=length;
    return {kind,startMs,endMs:Math.round(bar*barMs)+(bar===bars ? TAIL_MS : 0),transitionMs:kind==='chorus' ? 300 : 800};
  });
  const timing:Timing={bpm:song.bpm,firstBeatMs:0,downbeat:0};
  return {timing,sections,durationMs:Math.round(bars*barMs)+TAIL_MS,bars};
};
const TAIL_MS = 2200, TAU = 2*Math.PI;
const hz = (midi:number) => 440*2**((midi-69)/12);

export function renderSong(song:Song,rate=44100) {
  const plan=songPlan(song), length=Math.ceil(plan.durationMs/1000*rate), step=60/song.bpm/4;
  const left=new Float32Array(length), right=new Float32Array(length), wetL=new Float32Array(length), wetR=new Float32Array(length);
  const duck=new Float32Array(length).fill(1);
  let noise=22222;
  const hiss=()=>{noise=Math.imul(noise,196314165)+907633515|0;return noise/2147483648;};
  const voice=(at:number,seconds:number,make:(t:number,i:number)=>number,gain:number,pan=0,wet=0,ducked=false)=>{
    const from=Math.round(at*rate), count=Math.min(Math.round(seconds*rate),length-from);
    const l=gain*Math.min(1,1-pan), r=gain*Math.min(1,1+pan);
    for (let i=0;i<count;i++) {
      const v=make(i/rate,i)*(ducked ? duck[from+i] : 1);
      left[from+i]+=v*l;right[from+i]+=v*r;
      if (wet) {wetL[from+i]+=v*l*wet;wetR[from+i]+=v*r*wet;}
    }
  };
  const note=(degree:number)=>song.root+12*Math.floor(degree/7)+song.scale[((degree%7)+7)%7];
  // Several detuned saws through a moving one-pole filter.
  const saws=(freq:number,voices:number,spread:number,cut:(t:number)=>number)=>{
    const phase=Array.from({length:voices},(_x,i)=>i*.37%1), inc=phase.map((_x,i)=>freq*(1+spread*(i-(voices-1)/2))/rate);
    let a=0, b=0;
    return (t:number)=>{
      let sum=0;
      for (let v=0;v<voices;v++) {
        let p=phase[v]+=inc[v];
        if (p>=1) p=phase[v]-=1;
        let s=2*p-1;
        if (p<inc[v]) {const x=p/inc[v];s-=2*x-x*x-1;} else if (p>1-inc[v]) {const x=(p-1)/inc[v];s-=x*x+2*x+1;}
        sum+=s;
      }
      const c=1-Math.exp(-TAU*Math.min(16000,cut(t))/rate);
      a+=c*(sum/voices-a);b+=c*(a-b);
      return b;
    };
  };
  const gate=(t:number,end:number,attack=.004,release=.05)=>Math.max(0,Math.min(1,t/attack,(end-t)/release));

  let bar=0;
  song.parts.forEach(([kind,bars],part)=>{
    for (let inPart=0;inPart<bars;inPart++,bar++) {
      const barAt=bar*16*step, chord=song.chords[bar%4], full=kind==='chorus', last=inPart===bars-1, progress=(inPart+1)/bars;
      const at=(s:number)=>barAt+s*step+(s%2 ? song.swing*step : 0);
      const next=song.parts[part+1]?.[0];
      const quiet=last && next==='chorus';
      for (let s=0;s<16;s++) {
        if ((kind!=='intro' || inPart>1) && kind!=='outro' && song.kick[kind]?.[s]==='x' && !(quiet && s>=12)) {
          const time=at(s), from=Math.round(time*rate);
          voice(time,.34,t=>Math.sin(TAU*(47*t+5.2*(1-Math.exp(-t*34))))*Math.exp(-t*9.5)+.35*Math.exp(-t*420),.62);
          for (let i=0;i<.26*rate && from+i<length;i++) duck[from+i]=Math.min(duck[from+i],.32+.68*(i/(.26*rate))**.7);
        }
        const snare=kind==='build' ? inPart===bars-1 ? s%2===0 && s<12 : s%4===0 : song.snare[s]==='x';
        if (snare && kind!=='intro' && kind!=='outro' && kind!=='bridge') {
          const loud=kind==='build' ? .16+.16*progress : full ? .4 : .32;
          let band=0;
          voice(at(s),.24,t=>{const n=hiss();band+=.5*(n-band);return (n-band)*.9*Math.exp(-t*(full ? 15 : 21))+.5*Math.sin(TAU*190*t)*Math.exp(-t*38);},loud,0,.18);
          if (full) for (const late of [.011,.023]) voice(at(s)+late,.09,t=>hiss()*Math.exp(-t*60),.13,late>.02 ? .3 : -.3,.3);
        }
        if (song.hats[s]==='x' && (full || kind==='verse' || kind==='build' && progress>.4)) {
          let band=0;
          voice(at(s),.06,t=>{const n=hiss();band+=.75*(n-band);return (n-band)*Math.exp(-t*75);},(full ? .19 : .12)*(s%4===2 ? 1.25 : 1),.25);
        }
        if (song.bassLine[s]==='x' && (full || kind==='verse' || kind==='build')) {
          const freq=hz(note(chord[0])-(song.root>41 ? 12 : 0)), long=step*(full ? 2.6 : 1.9), saw=saws(freq,2,.006,t=>220+(full ? 1500 : 620)*Math.exp(-t*9));
          voice(at(s),long,t=>(saw(t)*1.1+.75*Math.sin(TAU*freq*t))*gate(t,long),.34,0,0,true);
        }
      }
      // Chords: a held pad in quiet parts, chopped stacks in the chorus.
      const pad=kind==='chorus' ? ['x..x..x...x..x..',.3] : null;
      for (const degree of chord) {
        const freq=hz(note(degree)+12);
        if (pad) for (let s=0;s<16;s++) {
          if ((pad[0] as string)[s]!=='x') continue;
          const saw=saws(freq,3,.009,t=>900+4200*Math.exp(-t*7)), end=step*2.2;
          voice(at(s),end,t=>saw(t)*gate(t,end,.003,.06),.17,(degree%3-1)*.45,.3,true);
        } else {
          const saw=saws(freq,3,.007,t=>kind==='build' ? 500+3600*((inPart+t/(16*step))/bars)**2 : 620+180*Math.sin(t)), end=16*step+.12;
          voice(barAt,end,t=>saw(t)*gate(t,end,.09,.12),kind==='outro' ? .1 : .115,(degree%3-1)*.5,.35);
        }
      }
      const line=full ? song.hook : kind==='verse' || kind==='bridge' ? song.verse : kind==='intro' && inPart>1 ? song.verse : null;
      if (line) for (let s=0;s<16;s++) {
        const degree=line[(s+(bar%2)*16)%line.length];
        if (degree===null) continue;
        const freq=hz(note(degree)+(full ? 24 : 12)+(song.lead==='bell' ? 12 : 0)), end=step*(full ? 1.9 : 2.6);
        if (song.lead==='saw' && full) {
          const saw=saws(freq,3,.006,t=>1400+3800*Math.exp(-t*5));
          voice(at(s),end,t=>saw(t)*gate(t,end),.21,.12,.4);
        } else if (song.lead==='bell') voice(at(s),.5,t=>(Math.sin(TAU*freq*t+1.6*Math.exp(-t*12)*Math.sin(TAU*freq*2.01*t)))*Math.exp(-t*7),full ? .16 : .1,s%4<2 ? -.25 : .25,.45);
        else {const saw=saws(freq,2,.004,t=>700+5200*Math.exp(-t*16));voice(at(s),.4,t=>saw(t)*Math.exp(-t*(full ? 6 : 9)),full ? .26 : .15,s%4<2 ? -.3 : .3,.5);}
      }
      if (kind==='build') {
        let band=0;
        voice(barAt,16*step,t=>{const p=(inPart+t/(16*step))/bars;band+=(.02+.5*p*p)*(hiss()-band);return band;},.05+.16*progress,0,.2);
      }
      if (full && inPart===0) {let band=0;voice(barAt,2.4,t=>{const n=hiss();band+=.6*(n-band);return (n-band)*Math.exp(-t*2.3);},.26,0,.4);}
    }
  });
  const end=bar*16*step;
  for (const degree of song.chords[0]) voice(end,TAIL_MS/1000,t=>Math.sin(TAU*hz(note(degree)+12)*t)*Math.exp(-t*2.1),.16,0,.4);
  // Ping-pong echo on a dotted eighth, then a soft limiter.
  const delay=Math.round(step*3*rate);
  for (let i=delay;i<length;i++) {
    wetL[i]+=wetR[i-delay]*.42;
    wetR[i]+=wetL[i-delay]*.42;
    left[i]+=wetL[i-delay]*.36;
    right[i]+=wetR[i-delay]*.36;
  }
  for (const channel of [left,right]) for (let i=0;i<length;i++) channel[i]=Math.tanh(channel[i]*song.gain*1.15)*.88;
  return {channels:[left,right] as Float32Array<ArrayBuffer>[],rate,...plan};
}

/** A short drum loop for the tutorial. */
export const WARMUP = {bpm:96,bars:14};
export function renderWarmup(rate=44100) {
  const step=60/WARMUP.bpm/4, length=Math.ceil((WARMUP.bars*16*step+1)*rate), mix=new Float32Array(length);
  let noise=777;
  const hiss=()=>{noise=Math.imul(noise,196314165)+907633515|0;return noise/2147483648;};
  const add=(at:number,seconds:number,make:(t:number)=>number,gain:number)=>{
    const from=Math.round(at*rate);
    for (let i=0;i<seconds*rate && from+i<length;i++) mix[from+i]+=make(i/rate)*gain;
  };
  const bass=[40,40,45,43];
  for (let bar=0;bar<WARMUP.bars;bar++) for (let s=0;s<16;s++) {
    const at=(bar*16+s)*step;
    if (s%8===0) add(at,.3,t=>Math.sin(TAU*(48*t+4.5*(1-Math.exp(-t*34))))*Math.exp(-t*10),.7);
    if (s%8===4) add(at,.18,t=>hiss()*Math.exp(-t*24),.26);
    if (s%2===0) add(at,.05,t=>hiss()*Math.exp(-t*90),.1);
    if (s===0 || s===6 || s===10) add(at,.3,t=>Math.sin(TAU*hz(bass[bar%4])*t)*Math.exp(-t*6),.4);
    if (s%4===0) add(at,.25,t=>Math.sin(TAU*hz(64+[0,3,7,10][(bar+s/4)%4])*t)*Math.exp(-t*9),.16);
  }
  for (let i=0;i<length;i++) mix[i]=Math.tanh(mix[i]);
  return {channels:[mix] as Float32Array<ArrayBuffer>[],rate};
}
