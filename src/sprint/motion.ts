import {ArcadeTracking,stepChecks,type Observation,type Lane} from '../obstacle-run';
import type {PoseFrame} from '../squat';

export type RunnerAction='left'|'right'|'slide'|'stand'|'jump';
type JumpState='rearmed'|'grounded'|'upward'|'detected'|'airborne'|'landing';
type Sample={time:number;hip:number;shoulder:number;feet:number[];ankles:number[];width:number;torso:number};
const mean=(a:number,b:number)=>(a+b)/2;
const median=(values:number[])=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const footIds=[27,28,31,32];

export class SprintMotion {
  tracker=new ArcadeTracking();
  private origin:Observation|null=null;
  private lane:Lane=0;
  private ducked=false;
  private alternativeArmed=false;
  private previous?:Sample;
  private floor?:Sample;
  private neutral:Sample[]=[];
  private jump:JumpState='landing';
  private stateAt=0;
  private groundedAt?:number;
  private readyNow=false;
  private reason='Waiting for calibrated stance';
  private detail:Record<string,unknown>={};

  constructor(private readonly lowImpact=false){}

  get ready(){return this.readyNow;}
  get message(){return this.tracker.ready&&!this.readyNow?this.reason:this.tracker.message;}
  diagnostics(){return {...this.tracker.diagnostics(),sprint:{jump:this.jump,duck:this.ducked,lane:this.lane,reason:this.reason,...this.detail}};}

  reset() {
    this.origin=null;
    this.ducked=this.alternativeArmed=false;
    this.previous=undefined;
    this.groundedAt=undefined;
    this.jump='landing';
  }

  observe(frame:PoseFrame,now:number,active:boolean):RunnerAction|null {
    const pose=this.tracker.observe(frame,now);
    if(pose===undefined)return null;
    const base=this.tracker.calibration;
    this.readyNow=false;
    if(!pose||!base){
      this.reset();
      this.reason=this.tracker.message;
      return null;
    }
    const points=frame.joints;
    const visible=(id:number)=>{const p=points[id];return !!p&&p.visibility>=.52&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;};
    const y=(id:number)=>points[id].y*frame.height/base.length;
    const headroom=visible(0)&&points[0].y>=.10;
    const feetVisible=footIds.every(visible);
    const canCalibrate=this.lowImpact||(headroom&&feetVisible);
    if(!this.floor && this.tracker.ready && !canCalibrate){
      this.neutral=[];
      this.reason='Step back so both shoes and space above your head are visible.';
      return null;
    }
    this.detail={confidence:Object.fromEntries([0,11,12,23,24,...footIds].map(id=>[id,points[id]?.visibility??null]))};

    let jumpAction=false;
    if(!this.lowImpact&&feetVisible){
      const sample={time:frame.time,hip:mean(y(23),y(24)),shoulder:mean(y(11),y(12)),
        feet:[y(31),y(32)],ankles:[y(27),y(28)],width:pose.width/base.length,
        torso:(mean(y(23),y(24))-mean(y(11),y(12)))};
      if(!this.floor&&this.tracker.ready&&headroom){
        this.neutral.push(sample);
        if(this.neutral.length>=6){
          const mid=(select:(p:Sample)=>number)=>median(this.neutral.map(select));
          this.floor={...sample,hip:mid(s=>s.hip),shoulder:mid(s=>s.shoulder),
            feet:[0,1].map(i=>mid(s=>s.feet[i])),ankles:[0,1].map(i=>mid(s=>s.ankles[i])),
            width:mid(s=>s.width),torso:mid(s=>s.torso)};
          this.neutral=[];
          this.jump='rearmed';
        }
      }
      if(this.floor)jumpAction=this.observeJump(sample,active);
      this.previous=sample;
    }else if(!this.lowImpact){
      this.previous=undefined;
      this.groundedAt=undefined;
      this.jump='landing';
      this.reason='Shoes occluded. Show both feet to rearm the jump.';
    }
    this.readyNow=!!this.tracker.ready&&canCalibrate&&(this.lowImpact||!!this.floor);
    if(!active){
      if(pose.upright&&pose.settled)this.origin=pose;
      return null;
    }
    if(!this.origin){
      if(pose.upright&&pose.settled)this.origin=pose;
      return null;
    }
    if(jumpAction){
      this.ducked=false;
      return 'jump';
    }
    if(['upward','detected','airborne'].includes(this.jump))return null;
    const hipDrop=(pose.hip.y-base.hip.y)/base.length;
    const shouldersDrop=(pose.shoulder.y-base.shoulder.y)/base.length;
    const knees=pose.knee.some((angle,i)=>base.knee[i]-angle>=20);
    if(this.ducked && hipDrop<.075 && shouldersDrop<.10 && !knees){
      this.ducked=false;
      return 'stand';
    }
    if(!this.ducked && hipDrop>=.115 && shouldersDrop>=.13 && knees &&
       Math.abs(pose.feet-this.origin.feet)/base.length<.12){
      this.ducked=true;
      this.alternativeArmed=false;
      return 'slide';
    }
    if(pose.settled&&pose.lane!==null&&pose.lane!==this.lane &&
      Object.values(stepChecks(pose,this.origin,base,pose.lane)).every(Boolean)){
      const action=pose.lane<this.lane?'left':'right';
      this.lane=pose.lane;
      this.origin=pose;
      return action;
    }
    if(this.lowImpact&&pose.upright){
      const [left,right,lw,rw]=[11,12,15,16].map(i=>points[i]);
      if([11,12,15,16].every(visible)){
        const scale=Math.abs(left.x-right.x)*frame.width/frame.height;
        if(lw.y>left.y+.1*scale&&rw.y>right.y+.1*scale)this.alternativeArmed=true;
        if(this.alternativeArmed&&lw.y<left.y-.15*scale&&rw.y<right.y-.15*scale){
          this.alternativeArmed=false;
          return 'jump';
        }
      }else this.alternativeArmed=false;
    }
    return null;
  }

  private observeJump(sample:Sample,active:boolean) {
    const floor=this.floor!;
    const dt=this.previous?(sample.time-this.previous.time)/1000:0;
    const speed=dt>0&&dt<=.15?(this.previous!.hip-sample.hip)/dt:0;
    const hip=floor.hip-sample.hip, shoulder=floor.shoulder-sample.shoulder;
    const toes=sample.feet.map((foot,i)=>floor.feet[i]-foot);
    const ankles=sample.ankles.map((ankle,i)=>floor.ankles[i]-ankle);
    const grounded=toes.every(lift=>Math.abs(lift)<.026)&&ankles.every(lift=>Math.abs(lift)<.033);
    const cameraLike=sample.width/floor.width<.81||(sample.width/floor.width>1.22)||
      Math.abs(sample.torso-floor.torso)>.14||Math.abs(speed)>3.6;
    const takeoff=hip>.052&&shoulder>.038&&Math.min(...toes)>.048&&Math.min(...ankles)>.042;
    this.detail={...this.detail,hipRise:hip,shoulderRise:shoulder,toeRise:toes,ankleRise:ankles,hipVelocity:speed};
    if(cameraLike||dt>.15){
      this.jump='landing';
      this.groundedAt=undefined;
      this.reason='Perspective change or interrupted pose cadence';
      return false;
    }
    if(!active||this.jump==='landing'||this.jump==='detected'||this.jump==='airborne'){
      if(grounded){
        this.jump='landing';
        this.groundedAt??=sample.time;
        if(sample.time-this.groundedAt>=75)this.jump='rearmed';
      }else{
        this.groundedAt=undefined;
        if(this.jump==='detected')this.jump='airborne';
        else if(!active)this.jump='landing';
      }
      this.reason='Waiting for planted feet and neutral rearm';
      return false;
    }
    if(this.jump==='rearmed')this.jump='grounded';
    if(this.jump==='grounded'&&speed>.23&&hip>.023&&Math.min(...toes)>.022&&Math.min(...ankles)>.019){
      this.jump='upward';
      this.stateAt=sample.time;
    }
    if(this.jump==='upward'){
      if(takeoff&&sample.time-this.stateAt>=20&&speed>-.08){
        this.jump='detected';
        this.reason='Coordinated takeoff: torso rising and both shoes clear the calibrated floor';
        return true;
      }
      if(grounded||sample.time-this.stateAt>185)this.jump='grounded';
    }
    this.reason=grounded?'Feet planted':'Insufficient coordinated takeoff';
    return false;
  }
}
