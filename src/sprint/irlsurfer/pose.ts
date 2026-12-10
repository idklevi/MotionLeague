/**
 * MediaPipe Tasks Vision WebAssembly wrapper.
 * Runs 100% on-device pose estimation in the browser.
 */

import {
  FilesetResolver,
  PoseLandmarker,
  type PoseLandmarkerResult,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import { Frame } from './landmarks';
import {POSE_MODEL_PATH,POSE_WASM_PATH} from '../../pose-assets';

export class PoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private lastVideoTime: number = -1;
  private stopped = false;
  delegate: 'GPU' | 'CPU' = 'GPU';

  async init(forceCpu = false): Promise<void> {
    const vision = await FilesetResolver.forVisionTasks(POSE_WASM_PATH);
    const create = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(vision, {
      baseOptions: {modelAssetPath: POSE_MODEL_PATH, delegate},
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    this.delegate = forceCpu ? 'CPU' : 'GPU';
    if (this.stopped) return;
    let model;
    try {
      model = await create(this.delegate);
    } catch (error) {
      if (this.stopped) return;
      if (this.delegate === 'CPU') throw error;
      this.delegate = 'CPU';
      model = await create('CPU');
    }
    if (this.stopped) model.close();
    else this.landmarker = model;
  }

  get isReady(): boolean {
    return this.landmarker !== null;
  }

  async startWebcam(video: HTMLVideoElement): Promise<void> {
    this.videoElement = video;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera access API is not supported in this browser environment.');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });
      if (this.stopped) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.stream = stream;
      video.srcObject = stream;
      await video.play();
    } catch (err: unknown) {
      const error = err as Error;
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        throw new Error('Camera access was blocked or denied by your browser settings.');
      } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        throw new Error('No webcam or video capture device was detected on your machine.');
      } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
        throw new Error('Your webcam is currently in use by another application.');
      }
      throw error;
    }
  }

  stopWebcam(): void {
    this.stopped = true;
    this.landmarker?.close();
    this.landmarker = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.srcObject = null;
    }
  }

  resetModel() {
    this.landmarker?.close();
    this.landmarker = null;
  }

  detect(timestampMs: number): {
    frame: Frame | null;
    rawLandmarks: NormalizedLandmark[] | null;
    processed?: boolean;
  } {
    if (!this.landmarker || !this.videoElement || this.videoElement.readyState < 2) {
      return { frame: null, rawLandmarks: null };
    }

    if (this.videoElement.currentTime === this.lastVideoTime) {
      return { frame: null, rawLandmarks: null };
    }
    this.lastVideoTime = this.videoElement.currentTime;

    const result: PoseLandmarkerResult = this.landmarker.detectForVideo(
      this.videoElement,
      timestampMs,
    );

    if (!result.landmarks || result.landmarks.length === 0) {
      return { frame: null, rawLandmarks: null, processed:true };
    }

    const landmarks = result.landmarks[0];
    const frame = Frame.fromMediaPipe(landmarks, timestampMs / 1000.0);
    return { frame, rawLandmarks: landmarks, processed:true };
  }
}
