const mean = (a,b) => (a + b) / 2;
export const gestureRules = {
  shoulderVisibility:.55, wristVisibility:.42, lift:.12, release:.02,
  singleMs:250, bothMs:80, otherMs:80, cooldownMs:200, rearmMs:75, lossMs:250,
};
const confidence = point => point && Number.isFinite(point.x) && Number.isFinite(point.y)
  ? point.visibility ?? 1 : 0;
const visible = (points,index,minimum=gestureRules.shoulderVisibility) =>
  confidence(points[index])>=minimum;

export function measure(points,aspect=1) {
  if (![11,12].every(i=>visible(points,i))) return null;
  const l=points[11],r=points[12];
  const width=Math.hypot((l.x-r.x)*aspect,l.y-r.y);
  if (width<.045) return null;
  const x=mean(l.x,r.x),y=mean(l.y,r.y);
  const hip=[23,24].every(i=>visible(points,i)) ? mean(points[23].y,points[24].y) : null;
  const full=hip!==null && [25,26,27,28].every(i=>visible(points,i));
  const left=visible(points,15,gestureRules.wristVisibility)?points[15]:null;
  const right=visible(points,16,gestureRules.wristVisibility)?points[16]:null;
  const hand=(w,s)=>w ? (s.y-w.y)/width : null;
  return {x,y,width,full,hip,left:hand(left,l),right:hand(right,r),
    crossed:!!(left && right && (l.x-r.x)*(left.x-right.x)<0 && left.y>y && right.y>y &&
      Math.abs(left.y-y)<width && Math.abs(right.y-y)<width),
    wide:!!(left && right && Math.abs(left.x-right.x)*aspect>width*2.1 &&
      Math.abs(left.y-y)<width*.4 && Math.abs(right.y-y)<width*.4)};
}

const repeatable=new Set(['left','right','down']);

export class Gestures {
  constructor({sensitivity=1,mirrored=true,upper=true,repeat=125}={}) {
    Object.assign(this,{sensitivity,mirrored,upper,repeat,base:null,current:null,samples:[],
      active:'',candidate:'',candidateAt:0,last:-Infinity,lastSeen:-Infinity,neutral:true,
      restingSince:null,lastFrame:null,reason:'Waiting for calibration',lean:null,cooldown:0});
  }
  calibrate(frame) {
    if (!frame || frame.left>gestureRules.lift || frame.right>gestureRules.lift) {
      this.samples.length=0;
      this.reason=!frame?'Both shoulders need stable visibility':'Lower raised hands to calibrate';
      return false;
    }
    this.samples.push(frame);
    this.reason='Collecting neutral shoulder samples';
    if (this.samples.length<12) return false;
    const middle=key=>this.samples.map(sample=>sample[key]).sort((a,b)=>a-b)[6];
    this.base={...frame,x:middle('x'),y:middle('y'),width:middle('width'),
      hip:this.samples.every(sample=>sample.full)?middle('hip'):null};
    this.samples.length=0;
    return true;
  }

  resetInput() {
    this.active=this.candidate='';
    this.current=this.lastFrame=null;
    this.restingSince=null;
    this.neutral=false;
  }

  update(frame,now,aspect=1,enabled=true) {
    const {lift,release,singleMs,bothMs,otherMs,cooldownMs,rearmMs,lossMs}=gestureRules;
    this.cooldown=Math.max(0,cooldownMs-(now-this.last));
    const prior=this.lastFrame;
    this.intent='';
    if (!frame) {
      if (now-this.lastSeen>lossMs) this.resetInput();
      this.candidate='';
      this.reason='Both shoulders need stable visibility';
      return '';
    }
    if (prior && (Math.abs(frame.x-prior.x)*aspect>prior.width*.8 ||
        Math.abs(frame.width-prior.width)>prior.width*.45)) {
      this.resetInput();
      this.lastFrame=frame;
      this.lastSeen=now;
      this.reason='Abrupt pose change. Return to neutral';
      return '';
    }
    if (prior && now-this.lastSeen>lossMs) this.resetInput();
    this.lastSeen=now;
    this.lastFrame=frame;
    if (!this.base) {
      this.reason='Waiting for calibration';
      return '';
    }
    const v=this.current??={...frame};
    for (const key of ['x','y']) v[key]+=(frame[key]-v[key])*.46;
    for (const key of ['left','right']) {
      v[key]=frame[key]===null||v[key]===null ? frame[key] : v[key]+(frame[key]-v[key])*.55;
    }
    const scale=this.base.width;
    const lean=this.lean=(v.x-this.base.x)*aspect/scale*(this.mirrored?-1:1);
    const height=(v.y-this.base.y)/scale;
    const sensitivity=this.sensitivity;
    const raised=hand=>hand!==null && hand>=lift/sensitivity;
    const lowered=hand=>hand!==null && hand<=release/sensitivity;
    const leftRaised=raised(v.left),rightRaised=raised(v.right);
    const handsRest=lowered(v.left)&&lowered(v.right);
    this.intent=leftRaised&&rightRaised?'drop':leftRaised?'ccw':rightRaised?'cw':'';
    const drag=repeatable.has(this.active)&&this.active!=='down'?.23:.36;
    const hip=(frame.hip-this.base.hip)/scale;
    let next='',wait=otherMs;
    if (!this.upper && frame.full && this.base.hip!==null && height>.47/sensitivity && hip>.36/sensitivity) next='down';
    else if (!this.upper && frame.full && this.base.hip!==null && height<-.38/sensitivity && hip<-.3/sensitivity) {
      next='drop';wait=bothMs;
    } else if (leftRaised&&rightRaised) {next='drop';wait=bothMs;}
    else if (leftRaised&&lowered(v.right)) {next='ccw';wait=singleMs;}
    else if (rightRaised&&lowered(v.left)) {next='cw';wait=singleMs;}
    else if (handsRest&&frame.crossed) next='hold';
    else if (frame.wide&&!leftRaised&&!rightRaised) next='down';
    else if (!leftRaised&&!rightRaised&&Math.abs(lean)>drag/sensitivity) next=lean>0?'right':'left';

    const centered=Math.abs(lean)<.24/sensitivity;
    const resting=handsRest&&centered&&!next;
    if (resting) {
      this.restingSince??=now;
      if(now-this.restingSince>=rearmMs)this.neutral=true;
    } else this.restingSince=null;
    if (!enabled || !next) {
      this.active=this.candidate='';
      this.reason=!enabled?'Waiting for play':!this.neutral?'Return to neutral':
        v.left===null||v.right===null?'Show both wrists for hand gestures':
        leftRaised||rightRaised?'Other wrist is between raised and resting thresholds':'Below activation thresholds';
      return '';
    }
    // A raised hand never repeats. Neutral is validated before arming another one-shot.
    if (!this.neutral) {
      this.reason='Return to neutral';
      return '';
    }
    if (next!==this.candidate) {
      this.candidate=next;
      this.candidateAt=now;
    }
    if (now-this.candidateAt<wait) {
      this.reason=wait===singleMs?'Waiting to distinguish one hand from both hands':'Hold gesture briefly';
      return '';
    }
    if (now-this.last<(next===this.active&&repeatable.has(next)?this.repeat:cooldownMs)) {
      this.reason='Cooldown';
      return '';
    }
    this.active=next;
    this.last=now;
    this.cooldown=cooldownMs;
    this.reason='Recognized';
    if (!repeatable.has(next)) this.neutral=false;
    return next;
  }

  diagnostics(points,frame) {
    return {shoulders:[confidence(points[11]),confidence(points[12])],
      wrists:[confidence(points[15]),confidence(points[16])],
      wristElevation:[frame?.left??null,frame?.right??null],
      filteredWristElevation:[this.current?.left??null,this.current?.right??null],
      torsoLean:this.lean,active:this.active||null,rejected:this.reason==='Recognized'?null:this.intent||this.candidate||null,
      reason:frame||this.reason!=='Both shoulders need stable visibility' ? this.reason :
        [11,12].every(index=>visible(points,index))?'Shoulder span below minimum 0.045':this.reason,cooldownMs:this.cooldown,armed:this.neutral};
  }
}
