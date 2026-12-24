import type {Palette} from '../types';
import {hexToRgb} from '../palette';
import type {Theme} from '../themes';
import type {StageState} from './director';
import {loadThree,type Three} from './kit';
import {buildVenue,lampPose,type Moving} from './venue';
import * as shaders from './shaders';

export type Quality = 'high'|'lite';
/** Draws a venue from a StageState. It holds no game state and can be missing entirely without affecting play. */
export class StageView {
  readonly canvas=document.createElement('canvas');
  private THREE:Three; private renderer:Three; private scene:Three; private camera:Three; private set?:Three; private front?:Three;
  private uniforms:Three; private moving:Moving[]=[]; private theme?:Theme; private beams?:Three; private floor?:Three;
  private targets:Three[]=[]; private quad:Three; private quadScene:Three; private flat:Three; private passes:Three;
  private width=1; private height=1; private quality:Quality='high';
  private slow=0; private last=0; private frames=0;
  auto=true; lost=false;
  stats={frameMs:0,calls:0,triangles:0,quality:'high' as Quality};

  static async create() {
    const THREE=await loadThree();
    return new StageView(THREE);
  }
  private constructor(THREE:Three) {
    this.THREE=THREE;
    this.canvas.className='beat-stage-canvas';
    this.canvas.setAttribute('aria-hidden','true');
    const context=this.canvas.getContext('webgl2',{antialias:true,alpha:false,powerPreference:'high-performance'});
    if (!context) throw Error('WebGL 2 is not available');
    this.renderer=new THREE.WebGLRenderer({canvas:this.canvas,context});
    this.renderer.autoClear=true;
    this.renderer.info.autoReset=false;
    this.canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();this.lost=true;});
    this.canvas.addEventListener('webglcontextrestored',()=>{this.lost=false;});
    this.scene=new THREE.Scene();
    this.camera=new THREE.PerspectiveCamera(46,1,.3,80);
    const value=(v:unknown)=>({value:v});
    this.uniforms={uPal:value(Array.from({length:6},()=>new THREE.Vector3())),uLevel:value(new Float32Array(8)),uFog:value(new THREE.Vector3()),
      uBeat:value(0),uPulse:value(0),uBright:value(1),uGlow:value(1),uShift:value(0),uFlip:value(0),uOpen:value(0),uLed:value(1),
      uBands:value(new Float32Array(16)),uSeed:value(0),uMirror:value(null),uMirrorOn:value(0),uBurst:value(1e6),uBeams:value(0),
      uConfetti:value(0),uHaze:value(0),uSizePx:value(600),uKind:value(0),uSec:value(0),uCrowd:value(0),uInk:value(new THREE.Vector3())};
    this.quadScene=new THREE.Scene();
    this.flat=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
    const pass=(fragmentShader:string,extra:object)=>new THREE.ShaderMaterial({vertexShader:shaders.screenVertex,fragmentShader,depthTest:false,depthWrite:false,uniforms:{uMap:value(null),...extra}});
    this.passes={bright:pass(shaders.brightFragment,{}),blur:pass(shaders.blurFragment,{uStep:value(new THREE.Vector2())}),
      final:pass(shaders.finalFragment,{uBloom:value(null),uAmount:value(.8)})};
    this.quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.passes.final);
    this.quad.frustumCulled=false;
    this.quadScene.add(this.quad);
  }
  private material(vertexShader:string,fragmentShader:string,extra:object={}) {
    return new this.THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:this.uniforms,extensions:{derivatives:true},...extra});
  }

  setTheme(theme:Theme,palette:Palette) {
    const {THREE}=this;
    if (theme!==this.theme) {
      this.clear();
      this.theme=theme;
      const set=this.set=new THREE.Group(), front=this.front=new THREE.Group();
      const surface=this.material(shaders.setVertex,shaders.setFragment), ink=this.material(shaders.hullVertex,shaders.hullFragment,{side:THREE.BackSide});
      const venue=buildVenue(THREE,theme,set,surface,ink);
      this.moving=venue.moving;
      for (const screen of venue.screens) {
        const wall=new THREE.Mesh(new THREE.PlaneGeometry(...screen.size),this.material(shaders.ledVertex,shaders.ledFragment,{defines:{PAT:theme.led},
          uniforms:{...this.uniforms,uSize:{value:new THREE.Vector2(...screen.size)}}}));
        wall.position.set(...screen.at);
        wall.rotation.set(0,screen.turn ?? 0,screen.roll ?? 0);
        set.add(wall);
      }
      const floor=this.floor=new THREE.Mesh(new THREE.PlaneGeometry(31,19),this.material(shaders.floorVertex,shaders.floorFragment,{defines:{FLOOR:theme.floor}}));
      floor.rotation.x=-Math.PI/2;
      floor.position.set(0,0,-4.3);
      front.add(floor);
      this.addBeams(theme,front);
      this.addParticles(theme,front);
      this.addCrowd(front);
      this.scene.add(set,front);
    }
    const slots=[palette.base,palette.deep,palette.primary,palette.secondary,palette.accent,palette.light];
    slots.forEach((color,i)=>this.uniforms.uPal.value[i].set(...hexToRgb(color).map(v=>v/255)));
    const mixed=hexToRgb(palette.base).map((v,i)=>(v*.5+hexToRgb(palette.deep)[i]*.35)/255);
    this.uniforms.uFog.value.set(...mixed);
    this.uniforms.uInk.value.set(...hexToRgb(theme.ink).map(v=>v/255));
    this.uniforms.uBright.value=theme.brightness;
    this.uniforms.uKind.value={petals:0,confetti:1,sparks:2,embers:2,glimmer:3}[theme.particles];
  }
  private addBeams(theme:Theme,front:Three) {
    const {THREE}=this, cone=new THREE.CylinderGeometry(.22,1.35,12,18,1,true);
    cone.translate(0,-6.3,0);
    const count=theme.lightRig.count, beams=this.beams=new THREE.InstancedMesh(cone,this.material(shaders.beamVertex,shaders.beamFragment,
      {transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending}),count);
    cone.setAttribute('shade',new THREE.InstancedBufferAttribute(Float32Array.from({length:count},(_,i)=>.75+.25*(i%3)/2),1));
    beams.frustumCulled=false;
    front.add(beams);
  }
  private seeds(count:number) {
    let seed=9176;
    return Float32Array.from({length:count},()=>{seed=Math.imul(seed^seed>>>15,2246822519)+3266489917|0;return (seed>>>0)/4294967296;});
  }
  private addParticles(_theme:Theme,front:Three) {
    const {THREE}=this, count=420, geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(count*3),3));
    geometry.setAttribute('seed',new THREE.BufferAttribute(this.seeds(count*4),4));
    const points=new THREE.Points(geometry,this.material(shaders.particleVertex,shaders.particleFragment,{transparent:true,depthWrite:false}));
    points.frustumCulled=false;
    front.add(points);
  }
  /** Rounded generic silhouettes with light sticks fill the bottom edge and stay below the targets. */
  private addCrowd(front:Three) {
    const {THREE}=this, parts:[Three,number][]=[];
    const head=new THREE.SphereGeometry(.24,10,8);head.translate(0,.98,0);parts.push([head,0]);
    const body=new THREE.CylinderGeometry(.27,.42,.9,10);body.translate(0,.32,0);parts.push([body,0]);
    const arm=new THREE.CylinderGeometry(.06,.08,.75,6);arm.translate(.36,.95,0);parts.push([arm,1]);
    const stick=new THREE.CylinderGeometry(.05,.05,.5,6);stick.translate(.36,1.55,0);parts.push([stick,2]);
    const geometry=new THREE.InstancedBufferGeometry(), position:number[]=[], normal:number[]=[], lamp:number[]=[];
    for (const [piece,kind] of parts) {
      const flat=piece.toNonIndexed();
      position.push(...flat.attributes.position.array);
      normal.push(...flat.attributes.normal.array);
      for (let i=0;i<flat.attributes.position.count;i++) lamp.push(kind);
    }
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
    geometry.setAttribute('lamp',new THREE.Float32BufferAttribute(lamp,1));
    const rows=4, across=26, random=this.seeds(rows*across*3), seed=new Float32Array(rows*across*4);
    for (let i=0;i<rows*across;i++) {
      const row=Math.floor(i/across);
      seed.set([(i%across-across/2+.5*(row%2)+random[i*3]*.5)*.95,-1.3-row*.16+random[i*3+1]*.22,5.9+row*1.15,random[i*3+2]],i*4);
    }
    geometry.setAttribute('seed',new THREE.InstancedBufferAttribute(seed,4));
    geometry.instanceCount=rows*across;
    const crowd=new THREE.Mesh(geometry,this.material(shaders.crowdVertex,shaders.crowdFragment));
    crowd.frustumCulled=false;
    front.add(crowd);
  }

  resize(width:number,height:number,ratio=devicePixelRatio || 1) {
    const cap=this.quality==='high' ? 1.5 : 1;
    const area=width*height, limit=this.quality==='high' ? 2.4e6 : 1.1e6;
    const scale=Math.min(ratio,cap,Math.sqrt(limit/Math.max(1,area)));
    const w=Math.max(2,Math.round(width*scale)), h=Math.max(2,Math.round(height*scale));
    if (w===this.width && h===this.height && this.targets.length) return;
    this.width=w;this.height=h;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w,h,false);
    this.makeTargets();
  }
  private makeTargets() {
    const {THREE,width,height}=this;
    this.targets.forEach(target=>target.dispose());
    const target=(w:number,h:number)=>new THREE.WebGLRenderTarget(Math.max(2,w|0),Math.max(2,h|0),{depthBuffer:false});
    const samples=new THREE.WebGLMultisampleRenderTarget(width,height);
    samples.samples=4;
    const mirror=new THREE.WebGLRenderTarget(Math.max(2,width/2|0),Math.max(2,height/2|0));
    this.targets=[samples,target(width/4,height/4),target(width/4,height/4),mirror];
  }
  setQuality(quality:Quality) {
    if (this.quality===quality) return;
    this.quality=this.stats.quality=quality;
    this.targets.forEach(target=>target.dispose());
    this.targets=[];
    this.width=0;
  }

  render(state:StageState,bands:Float32Array,{reduced=false,now=performance.now()}={}) {
    const {uniforms:u,renderer,THREE,theme}=this;
    if (!theme || this.lost || !this.set || !this.targets.length) return;
    const gap=now-this.last;
    this.last=now;
    if (gap<500) this.stats.frameMs+=(gap-this.stats.frameMs)*.05;
    // Step down once if a device cannot hold the full picture. It never steps back up mid-song.
    this.frames++;
    if (this.auto && this.quality==='high' && this.frames>50 && gap<400) {
      this.slow=gap>27 ? this.slow+1 : Math.max(0,this.slow-.5);
      if (this.slow>70) {const {clientWidth,clientHeight}=this.canvas;this.setQuality('lite');this.resize(clientWidth,clientHeight);}
    }
    // Reduced motion keeps gentle level changes and removes travel, sway, pulses and bursts.
    const beat=reduced ? Math.floor(state.beat/16)*0 : state.beat, pulse=reduced ? .25 : state.pulse;
    const seen:StageState=reduced ? {...state,beat,pulse,tilt:0,burst:Infinity,confetti:0,crowd:.15,push:0} : state;
    u.uBeat.value=beat;u.uPulse.value=pulse*(.5+.5*state.hit);u.uGlow.value=state.glow;u.uShift.value=state.shift;u.uOpen.value=state.open;
    u.uLed.value=state.led*(theme.brightness>1.5 ? .85 : .78);u.uBurst.value=Number.isFinite(seen.burst) ? seen.burst : 1e6;u.uBeams.value=state.beams*(reduced ? .7 : .8+.25*pulse);
    u.uConfetti.value=seen.confetti;u.uHaze.value=state.haze;u.uSec.value=reduced ? 0 : state.seconds;u.uCrowd.value=seen.crowd;
    u.uBands.value.set(reduced ? new Float32Array(16).fill(.35) : bands);
    const odd=Math.floor(Math.max(0,beat))%2, level=u.uLevel.value as Float32Array, low=reduced ? .4 : (bands[1]+bands[2])/2 || 0;
    level[0]=.85;level[1]=.5+.6*pulse;level[2]=.42+.68*(odd ? pulse : .12);level[3]=.42+.68*(odd ? .12 : pulse);
    level[4]=state.open;level[5]=state.lift;level[6]=.3+.8*Math.max(low,pulse*.6);level[7]=.7+.2*Math.sin(u.uSec.value*1.2);
    for (let i=0;i<8;i++) level[i]*=state.glow;
    for (const move of this.moving) move(seen,u.uBands.value);
    this.aim(seen,reduced);
    const matrix=new THREE.Matrix4(), turn=new THREE.Quaternion(), one=new THREE.Vector3(1,1,1);
    for (let i=0;i<theme.lightRig.count;i++) {
      const pose=lampPose(theme,i,seen);
      turn.setFromEuler(new THREE.Euler(pose.rx,0,pose.rz));
      this.beams.setMatrixAt(i,matrix.compose(new THREE.Vector3(pose.x,pose.y,pose.z),turn,one));
    }
    this.beams.instanceMatrix.needsUpdate=true;
    renderer.info.reset();
    renderer.setClearColor(new THREE.Color(...this.uniforms.uFog.value.toArray()));
    const [main,a,b,mirror]=this.targets;
    if (this.quality==='lite') {
      u.uMirrorOn.value=0;
      renderer.setRenderTarget(null);
      renderer.render(this.scene,this.camera);
    } else {
      // A flipped render of the set gives the floor a real reflection.
      u.uMirrorOn.value=0;u.uMirror.value=null;
      this.set.scale.y=-1;
      this.front.visible=false;
      renderer.setRenderTarget(mirror);
      renderer.render(this.scene,this.camera);
      this.set.scale.y=1;
      this.front.visible=true;
      u.uMirror.value=mirror.texture;u.uMirrorOn.value=1;
      renderer.setRenderTarget(main);
      renderer.render(this.scene,this.camera);
      const draw=(pass:Three,from:Three,to:Three,step?:[number,number])=>{
        pass.uniforms.uMap.value=from.texture;
        if (step) pass.uniforms.uStep.value.set(...step);
        this.quad.material=pass;
        renderer.setRenderTarget(to);
        renderer.render(this.quadScene,this.flat);
      };
      draw(this.passes.bright,main,a);
      for (const wide of [1,2.2]) {draw(this.passes.blur,a,b,[wide/a.width,0]);draw(this.passes.blur,b,a,[0,wide/a.height]);}
      this.passes.final.uniforms.uBloom.value=a.texture;
      this.passes.final.uniforms.uAmount.value=theme.brightness>1.5 ? .45 : .85;
      draw(this.passes.final,main,null);
    }
    this.stats.calls=renderer.info.render.calls;
    this.stats.triangles=renderer.info.render.triangles;
  }
  private aim(state:StageState,reduced:boolean) {
    const {camera}=this, aspect=this.width/this.height, tall=Math.max(0,1-aspect)/.55;
    const drift=reduced ? 0 : Math.sin(state.beat*Math.PI/16);
    const distance=16.6+2.2*Math.min(1,tall)-1.7*state.push;
    camera.position.set(.9*drift*(1-.6*Math.min(1,tall)),3.5+.35*state.lift+.8*Math.min(1,tall),distance);
    const wide=aspect>1 ? 10.6 : 10.6-5.2*Math.min(1,tall);
    const fit=2*Math.atan(wide/aspect/(distance+3))*180/Math.PI;
    camera.fov=Math.max(38,Math.min(68,fit));
    camera.aspect=aspect;
    camera.lookAt(.15*drift,3.55+.2*state.lift+.2*Math.min(1,tall),-5);
    camera.updateProjectionMatrix();
    this.uniforms.uSizePx.value=this.height/Math.tan(camera.fov*Math.PI/360)*.9;
  }
  private clear() {
    for (const group of [this.set,this.front]) {
      if (!group) continue;
      group.traverse((object:Three)=>{object.geometry?.dispose();object.material?.dispose();object.dispose?.();});
      this.scene.remove(group);
    }
    this.set=this.front=undefined;
    this.moving=[];
    this.theme=undefined;
  }
  memory() {const {geometries,textures}=this.renderer.info.memory;return {geometries,textures,programs:this.renderer.info.programs.length};}
  dispose() {
    this.clear();
    this.targets.forEach(target=>target.dispose());
    this.targets=[];
    Object.values(this.passes).forEach((pass:Three)=>pass.dispose());
    this.quad.geometry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
