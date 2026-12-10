import {Camera as SharedCamera} from '../camera';
import {cameraCpu} from '../game-entry';

// Keep the authorized capture and confidence settings. Pace by presented frames,
// with inference-cost backoff that leaves room for 24 fps camera playback.
export const profile = {
  width:480,height:360,frameRate:24,maxFrameRate:30,
  detectionConfidence:.55,trackingConfidence:.55,minIntervalMs:28,inferenceRatio:1.6,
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
