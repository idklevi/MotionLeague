// Used only by the headless smoke script's intercepted dev module.
// Deterministic landmarks drive the UI without a stream or a real camera.
window.arcadeFixture ??= {starts: 0, stops: 0, roundStart: Infinity};

export class Camera {
  timer;
  media;
  stream;
  constructor(video) { this.video=video; }
  start(_cpu, onFrame, status) {
    this.stop();
    status('GPU');
    window.arcadeFixture.starts++;
    if (window.arcadeFixture.followCountdown) window.arcadeFixture.roundStart=Infinity;
    let id = 0;
    if (location.hash.startsWith('#rival')) {
      this.media=document.createElement('canvas');
      this.media.width=160;
      this.media.height=120;
      this.stream=this.media.captureStream(15);
      this.video.srcObject=this.stream;
      void this.video.play().catch(()=>{});
    }
    this.timer = setInterval(() => {
      const canvas=this.media;
      if(canvas) {
        const ctx=canvas.getContext('2d');
        ctx.fillStyle=id%2 ? '#350b60' : '#147e7e';
        ctx.fillRect(0,0,160,120);
      }
      const time = performance.now();
      if (window.arcadeFixture.followCountdown && window.arcadeFixture.roundStart===Infinity &&
          document.querySelector('.countdown')?.textContent===(window.arcadeFixture.mode==='pushups'?'5':'3'))
        window.arcadeFixture.roundStart=time+(window.arcadeFixture.mode==='pushups'?5000:3000);
      const t = time - window.arcadeFixture.roundStart;
      const x = t > 1700 ? -63 * Math.min(1, (t - 1700) / 400) : 0;
      const joints = Array.from({length: 33}, () => ({x: .5, y: .5, visibility: 0}));
      if (window.arcadeFixture.mode === 'tactical') {
        const route = [-1,0,1,0,-1,0,1,0,0,-1,0,1,0,0,-1,0,1];
        const current = route.findIndex((_,i) => t >= 1500+2500*i && t <= 3000+2500*i);
        const laneAt = i => (!window.arcadeFixture.skipCounter && window.arcadeFixture.attacks?.find(a=>a.incoming && a.slot===i &&
          ['committed','armed','hit'].includes(a.state))?.lane) || route[i];
        const prior = Math.min(16,Math.floor((t-3000)/2500));
        const before = laneAt(current>=0 ? current-1 : prior) ?? 0;
        const progress = current>=0 ? Math.min(1,Math.max(0,(t-(1500+2500*current)-200)/400)) : 0;
        const duck = current===8 || current===13 ? progress : 0;
        const hip = 63*(current>=0 && current!==8 && current!==13 ? before+(laneAt(current)-before)*progress : before);
        const raised = window.arcadeFixture.sender && t>=10550 && t<11400;
        for(let i=0;i<2;i++){
          const side=i ? 1 : -1;
          for(const [index,px,y] of [[11,35,100+duck*45],[13,46,raised?67:147],[15,49,raised?40:204],
            [23,22,200+duck*32],[25,22+42*duck,290+duck*8],[27,22,380]]) {
            joints[index+i]={x:1-(320+hip+side*px)/640,y:y/480,visibility:.99};
          }
        }
      } else if (location.hash === '#pushups' || window.arcadeFixture.mode === 'pushups') {
        const progress = Math.max(0, Math.min(1, (t - 750) / 550, (2450 - t) / 550));
        const tilt = (6 + 36 * progress) * Math.PI / 180;
        const upperY = 280 - 160 * Math.cos(tilt);
        const hipY = window.arcadeFixture.upright ? 360 : upperY + 34;
        for (let i=0; i<2; i++) {
          const side=i ? 1 : -1;
          const x=320+side*96;
          for (const [index,px,y] of [[11,x,upperY],[13,x+side*80*Math.sin(tilt),280-80*Math.cos(tilt)],
            [15,x,280],[23,320+side*66,hipY]]) {
            joints[index+i]={x:px/640,y:y/480,visibility:.97};
          }
        }
        for (const index of [0,1,2,5,7,8]) joints[index]={x:.5,y:(upperY-22)/480,visibility:.97};
        if (window.arcadeFixture.occluded) for (const index of [13,14]) joints[index].visibility=0;
      } else if (location.hash === '#jacks' || window.arcadeFixture.mode === 'jacks') {
        const opened = t >= 650 && t < 900;
        const feetOpen = t >= 650 && t < 1150;
        for (let i = 0; i < 2; i++) {
          const side = i ? 1 : -1;
          const ankle = feetOpen ? 65 : 24;
          for (const [index, px, y] of [[11,35,opened ? 92 : 100],[15,opened ? 68 : 36,opened ? 62 : 205],
            [23,25,opened ? 192 : 200],[25,(25+ankle)/2,292],[27,ankle,384]]) {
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
      if (window.arcadeFixture.occluded) joints[27].visibility = .25;
      onFrame({id: ++id, time, joints, width: window.arcadeFixture.width ?? 640, height: 480}, 0);
    }, 50);
  }
  stop() {
    if (this.timer) window.arcadeFixture.stops++;
    clearInterval(this.timer);
    this.timer = undefined;
    this.stream?.getTracks().forEach(track=>track.stop());
    if(this.stream && this.video) this.video.srcObject=null;
    this.stream=this.media=undefined;
  }
}
