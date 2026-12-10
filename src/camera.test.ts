import {afterEach, expect, it, vi} from 'vitest';
import {Camera} from './camera';

const initialize = vi.hoisted(() => vi.fn());
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: {forVisionTasks: vi.fn().mockResolvedValue({})},
  PoseLandmarker: {createFromOptions: initialize},
}));

function harness() {
  const stop = vi.fn();
  const close = vi.fn();
  const detectForVideo = vi.fn().mockReturnValue({landmarks: []});
  initialize.mockResolvedValue({close, detectForVideo});
  const stream = {getTracks: () => [{stop}], getVideoTracks: () => [{}]};
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal('navigator', {mediaDevices: {getUserMedia}});
  const video = {srcObject: null, play: vi.fn().mockResolvedValue(undefined), readyState: 2,
    videoWidth: 640, videoHeight: 480, requestVideoFrameCallback: vi.fn(() => 12), cancelVideoFrameCallback: vi.fn()};
  const camera = new Camera(video as unknown as HTMLVideoElement);
  return {camera, video, stop, close, detectForVideo, stream, getUserMedia};
}

afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('releases the camera and model and prevents stale frame callbacks after stop and replay', async () => {
  const {camera, video, stop, close, detectForVideo, getUserMedia} = harness();
  const onFrame = vi.fn();
  await camera.start(false, onFrame, vi.fn());
  expect(getUserMedia.mock.calls[0][0].audio).toBe(false);
  const stale = (video.requestVideoFrameCallback.mock.calls as unknown[][])[0][0] as VideoFrameRequestCallback;
  camera.stop();
  expect(video.srcObject).toBe(null);
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(12);
  expect(stop).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  await camera.start(true, onFrame, vi.fn());
  stale(performance.now(), {presentedFrames: 1} as VideoFrameCallbackMetadata);
  expect(detectForVideo).not.toHaveBeenCalled();
  expect(onFrame).not.toHaveBeenCalled();
  camera.stop();
  expect(stop).toHaveBeenCalledTimes(2);
  expect(close).toHaveBeenCalledTimes(2);
});

it('releases a permission response that arrives after stop', async () => {
  const {camera, video, stop, stream, getUserMedia} = harness();
  let deliver!: (value: typeof stream) => void;
  getUserMedia.mockReturnValueOnce(new Promise(resolve => {deliver = resolve;}));
  const pending = camera.start(false, vi.fn(), vi.fn());
  camera.stop();
  deliver(stream);
  await pending;
  expect(stop).toHaveBeenCalledOnce();
  expect(video.srcObject).toBe(null);
  expect(initialize).not.toHaveBeenCalled();
});

it('tries CPU after GPU model initialization fails and releases the stream if both fail', async () => {
  const {camera, video, stop} = harness();
  initialize.mockRejectedValueOnce(Error('GPU init failed')).mockRejectedValueOnce(Error('CPU init failed'));
  const frame = vi.fn();
  const status = vi.fn();
  await camera.start(false, frame, status);
  expect(initialize.mock.calls.map(([, config]) => config.baseOptions.delegate)).toEqual(['GPU','CPU']);
  expect(status).toHaveBeenLastCalledWith('CPU init failed');
  expect(stop).toHaveBeenCalledOnce();
  expect(video.srcObject).toBeNull();
  expect(frame).not.toHaveBeenCalled();
});
