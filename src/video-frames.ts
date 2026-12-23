// A playback timestamp can advance between decoded camera frames.
export class FrameGate {
  private latest = 0;

  accept(presentedFrames: number) {
    if (!Number.isFinite(presentedFrames) || presentedFrames <= this.latest) return false;
    this.latest = presentedFrames;
    return true;
  }
}

export function scheduleVideoFrame(video: HTMLVideoElement, callback: (time: number, frame: number, mediaTime: number, captured?: number) => void) {
  if (typeof video.requestVideoFrameCallback === 'function') {
    const id = video.requestVideoFrameCallback((now, metadata) =>
      callback(now, metadata.presentedFrames, metadata.mediaTime, metadata.captureTime));
    return () => video.cancelVideoFrameCallback(id);
  }
  if (typeof video.getVideoPlaybackQuality !== 'function') {
    throw Error('This browser cannot identify new camera frames. Try Chrome.');
  }
  const id = requestAnimationFrame(now => {
    const quality = video.getVideoPlaybackQuality();
    callback(now, quality.totalVideoFrames - quality.droppedVideoFrames, video.currentTime);
  });
  return () => cancelAnimationFrame(id);
}
