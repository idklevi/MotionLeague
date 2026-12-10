import {DetectorState,DistanceStatus,GestureDetector,GestureEvent} from './irlsurfer/detector';
import {Frame} from './irlsurfer/landmarks';
import type {PoseFrame} from '../squat';

export type RunnerPose=PoseFrame&{trackingFrame?:Frame|null};
export type RunnerAction='left'|'right'|'slide'|'jump';
const actionFor:Partial<Record<GestureEvent,RunnerAction>>={
  [GestureEvent.LANE_LEFT]:'left',[GestureEvent.LANE_RIGHT]:'right',
  [GestureEvent.JUMP]:'jump',[GestureEvent.DUCK]:'slide',
};

export class SprintMotion {
  readonly detector=new GestureDetector();
  visible=false;
  private lastId=-1;
  private lastTime=-Infinity;
  private lastVisible=-Infinity;
  private alternativeArmed=false;

  constructor(private readonly lowImpact=false){}

  get ready(){return this.visible&&this.detector.state!==DetectorState.CALIBRATING;}
  get progress(){return this.detector.calibrationProgress;}
  get message(){
    if(!this.visible)return 'Face the camera with both shoulders and hips in view.';
    if(this.detector.state===DetectorState.CALIBRATING){
      const status=this.detector.lastDistanceStatus;
      if(status===DistanceStatus.TOO_FAR)return 'Step a little closer.';
      if(status===DistanceStatus.TOO_CLOSE)return 'Step back to fit your upper body.';
      return 'Stand still to calibrate.';
    }
    return 'Body detected';
  }

  reset(){
    if(this.detector.state===DetectorState.ACTIVE)this.detector.pause();
    this.alternativeArmed=false;
  }

  prepareRun(){this.detector.resetLane();this.alternativeArmed=false;}

  observe(frame:RunnerPose,now:number,active:boolean):RunnerAction[]{
    if(frame.id<=this.lastId||frame.time<=this.lastTime||frame.time>now||now-frame.time>150)return [];
    this.lastId=frame.id;this.lastTime=frame.time;
    const sample=frame.trackingFrame??Frame.fromMediaPipe(frame.joints,frame.time/1000);
    this.visible=sample.isValid(this.detector.config.min_visibility);
    if(this.visible)this.lastVisible=frame.time;
    if(!this.visible&&this.detector.state===DetectorState.CALIBRATING&&frame.time-this.lastVisible>250){
      this.detector.recalibrate();
    }
    if(active&&this.visible)this.detector.resume();
    else if(!active&&this.detector.state===DetectorState.ACTIVE)this.detector.pause();
    const movement=this.detector.processFrame(sample);
    if(!active||!this.visible){this.alternativeArmed=false;return [];}
    const actions=movement.flatMap(event=>{
      const action=actionFor[event];
      return action&&(!this.lowImpact||action!=='jump')?[action]:[];
    });
    if(this.lowImpact){
      const {leftShoulder:ls,rightShoulder:rs,leftWrist:lw,rightWrist:rw}=sample;
      const scale=sample.shoulderWidth*frame.width/frame.height;
      if((lw.visibility??0)<.5||(rw.visibility??0)<.5)this.alternativeArmed=false;
      else if(lw.y>ls.y+.1*scale&&rw.y>rs.y+.1*scale)this.alternativeArmed=true;
      else if(this.alternativeArmed&&lw.y<ls.y-.15*scale&&rw.y<rs.y-.15*scale){
        actions.push('jump');
        this.alternativeArmed=false;
      }
    }
    return actions;
  }

  diagnostics(){
    const detector=this.detector;
    return {state:detector.state,calibration:detector.calibrationProgress,distance:detector.lastDistanceStatus,
      shoulderWidth:detector.baseSw,lane:detector.currentLane,vertical:detector.lastDy,
      verticalVelocity:detector.lastVelY,lastPoseAgeMs:performance.now()-this.lastVisible};
  }
}
