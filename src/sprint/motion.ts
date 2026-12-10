import {ArcadeTracking,duckChecks,stepChecks,type Observation,type Lane} from '../obstacle-run';
import type {PoseFrame} from '../squat';

export type RunnerAction='left'|'right'|'slide'|'jump';
export class SprintMotion {
  tracker=new ArcadeTracking();
  private origin:Observation|null=null;
  private lane:Lane=0;
  private ducked=false;
  private jumpReady=false;
  private raisedAt:number|undefined;

  reset() {
    this.origin=null;
    this.ducked=this.jumpReady=false;
    this.raisedAt=undefined;
  }

  observe(frame:PoseFrame,now:number,active:boolean):RunnerAction|null {
    const pose=this.tracker.observe(frame,now);
    if(pose===undefined)return null;
    if(!pose){
      this.reset();
      return null;
    }
    const base=this.tracker.calibration;
    if(!base)return null;
    if(!active){
      if(pose.upright&&pose.settled)this.origin=pose;
      return null;
    }
    if(!this.origin){
      if(pose.upright&&pose.settled)this.origin=pose;
      return null;
    }
    if(pose.upright)this.ducked=false;
    if(!this.ducked && Object.values(duckChecks(pose,this.origin,base,this.lane)).every(Boolean)){
      this.ducked=true;
      this.jumpReady=false;
      this.raisedAt=undefined;
      return 'slide';
    }
    if(pose.settled&&pose.lane!==null&&pose.lane!==this.lane &&
      Object.values(stepChecks(pose,this.origin,base,pose.lane)).every(Boolean)){
      const action=pose.lane<this.lane?'left':'right';
      this.lane=pose.lane;
      this.origin=pose;
      this.raisedAt=undefined;
      return action;
    }
    const [left,right,lw,rw]=[11,12,15,16].map(i=>frame.joints[i]);
    if(!pose.upright || [left,right,lw,rw].some(point=>!point || point.visibility<.55)){
      this.raisedAt=undefined;
      return null;
    }
    const scale=Math.hypot((left.x-right.x)*frame.width/frame.height,left.y-right.y);
    if(lw.y>left.y+.1*scale&&rw.y>right.y+.1*scale)this.jumpReady=true;
    if(!this.jumpReady||lw.y>left.y-.12*scale||rw.y>right.y-.12*scale){
      this.raisedAt=undefined;
      return null;
    }
    this.raisedAt??=frame.time;
    if(frame.time-this.raisedAt<105)return null;
    this.jumpReady=false;
    this.raisedAt=undefined;
    return 'jump';
  }
}
