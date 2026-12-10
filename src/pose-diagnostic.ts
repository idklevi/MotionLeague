import {DrawingUtils, FilesetResolver, PoseLandmarker} from '@mediapipe/tasks-vision';
import {POSE_MODEL_PATH, POSE_WASM_PATH} from './pose-assets';
import {FrameGate, scheduleVideoFrame} from './video-frames';
import './style.css';
import './pose-diagnostic.css';

const video = document.querySelector('video')!;
const canvas = document.querySelector('canvas')!;
const context = canvas.getContext('2d')!;
const status = document.querySelector('#status')!;
const stats = document.querySelector('#stats')!;
const raw = document.querySelector('#raw')!;
const delegate = document.querySelector<HTMLSelectElement>('#delegate')!;
const startButton = document.querySelector<HTMLButtonElement>('#start')!;
const stopButton = document.querySelector<HTMLButtonElement>('#stop')!;
let generation = 0;
let stream: MediaStream | undefined;
let model: PoseLandmarker | undefined;
let cancelFrame: (() => void) | undefined;

function stop(message = 'Camera off') {
  generation++;
  cancelFrame?.();
  cancelFrame = undefined;
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  video.srcObject = null;
  const closing = model;
  model = undefined;
  try { closing?.close(); } catch (error) { console.error('[Raw pose] cleanup', error); }
  context.clearRect(0, 0, canvas.width, canvas.height);
  startButton.disabled = delegate.disabled = false;
  stopButton.disabled = true;
  status.textContent = message;
}

async function start() {
  stop();
  const run = generation;
  const chosen = delegate.value === 'GPU' ? 'GPU' : 'CPU';
  startButton.disabled = delegate.disabled = true;
  stopButton.disabled = false;
  stats.textContent = raw.textContent = '';
  let stage = 'Resolving WASM assets';
  const reportStage = (value: string) => {
    stage = value;
    status.textContent = chosen + ' · ' + stage;
    console.info('[Raw pose]', chosen, stage);
  };
  const fail = (error: unknown) => {
    if (run !== generation) return;
    console.error('[Raw pose]', chosen, stage, error);
    stop(chosen + ' · ' + stage + ' · ' + String(error));
  };
  try {
    reportStage(stage);
    const files = await FilesetResolver.forVisionTasks(POSE_WASM_PATH);
    if (run !== generation) return;
    reportStage('Initializing WASM and Lite model');
    const loaded = await PoseLandmarker.createFromOptions(files, {
      baseOptions: {modelAssetPath: POSE_MODEL_PATH, delegate: chosen},
      runningMode: 'VIDEO',
      numPoses: 1,
    });
    if (run !== generation) { loaded.close(); return; }
    model = loaded;
    reportStage('Model initialized. Requesting video only');
    if (!navigator.mediaDevices?.getUserMedia) throw Error('Camera needs localhost or trusted HTTPS.');
    const acquired = await navigator.mediaDevices.getUserMedia({
      audio: false, video: {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}},
    });
    if (run !== generation) { acquired.getTracks().forEach(track => track.stop()); return; }
    stream = acquired;
    stream.getVideoTracks()[0].onended = () => fail(Error('Camera track ended'));
    video.srcObject = stream;
    await video.play();
    if (run !== generation) return;
    reportStage('Running detectForVideo');
    const drawing = new DrawingUtils(context);
    const frames = new FrameGate();
    let lastTimestamp = -Infinity;
    let calls = 0;
    let detected = 0;
    let complete = 0;
    let firstCall = 0;
    let lastReport = -Infinity;

    function render(timestamp: number, presented: number, mediaTime: number) {
      if (run !== generation) return;
      try {
        if (video.readyState >= 2 && frames.accept(presented)) {
          if (timestamp <= lastTimestamp) throw Error('Inference timestamp did not advance');
          const delta = timestamp - lastTimestamp;
          lastTimestamp = timestamp;
          if (!calls) firstCall = timestamp;
          const result = loaded.detectForVideo(video, timestamp);
          const landmarks = result.landmarks[0] ?? [];
          calls++;
          if (landmarks.length) detected++;
          if (landmarks.length === 33) complete++;
          if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }
          context.clearRect(0, 0, canvas.width, canvas.height);
          drawing.drawConnectors(landmarks, PoseLandmarker.POSE_CONNECTIONS, {color: '#00ffdc', lineWidth: 3});
          drawing.drawLandmarks(landmarks, {color: '#121212', fillColor: '#ffff00', lineWidth: 1, radius: 4});
          if (timestamp - lastReport >= 250) {
            lastReport = timestamp;
            const hz = calls > 1 ? ((calls - 1) * 1000 / (timestamp - firstCall)).toFixed(1) : '—';
            stats.textContent = [
              chosen + ' · ' + video.videoWidth + ' × ' + video.videoHeight,
              'Latest: ' + result.landmarks.length + ' poses / ' + landmarks.length + ' image landmarks / ' +
                (result.worldLandmarks[0]?.length ?? 0) + ' world landmarks',
              'Frames with pose: ' + detected + '/' + calls + ' · Full 33: ' + complete + '/' + calls,
              'Inference rate: ' + hz + ' Hz',
              'Video time: ' + mediaTime.toFixed(3) + ' s · Inference timestamp: ' + timestamp.toFixed(1) +
                ' ms · Step: ' + (Number.isFinite(delta) ? delta.toFixed(1) : '—') + ' ms',
            ].join('\n');
            raw.textContent = ['#     x       y       z      visibility', ...landmarks.map((point, index) =>
              [index, point.x.toFixed(3), point.y.toFixed(3), point.z.toFixed(3),
                point.visibility?.toFixed(3) ?? '—'].map(value => String(value).padStart(7)).join(' ')
            )].join('\n');
          }
        }
        cancelFrame = scheduleVideoFrame(video, render);
      } catch (error) { fail(error); }
    }
    cancelFrame = scheduleVideoFrame(video, render);
  } catch (error) { fail(error); }
}

startButton.addEventListener('click', () => void start());
stopButton.addEventListener('click', () => stop());
window.addEventListener('pagehide', () => stop());
