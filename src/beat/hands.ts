import type {PoseFrame} from '../squat';
import {ENTER_RADIUS,EXIT_RADIUS,sideTargets,targets} from './targets';
import type {Hand,TargetId} from './types';

export type Point = {x:number;y:number};
export type Body = {
  time:number; origin:Point; width:number; aspect:number;
  /** Mirrored positions in frame heights, so x and y use the same unit. Null when that wrist is not reliable. */
  wrists:Record<Hand,Point|null>;
};
export type HandEvent = {hand:Hand;kind:'enter'|'leave';target:TargetId;time:number};
const hands:Hand[]=['L','R'], MIN_SEEN=.5;
/** In short-reach mode the same targets need about 70% of the movement. */
export const COMFORT = .7;

/** The one place where camera coordinates are mirrored. Landmarks 11/12 are shoulders and 15/16 wrists. */
export function readBody(frame:PoseFrame,time:number):Body|null {
  const {joints,width,height}=frame;
  if (joints.length!==33 || !(width>0 && height>0)) return null;
  const aspect=width/height;
  const at=(index:number)=>{
    const joint=joints[index];
    return joint.visibility>=MIN_SEEN && Number.isFinite(joint.x) && Number.isFinite(joint.y) ? {x:(1-joint.x)*aspect,y:joint.y} : null;
  };
  const left=at(11), right=at(12);
  if (!left || !right) return null;
  const wrist=(index:number)=>{
    const point=at(index);
    return point && point.x>-.03*aspect && point.x<1.03*aspect && point.y>-.03 && point.y<1.03 ? point : null;
  };
  return {time,aspect,origin:{x:(left.x+right.x)/2,y:(left.y+right.y)/2},width:Math.hypot(right.x-left.x,right.y-left.y),
    wrists:{L:wrist(15),R:wrist(16)}};
}

/** One Euro filter: steady when still, almost no delay when fast. */
class Smooth {
  private value=NaN; private slope=0;
  constructor(private minimum=4,private beta=3.2) {}
  next(raw:number,seconds:number) {
    if (!Number.isFinite(this.value) || !(seconds>0)) {this.value=raw;this.slope=0;return raw;}
    const alpha=(cutoff:number)=>1/(1+1/(2*Math.PI*cutoff*seconds));
    this.slope+=alpha(1.5)*((raw-this.value)/seconds-this.slope);
    this.value+=alpha(this.minimum+this.beta*Math.abs(this.slope))*(raw-this.value);
    return this.value;
  }
}
type Track = {x:Smooth;y:Smooth;at:Point;time:number;inside:TargetId|null;suspect:Point|null};

/** Turns body frames into per-hand positions and timestamped target arrivals. */
export class HandTracker {
  private origin:Point|null=null;
  private last=-Infinity;
  private tracks:Record<Hand,Track|null>={L:null,R:null};
  private unit:number;
  constructor(shoulderWidth:number,private comfort=false) {this.unit=shoulderWidth;}
  /** Latest smoothed position in body space, for drawing. */
  position(hand:Hand) {return this.tracks[hand]?.at ?? null;}
  seenAt(hand:Hand) {return this.tracks[hand]?.time ?? -Infinity;}
  get bodySeenAt() {return this.last;}
  get shoulderWidth() {return this.unit;}

  update(body:Body|null):HandEvent[] {
    const events:HandEvent[]=[];
    // A frame that arrives out of order or twice is ignored.
    if (!body || !(body.time>this.last)) return events;
    const gap=(body.time-this.last)/1000, first=!this.origin;
    this.last=body.time;
    if (first || gap>.5) this.origin={...body.origin};
    else {
      const follow=1-Math.exp(-gap/.09);
      this.origin!.x+=(body.origin.x-this.origin!.x)*follow;
      this.origin!.y+=(body.origin.y-this.origin!.y)*follow;
    }
    // The player may drift closer or further away. Turning sideways also narrows the shoulders, so narrowing is slow.
    const ratio=body.width/this.unit;
    if (gap<.5 && ratio>.6 && ratio<1.7) this.unit*=1+(ratio-1)*(1-Math.exp(-gap/(ratio>1 ? 1.5 : 6)));
    const reach=this.unit*(this.comfort ? COMFORT : 1);
    for (const hand of hands) {
      const wrist=body.wrists[hand], track=this.tracks[hand];
      if (!wrist) continue;
      this.move(hand,{x:(wrist.x-this.origin!.x)/reach,y:(wrist.y-this.origin!.y)/reach},body.time,track,events);
    }
    return events;
  }

  private move(hand:Hand,raw:Point,time:number,track:Track|null,events:HandEvent[]) {
    const seconds=track ? (time-track.time)/1000 : Infinity;
    if (track && seconds<=.28) {
      const jump=Math.hypot(raw.x-track.at.x,raw.y-track.at.y);
      const steady=track.suspect && Math.hypot(raw.x-track.suspect.x,raw.y-track.suspect.y)<.7;
      // One impossible jump is a stray frame or swapped wrists. Only a repeat makes it real.
      if (jump>Math.max(1.5,24*seconds) && !steady) {track.suspect=raw;return;}
      if (steady && jump>Math.max(1.5,24*seconds)) {this.found(hand,raw,time,track,events);return;}
      track.suspect=null;
      const from=track.at, start=track.time, to={x:track.x.next(raw.x,seconds),y:track.y.next(raw.y,seconds)};
      track.at=to;
      track.time=time;
      this.cross(hand,track,from,to,start,time,events);
      return;
    }
    this.found(hand,raw,time,track,events);
  }
  /** A hand that reappears inside a target has to leave it once before that target can count. */
  private found(hand:Hand,raw:Point,time:number,old:Track|null,events:HandEvent[]) {
    if (old?.inside) events.push({hand,kind:'leave',target:old.inside,time});
    const track:Track={x:new Smooth(),y:new Smooth(),at:raw,time,inside:null,suspect:null};
    track.x.next(raw.x,0);
    track.y.next(raw.y,0);
    track.inside=this.inside(hand,raw);
    this.tracks[hand]=track;
  }
  private inside(hand:Hand,point:Point) {
    return sideTargets[hand].find(id=>Math.hypot(point.x-targets[id].x,point.y-targets[id].y)<=this.enter) ?? null;
  }
  private get enter() {return ENTER_RADIUS*(this.comfort ? 1.15 : 1);}
  private get exit() {return EXIT_RADIUS*(this.comfort ? 1.12 : 1);}

  /** Follows the straight path between two frames, so slow cameras neither delay nor skip an arrival. */
  private cross(hand:Hand,track:Track,from:Point,to:Point,start:number,end:number,events:HandEvent[]) {
    if (track.inside) {
      const target=targets[track.inside];
      if (Math.hypot(to.x-target.x,to.y-target.y)<=this.exit) return;
      events.push({hand,kind:'leave',target:track.inside,time:end});
      track.inside=null;
    }
    const dx=to.x-from.x, dy=to.y-from.y, a=dx*dx+dy*dy;
    let found:{id:TargetId;t:number}|undefined;
    if (a>1e-9) for (const id of sideTargets[hand]) {
      const fx=from.x-targets[id].x, fy=from.y-targets[id].y, b=2*(fx*dx+fy*dy), c=fx*fx+fy*fy-this.enter**2, root=b*b-4*a*c;
      if (root<0 || c<=0) continue;
      const t=(-b-Math.sqrt(root))/(2*a);
      if (t>=0 && t<=1 && (!found || t<found.t)) found={id,t};
    }
    if (!found) return;
    events.push({hand,kind:'enter',target:found.id,time:start+(end-start)*found.t});
    if (Math.hypot(to.x-targets[found.id].x,to.y-targets[found.id].y)<=this.exit) track.inside=found.id;
    else events.push({hand,kind:'leave',target:found.id,time:end});
  }
}

export type CalibrationState = {cue:string;part:number;tracking:boolean;ready:boolean};
/** Measures shoulder width while the player stands or sits still with every target inside the picture. */
export class Calibrator {
  width=0;
  private widths:number[]=[]; private origin?:Point; private held=0; private last=-Infinity; private sawHands:Record<Hand,boolean>={L:false,R:false};
  constructor(private comfort=false) {}
  update(body:Body|null,time:number):CalibrationState {
    const gap=Math.min(120,time-this.last);
    this.last=time;
    const fail=(cue:string,tracking=true):CalibrationState=>{this.held=0;this.widths=[];this.origin=undefined;return {cue,part:0,tracking,ready:false};};
    if (!body) return fail('',false);
    // Wording follows the shared setup coach, so every game asks for the same thing the same way.
    const {origin,aspect}=body, reach=body.width*(this.comfort ? COMFORT : 1), wide=(1.42+.2)*reach;
    if (body.width<.09) return fail('Move a little closer');
    if (2*wide>aspect || origin.y+.98*reach>1 || origin.y-.62*reach<0) return fail('Step back');
    if (origin.x-wide<0) return fail('Move slightly right');
    if (origin.x+wide>aspect) return fail('Move slightly left');
    for (const hand of hands) if (body.wrists[hand]) this.sawHands[hand]=true;
    if (!this.sawHands.L || !this.sawHands.R) return {cue:'Keep both hands and shoulders in view',part:.1,tracking:true,ready:false};
    if (this.origin && Math.hypot(origin.x-this.origin.x,origin.y-this.origin.y)>.22*body.width) return fail('Hold still');
    this.origin??={...origin};
    this.widths.push(body.width);
    if (this.widths.length>90) this.widths.shift();
    this.held+=Math.max(0,gap);
    this.width=[...this.widths].sort((a,b)=>a-b)[this.widths.length>>1];
    return {cue:'Hold still',part:Math.min(1,this.held/900),tracking:true,ready:this.held>=900 && this.widths.length>=8};
  }
}
