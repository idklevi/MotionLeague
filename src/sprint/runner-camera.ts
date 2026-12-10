import {FrameGate,scheduleVideoFrame} from '../video-frames';
import {PoseTracker} from './irlsurfer/pose';
import type {RunnerPose} from './motion';

export class RunnerCamera {
  private tracker = new PoseTracker();
  private cancel?:()=>void;
  private active = true;

  constructor(private video:HTMLVideoElement) {}

  stop(){
    this.active=false;
    this.cancel?.();
    this.cancel=undefined;
    this.tracker.stopWebcam();
  }

  async start(forceCpu:boolean,frame:(pose:RunnerPose,inference:number)=>void,status:(message:string)=>void){
    const fail=(error:unknown)=>{
      if(!this.active)return;
      this.stop();
      status(error instanceof Error?error.message:String(error));
    };
    try{
      status('Waiting for camera permission');
      await this.tracker.startWebcam(this.video);
      if(!this.active)return;
      const track=(this.video.srcObject as MediaStream).getVideoTracks()[0];
      track.onended=()=>fail(Error('Camera disconnected.'));
      status('Loading pose model');
      await this.tracker.init(forceCpu);
      if(!this.active)return;
      status(this.tracker.delegate);
      let id=0;
      const frames=new FrameGate();
      const schedule=()=>{
        if(this.active)this.cancel=scheduleVideoFrame(this.video,run);
      };
      const run=(time:number,presented:number)=>{
        if(!this.active)return;
        if(!frames.accept(presented)){schedule();return;}
        const before=performance.now();
        let result:ReturnType<PoseTracker['detect']>;
        try{result=this.tracker.detect(time);}
        catch(error){
          if(this.tracker.delegate==='CPU'){fail(error);return;}
          this.tracker.resetModel();
          status('GPU failed. Loading CPU fallback');
          void this.tracker.init(true).then(()=>{
            if(!this.active)return;
            status('CPU');schedule();
          }).catch(fail);
          return;
        }
        if(result.processed){
          frame({id:++id,time,width:this.video.videoWidth,height:this.video.videoHeight,
            joints:result.rawLandmarks??[],trackingFrame:result.frame},performance.now()-before);
        }
        schedule();
      };
      schedule();
    }catch(error){fail(error);}
  }
}
