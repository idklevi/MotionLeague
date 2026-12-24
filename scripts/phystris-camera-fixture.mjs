// Used only by phystris-smoke.mjs, which serves this in place of src/camera.ts.
// Synthetic landmarks follow window.ptCamera. This is not evidence of real camera play.
window.ptCamera ??= {starts:0,stops:0,lean:0,left:false,right:false,wide:false,absent:false,deny:''};
export class Camera {
  constructor(video) {this.video=video;}
  stop() {if (this.timer) {clearInterval(this.timer);this.timer=0;window.ptCamera.stops++;}}
  start(_cpu,onFrame,status) {
    this.stop();
    const state=window.ptCamera;
    if (state.deny) {setTimeout(()=>status(state.deny),30);return Promise.resolve();}
    state.starts++;
    state.fail=message=>{this.stop();status(message);};
    status('Loading pose model');
    let id=0;
    this.timer=setInterval(()=>{
      if (!id) status('GPU');
      const joints=Array.from({length:33},()=>({x:.5,y:.5,visibility:0})), width=.18;
      if (!state.absent) {
        // The picture is not mirrored: the player's left side is on the right of the raw frame.
        const x=.5-state.lean*width, put=(index,dx,y)=>{joints[index]={x:x+dx,y,visibility:.95};};
        put(11,width/2,.42);put(12,-width/2,.42);
        put(15,state.wide?width*1.3:width*.6,state.left?.28:state.wide?.43:.66);
        put(16,state.wide?-width*1.3:-width*.6,state.right?.28:state.wide?.43:.66);
      }
      const now=performance.now();
      onFrame({id:++id,time:now-8,captured:now-40,width:640,height:480,joints},6);
    },1000/30);
    return Promise.resolve();
  }
}
