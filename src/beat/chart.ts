import type {Chart,Curves,Difficulty,Hand,Note,Section,SectionKind,TargetId,Timing} from './types';
import {sideTargets,targetDistance,targetIds,targets} from './targets';

export const GENERATOR_VERSION = 'g1';
/** Proposed limits, to be tuned with real camera play. Times in ms, speed in shoulder widths per second. */
export const RULES:Record<Difficulty,{approachMs:number;perMinute:number;range:[number,number];eventGap:number;handGap:number;repeatGap:number;speed:number;steps:number}> = {
  beginner:{approachMs:1600,perMinute:35,range:[20,48],eventGap:640,handGap:900,repeatGap:1800,speed:1.9,steps:2},
  standard:{approachMs:1300,perMinute:62,range:[38,80],eventGap:360,handGap:620,repeatGap:1300,speed:2.8,steps:2},
  advanced:{approachMs:1050,perMinute:92,range:[60,112],eventGap:240,handGap:440,repeatGap:1000,speed:3.9,steps:4},
};
const density:Record<SectionKind,number> = {intro:.45,verse:.88,build:1.05,chorus:1.28,bridge:.62,outro:.5};

export function beatGrid(timing:Timing,durationMs:number):number[] {
  if (timing.beats?.length) return timing.beats;
  const step=60000/timing.bpm, beats:number[]=[];
  for (let t=timing.firstBeatMs;t<=durationMs;t+=step) beats.push(t);
  return beats;
}
/** Fractional beat position. The integer part counts beats since the first beat. */
export function beatAt(beats:number[],timeMs:number) {
  const count=beats.length;
  if (count<2) return 0;
  let low=0, high=count-1;
  while (high-low>1) {const middle=(low+high)>>1;if (beats[middle]<=timeMs) low=middle;else high=middle;}
  return low+(timeMs-beats[low])/(beats[low+1]-beats[low]);
}
export function sectionAt(sections:Section[],timeMs:number) {
  let found=sections[0];
  for (const section of sections) if (section.startMs<=timeMs) found=section;
  return found as Section|undefined;
}
export function validateSections(sections:Section[],durationMs:number):string[] {
  const errors:string[]=[], kinds=Object.keys(density);
  let end=0;
  sections.forEach((section,i)=>{
    if (!kinds.includes(section.kind)) errors.push('Section '+(i+1)+' has an unknown type.');
    if (!(section.startMs>=0 && section.endMs>section.startMs && section.endMs<=durationMs+1)) errors.push('Section '+(i+1)+' has invalid times.');
    if (section.startMs<end) errors.push('Section '+(i+1)+' overlaps the one before it.');
    if (!(section.transitionMs>=0)) errors.push('Section '+(i+1)+' has an invalid transition.');
    end=section.endMs;
  });
  return errors;
}

export function seedOf(text:string) {
  let hash=2166136261;
  for (let i=0;i<text.length;i++) hash=Math.imul(hash^text.charCodeAt(i),16777619);
  return hash>>>0;
}
function random(seed:number) {
  return ()=>{
    seed=seed+0x6d2b79f5|0;
    let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
const versionOf = (notes:Note[],approachMs:number) =>
  GENERATOR_VERSION+'-'+seedOf(approachMs+notes.map(n=>n.hitTimeMs+n.targetId+n.type).join()).toString(36);

export function makeChart(trackId:string,fingerprint:string,difficulty:Difficulty,durationMs:number,notes:Note[]):Chart {
  const {approachMs}=RULES[difficulty];
  return {trackId,fingerprint,difficulty,approachMs,durationMs,notes,chartVersion:versionOf(notes,approachMs)};
}

/** Returns every problem found. An empty list means the chart is safe to play. */
export function validateChart(chart:Chart):string[] {
  const errors:string[]=[], rule=RULES[chart.difficulty], ids=new Set<string>();
  const last:Partial<Record<Hand,Note>>={}, pairs=new Map<string,Note[]>();
  if (!rule) return ['Unknown difficulty.'];
  if (!(chart.approachMs>=900 && chart.approachMs<=1600)) errors.push('Approach time is outside 900–1600 ms.');
  if (!chart.notes.length) errors.push('The chart has no notes.');
  let previous=-Infinity;
  for (const note of chart.notes) {
    const at=note.id+' at '+note.hitTimeMs+' ms';
    if (!note.id || ids.has(note.id)) errors.push('Duplicate note ID: '+at+'.');
    ids.add(note.id);
    if (!Number.isInteger(note.hitTimeMs)) {errors.push('Note time is not a whole millisecond: '+at+'.');continue;}
    if (note.hitTimeMs<0 || note.hitTimeMs>chart.durationMs) errors.push('Note is outside the song: '+at+'.');
    if (note.hitTimeMs<previous) errors.push('Notes are out of order: '+at+'.');
    previous=note.hitTimeMs;
    if (note.type!=='tap' && note.type!=='double') errors.push('Unsupported note type: '+at+'.');
    const target=targets[note.targetId];
    if (!target) {errors.push('Unknown target: '+at+'.');continue;}
    if (target.hand!==note.hand) errors.push('Target needs the other hand: '+at+'.');
    if (note.type==='double' || note.pairId) pairs.set(note.pairId ?? note.id,[...pairs.get(note.pairId ?? note.id) ?? [],note]);
    const before=last[note.hand];
    if (before) {
      const gap=note.hitTimeMs-before.hitTimeMs;
      if (gap===0) errors.push('One hand has two notes at once: '+at+'.');
      else if (gap<rule.handGap) errors.push('Too soon for the same hand: '+at+'.');
      else if (before.targetId===note.targetId && gap<rule.repeatGap) errors.push('Not enough time to leave and return: '+at+'.');
      if (gap>0 && targetDistance(before.targetId,note.targetId)/(gap/1000)>rule.speed) errors.push('Too far to reach in time: '+at+'.');
    }
    last[note.hand]=note;
  }
  for (const [id,pair] of pairs) {
    if (pair.length!==2 || pair.some(n=>n.type!=='double' || n.pairId!==id) || pair[0].hitTimeMs!==pair[1].hitTimeMs || pair[0].hand===pair[1].hand)
      errors.push('Double '+id+' needs one left and one right note at the same time.');
  }
  return errors;
}

export function notesPerMinute(chart:Chart) {
  const {notes}=chart;
  return notes.length<2 ? 0 : notes.length*60000/(notes[notes.length-1].hitTimeMs-notes[0].hitTimeMs);
}
/** Median distance from each note to the strongest nearby onset, which is evidence of alignment and not proof. */
export function chartAlignment(notes:Note[],curves:Curves) {
  const offsets:number[]=[];
  for (const note of notes) {
    const middle=note.hitTimeMs/1000*curves.rate, reach=Math.round(.09*curves.rate);
    let best=0, where=0;
    for (let i=Math.max(0,Math.round(middle)-reach);i<=middle+reach && i<curves.onset.length;i++)
      if (curves.onset[i]>best) {best=curves.onset[i];where=i;}
    if (best>40) offsets.push((where-middle)/curves.rate*1000);
  }
  offsets.sort((a,b)=>a-b);
  return {matched:notes.length ? offsets.length/notes.length : 0,medianMs:offsets.length ? offsets[offsets.length>>1] : 0};
}

function strengthAt(curves:Curves,timeMs:number) {
  const middle=Math.round(timeMs/1000*curves.rate);
  let best=0;
  for (let i=Math.max(0,middle-3);i<=middle+3 && i<curves.onset.length;i++)
    best=Math.max(best,(curves.onset[i]*.7+curves.low[i]*.3)/255);
  return best;
}
// Hand and height phrases. Heights are 0 high, 1 middle, 2 low, and each hand walks its own list.
const handPhrases = ['LRLRLRLR','LLRRLLRR','LRRLRLLR','LRLLRLRR','LLLRRRLR'];
const heightPhrases = [[1,0,1,2],[0,1,2,1],[2,1,0,1],[1,2,0,1],[0,2,1,0],[2,0,1,2]];

export function generateNotes(input:{fingerprint:string;durationMs:number;timing:Timing;sections:Section[];curves:Curves},difficulty:Difficulty):Note[] {
  const rule=RULES[difficulty], {durationMs,timing,sections,curves}=input;
  const beats=beatGrid(timing,durationMs), seed=seedOf(input.fingerprint+difficulty+GENERATOR_VERSION);
  const first=Math.max(1800,rule.approachMs+300), last=durationMs-700;
  type Event = {time:number;double:boolean;kind:SectionKind;phrase:number;bar:number};
  const events:Event[]=[], memory=new Map<string,Set<number>>();
  let carry=0, previousTime=-Infinity;
  const starts:number[]=[];
  for (let beat=((timing.downbeat%4)+4)%4;beat+4<beats.length;beat+=4) starts.push(beat);
  let phraseStart=0, previousSection:Section|undefined;
  starts.forEach((beat,bar)=>{
    const from=beats[beat], to=beats[beat+4], section=sectionAt(sections,(from+to)/2);
    if (!section) return;
    if (section!==previousSection) {phraseStart=bar;previousSection=section;carry=0;}
    const inPhrase=(bar-phraseStart)%4, phrase=Math.floor((bar-phraseStart)/4);
    const beatMs=(to-from)/4;
    // Slow songs leave room between beats, so a beginner chart may use eighths there.
    const steps=difficulty==='beginner' && beatMs<620 ? 1 : difficulty==='advanced' && beatMs<520 ? 2 : rule.steps;
    carry+=rule.perMinute*density[section.kind]*(to-from)/60000;
    let want=Math.floor(carry+.35);
    carry-=want;
    if (inPhrase===3 && difficulty!=='advanced' && want>1) want--;
    const motif=section.kind+(inPhrase%2)+(phrase%2), remembered=memory.get(motif);
    const slots:{slot:number;time:number;weight:number}[]=[];
    for (let slot=0;slot<4*steps;slot++) {
      const whole=Math.floor(slot/steps), part=(slot%steps)/steps;
      const time=Math.round(beats[beat+whole]+part*(beats[beat+whole+1]-beats[beat+whole]));
      if (time<first || time>last || time<section.startMs-1 || time>=section.endMs) continue;
      if (inPhrase===3 && whole===3 && section.kind!=='build' && difficulty!=='advanced') continue;
      const metre=part===0 ? [.42,.2,.32,.2][whole] : part===.5 ? .06 : -.22;
      slots.push({slot,time,weight:strengthAt(curves,time)+metre+(remembered?.has(slot) ? .45 : 0)});
    }
    slots.sort((a,b)=>b.weight-a.weight || a.time-b.time);
    const chosen:typeof slots=[];
    for (const slot of slots) {
      if (chosen.length>=want) break;
      if (slot.time-previousTime<rule.eventGap || chosen.some(other=>Math.abs(other.time-slot.time)<rule.eventGap)) continue;
      chosen.push(slot);
    }
    if (!remembered && chosen.length) memory.set(motif,new Set(chosen.map(slot=>slot.slot)));
    chosen.sort((a,b)=>a.time-b.time);
    for (const slot of chosen) {
      const strong=slot.slot===0 || (difficulty==='advanced' && slot.slot===2*steps);
      const double=strong && (section.kind==='chorus' && (difficulty!=='beginner' || inPhrase%2===0) ||
        section.kind==='build' && inPhrase===3 && difficulty!=='beginner');
      events.push({time:slot.time,double,kind:section.kind,phrase:phrase%2,bar});
      previousTime=slot.time;
    }
  });

  const notes:Note[]=[], lastNote:Partial<Record<Hand,Note>>={};
  const allowed=(hand:Hand,target:TargetId,time:number)=>{
    const before=lastNote[hand];
    if (!before) return true;
    const gap=time-before.hitTimeMs;
    return gap>=rule.handGap && (before.targetId!==target || gap>=rule.repeatGap) &&
      targetDistance(before.targetId,target)/(gap/1000)<=rule.speed;
  };
  const pick=(hand:Hand,wanted:number,time:number)=>
    [wanted,(wanted+1)%3,(wanted+2)%3].map(height=>sideTargets[hand][height]).find(target=>allowed(hand,target,time));
  const add=(hand:Hand,targetId:TargetId,time:number,pairId?:string)=>{
    const note:Note={id:'n'+notes.length,hitTimeMs:time,hand,targetId,type:pairId ? 'double' : 'tap',...pairId ? {pairId} : {}};
    notes.push(note);
    lastNote[hand]=note;
  };
  let key='', step=0, doubles=0, choose=random(seed), hands=handPhrases[0], heights=heightPhrases[0];
  const teach=events.length ? events[0].bar : 0;
  for (const event of events) {
    const next=event.kind+event.phrase;
    if (next!==key) {
      key=next;
      step=0;
      // The same section and phrase always gets the same choreography, so a returning chorus feels familiar.
      choose=random(seed^seedOf(next));
      hands=handPhrases[Math.floor(choose()*(difficulty==='beginner' ? 2 : handPhrases.length))];
      heights=heightPhrases[Math.floor(choose()*heightPhrases.length)];
    }
    const height=heights[step%4];
    if (event.double) {
      const pair=[height,(height+1)%3,(height+2)%3].find(h=>allowed('L',sideTargets.L[h],event.time) && allowed('R',sideTargets.R[h],event.time));
      if (pair!==undefined) {
        const id='d'+doubles++;
        add('L',sideTargets.L[pair],event.time,id);
        add('R',sideTargets.R[pair],event.time,id);
        step++;
        continue;
      }
    }
    let hand=hands[step%8] as Hand;
    if (difficulty==='beginner' && event.bar-teach<4) hand=event.bar-teach<2 ? 'L' : 'R';
    let target=pick(hand,height,event.time);
    if (!target) {hand=hand==='L' ? 'R' : 'L';target=pick(hand,height,event.time);}
    if (target) add(hand,target,event.time);
    step++;
  }
  return notes;
}

/** Restricts a chart to an excerpt. Times stay song-relative so audio, notes and stage share one clock. */
export function clipNotes(notes:Note[],startMs:number,endMs:number,approachMs:number) {
  return notes.filter(note=>note.hitTimeMs>=startMs+approachMs*.6 && note.hitTimeMs<=endMs-300);
}
export {targetIds};
