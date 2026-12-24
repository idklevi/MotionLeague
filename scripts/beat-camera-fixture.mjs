// Used only by beat-strike-smoke.mjs, which serves this in place of src/camera.ts.
// Synthetic landmarks move two wrists to the chart's targets. This is not evidence of real camera play.
window.beatCamera ??= {starts:0,stops:0,fps:30,delay:45,shift:0,scale:.24,absent:false,hide:'',jitter:.004,skill:1,deny:''};
const places={LH:[-1.02,-.5],LM:[-1.42,.24],LL:[-1.02,.98],RH:[1.02,-.5],RM:[1.42,.24],RL:[1.02,.98]};
const ease=t=>{const x=Math.max(0,Math.min(1,t));return x*x*x*(10+x*(6*x-15));};
function wrist(hand,at,comfort) {
  const rest=[hand==='L'?-.6:.6,.32], round=window.show?.round;
  let point=rest;
  if (round?.state==='play') {
    const song=window.show.audio.now(at);
    for (const note of round.session.chart.notes) {
      if (note.hand!==hand) continue;
      // The wrist crosses the edge of the target close to the beat, then returns to rest.
      const arrive=note.hitTimeMs+55, goal=places[note.targetId];
      if (song<arrive-300) break;
      if (song>arrive+320) continue;
      const amount=song<=arrive ? ease((song-arrive+300)/300) : 1-ease((song-arrive-40)/280);
      point=[rest[0]+(goal[0]-rest[0])*amount,rest[1]+(goal[1]-rest[1])*amount];
    }
  }
  return comfort ? point.map(v=>v*.7) : point;
}
export class Camera {
  constructor(video) {this.video=video;}
  stop() {if (this.timer) {clearInterval(this.timer);this.timer=0;window.beatCamera.stops++;}}
  start(_cpu,onFrame,status) {
    this.stop();
    const state=window.beatCamera;
    if (state.deny) {setTimeout(()=>status(state.deny),30);return Promise.resolve();}
    state.starts++;
    status('Loading pose model');
    let id=0;
    this.timer=setInterval(()=>{
      if (!id) status('GPU');
      const now=performance.now(), captured=now-state.delay, width=640, height=480;
      const joints=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
      if (!state.absent) {
        const comfort=window.show?.settings.comfort, noise=()=>(Math.random()-.5)*state.jitter;
        // Frames are not mirrored: the player's left side is on the right of the raw picture.
        const put=(index,x,y,visibility=.95)=>{joints[index]={x:1-(.5+state.shift+x*state.scale*height/width)+noise(),y:.42+y*state.scale+noise(),visibility};};
        put(11,-.5,0);put(12,.5,0);
        put(15,...wrist('L',captured,comfort),state.hide.includes('L') ? .1 : .9);
        put(16,...wrist('R',captured,comfort),state.hide.includes('R') ? .1 : .9);
      }
      onFrame({id:++id,time:now-8,captured,width,height,joints},6);
    },1000/state.fps);
    return Promise.resolve();
  }
}
