// Used only by fitness-smoke.mjs, which serves this in place of src/camera.ts.
// Synthetic landmarks follow window.fitCamera. This is not evidence of real exercise tracking.
//   exercise: squats | jacks | pushups     depth: 0 at rest, 1 at the far point of the movement
//   rep(down, hold, up): moves there and back over those times in milliseconds, and resolves at rest
window.fitCamera ??= {starts:0,stops:0,exercise:'squats',depth:0,absent:false,deny:'',portrait:false};
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const poses={
  // Side on: shoulder, elbow, wrist, hip, knee, ankle, heel, toe in a 640 x 480 picture.
  squats(depth) {
    const top=[[300,96],[300,150],[302,200],[300,215],[300,305],[300,395],[290,408],[330,410]];
    const low=[[268,165],[322,190],[372,176],[236,292],[330,292],[300,395],[290,408],[330,410]];
    return {size:[640,480],points:top.map((p,i)=>mix(p,low[i],depth)).flatMap((p,i)=>[[[11,13,15,23,25,27,29,31][i],...p],[[12,14,16,24,26,28,30,32][i],p[0]+7,p[1]-2]])};
  },
  jacks(depth) {
    const rise=14*Math.sin(Math.PI*Math.min(1,depth*1.2)/2), points=[];
    for (const side of [-1,1]) {
      const i=side<0 ? 0 : 1, angle=(1-depth)*1.42-depth*1.12;
      const at=(index,x,y)=>points.push([index+i,320+side*x,y-rise]);
      at(11,35,150);at(23,24,250);
      at(13,35+50*Math.cos(angle),150+50*Math.sin(angle));at(15,35+92*Math.cos(angle),150+92*Math.sin(angle));
      at(25,24+22*depth,330);at(27,24+44*depth,405);at(29,24+46*depth,416);at(31,32+48*depth,420);
    }
    return {size:[640,480],points};
  },
  pushups(depth) {
    const turn=(180-(168-74*depth))/2*Math.PI/180, arm=120, points=[];
    for (const side of [-1,1]) {
      const i=side<0 ? 0 : 1, at=(index,x,y)=>points.push([index+i,640+side*x,520+y]);
      at(11,144,-2*arm*Math.cos(turn));at(13,144+arm*Math.sin(turn),-arm*Math.cos(turn));at(15,144,0);
      at(23,90,-1.6*arm*Math.cos(turn));
    }
    return {size:[1280,720],points,faint:[23,24]};
  },
};
window.fitCamera.rep=(down=900,hold=250,up=900)=>new Promise(done=>{
  const state=window.fitCamera, from=performance.now(), ease=t=>(1-Math.cos(Math.PI*Math.min(1,Math.max(0,t))))/2;
  const timer=setInterval(()=>{
    const t=performance.now()-from;
    state.depth=(state.reach ?? 1)*(t<down ? ease(t/down) : t<down+hold ? 1 : 1-ease((t-down-hold)/up));
    if (t>=down+hold+up) {clearInterval(timer);state.depth=0;done(1);}
  },12);
});
export class Camera {
  constructor(video) {this.video=video;}
  stop() {if (this.timer) {clearInterval(this.timer);this.timer=0;window.fitCamera.stops++;}}
  start(_cpu,onFrame,status) {
    this.stop();
    const state=window.fitCamera;
    if (state.deny) {setTimeout(()=>status(state.deny),30);return Promise.resolve();}
    state.starts++;
    state.fail=message=>{this.stop();status(message);};
    status('Loading pose model');
    let id=0;
    this.timer=setInterval(()=>{
      if (!id) status('GPU');
      const {size:[width,height],points,faint=[]}=poses[state.exercise](state.depth);
      const wide=state.portrait ? height*.75 : width, joints=[];
      if (!state.absent) {
        for (let i=0;i<33;i++) joints.push({x:.5,y:.2,visibility:i<11 ? .9 : 0});
        for (const [index,x,y] of points) joints[index]={x:.5+(x-width/2)/wide,y:y/height,visibility:faint.includes(index) ? .25 : .96};
      }
      const now=performance.now();
      onFrame({id:++id,time:now-8,captured:now-40,width:wide,height,joints},6);
    },1000/30);
    return Promise.resolve();
  }
}
