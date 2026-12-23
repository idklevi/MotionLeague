import type {Curves,Section,SectionKind,Timing} from './types';

export type Analysis = {durationMs:number;timing:Timing;sections:Section[];curves:Curves;confidence:number};
const HOP = 256, SIZE = 1024, BANDS = 24;

function fft(re:Float32Array,im:Float32Array,cos:Float32Array,sin:Float32Array) {
  const n=re.length;
  for (let i=1,j=0;i<n;i++) {
    let bit=n>>1;
    for (;j&bit;bit>>=1) j^=bit;
    j^=bit;
    if (i<j) {const a=re[i];re[i]=re[j];re[j]=a;const b=im[i];im[i]=im[j];im[j]=b;}
  }
  for (let size=2;size<=n;size<<=1) {
    const half=size>>1, stride=n/size;
    for (let from=0;from<n;from+=size) for (let k=0;k<half;k++) {
      const c=cos[k*stride], s=sin[k*stride], a=from+k, b=a+half;
      const x=re[b]*c-im[b]*s, y=re[b]*s+im[b]*c;
      re[b]=re[a]-x;im[b]=im[a]-y;re[a]+=x;im[a]+=y;
    }
  }
}

/** Averages channels and lowers the rate to roughly 22 kHz. */
export function downmix(channels:Float32Array[],sampleRate:number) {
  const step=Math.max(1,Math.round(sampleRate/22050)), length=Math.floor(channels[0].length/step);
  const data=new Float32Array(length);
  for (const channel of channels) for (let i=0;i<length;i++) {
    let sum=0;
    for (let j=0;j<step;j++) sum+=channel[i*step+j];
    data[i]+=sum/step/channels.length;
  }
  return {data,rate:sampleRate/step};
}

const percentile=(values:Float32Array,part:number)=>{
  const sorted=Float32Array.from(values).sort();
  return sorted[Math.floor((sorted.length-1)*part)] || 0;
};
const pack=(values:Float32Array)=>{
  const top=percentile(values,.985) || 1;
  return Uint8Array.from(values,v=>Math.max(0,Math.min(255,Math.round(255*Math.sqrt(Math.max(0,v)/top)))));
};

export function analyze(channels:Float32Array[],sampleRate:number,hint?:{bpm?:number}):Analysis {
  const {data,rate}=downmix(channels,sampleRate);
  const durationMs=Math.round(channels[0].length/sampleRate*1000);
  const frames=Math.max(1,Math.floor((data.length-SIZE)/HOP)+1), fps=rate/HOP;
  const cos=new Float32Array(SIZE/2), sin=new Float32Array(SIZE/2), window=new Float32Array(SIZE);
  for (let i=0;i<SIZE/2;i++) {cos[i]=Math.cos(2*Math.PI*i/SIZE);sin[i]=-Math.sin(2*Math.PI*i/SIZE);}
  for (let i=0;i<SIZE;i++) window[i]=.5-.5*Math.cos(2*Math.PI*i/SIZE);
  const edges=Array.from({length:BANDS+1},(_,i)=>Math.max(i+1,Math.round(40*Math.pow(9000/40,i/BANDS)/rate*SIZE)));
  const flux=new Float32Array(frames), low=new Float32Array(frames), level=new Float32Array(frames), bright=new Float32Array(frames), punch=new Float32Array(frames);
  let weight=0;
  const chroma=new Float32Array(frames*12), bins=new Int8Array(SIZE/2).fill(-1);
  for (let b=3;b<SIZE/2;b++) {
    const hz=b*rate/SIZE;
    if (hz>110 && hz<2200) bins[b]=((Math.round(12*Math.log2(hz/440))%12)+12)%12;
  }
  const re=new Float32Array(SIZE), im=new Float32Array(SIZE);
  let before=new Float32Array(BANDS), now=new Float32Array(BANDS);
  for (let f=0;f<frames;f++) {
    let power=0, body=0;
    for (let i=0;i<SIZE;i++) {const v=data[f*HOP+i] || 0;re[i]=v*window[i];im[i]=0;power+=v*v;}
    fft(re,im,cos,sin);
    for (let b=0;b<BANDS;b++) {
      let sum=0;
      for (let k=edges[b];k<Math.max(edges[b]+1,edges[b+1]) && k<SIZE/2;k++) sum+=Math.hypot(re[k],im[k]);
      if (b>=17) bright[f]+=sum;
      // Linear loudness, with extra trust in the deepest band, separates drums from light offbeat hats.
      body+=b<4 ? sum*1.6 : sum*.5;
      now[b]=Math.log1p(8*sum);
      const rise=Math.max(0,now[b]-before[b]);
      if (f) {flux[f]+=rise;if (b<5) low[f]+=rise;}
    }
    for (let k=3;k<SIZE/2;k++) if (bins[k]>=0) chroma[f*12+bins[k]]+=Math.hypot(re[k],im[k]);
    level[f]=Math.sqrt(power/SIZE);
    punch[f]=f ? Math.max(0,body-weight) : 0;
    weight=body;
    [before,now]=[now,before];
  }
  // Flux from a centred window leads the attack, so frame f describes the sound near its middle.
  const centre=SIZE/2/rate*1000, frameMs=1000/fps;
  const sharpen=(curve:Float32Array)=>{
    const out=new Float32Array(frames), reach=Math.round(fps*.35);
    let sum=0;
    for (let i=-reach;i<frames;i++) {
      if (i+reach<frames) sum+=curve[i+reach];
      if (i-reach-1>=0) sum-=curve[i-reach-1];
      if (i>=0) out[i]=Math.max(0,curve[i]-1.15*sum/(2*reach+1));
    }
    return out;
  };
  const onset=sharpen(flux), bass=sharpen(low);
  const mix=onset.map((v,i)=>v+bass[i]);

  const tempo=findTempo(mix,fps,hint?.bpm);
  const beatFrames=60*fps/tempo.bpm;
  tempo.phase=drumPhase(tempo.phase,beatFrames,punch);
  const steady=measureDrift(punch,beatFrames,tempo.phase);
  let beats:number[]|undefined, confidence=tempo.confidence;
  const toMs=(frame:number)=>frame*frameMs+centre+ONSET_LAG;
  let firstBeatMs=toMs(tempo.phase);
  if (steady.drifts) {
    beats=trackBeats(mix,beatFrames).map(frame=>Math.round(toMs(frame)*10)/10).filter(t=>t>=0);
    firstBeatMs=beats[0] ?? 0;
    confidence*=.75;
  }
  const beatMs=60000/tempo.bpm;
  if (!beats) while (firstBeatMs-beatMs>=0) firstBeatMs-=beatMs;
  const times=beats ?? Array.from({length:Math.max(0,Math.floor((durationMs-firstBeatMs)/beatMs)+1)},(_,i)=>firstBeatMs+i*beatMs);
  const frameOf=(ms:number)=>Math.round((ms-centre-ONSET_LAG)/frameMs);
  const downbeat=findDownbeat(times.map(frameOf),bass,punch,chroma,frames);
  const timing:Timing={bpm:Math.round(tempo.bpm*1000)/1000,firstBeatMs:Math.round(firstBeatMs*10)/10,downbeat,...beats ? {beats} : {}};
  const sections=findSections(times,downbeat,frameOf,level,bass,bright,chroma,frames,durationMs);

  // Stored curves use song time directly: index / rate is the moment of the sound.
  const shift=(curve:Float32Array)=>{
    const out=new Float32Array(Math.ceil(durationMs/frameMs)+1);
    for (let i=0;i<out.length;i++) {const from=Math.round(i-(centre+ONSET_LAG)/frameMs);out[i]=curve[from] || 0;}
    return out;
  };
  const buckets=Math.min(2400,Math.max(1,Math.ceil(durationMs/60))), peaks=new Float32Array(buckets);
  for (let i=0;i<data.length;i++) {const b=Math.floor(i/data.length*buckets);const v=Math.abs(data[i]);if (v>peaks[b]) peaks[b]=v;}
  return {durationMs,timing,sections,confidence:Math.max(0,Math.min(1,confidence)),
    curves:{rate:fps,onset:pack(shift(onset)),low:pack(shift(bass)),peaks:pack(peaks),level:pack(shift(level))}};
}
/** Measured on tracks with known note times: the flux peak sits this far before the attack at the window centre. */
const ONSET_LAG = 4;

function findTempo(curve:Float32Array,fps:number,hint?:number) {
  const n=curve.length;
  const correlate=(lag:number)=>{
    const whole=Math.floor(lag), part=lag-whole;
    let sum=0;
    for (let i=0;i+whole+1<n;i++) sum+=curve[i]*(curve[i+whole]*(1-part)+curve[i+whole+1]*part);
    return sum/(n-whole);
  };
  const zero=correlate(0) || 1;
  let best=hint ?? 120, bestScore=-Infinity;
  if (!hint) for (let bpm=62;bpm<=196;bpm+=.5) {
    const lag=60*fps/bpm;
    if (lag*4>=n) continue;
    const score=(correlate(lag)+.5*correlate(lag*2)+.6*correlate(lag*4)+.3*correlate(lag/2))/zero*Math.exp(-.5*(Math.log2(bpm/122)/.75)**2);
    if (score>bestScore) {bestScore=score;best=bpm;}
  }
  // Lay a comb over the whole song. Long songs separate tempos a few hundredths of a BPM apart.
  const comb=(bpm:number)=>{
    const lag=60*fps/bpm, cells=Math.max(1,Math.round(lag)), sums=new Float32Array(cells);
    for (let i=0;i<n;i++) if (curve[i]) {
      const position=i/lag%1*cells;
      sums[Math.floor(position)%cells]+=curve[i];
    }
    let phase=0, top=-1;
    for (let i=0;i<cells;i++) {
      const value=sums[(i+cells-1)%cells]*.6+sums[i]+sums[(i+1)%cells]*.6;
      if (value>top) {top=value;phase=i;}
    }
    let x=0, w=0;
    for (let d=-2;d<=2;d++) {const v=sums[(phase+d+cells)%cells];x+=v*d;w+=v;}
    return {score:top,phase:((phase+.5+(w ? x/w : 0))/cells*lag+lag)%lag};
  };
  let result=comb(best);
  for (const [reach,step] of [[hint ? .6 : 1.2,.05],[.06,.005]]) {
    const middle=best;
    for (let bpm=middle-reach;bpm<=middle+reach;bpm+=step) {
      const next=comb(bpm);
      if (next.score>result.score*1.0001) {result=next;best=bpm;}
    }
  }
  // Studio tempos are nearly always whole numbers. Prefer one when it explains the song as well.
  const round=Math.round(best), rounded=comb(round);
  if (Math.abs(round-best)<.12 && rounded.score>=result.score*.97) {best=round;result=rounded;}
  let total=0;
  for (const v of curve) total+=v;
  const lag=60*fps/best, uniform=total/lag*2.2;
  return {bpm:best,phase:result.phase,confidence:Math.min(1,Math.max(0,(result.score/(uniform || 1)-1)/3.2))};
}

/** Offbeat hats and swung notes can outvote the kick in the comb, so the beat position follows drum weight instead. */
function drumPhase(phase:number,lag:number,punch:Float32Array) {
  const cells=Math.round(lag), sums=new Float32Array(cells);
  for (let i=0;i<punch.length;i++) sums[Math.floor(i/lag%1*cells)%cells]+=punch[i];
  const at=(i:number)=>sums[((i%cells)+cells)%cells], around=(i:number)=>at(i-2)*.5+at(i-1)+at(i)+at(i+1)+at(i+2)*.5;
  const here=Math.floor(phase/lag*cells);
  let top=here;
  for (let i=0;i<cells;i++) if (around(i)>around(top)) top=i;
  if (around(top)<=around(here)*1.08) return phase;
  let x=0, w=0;
  for (let d=-2;d<=2;d++) {x+=at(top+d)*d;w+=at(top+d);}
  return ((top+.5+(w ? x/w : 0))/cells*lag+lag)%lag;
}

/** Checks whether beats in each stretch of the song still land on one constant grid. */
function measureDrift(curve:Float32Array,lag:number,phase:number) {
  const span=Math.round(lag*32), cells=32;
  let judged=0, off=0;
  for (let from=0;from+span<=curve.length;from+=span) {
    const sums=new Float32Array(cells);
    let total=0;
    for (let i=from;i<from+span;i++) {sums[Math.floor((((i-phase)/lag%1)+1)%1*cells)]+=curve[i];total+=curve[i];}
    const top=Math.max(...sums), near=Math.max(sums[0],sums[1],sums[cells-1],sums[2],sums[cells-2]);
    // Syncopated bars may peak between beats. Drift means the beat position itself has gone quiet.
    if (top<total/cells*2.5) continue;
    judged++;
    if (near<top*.45) off++;
  }
  return {drifts:judged>=4 && off>=judged*.4};
}

/** Ellis-style dynamic programming beat tracker for music whose tempo moves. */
function trackBeats(curve:Float32Array,lag:number) {
  const n=curve.length, score=new Float32Array(n), from=new Int32Array(n).fill(-1);
  let mean=0;
  for (const v of curve) mean+=v;
  mean=mean/n || 1;
  for (let i=0;i<n;i++) {
    let best=0;
    for (let j=Math.round(i-lag*1.6);j<=i-lag*.6;j++) if (j>=0) {
      const value=score[j]-6*Math.log((i-j)/lag)**2;
      if (value>best) {best=value;from[i]=j;}
    }
    score[i]=curve[i]/mean+best;
  }
  let at=n-1;
  for (let i=Math.max(0,n-Math.round(lag*2));i<n;i++) if (score[i]>score[at]) at=i;
  const beats:number[]=[];
  for (;at>=0;at=from[at]) beats.push(at);
  return beats.reverse();
}

function chromaChange(frames:number[],chroma:Float32Array,count:number,at:number,span:number) {
  const a=new Float32Array(12), b=new Float32Array(12);
  for (const [into,from,to] of [[a,frames[at-span],frames[at]],[b,frames[at],frames[at+span]]] as const)
    for (let f=Math.max(0,from ?? 0);f<Math.min(count,to ?? 0);f++) for (let p=0;p<12;p++) into[p]+=chroma[f*12+p];
  let dot=0, x=0, y=0;
  for (let p=0;p<12;p++) {dot+=a[p]*b[p];x+=a[p]**2;y+=b[p]**2;}
  return x && y ? 1-dot/Math.sqrt(x*y) : 0;
}
function findDownbeat(frames:number[],bass:Float32Array,onset:Float32Array,chroma:Float32Array,count:number) {
  const near=(curve:Float32Array,f:number)=>Math.max(curve[f-1] || 0,curve[f] || 0,curve[f+1] || 0);
  const kick=[0,0,0,0], snare=[0,0,0,0], change=[0,0,0,0];
  frames.forEach((f,i)=>{
    kick[i%4]+=near(bass,f);
    snare[i%4]+=Math.max(0,near(onset,f)-near(bass,f));
    if (i>=2 && i+2<frames.length) change[i%4]+=chromaChange(frames,chroma,count,i,2);
  });
  const norm=(values:number[])=>{const sum=values.reduce((a,b)=>a+b,0) || 1;return values.map(v=>v/sum);};
  const k=norm(kick), s=norm(snare), c=norm(change);
  let best=0, top=-Infinity;
  for (let d=0;d<4;d++) {
    const score=k[d]+.6*k[(d+2)%4]+.5*(s[(d+1)%4]+s[(d+3)%4])+2.4*c[d];
    if (score>top) {top=score;best=d;}
  }
  return best;
}

/**
 * Splits the song where loudness, bass and harmony change together, then names parts by relative energy.
 * The names are estimates for stage direction. The editor lets the player correct them.
 */
function findSections(times:number[],downbeat:number,frameOf:(ms:number)=>number,level:Float32Array,bass:Float32Array,
  high:Float32Array,chroma:Float32Array,frames:number,durationMs:number):Section[] {
  const bars:number[]=[];
  for (let i=downbeat;i<times.length;i+=4) bars.push(times[i]);
  if (bars.length<6) return [{startMs:0,endMs:durationMs,kind:'verse',transitionMs:0}];
  const feature=bars.map((time,b)=>{
    const from=Math.max(0,frameOf(time)), to=Math.min(frames,frameOf(bars[b+1] ?? durationMs)), row=new Float32Array(15);
    for (let f=from;f<to;f++) {
      row[0]+=level[f];
      row[1]+=bass[f];
      row[2]+=high[f];
      for (let p=0;p<12;p++) row[3+p]+=chroma[f*12+p];
    }
    const size=Math.max(1,to-from);
    row[0]/=size;row[1]/=size;row[2]/=size;
    let norm=0;
    for (let p=3;p<15;p++) norm+=row[p]**2;
    norm=Math.sqrt(norm) || 1;
    for (let p=3;p<15;p++) row[p]/=norm;
    return row;
  });
  for (const at of [0,1,2]) {
    const top=Math.max(...feature.map(row=>row[at])) || 1;
    feature.forEach(row=>{row[at]=row[at]/top*1.5;});
  }
  const apart=(a:Float32Array,b:Float32Array)=>Math.sqrt(a.reduce((sum,v,i)=>sum+(v-b[i])**2,0));
  const mean=(from:number,to:number)=>{
    const out=new Float32Array(15), rows=feature.slice(Math.max(0,from),to);
    rows.forEach(row=>row.forEach((v,i)=>{out[i]+=v/rows.length;}));
    return out;
  };
  const novelty=bars.map((_,b)=>b<2 || b>bars.length-2 ? 0 : apart(mean(b-4,b),mean(b,b+4)));
  const cuts=[0], ordered=novelty.map((v,b)=>({b,v:v*(b%4===0 ? 1.25 : b%2===0 ? 1 : .7)})).sort((a,b)=>b.v-a.v);
  const floor=percentile(Float32Array.from(novelty),.55);
  for (const {b,v} of ordered) {
    if (v<=floor || cuts.length>=Math.max(4,bars.length/6)) break;
    if (cuts.every(cut=>Math.abs(cut-b)>=4) && bars.length-b>=2) cuts.push(b);
  }
  cuts.sort((a,b)=>a-b);
  const parts=cuts.map((from,i)=>{
    const to=cuts[i+1] ?? bars.length, row=mean(from,to);
    return {from,to,energy:row[0]+row[1]*.8+row[2]*.8};
  });
  // Quiet openings and endings would make every other part look loud, so the scale comes from the middle.
  const inner=(parts.length>3 ? parts.slice(1,-1) : parts).map(part=>part.energy);
  const loudest=Math.max(...inner), lowest=Math.min(...inner), range=Math.max(loudest-lowest,loudest*.12) || 1;
  // A song that is loud nearly throughout still needs contrast, so at most about half of it counts as chorus.
  const loud=new Set<number>();
  let bold=0;
  for (const i of parts.map((_part,i)=>i).sort((a,b)=>parts[b].energy-parts[a].energy)) {
    if ((parts[i].energy-lowest)/range<.6 || bold && bold+parts[i].to-parts[i].from>bars.length*.5) continue;
    if ((i===0 || i===parts.length-1) && parts.length>3) continue;
    loud.add(i);
    bold+=parts[i].to-parts[i].from;
  }
  const kinds:SectionKind[]=parts.map((part,i)=>{
    const energy=(part.energy-lowest)/range;
    if (loud.has(i)) return 'chorus';
    if (i===0 && energy<.7) return 'intro';
    if (i===parts.length-1 && i>1 && energy<.75) return 'outro';
    return energy<.22 && i>1 ? 'bridge' : 'verse';
  });
  kinds.forEach((kind,i)=>{if (kind==='verse' && kinds[i+1]==='chorus' && parts[i].to-parts[i].from<=8 && i>0) kinds[i]='build';});
  return parts.map((part,i)=>({startMs:i ? Math.round(bars[part.from]) : 0,
    endMs:i<parts.length-1 ? Math.round(bars[part.to]) : durationMs,kind:kinds[i],transitionMs:kinds[i]==='chorus' ? 350 : 900}));
}
