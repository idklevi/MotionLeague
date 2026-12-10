import {Camera as SharedCamera} from '../camera';
import {cameraCpu} from '../game-entry';

// Cross-check this profile against the authorized standalone's camera.mjs.
export const profile = {
  width:480,height:360,frameRate:24,maxFrameRate:30,
  detectionConfidence:.55,trackingConfidence:.55,minIntervalMs:45,inferenceRatio:2.4,
};

export class Camera {
  constructor(video,receive,failed) {
    this.camera=new SharedCamera(video,profile);
    this.receive=receive;
    this.failed=failed;
  }
  start() {
    const states=['Waiting for camera permission','Loading pose model','GPU failed. Loading CPU fallback','GPU','CPU'];
    return this.camera.start(cameraCpu(),(frame,inference)=>
      this.receive(frame.joints,frame.time,frame.width/frame.height,inference),
      status=>{if (!states.includes(status)) this.failed(new Error(status));});
  }
  stop() {this.camera.stop();}
}
