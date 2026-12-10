import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { PoseFrame } from './squat';

export class Camera {
  private generation = 0;
  private stream?: MediaStream;
  private model?: PoseLandmarker;
  private cancel?: () => void;

  constructor(private video: HTMLVideoElement) {}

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
      status(error instanceof Error ? error.message : String(error));
    };
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('Open this probe on localhost or trusted HTTPS.');
      status('Waiting for camera permission');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}, frameRate: {ideal: 30} }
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
      const files = await FilesetResolver.forVisionTasks('/pose/wasm');
      const load = async () => {
        if (!current()) return;
        const model = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: '/pose/lite-v1.task', delegate },
          runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: false,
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
      let previousMediaTime = -1;
      let id = 0;
      const schedule = () => {
        if (!current()) return;
        if (typeof this.video.requestVideoFrameCallback === 'function') {
          const handle = this.video.requestVideoFrameCallback((now, metadata) => run(now, metadata.mediaTime));
          this.cancel = () => this.video.cancelVideoFrameCallback(handle);
        } else {
          const handle = requestAnimationFrame(now => run(now, this.video.currentTime));
          this.cancel = () => cancelAnimationFrame(handle);
        }
      };
      const run = (time: number, mediaTime: number) => {
        if (!current()) return;
        if (!this.model || this.video.readyState < 2 || mediaTime <= previousMediaTime) {
          schedule();
          return;
        }
        previousMediaTime = mediaTime;
        const before = performance.now();
        try {
          const result = this.model.detectForVideo(this.video, time);
          onFrame({id: ++id, time, width: this.video.videoWidth, height: this.video.videoHeight,
            joints: result.landmarks[0] ?? []}, performance.now() - before);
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
        schedule();
      };
      schedule();
    } catch (error) { fail(error); }
  }
}
