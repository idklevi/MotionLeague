import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import {POSE_MODEL_PATH, POSE_WASM_PATH} from './pose-assets';
import type { PoseFrame } from './squat';
import {FrameGate, scheduleVideoFrame} from './video-frames';

let visionFiles: ReturnType<typeof FilesetResolver.forVisionTasks> | undefined;
function resolveVisionFiles() {
  return visionFiles ??= FilesetResolver.forVisionTasks(POSE_WASM_PATH).catch(error=>{
    visionFiles=undefined;
    throw error;
  });
}

export type CameraProfile = {
  width: number; height: number; frameRate: number; maxFrameRate?: number;
  detectionConfidence?: number; presenceConfidence?: number; trackingConfidence?: number;
  minIntervalMs?: number; inferenceRatio?: number;
};

export class Camera {
  private generation = 0;
  private stream?: MediaStream;
  private model?: PoseLandmarker;
  private cancel?: () => void;

  constructor(private video: HTMLVideoElement, private profile?: CameraProfile) {}

  stop() {
    this.generation++;
    this.cancel?.();
    this.cancel = undefined;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    this.video.srcObject = null;
    this.model?.close();
    this.model = undefined;
  }

  async start(forceCpu: boolean, onFrame: (frame: PoseFrame, duration: number) => void,
    status: (message: string) => void) {
    this.stop();
    const generation = this.generation;
    const current = () => generation === this.generation;
    let delegate: 'GPU' | 'CPU' = forceCpu ? 'CPU' : 'GPU';
    const fail = (error: unknown) => {
      if (!current()) return;
      this.stop();
      status(error instanceof Error ? error.message || error.name : String(error));
    };
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Open this probe on localhost or trusted HTTPS.');
      status('Waiting for camera permission');
      const profile=this.profile;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {facingMode:'user', width:{ideal:profile?.width ?? 640},
          height:{ideal:profile?.height ?? 480},frameRate:{ideal:profile?.frameRate ?? 30,
            ...(profile?.maxFrameRate ? {max:profile.maxFrameRate} : {})}},
      });
      if (!current()) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      stream.getVideoTracks()[0].onended = () => fail(Error('Camera disconnected. Enable camera to retry.'));
      this.video.srcObject = stream;
      await this.video.play();
      if (!current()) return;
      status('Loading pose model');
      const files = await resolveVisionFiles();
      const load = async () => {
        if (!current()) return;
        const model = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: POSE_MODEL_PATH, delegate },
          runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: false,
          minPoseDetectionConfidence: profile?.detectionConfidence,
          minPosePresenceConfidence: profile?.presenceConfidence,
          minTrackingConfidence: profile?.trackingConfidence,
        });
        if (current()) this.model = model;
        else model.close();
      };
      try { await load(); }
      catch (error) {
        if (!current()) return;
        if (delegate === 'CPU') throw error;
        delegate = 'CPU';
        await load();
      }
      if (!current()) return;
      status(delegate);
      const frames = new FrameGate();
      let id = 0, nextInference=-Infinity;
      const schedule = () => {
        if (!current()) return;
        this.cancel = scheduleVideoFrame(this.video, run);
      };
      const run = (time: number, presented: number, _mediaTime?: number, captured?: number) => {
        if (!current()) return;
        if (!this.model || this.video.readyState < 2 || time<nextInference || !frames.accept(presented)) {
          schedule();
          return;
        }
        const before = performance.now();
        let joints: PoseFrame['joints'];
        try {
          joints = this.model.detectForVideo(this.video, time).landmarks[0] ?? [];
        } catch (error) {
          if (delegate === 'CPU') { fail(error); return; }
          this.model.close();
          this.model = undefined;
          delegate = 'CPU';
          status('GPU failed. Loading CPU fallback');
          void load().then(() => {
            if (!current()) return;
            status(delegate);
            schedule();
          }).catch(fail);
          return;
        }
        try {
          const inference=performance.now()-before;
          nextInference=time+Math.max(profile?.minIntervalMs ?? 0,inference*(profile?.inferenceRatio ?? 0));
          onFrame({id: ++id,time,width:this.video.videoWidth,height:this.video.videoHeight,joints,
            ...(captured===undefined ? {} : {captured})},inference);
          schedule();
        } catch (error) { fail(error); }
      };
      schedule();
    } catch (error) { fail(error); }
  }
}
