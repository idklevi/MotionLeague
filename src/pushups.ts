import {kneeAngle,type Joint,type PoseFrame} from './squat';

export const PUSHUPS_RULES = 'pushups-v1';
export const PUSHUPS_CAMERA = {
  width:1280,height:720,frameRate:30,
  detectionConfidence:.45,presenceConfidence:.45,trackingConfidence:.45,
};
export const PUSHUPS_COUNTDOWN_MS = 5000;
const MAX_AGE = 150;
const visible = (joint:Joint|undefined,confidence=.5):joint is Joint =>
  !!joint && joint.visibility>=confidence && Number.isFinite(joint.x) && Number.isFinite(joint.y);
const average = (a:number,b:number)=>(a+b)/2;

/** Head-on Lite landmarks in image space. Visibility, framing and counting have separate roles. */
function readPose(frame:PoseFrame) {
  const point=(id:number)=>frame.joints[id];
  const pixel=(p:Joint)=>({x:p.x*frame.width,y:p.y*frame.height});
  const arms:number[]=[];
  for(const side of [0,1]){
    const s=point(11+side),e=point(13+side),w=point(15+side);
    if(visible(s,.3)&&visible(e,.3)&&visible(w,.3)){
      const angle=kneeAngle(pixel(s),pixel(e),pixel(w));
      if(Number.isFinite(angle))arms.push(angle);
    }
  }
  const quality=(ids:number[])=>ids.reduce((sum,id)=>sum+(point(id)?.visibility??0),0)/ids.length;
  const framing=.4*quality([15,16])+.35*quality([11,12])+.25*quality([0,1,2,5,7,8]);
  const clear=framing>=.64&&quality([11,12,13,14,15,16])>=.72;
  const angle=arms.length?arms.reduce((sum,a)=>sum+a,0)/arms.length:undefined;
  const sl=point(11),sr=point(12),wl=point(15),wr=point(16),hl=point(23),hr=point(24);
  if(!visible(sl)||!visible(sr))return {angle,clear,horizontal:false,upright:false,reason:'Keep both shoulders in view.'};
  const span=Math.hypot((sl.x-sr.x)*frame.width,(sl.y-sr.y)*frame.height);
  const shoulders=average(sl.y,sr.y);
  const hips=visible(hl)&&visible(hr)?(average(hl.y,hr.y)-shoulders)*frame.height/Math.max(span,1):undefined;
  const upright=hips!==undefined&&hips>=1.05;
  const hands=visible(wl)&&visible(wr)&&[wl,wr,sl,sr].every(p=>p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1);
  const horizontal=hands && span>1 && (hips===undefined||hips<=.95) &&
    (average(wl.y,wr.y)-shoulders)*frame.height>=.15*span;
  return {angle,clear,horizontal,upright,reason:!hands?'Keep both hands and shoulders in frame.':
    !horizontal?'Get into a raised push-up facing the camera.':'Hold the top of the push-up.'};
}

export class PushupProbe {
  cue = 'Place the camera low in front of you.';
  valid = false;
  ready = false;
  horizontal = false;
  formTip='';
  completedCycle?:{start:number;end:number};
  private id=-1;
  private time=-Infinity;
  private unreadable?:number;
  private outside?:number;
  private uprightSince?:number;
  private setupSince?:number;
  private setupFrames=0;
  private armSince?:number;
  private armPlanks=0;
  private armMisses=0;
  private armed=false;
  private bottom=false;
  private angles:number[]=[];
  private top=0;
  private low=180;
  private bendAt?:number;
  private stable=0;
  private shallowReturn=0;
  private angle?:number;
  private lastRejection?:string;

  get leftPosition(){return this.outside!==undefined&&this.time-this.outside>=600;}

  lose(message='Tracking lost. Return to the top of the push-up.') {
    this.valid=this.ready=this.horizontal=false;
    this.setupSince=undefined;
    this.setupFrames=0;
    this.outside=undefined;
    this.unreadable=undefined;
    this.uprightSince=undefined;
    this.resetRep();
    this.formTip='';
    this.cue=message;
  }

  resetRep(){
    this.armSince=undefined;
    this.armPlanks=this.armMisses=0;
    this.armed=false;
    this.angles=[];
    this.completedCycle=undefined;
    this.resetMotion();
    this.top=0;
  }

  private resetMotion() {
    this.bottom=false;
    this.bendAt=undefined;
    this.stable=this.shallowReturn=0;
    this.low=180;
  }

  diagnostics(){
    return {angle:this.angle,top:this.top,deepest:this.low,horizontal:this.horizontal,
      armed:this.armed,phase:this.bottom?'returning':'lowering',ready:this.ready,
      lastRejection:this.lastRejection};
  }

  observe(frame:PoseFrame,now:number,counting=true) {
    this.completedCycle=undefined;
    const time=frame.time;
    if(!Number.isFinite(time)||frame.id<=this.id||time<=this.time)return false;
    if(time-this.time>600)this.lose();
    this.id=frame.id;
    this.time=time;
    if(time>now||now-time>MAX_AGE||!(frame.width>0&&frame.height>0)){
      this.lose('Camera frames delayed. Hold the top while tracking recovers.');
      return false;
    }

    const {angle,clear,horizontal,upright,reason}=readPose(frame);
    this.angle=angle;
    this.horizontal=horizontal;
    if(horizontal)this.outside=undefined;
    else this.outside??=time;
    if(angle!==undefined){
      this.unreadable=undefined;
      this.angles.push(angle);
      if(this.angles.length>3)this.angles.shift();
    }else this.unreadable??=time;
    this.valid=angle!==undefined||this.valid&&time-this.unreadable!<600;
    if(clear&&horizontal&&angle!==undefined&&angle>=145){
      this.setupSince??=time;
      this.setupFrames++;
      this.ready=this.setupFrames>=3&&time-this.setupSince>=500;
    }else{
      this.setupSince=undefined;
      this.setupFrames=0;
      this.ready=false;
    }
    if(!counting){this.cue=this.ready?'Ready':horizontal&&!clear?'Improve lighting and keep your hands, shoulders and head clear.':reason;return false;}

    if(upright)this.uprightSince??=time;
    else this.uprightSince=undefined;
    if((this.uprightSince!==undefined&&time-this.uprightSince>=700)||!this.valid){
      this.resetRep();
      this.cue=this.valid?'Return to the top of the push-up.':'Tracking lost. Show your arms to recover.';
      return false;
    }
    if(angle===undefined)return false;
    const sorted=[...this.angles].sort((a,b)=>a-b);
    const bent=average(sorted[Math.floor((sorted.length-1)/2)],sorted[Math.floor(sorted.length/2)]);
    if(!this.armed){
      if(bent>=135&&!upright){
        this.armSince??=time;
        this.armMisses=0;
        if(horizontal)this.armPlanks++;
        this.top=Math.max(this.top,bent);
        this.armed=time-this.armSince>=300&&this.armPlanks>=2;
      }else if(upright||++this.armMisses>4)this.resetRep();
      this.cue=this.armed?'Lower, then press back up.':reason;
      return false;
    }

    if(!this.bottom){
      if(this.bendAt===undefined){
        this.top=Math.max(this.top,bent);
        if(this.top-bent>8)this.bendAt=time;
      }
      this.low=Math.min(this.low,bent);
      this.stable=bent<=Math.min(130,this.top-30)?this.stable+1:0;
      if(this.stable>=2){
        this.bottom=true;
        this.stable=0;
        this.cue='Press back up.';
      }else{
        this.shallowReturn=this.bendAt!==undefined&&bent>=this.top-8?this.shallowReturn+1:0;
        if(this.shallowReturn>=2){
          const shallow=this.top-this.low>=15;
          this.resetMotion();
          if(shallow)this.lastRejection='Incomplete descent';
          this.cue=shallow?'Lower a little farther on the next rep.':'Lower, then press back up.';
        }
      }
      return false;
    }

    this.low=Math.min(this.low,bent);
    const returnAngle=Math.max(this.low+25,Math.min(150,this.top-12,this.low+.7*(this.top-this.low)));
    this.stable=bent>=returnAngle?this.stable+1:0;
    if(this.stable<2)return false;
    const start=this.bendAt??time;
    const depth=this.low;
    this.top=bent;
    this.resetMotion();
    if(time-start<300){
      this.lastRejection='Movement shorter than 300 ms';
      this.cue='Use a controlled down-and-up motion.';
      return false;
    }
    this.formTip=depth>103?'Try lowering a little farther if comfortable.':bent<145?'Press up until your arms straighten comfortably.':'Keep the same controlled pace.';
    this.completedCycle={start,end:time};
    this.cue='Rep counted';
    return true;
  }
}
