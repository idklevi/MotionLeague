// Draws the exercise and cover characters from the Obstacle Run athlete, and writes them to src/art/figures.
//   MOTIONLEAGUE_URL=http://127.0.0.1:5191 node scripts/render-figures.mjs
// Needs a running dev server. The pictures are committed, so this is only run when a pose or outfit changes.
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openBrowser} from './smoke-browser.mjs';

const out=process.env.FIGURES_OUT ?? fileURLToPath(new URL('../src/art/figures/',import.meta.url));
const only=process.argv.slice(2);

/** Runs in the page. */
async function studio() {
  const script=src=>new Promise((done,fail)=>{const s=document.createElement('script');s.src=src;s.onload=done;s.onerror=()=>fail(Error(src));document.head.append(s);});
  for (const file of ['lib/three.min','lib/GLTFLoader','js/art','js/hero']) await script('/sprint/'+file+'.js');
  const V=(x,y,z)=>new THREE.Vector3(x,y,z), Q=()=>new THREE.Quaternion(), mix=(a,b,t)=>a+(b-a)*t;
  const SCALE=2;
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.outputEncoding=THREE.sRGBEncoding;
  Art.init(renderer);
  Art.uniforms.rim.value.setRGB(.2,.17,.26);
  const gltf=await new Promise((done,fail)=>new THREE.GLTFLoader().load('/sprint/assets/hero.glb',done,undefined,fail));
  const rig=new HeroRig(gltf), {bones}=rig;
  // Face skin is weighted partly to the neck but the eyes are not, so a tilted head would swallow them.
  for (const {geometry:{attributes:a}} of Object.values(rig.bodies)) {
    const head=rig.bodies.body_m.skeleton.bones.indexOf(bones.Head);
    for (let i=0;i<a.position.count;i++) if (a.color.array[i*4]>>3===0 && a.position.getY(i)>1.37 && Math.abs(a.position.getX(i))<.24) {
      a.skinIndex.setXYZW(i,head,0,0,0);a.skinWeight.setXYZW(i,255,0,0,0);
    }
  }
  const scene=new THREE.Scene();scene.add(rig.group);
  scene.add(new THREE.HemisphereLight(0xffffff,0x8d7bb8,.75));
  const sun=new THREE.DirectionalLight(0xfff1dc,1.15);scene.add(sun);
  const rest=Object.fromEntries(Object.entries(bones).map(([name,bone])=>[name,[bone.position.clone(),bone.quaternion.clone()]]));

  const worldQ=object=>{object.updateWorldMatrix(true,false);return object.getWorldQuaternion(Q());};
  const worldP=object=>{object.updateWorldMatrix(true,false);return object.getWorldPosition(V());};
  /** Turns a bone by a world rotation. */
  function turn(name,q) {const bone=bones[name], parent=worldQ(bone.parent);bone.quaternion.copy(parent.clone().invert().multiply(q).multiply(worldQ(bone)));}
  /** Points a bone along a world direction with the least possible twist. */
  function aim(name,direction) {turn(name,Q().setFromUnitVectors(V(0,1,0).applyQuaternion(worldQ(bones[name])),direction.clone().normalize()));}
  /** Places the end of a two-part limb. The joint bends towards the pole. */
  function limb(upper,lower,end,target,pole) {
    const from=worldP(bones[upper]), a=from.distanceTo(worldP(bones[lower])), b=worldP(bones[lower]).distanceTo(worldP(bones[end]));
    const line=target.clone().sub(from), d=Math.min(line.length(),(a+b)*.999), along=line.normalize();
    const x=(a*a-b*b+d*d)/(2*d), side=pole.clone().addScaledVector(along,-pole.dot(along)).normalize();
    const joint=from.clone().addScaledVector(along,x).addScaledVector(side,Math.sqrt(Math.max(0,a*a-x*x)));
    aim(upper,joint.clone().sub(from));aim(lower,from.clone().addScaledVector(along,d).sub(joint));
  }
  const pitch=angle=>Q().setFromAxisAngle(V(1,0,0),angle), roll=angle=>Q().setFromAxisAngle(V(0,0,1),angle), yaw=angle=>Q().setFromAxisAngle(V(0,1,0),angle);
  function reset() {rig.mixer.stopAllAction();for (const [name,[p,q]] of Object.entries(rest)) {bones[name].position.copy(p);bones[name].quaternion.copy(q);}rig.group.rotation.set(0,0,0);rig.group.position.set(0,0,0);}
  function hips(x,y,z) {bones.pelvis.parent.updateWorldMatrix(true,false);bones.pelvis.position.copy(bones.pelvis.parent.worldToLocal(V(x,y,z)));}
  const each=action=>{action('l',1);action('r',-1);};
  const foot=(s,out,down=0)=>{aim('foot_'+s,V(out,-.34-down,1));aim('ball_'+s,V(out,-.02,1));};

  const poses={
    squats(t) {
      hips(0,mix(.765,.40,t),mix(0,-.27,t));
      turn('pelvis',pitch(.62*t));turn('spine_02',pitch(.10*t));turn('neck_01',pitch(-.30*t));turn('Head',pitch(-.28*t));
      each((s,k)=>{limb('thigh_'+s,'calf_'+s,'foot_'+s,V(k*.17,.10,-.03),V(k*.30,.1,1));foot(s,k*.22);
        const at=worldP(bones['upperarm_'+s]);
        limb('upperarm_'+s,'lowerarm_'+s,'hand_'+s,at.add(V(k*mix(.10,-.06,t),mix(-.42,.02,t),mix(.08,.42,t))),V(k*.6,-.5,-.6));
        aim('hand_'+s,V(k*mix(.05,-.05,t),mix(-1,.1,t),mix(.2,1,t)));});
    },
    jacks(t) {
      const hop=.10*Math.sin(Math.PI*Math.min(1,t*1.15));
      hips(0,mix(.765,.70,t)+hop,0);turn('Head',pitch(-.08*t));
      each((s,k)=>{limb('thigh_'+s,'calf_'+s,'foot_'+s,V(k*mix(.10,.36,t),.10+hop*.9,0),V(k*.5,0,1));foot(s,k*mix(.15,.55,t),hop*5);
        const angle=mix(-1.36,1.12,t), at=worldP(bones['upperarm_'+s]), reach=mix(.43,.44,t);
        turn('clavicle_'+s,roll(k*.28*t));at.copy(worldP(bones['upperarm_'+s]));
        limb('upperarm_'+s,'lowerarm_'+s,'hand_'+s,at.add(V(k*Math.cos(angle)*reach,Math.sin(angle)*reach,.05)),V(k,-.2,.3));
        aim('hand_'+s,V(k*Math.cos(angle+.1),Math.sin(angle+.1),.1));});
    },
    pushups(t) {
      // The body stays straight and turns about the toes. Arms and legs then reach their fixed points on the floor.
      const heel=V(0,.13,-1.12), shoulder=V(0,mix(.515,.215,t),0), line=shoulder.clone().sub(heel).normalize();
      turn('pelvis',pitch(Math.PI/2-Math.asin(line.y)-.02));
      const at=heel.clone().addScaledVector(line,.68);hips(0,at.y+.02,at.z);
      turn('spine_01',pitch(.03));turn('neck_01',pitch(-.38));turn('Head',pitch(-.52));
      each((s,k)=>{limb('thigh_'+s,'calf_'+s,'foot_'+s,V(k*.10,.13,-1.12),V(0,-1,0));aim('foot_'+s,V(0,-1,.12));aim('ball_'+s,V(0,-.25,1));
        limb('upperarm_'+s,'lowerarm_'+s,'hand_'+s,V(k*.27,.05,.02),V(k,.1,-.75));aim('hand_'+s,V(k*.1,-.12,1));});
    },
    // The seven PhysTris camera moves, seen as in a mirror: `r` is the arm on the viewer's left.
    move({lean=0,l='down',r='down'}) {
      hips(lean*.10,.765,0);turn('pelvis',roll(-lean*.16));turn('spine_02',roll(-lean*.20));turn('neck_01',roll(lean*.10));
      each((s,k)=>{limb('thigh_'+s,'calf_'+s,'foot_'+s,V(k*.13,.10,0),V(k*.3,0,1));foot(s,k*.3);
        const arm={down:[V(k*.13,-.40,.04),V(k,.2,-.4),V(k*.2,-1,.1)],up:[V(k*.20,.33,.10),V(k,-.7,0),V(k*.1,1,0)],
          wide:[V(k*.44,.03,.03),V(0,-1,-.2),V(k,.05,0)],cross:[V(-k*.10,-.05,k>0 ? .30 : .22),V(k,-.7,.1),V(-k,.9,.1)]}[s==='l' ? l : r];
        limb('upperarm_'+s,'lowerarm_'+s,'hand_'+s,worldP(bones['upperarm_'+s]).add(arm[0]),arm[1]);aim('hand_'+s,arm[2]);});
    },
    run() {clip('sprint',.16);},
    strike() {
      hips(0,.70,0);turn('pelvis',roll(-.08));turn('spine_02',pitch(-.10));turn('Head',pitch(-.10));
      each((s,k)=>{limb('thigh_'+s,'calf_'+s,'foot_'+s,V(k*.27,.10,k*.05),V(k*.6,0,1));foot(s,k*.6);
        turn('clavicle_'+s,roll(k*.2));
        limb('upperarm_'+s,'lowerarm_'+s,'hand_'+s,worldP(bones['upperarm_'+s]).add(k>0 ? V(.30,.27,.14) : V(-.37,.13,.16)),V(k*.3,-1,-.1));
        aim('hand_'+s,V(k*.45,1,.25));});
    },
    stack() {
      hips(0,.725,0);turn('pelvis',roll(.12));turn('spine_02',roll(.10));turn('Head',pitch(-.22));
      each((s,k)=>{limb('thigh_'+s,'calf_'+s,'foot_'+s,V(k*.22,.10,0),V(k*.5,0,1));foot(s,k*.45);
        turn('clavicle_'+s,roll(k*.35));
        limb('upperarm_'+s,'lowerarm_'+s,'hand_'+s,worldP(bones['upperarm_'+s]).add(V(k*.10,.40,.10)),V(k,-.2,.2));
        aim('hand_'+s,V(-k*.1,1,.05));});
    },
  };
  function clip(name,part) {
    const action=rig.actions[name];action.reset().play();action.setEffectiveWeight(1);
    for (const other of Object.values(rig.actions)) if (other!==action) other.setEffectiveWeight(0);
    action.time=action.getClip().duration*part;rig.mixer.update(0);
  }
  const skins={
    ace:{id:'a',gender:'male',hoodie:0x00c9dc,accent:0xf50092,pants:0x35208c,shoes:0xf50092,hair:0x3a2418,cap:0xf50092,hairStyle:'spiky',accessory:'headphones',board:0xc6ff3d},
    nova:{id:'nv',gender:'female',hoodie:0xf50092,accent:0xffd900,pants:0x35208c,shoes:0x00c9dc,hair:0x7a3b1e,hairStyle:'twin_buns',accessory:'none',board:0xc6ff3d},
    bolt:{id:'blt',gender:'male',hoodie:0xa7d82e,accent:0x6900c8,pants:0x2b2438,shoes:0xffd900,hair:0x20140f,cap:0xffd900,hairStyle:'cap',accessory:'none',board:0xc6ff3d},
  };
  const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
  /** One transparent frame, with the same ink outline the rest of the drawings have. */
  window.frame=({pose,t=0,skin,move,size:[w,h],eye,look,fov=24,light=[2,4,3],ink=5})=>{
    reset();rig.applySkin(skins[skin]);rig.pieces.pack.visible=false;
    poses[pose](move ?? t);
    for (const hinge of rig.sway) hinge.rotation.set(pose==='run' ? .8 : .1,0,0);
    rig.group.updateMatrixWorld(true);
    sun.position.set(...light);
    const camera=new THREE.PerspectiveCamera(fov,w/h,.1,50);camera.position.set(...eye);camera.lookAt(...look);
    renderer.setPixelRatio(1);renderer.setSize(w*SCALE,h*SCALE,false);renderer.setClearColor(0,0);renderer.render(scene,camera);
    const shape=canvas(w*SCALE,h*SCALE), pen=shape.getContext('2d');
    pen.drawImage(renderer.domElement,0,0);pen.globalCompositeOperation='source-in';pen.fillStyle='#18151b';pen.fillRect(0,0,shape.width,shape.height);
    const result=canvas(w,h), draw=result.getContext('2d');draw.imageSmoothingQuality='high';
    for (let i=0;i<32;i++) draw.drawImage(shape,Math.cos(i*Math.PI/16)*ink,Math.sin(i*Math.PI/16)*ink,w,h);
    draw.drawImage(renderer.domElement,0,0,w,h);
    return result;
  };
  /** Frames side by side, first the start of the movement and last its far point. */
  window.strip=(shot,frames)=>{
    if (shot.moves) frames=shot.moves.length;
    const [w,h]=shot.size, sheet=canvas(w*frames,h), draw=sheet.getContext('2d');
    for (let i=0;i<frames;i++) draw.drawImage(frame({...shot,move:shot.moves?.[i],t:frames===1 ? shot.at ?? 1 : i/(frames-1)}),i*w,0);
    return sheet.toDataURL('image/webp',.86).split(',')[1];
  };
  return 1;
}

const FRAMES=18;
const shots={
  squats:[{pose:'squats',skin:'ace',size:[400,400],eye:[3.5,1.15,2.9],look:[0,.89,.02],fov:25},FRAMES],
  jacks:[{pose:'jacks',skin:'nova',size:[400,400],eye:[.55,1.0,4.6],look:[0,.93,0],fov:25},FRAMES],
  pushups:[{pose:'pushups',skin:'bolt',size:[480,400],eye:[2.9,.75,2.5],look:[0,.42,-.40],fov:21},FRAMES],
  moves:[{pose:'move',skin:'ace',size:[240,184],eye:[0,1.05,4.6],look:[0,1.10,0],fov:16,ink:4,
    moves:[{lean:-1},{lean:1},{r:'up'},{l:'up'},{l:'up',r:'up'},{l:'wide',r:'wide'},{l:'cross',r:'cross'}]},7],
  run:[{pose:'run',skin:'ace',size:[400,400],eye:[1.7,.9,4.1],look:[0,.84,0],fov:25},1],
  strike:[{pose:'strike',skin:'nova',size:[400,400],eye:[0,.8,4.5],look:[0,.86,0],fov:24},1],
  stack:[{pose:'stack',skin:'ace',size:[400,400],eye:[.3,.9,4.6],look:[0,.97,0],fov:26},1],
};
for (const name of ['squats','jacks','pushups']) shots[name+'-still']=[{...shots[name][0],at:name==='pushups' ? .3 : 1},1];
const page=await openBrowser({size:[900,700]});
try {
  await page.navigate('/sprint/LICENSE.txt');
  await page.until("location.pathname.endsWith('LICENSE.txt') && document.body");
  await page.run(`(window.studioReady=0,(${studio})().then(()=>window.studioReady=1,e=>window.studioFail=String(e.stack)),1)`);
  await page.until('window.studioReady || window.studioFail');
  const failed=await page.run("window.studioFail ?? ''");
  if (failed) throw Error(failed);
  await mkdir(out,{recursive:true});
  for (const [name,[shot,frames]] of Object.entries(shots)) {
    if (only.length && !only.includes(name)) continue;
    const data=Buffer.from(await page.run(`strip(${JSON.stringify(shot)},${frames})`),'base64');
    await writeFile(join(out,name+'.webp'),data);
    console.log(name,frames,'frames',Math.round(data.length/1024)+' KB');
  }
} finally {await page.close();}
