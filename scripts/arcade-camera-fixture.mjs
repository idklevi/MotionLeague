// Used only by the headless smoke script's intercepted dev module.
// Deterministic landmarks drive the UI without a stream or a real camera.
window.arcadeFixture ??= {starts: 0, stops: 0, roundStart: Infinity};

export class Camera {
  timer;
  start(_cpu, onFrame, status) {
    this.stop();
    status('GPU');
    window.arcadeFixture.starts++;
    let id = 0;
    this.timer = setInterval(() => {
      const time = performance.now();
      const t = time - window.arcadeFixture.roundStart;
      const x = t > 1700 ? -63 * Math.min(1, (t - 1700) / 400) : 0;
      const joints = Array.from({length: 33}, () => ({x: .5, y: .5, visibility: 0}));
      if (location.hash === '#jacks' || window.arcadeFixture.mode === 'jacks') {
        const opened = t >= 650 && t < 2400;
        for (let i = 0; i < 2; i++) {
          const side = i ? 1 : -1;
          const ankle = opened ? 65 : 24;
          for (const [index, px, y] of [[11,35,100],[15,opened ? 65 : 36,opened ? 70 : 205],
            [23,25,200],[25,(25+ankle)/2,292],[27,ankle,384]]) {
            joints[index+i] = {x:(320+side*px)/640,y:y/480,visibility:.99};
          }
        }
      } else if (location.hash === '#squats' || window.arcadeFixture.mode === 'squat') {
        const points = t >= 650 && t < 2400
          ? [[150,160], [140,290], [235,290], [200,380]]
          : [[200,80], [200,180], [200,280], [200,380]];
        points.forEach(([px, y], i) => { joints[[11,23,25,27][i]] = {x: px/640, y: y/480, visibility: .99}; });
      } else for (let i = 0; i < 2; i++) {
        const side = i ? 1 : -1;
        for (const [index, px, y] of [[11,35,100],[23,22,200],[25,22,290],[27,22,380]]) {
          joints[index+i] = {x: 1-(320 + x + side*px)/640, y: y/480, visibility: .99};
        }
      }
      onFrame({id: ++id, time, joints, width: 640, height: 480}, 0);
    }, 50);
  }
  stop() {
    if (this.timer) window.arcadeFixture.stops++;
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
