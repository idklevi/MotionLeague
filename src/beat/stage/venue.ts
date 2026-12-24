import type {Theme} from '../themes';
import type {StageState} from './director';
import {ACCENT,BASE,BREATHE,CHASE,CHROME,CONCRETE,DEEP,EVEN,GRILLE,HALFTONE,Kit,LIGHT,LOW,MIRROR,ODD,PLATE,PRIMARY,PULSE,
  SECONDARY,SMOOTH,STEADY,STRIPE,type Three} from './kit';
import {polygon,star} from '../shapes';

export type Moving = (state:StageState,bands:Float32Array)=>void;
export type Screen = {at:[number,number,number];size:[number,number];turn?:number;roll?:number};
type Build = {THREE:Three;theme:Theme;set:Three;material:Three;ink:Three;moving:Moving[];screens:Screen[]};
const {sin,cos,PI,abs,max}=Math;
const wave=(x:number)=>sin(x*PI*2);
const kick=(state:StageState)=>state.pulse;

function part(build:Build,make:(kit:Kit)=>void) {
  const kit=new Kit(build.THREE);
  make(kit);
  const group=kit.build(build.material,build.ink);
  build.set.add(group);
  return group;
}
/** Adds a moving structure on the left and its mirror on the right. */
function pair(build:Build,make:(kit:Kit)=>void,update:(group:Three,state:StageState,bands:Float32Array,side:number)=>void) {
  const {THREE}=build;
  const first=part(build,make), second=first.clone();
  build.set.remove(first);
  for (const [group,side] of [[first,-1],[second,1]] as const) {
    const holder=new THREE.Group();
    holder.scale.x=side;
    holder.add(group);
    build.set.add(holder);
    build.moving.push((state,bands)=>update(group,state,bands,side));
  }
}

const sides:Record<Theme['sides'],(build:Build)=>void> = {
  fins(build) {
    for (let i=0;i<4;i++) {
      const h=11.5-i*1.5, z=1.4-i*2.7;
      pair(build,kit=>{
        const curve=Array.from({length:13},(_,k)=>{const t=k/12;return [2.6*t*t-1.5*t,h*t];});
        const back=Array.from({length:13},(_,k)=>{const t=1-k/12;return [2.6*t*t-1.5*t+1.55*(1-t)**.65+.05,h*t];});
        kit.plate([...curve,...back],.42,{slot:BASE,shade:1.9,kind:PLATE,outline:.03});
        kit.tube(curve.map(([x,y])=>[x-.05,y,.44]),.065,{slot:PRIMARY,kind:CHASE,glow:1.15,lit:i%2 ? SECONDARY : PRIMARY,channel:i%2 ? ODD : EVEN});
        for (let k=1;k<4;k++) kit.box(.7-.12*k,.1,.1,{at:[.35+.1*k*k*.6-.35*k*.3,h*k*.19,.46],slot:DEEP,lit:SECONDARY,glow:.9,channel:LOW,outline:0});
      },(group,state)=>{
        group.position.set(6.5+i*1.25,0,z);
        group.rotation.set(0,-.35-.1*i,-.05-.17*state.open+.012*wave(state.beat/4+i*.2));
      });
    }
  },
  ribs(build) {
    for (let i=0;i<8;i++) {
      const ring=part(build,kit=>{
        kit.ring(8.2,.34,{kind:CHROME,slot:LIGHT,outline:.04},PI,8,40);
        kit.ring(7.72,.07,{slot:i%2 ? PRIMARY : SECONDARY,glow:1.25,channel:i%2 ? ODD : EVEN,kind:CHASE,outline:0},PI,5,40);
        kit.box(.9,1.5,.9,{at:[8.2,.4,0],both:true,slot:DEEP,shade:1.1,kind:GRILLE,lit:SECONDARY,glow:.6,channel:LOW});
        for (let k=1;k<6;k++) {const a=k/6*PI;kit.box(.62,.3,.62,{at:[cos(a)*8.45,sin(a)*8.45,0],turn:[0,0,a],slot:DEEP,shade:1.6,kind:SMOOTH});}
      });
      build.moving.push(state=>{
        const travel=sin(state.beat*PI/4-i*.7);
        const size=.9+.035*i+.09*state.open*travel+.05*state.lift;
        ring.position.set(0,-.3,3.2-i*2.05);
        ring.scale.set(size*1.12,size,1);
        ring.rotation.z=.09*state.tilt*sin(state.beat*PI/8+i*.55);
      });
    }
  },
  blocks(build) {
    const stacks=[
      {x:-7.6,z:-.4,items:[[3,2.6,PRIMARY],[2.3,2.2,SECONDARY],[1.7,1.6,ACCENT]]},{x:-10.6,z:-3,items:[[3.2,3.4,ACCENT],[2.6,2.4,PRIMARY],[2,2.2,SECONDARY]]},
      {x:-5.7,z:-5.4,items:[[2.2,2,SECONDARY],[1.6,1.5,PRIMARY]]},
      {x:8,z:-.9,items:[[2.4,3.6,SECONDARY],[3,2,ACCENT]]},{x:10.8,z:-3.6,items:[[3.4,2.4,PRIMARY],[2.4,3,ACCENT],[1.8,1.8,PRIMARY]]},{x:6.1,z:-5.6,items:[[2.4,1.5,ACCENT],[1.9,1.9,SECONDARY],[1.2,1.1,PRIMARY]]},
    ];
    stacks.forEach((stack,s)=>{
      let y=0;
      stack.items.forEach(([w,h,slot],i)=>{
        const level=y;
        y+=h+.06;
        const block=part(build,kit=>{
          kit.box(w,h,2,{at:[0,h/2,0],slot,shade:.92,kind:i%2 ? HALFTONE : SMOOTH,outline:.075});
          const r=Math.min(w,h)*.36;
          for (const [radius,color,z,k] of [[1,BASE,1.03,SMOOTH],[.82,LIGHT,1.12,SMOOTH],[.6,slot===PRIMARY ? SECONDARY : PRIMARY,1.2,HALFTONE],[.24,BASE,1.3,SMOOTH]] as const)
            kit.cylinder(r*radius,r*radius,.12,26,{at:[0,h/2,z],turn:[PI/2,0,0],slot:color,kind:k,glow:color===LIGHT ? .25 : 0,channel:LOW,outline:radius===1 ? .04 : 0});
        });
        build.moving.push((state,bands)=>{
          const phase=(s+i)%2, bounce=phase===Math.floor(max(0,state.beat))%2 ? kick(state) : 0;
          const squash=1+.10*bounce*(.35+.65*state.open);
          block.scale.set(1/Math.sqrt(squash),squash,1/Math.sqrt(squash));
          block.position.set(stack.x,level+i*.55*state.open*(.35+.65*bounce)+.1*(bands[2] ?? 0)*i,stack.z);
          block.rotation.y=(stack.x<0 ? .38 : -.38)+.09*state.tilt*wave(state.beat/8+i*.25+s*.13);
        });
      });
    });
  },
  blades(build) {
    for (let i=0;i<5;i++) pair(build,kit=>{
      const r=3.1+i*.75, outer=Array.from({length:19},(_,k)=>{const a=-PI*.62+k/18*PI*1.12;return [cos(a)*r,sin(a)*r];});
      const inner=Array.from({length:19},(_,k)=>{const a=PI*.5-k/18*PI*1.12, thin=.62*sin((k+.4)/19*PI)+.02;return [cos(a)*(r-thin),sin(a)*(r-thin)];});
      kit.plate([...outer,...inner],.3,{slot:BASE,shade:2.2,kind:CHROME,outline:.03});
      kit.tube(outer.map(([x,y])=>[x,y,.32]),.05,{slot:PRIMARY,glow:1.2,kind:CHASE,channel:i%2 ? EVEN : ODD,lit:i%2 ? SECONDARY : PRIMARY});
    },(group,state)=>{
      group.position.set(5.4+i*.95+.7*state.open,4.6+.25*sin(state.beat*PI/4+i),.9-i*1.9);
      group.rotation.set(0,-.55,-.5+i*.21+.42*state.open*sin(state.beat*PI/8+i*.6));
    });
  },
  gates(build) {
    part(build,kit=>{
      for (let i=0;i<3;i++) {
        const h=12.5-i*1.6, x=7.4+i*1.4, z=.8-i*3.6;
        kit.plate([[-1.5,0],[1.6,0],[1.2,h],[-.5,h],[-1.05,h*.62]],1.7,{at:[x,0,z],turn:[0,-.2,0],both:true,slot:DEEP,shade:.75,kind:CONCRETE,outline:.07});
        for (let k=0;k<5;k++) kit.box(1.25-.1*k,.34,.12,{at:[x+.02,1.5+k*(h-3.4)/4,z+1.74],turn:[0,-.2,0],both:true,slot:SECONDARY,shade:.5,lit:k%2 ? SECONDARY : PRIMARY,glow:1,channel:k%2 ? ODD : EVEN,outline:.03,kind:SMOOTH});
        kit.box(.26,h*.62,.26,{at:[x-1.3,h*.31,z+1.6],turn:[0,-.2,.045],both:true,slot:SECONDARY,shade:.85,kind:CHROME});
      }
    });
    for (let i=0;i<3;i++) pair(build,kit=>{
      kit.plate([[-1.2,-1.1],[1.2,-1.5],[1.2,1.1],[-1.2,1.5]],.35,{slot:PRIMARY,shade:.8,kind:STRIPE,lit:PRIMARY,glow:.55,channel:PULSE,outline:.07});
      kit.cylinder(.55,.55,.3,8,{at:[0,0,.4],turn:[PI/2,0,0],slot:SECONDARY,kind:CHROME,outline:.04});
    },(group,state)=>{
      const step=Math.floor(max(0,state.beat)+i)%2, snap=kick(state);
      group.position.set(5.7+i*.35+.9*state.open,2.2+i*2.9+(step ? 1 : -1)*.35*snap*state.lift,1.2-i*1.5);
      group.rotation.set(0,-.5+.35*state.open,(step ? .1 : -.1)*snap);
    });
  },
  shards(build) {
    const seeds=[[6.4,1.2,1,5.4,.25],[7.7,-.6,1.4,8.8,.12],[9.4,-2.6,1.7,11,-.1],[6.9,-3.8,1.1,6.6,.3],[10.9,-.2,1.2,6.2,-.3],[8.6,-6,1.6,9.4,.05],[5.6,2.6,.55,2.4,.45]];
    part(build,kit=>{
      seeds.forEach(([x,z,r,h,lean],i)=>{
        kit.cylinder(0,r,h*.72,6,{at:[x,h*.64,z],turn:[0,i,-lean],both:true,slot:i%2 ? DEEP : PRIMARY,shade:i%2 ? 1.7 : .55,kind:CHROME,smooth:false,outline:.04,lit:i%2 ? SECONDARY : PRIMARY,glow:.28,channel:BREATHE});
        kit.cylinder(r,r*.62,h*.3,6,{at:[x-lean*h*.5,h*.14,z],turn:[0,i,-lean],both:true,slot:DEEP,shade:1.2,kind:SMOOTH,smooth:false,outline:.04,lit:i%2 ? PRIMARY : SECONDARY,glow:.5,channel:i%2 ? ODD : EVEN});
      });
    });
    for (let i=0;i<5;i++) pair(build,kit=>{
      kit.cylinder(.5-.05*i,0,2.6+.6*(i%3),5,{slot:SECONDARY,shade:.7,kind:CHROME,smooth:false,lit:i%2 ? PRIMARY : SECONDARY,glow:.55,channel:i%2 ? ODD : EVEN,outline:.03});
    },(group,state)=>{
      group.position.set(2.4+i*2,9.4-1.3*state.open-.5*(i%2)+.12*sin(state.beat*PI/4+i),-1.5-(i%3)*2.2);
      group.rotation.y=state.beat*.12+i;
    });
  },
  rig(build) {
    part(build,kit=>{
      for (let tower=0;tower<3;tower++) {
        const x=6.8+tower*1.9, z=1-tower*3.4, h=10.5;
        for (const [dx,dz] of [[-.55,-.55],[.55,-.55],[-.55,.55],[.55,.55]]) kit.box(.13,h,.13,{at:[x+dx,h/2,z+dz],both:true,slot:LIGHT,shade:.4,kind:SMOOTH,outline:0});
        for (let k=0;k<8;k++) {
          kit.box(1.24,.1,.1,{at:[x,k*1.3+.5,z+.55],both:true,slot:LIGHT,shade:.36,kind:SMOOTH,outline:0});
          kit.box(1.7,.08,.08,{at:[x,k*1.3+1.1,z+.55],turn:[0,0,k%2 ? .85 : -.85],both:true,slot:LIGHT,shade:.3,kind:SMOOTH,outline:0});
        }
      }
      kit.box(3.6,2.7,2.6,{at:[9.8,1.35,.2],turn:[0,-.35,0],both:true,slot:SECONDARY,shade:.42,kind:STRIPE,outline:.06});
      kit.box(3.3,2.5,2.4,{at:[10.2,4,-.6],turn:[0,-.15,0],both:true,slot:DEEP,shade:1.35,kind:PLATE,outline:.06});
      kit.box(1.5,12,1.5,{at:[12.4,6,-4],both:true,slot:DEEP,shade:1.05,kind:CONCRETE,outline:.05});
    });
    for (let i=0;i<4;i++) pair(build,kit=>{
      kit.box(.42,3.3,.3,{slot:BASE,shade:2.4,kind:PLATE,outline:.03});
      kit.box(.2,3,.1,{at:[0,0,.2],slot:LIGHT,lit:i%2 ? ACCENT : LIGHT,glow:1.1,channel:i%2 ? ODD : EVEN,kind:SMOOTH,outline:0});
    },(group,state)=>{
      group.position.set(5.6+i*1.45,2.9+(i%2)*2.6+.7*state.lift*((Math.floor(max(0,state.beat)/2)+i)%2),1.9-i*1.7);
      group.rotation.z=(i%2 ? .5 : -.5)*state.open;
    });
  },
  pyramids(build) {
    for (let column=0;column<3;column++) for (let row=0;row<4;row++) pair(build,kit=>{
      kit.cylinder(0,1.42,1.15,4,{turn:[PI/2,PI/4,0],slot:(column+row)%2 ? DEEP : BASE,shade:(column+row)%2 ? 1.6 : 2.6,kind:CHROME,smooth:false,outline:.05,lit:(column+row)%2 ? PRIMARY : SECONDARY,glow:.16,channel:PULSE});
      kit.box(2,2,.12,{at:[0,0,-.62],slot:SECONDARY,shade:.75,kind:SMOOTH,lit:(column+row)%2 ? PRIMARY : SECONDARY,glow:.8,channel:(column+row)%2 ? ODD : EVEN,outline:.04});
    },(group,state)=>{
      const turn=state.open*PI*.5*Math.floor(max(0,state.beat)/2+((column+row)%2)*.5);
      const ease=1-(1-Math.min(1,(max(0,state.beat)/2+((column+row)%2)*.5)%1*3))**3;
      group.position.set(6.5+column*1.7,1.3+row*2.35,1.4-column*2.5);
      group.rotation.set(0,-.55,state.open ? turn-PI*.5*state.open*(1-ease) : 0);
      group.scale.setScalar(.9+.1*state.open);
    });
  },
  domes(build) {
    const colors=[PRIMARY,ACCENT,SECONDARY,LIGHT,DEEP];
    [[7.6,-.6,3.7,0],[10.6,-3.2,5,1],[6.2,-5.4,3,2]].forEach(([x,z,radius,offset],d)=>pair(build,kit=>{
      for (let band=0;band<5;band++) {
        const outer=radius*(1-band*.19), inner=radius*(1-(band+1)*.19);
        const arc=(r:number,back=false)=>Array.from({length:21},(_,k)=>{const a=(back ? 1-k/20 : k/20)*PI;return [cos(a)*r,sin(a)*r];});
        kit.plate([...arc(outer),...arc(max(.05,inner),true)],.5+band*.16,{at:[0,radius*.7,0],slot:colors[(band+offset)%5],shade:.95,kind:band%2 ? HALFTONE : SMOOTH,outline:.05,glow:.14,channel:band%2 ? ODD : EVEN});
        for (const side of [-1,1]) kit.box(outer-inner,radius*.7,.5+band*.16,{at:[side*(outer+inner)/2,radius*.35,(.5+band*.16)/2],slot:colors[(band+offset)%5],shade:.9,kind:SMOOTH,outline:.05});
      }
    },(group,state)=>{
      group.position.set(x+.5*state.open,-.4+.5*state.lift+.12*kick(state)*((Math.floor(max(0,state.beat))+d)%2),z);
      group.rotation.set(0,-.4,0);
    }));
  },
  arcades(build) {
    for (let i=0;i<5;i++) pair(build,kit=>{
      for (let layer=0;layer<3;layer++) {
        const r=1.75-layer*.38, h=5.2-layer*.2;
        kit.ring(r,.13-.02*layer,{at:[0,h,0],slot:layer===1 ? LIGHT : PRIMARY,kind:CHROME,outline:.03,lit:PRIMARY,glow:.12},PI,6,24);
        kit.box(.24-.04*layer,h,.24-.04*layer,{at:[r,h/2,0],slot:layer===1 ? LIGHT : PRIMARY,shade:.9,kind:CHROME,outline:.03});
        kit.box(.24-.04*layer,h,.24-.04*layer,{at:[-r,h/2,0],slot:layer===1 ? LIGHT : PRIMARY,shade:.9,kind:CHROME,outline:.03});
      }
      kit.cylinder(.34,.34,.34,14,{at:[0,4.5,0],slot:LIGHT,lit:i%2 ? SECONDARY : PRIMARY,glow:1.2,channel:i%2 ? ODD : EVEN,outline:0});
      kit.box(4.2,.4,1,{at:[0,.2,0],slot:DEEP,shade:1.2,kind:PLATE,outline:.04});
    },(group,state)=>{
      group.position.set(7.2+i*.75+.4*state.open,.35*state.lift*sin(state.beat*PI/4-i*.8),2-i*2.7);
      group.rotation.y=-.75+.3*state.open;
      group.scale.setScalar(1.12+i*.13);
    });
  },
};

const focals:Record<Theme['focal'],(build:Build,centre:Three)=>void> = {
  rose(build,centre) {
    const {THREE}=build;
    [[5,1.5,PRIMARY,.95],[7,2.35,SECONDARY,.7],[9,3.25,BASE,2]].forEach(([count,length,slot,shade],ring)=>{
      const leaf=Array.from({length:15},(_,k)=>{const t=k/14;return [sin(t*PI*.98)**.75*length*.42*(1-.25*t),t*length];});
      const outline=[...leaf,...leaf.slice(0,-1).reverse().map(([x,y])=>[-x,y])];
      const kit=new Kit(THREE);
      kit.plate(outline,.12,{slot,shade,kind:ring===2 ? CHROME : HALFTONE,lit:slot===BASE ? PRIMARY : slot,glow:ring===2 ? .03 : .3,channel:ring%2 ? ODD : EVEN,outline:.035});
      kit.tube(leaf.map(([x,y])=>[x,y,.14]),.035,{slot:ACCENT,glow:.9,channel:PULSE});
      kit.tube(leaf.map(([x,y])=>[-x,y,.14]),.035,{slot:ACCENT,glow:.9,channel:PULSE});
      const petal=kit.build(build.material,build.ink);
      for (let i=0;i<count;i++) {
        const spoke=new THREE.Group(), leafGroup=petal.clone();
        spoke.add(leafGroup);
        centre.add(spoke);
        build.moving.push(state=>{
          // The bud opens fully at the chorus and breathes with each beat.
          const open=.16+(.62+.2*ring)*state.open+.07*kick(state)*(ring+1)/3;
          spoke.rotation.z=i/count*PI*2+ring*.35+state.beat*(ring%2 ? .015 : -.02);
          leafGroup.position.set(0,.22+.12*ring,-.25*ring);
          leafGroup.rotation.x=PI/2-Math.min(1.45,open*1.35);
        });
      }
    });
    const core=part(build,kit=>kit.add(new THREE.IcosahedronGeometry(.62,1),{slot:LIGHT,lit:ACCENT,glow:.9,channel:PULSE,kind:SMOOTH}));
    build.set.remove(core);
    centre.add(core);
    build.moving.push(state=>{core.scale.setScalar(.8+.3*state.open+.15*kick(state));core.rotation.y=state.beat*.2;centre.rotation.set(-.12,.1*sin(state.beat*PI/16),0);});
  },
  gyro(build,centre) {
    const core=part(build,kit=>{
      kit.add(new build.THREE.IcosahedronGeometry(1.05,0),{slot:LIGHT,kind:CHROME,smooth:false,outline:.04,lit:SECONDARY,glow:.25,channel:PULSE});
      kit.ring(1.5,.06,{slot:SECONDARY,glow:1.3,channel:PULSE,outline:0});
    });
    centre.add(core);
    const rings=[0,1,2].map(i=>{
      const group=part(build,kit=>{
        kit.ring(2.1+i*.62,.2,{slot:LIGHT,kind:CHROME,outline:.045},PI*2,8,56);
        kit.ring(2.1+i*.62-.23,.045,{slot:i%2 ? PRIMARY : SECONDARY,glow:1.3,kind:CHASE,outline:0},PI*2,5,56);
        for (let k=0;k<3;k++) {const a=k/3*PI*2;kit.box(.5,.5,.5,{at:[cos(a)*(2.1+i*.62),sin(a)*(2.1+i*.62),0],turn:[0,0,a],slot:DEEP,shade:1.7,kind:SMOOTH,lit:SECONDARY,glow:.6,channel:PULSE,outline:.04});}
      });
      centre.add(group);
      return group;
    });
    build.moving.push(state=>{
      core.rotation.set(state.beat*.21,state.beat*.33,0);
      core.scale.setScalar(.85+.2*state.open+.12*kick(state));
      rings.forEach((ring,i)=>{
        const speed=state.beat*PI/8*(i%2 ? -1 : 1);
        ring.rotation.set((.25+.6*state.open)*sin(speed*.5+i*2.1),(.2+.65*state.open)*cos(speed*.5+i*1.3),speed*.5);
        ring.scale.setScalar(.86+.2*state.open+.03*i*state.lift);
      });
    });
  },
  totem(build,centre) {
    const {THREE}=build, layers:[number,number,number,number][]=[[2.1,1.1,SECONDARY,-2.7],[1.6,1,ACCENT,-1.55],[1.2,1.2,PRIMARY,-.4]];
    layers.forEach(([radius,h,slot,y],i)=>{
      const disc=part(build,kit=>{
        kit.cylinder(radius,radius*1.05,h,28,{slot,kind:i%2 ? STRIPE : HALFTONE,outline:.08});
        kit.cylinder(radius*1.12,radius*1.12,.2,28,{at:[0,h/2,0],slot:LIGHT,outline:.06,kind:SMOOTH,glow:.35,channel:LOW});
        for (let k=0;k<5;k++) {const a=k/5*PI*2;kit.add(new THREE.SphereGeometry(.2,12,8),{at:[sin(a)*radius,0,cos(a)*radius],smooth:true,slot:LIGHT,glow:.9,channel:k%2 ? ODD : EVEN,outline:.04,kind:SMOOTH});}
      });
      centre.add(disc);
      build.moving.push(state=>{
        const mine=Math.floor(max(0,state.beat))%2===i%2 ? kick(state) : 0, squash=1-.12*mine;
        disc.position.y=y+i*.5*state.open*(.4+.6*mine);
        disc.scale.set(1/Math.sqrt(squash),squash,1/Math.sqrt(squash));
        disc.rotation.y=state.beat*(i%2 ? .15 : -.12);
      });
    });
    const top=part(build,kit=>{
      kit.plate(star(5,1.95,.98),.55,{at:[0,0,-.27],slot:ACCENT,kind:SMOOTH,outline:.1,glow:.3,channel:PULSE});
      kit.plate(star(5,1.2,.6),.62,{at:[0,0,-.22],slot:PRIMARY,kind:HALFTONE,outline:.05,glow:.25,channel:PULSE});
    });
    centre.add(top);
    build.moving.push(state=>{top.position.y=2.1+1.1*state.open+.25*kick(state);top.rotation.set(0,.5*sin(state.beat*PI/8),.18*sin(state.beat*PI/4));top.scale.setScalar(.85+.35*state.open);});
    [[-3.6,1.7,PRIMARY,.9],[3.5,.5,SECONDARY,1.1],[2.8,3.3,ACCENT,.6],[-2.9,-1,LIGHT,.55]].forEach(([x,y,slot,size],i)=>{
      const toy=part(build,kit=>i%2 ? kit.plate(star(4+i,size*1.1,size*.55),.4,{slot,kind:SMOOTH,outline:.07,glow:.2,channel:ODD}) :
        kit.ring(size,size*.36,{slot,kind:SMOOTH,outline:.06,glow:.15,channel:EVEN},PI*2,14,30));
      centre.add(toy);
      build.moving.push(state=>{toy.position.set(x*(.75+.4*state.open),y+.3*sin(state.beat*PI/4+i*1.7),-.6);toy.rotation.set(.5*sin(state.beat*.3+i),state.beat*.2+i,.3*cos(state.beat*.25));toy.scale.setScalar(.6+.5*state.lift);});
    });
  },
  ribbon(build,centre) {
    for (let r=0;r<3;r++) {
      const strand=part(build,kit=>{
        const points=Array.from({length:44},(_,k)=>{const t=k/43, a=t*PI*2*2.6+r*PI*2/3, radius=(1.15+1.15*sin(t*PI))*(1-.12*r);return [cos(a)*radius,-3.4+7.4*t,sin(a)*radius];});
        kit.tube(points,.23-.05*r,{slot:r===1 ? LIGHT : BASE,shade:r===1 ? .8 : 2.4,kind:CHROME,outline:.035},150,7);
        kit.tube(points.map(([x,y,z])=>[x*1.13,y+.05,z*1.13]),.075,{slot:r ? SECONDARY : PRIMARY,kind:CHASE,glow:1.5,channel:r%2 ? ODD : EVEN},150,5);
      });
      centre.add(strand);
      build.moving.push(state=>{
        strand.rotation.y=state.beat*PI/16*(r===1 ? -1.4 : 1);
        const size=.72+.5*state.open+.05*kick(state);
        strand.scale.set(size,.95+.1*state.open,size);
        strand.rotation.z=.16*state.tilt*sin(state.beat*PI/8+r);
      });
    }
  },
  portal(build,centre) {
    for (let i=0;i<5;i++) {
      const frame=part(build,kit=>{
        const r=1.1+i*.72, w=.36+.03*i, cut=[[-.62,-1],[.62,-1],[1,-.45],[.78,1],[-.78,1],[-1,-.45]];
        kit.plate(cut.map(([x,y])=>[x*r,y*r]),.5,{slot:i%2 ? SECONDARY : DEEP,shade:i%2 ? .8 : 1.1,kind:i%2 ? CHROME : PLATE,outline:.05},cut.map(([x,y])=>[x*(r-w),y*(r-w)]).reverse());
        cut.forEach(([x,y],k)=>{const [nx,ny]=cut[(k+1)%6], m=r-w*.5;kit.box(Math.hypot(nx-x,ny-y)*m*.8,.1,.1,{at:[(x+nx)/2*m,(y+ny)/2*m,.55],turn:[0,0,Math.atan2(ny-y,nx-x)],slot:PRIMARY,glow:1.2,channel:i%2 ? ODD : EVEN,outline:0,kind:CHASE});});
      });
      centre.add(frame);
      build.moving.push(state=>{
        const snap=Math.floor(max(0,state.beat)/4), ease=1-(1-Math.min(1,max(0,state.beat)%4*2.2))**3, turn=(snap+ease-1)*PI/3*(i%2 ? 1 : -1);
        frame.position.z=(i-2)*(-.25-.75*state.open)+.35*kick(state)*(i%2 ? 1 : -1)*state.lift;
        frame.rotation.set(0,.12*sin(state.beat*PI/16),state.open>.05 ? turn*Math.min(1,state.open*1.2) : 0);
        frame.scale.setScalar(.84+.22*state.open);
      });
    }
  },
  crystal(build,centre) {
    const gem=(kit:Kit,r:number,h:number,slot:number,lit:number,channel:number)=>{
      kit.cylinder(0,r,h*.62,6,{at:[0,h*.31,0],slot,shade:.8,kind:CHROME,smooth:false,lit,glow:.3,channel,outline:.045});
      kit.cylinder(r,0,h*.38,6,{at:[0,-h*.19,0],slot,shade:.65,kind:CHROME,smooth:false,lit,glow:.4,channel,outline:.045});
    };
    const main=part(build,kit=>gem(kit,1.35,5.6,PRIMARY,PRIMARY,PULSE));
    centre.add(main);
    build.moving.push(state=>{main.rotation.y=state.beat*PI/24;main.position.y=-.5+.7*state.open;main.scale.setScalar(.8+.28*state.open+.04*kick(state));});
    for (let i=0;i<9;i++) {
      const shard=part(build,kit=>gem(kit,.42+.1*(i%3),1.7+.5*(i%3),i%2 ? SECONDARY : ACCENT,i%2 ? SECONDARY : ACCENT,i%2 ? ODD : EVEN));
      centre.add(shard);
      build.moving.push(state=>{
        const a=i/9*PI*2+state.beat*PI/32, r=1.9+1.7*state.open;
        shard.position.set(cos(a)*r,-2.3+(1.9+.5*(i%3))*state.lift+.35*sin(state.beat*PI/4+i*1.4)*state.open,sin(a)*r*.6);
        shard.rotation.set(.35*state.open*sin(a),a,-.3*cos(a)*state.open);
      });
    }
    const halo=part(build,kit=>{kit.ring(3.4,.06,{slot:SECONDARY,glow:1.2,kind:CHASE,outline:0},PI*2,5,6);kit.ring(3.8,.12,{slot:LIGHT,kind:CHROME,smooth:false},PI*2,4,6);});
    centre.add(halo);
    build.moving.push(state=>{halo.rotation.z=state.beat*PI/32;halo.position.z=-1.2;halo.scale.setScalar(.75+.4*state.open);});
  },
  monoliths(build,centre) {
    for (let i=0;i<9;i++) {
      const slab=part(build,kit=>{
        kit.box(.86,6.4,.55,{slot:LIGHT,shade:1,kind:CHROME,outline:.04});
        kit.box(.1,6,.08,{at:[.33,0,.3],slot:i%3===1 ? ACCENT : SECONDARY,glow:1.1,channel:i%2 ? ODD : EVEN,outline:0,kind:CHASE});
      });
      centre.add(slab);
      build.moving.push((state,bands)=>{
        const x=(i-4), step=((Math.floor(max(0,state.beat)/2)*3+i*5)%7)/7, next=((Math.floor(max(0,state.beat)/2+1)*3+i*5)%7)/7;
        const t=(max(0,state.beat)/2)%1, slide=step+(next-step)*(1-(1-Math.min(1,t*2.4))**3);
        slab.position.set(x*(.92+.16*state.open),-3.7+(1+2.9*slide)*state.lift+.5*(bands[i] ?? 0)*state.open,-abs(x)*.38*(1-state.open)+(i%2 ? .5 : -.3)*state.open);
        slab.rotation.y=.9*state.open*sin(state.beat*PI/16+x*.35);
      });
    }
  },
  diamond(build,centre) {
    const {THREE}=build;
    const gem=part(build,kit=>{
      const profile=[[0,-2.4],[2.1,.35],[2.1,.6],[1.25,1.35],[0,1.35]].map(([x,y])=>new THREE.Vector2(x,y));
      kit.add(new THREE.LatheGeometry(profile,8),{slot:PRIMARY,shade:.9,kind:CHROME,smooth:false,outline:.05,lit:PRIMARY,glow:.22,channel:PULSE});
      kit.ring(2.12,.05,{at:[0,.47,0],turn:[PI/2,0,0],slot:LIGHT,glow:1,channel:PULSE,outline:0},PI*2,5,8);
    });
    centre.add(gem);
    build.moving.push(state=>{gem.rotation.set(.18,state.beat*PI/16,.1*sin(state.beat*PI/8));gem.position.y=.2+.3*state.open+.12*kick(state);gem.scale.setScalar(.78+.38*state.open);});
    for (let i=0;i<8;i++) {
      const panel=part(build,kit=>{
        kit.plate(polygon(3,1.05,PI/2),.2,{slot:i%2 ? SECONDARY : BASE,shade:i%2 ? .9 : 2.4,kind:i%2 ? HALFTONE : PLATE,outline:.05,lit:i%2 ? SECONDARY : PRIMARY,glow:.25,channel:i%2 ? ODD : EVEN});
        kit.plate(polygon(3,.5,PI/2),.26,{slot:i%2 ? LIGHT : PRIMARY,kind:SMOOTH,glow:.7,channel:i%2 ? EVEN : ODD,outline:.03});
      });
      centre.add(panel);
      build.moving.push(state=>{
        const a=i/8*PI*2+PI/8*Math.floor(max(0,state.beat)/2)*state.open, r=2.6+1*state.open;
        panel.position.set(cos(a)*r,sin(a)*r*.92,-.8);
        panel.rotation.set(0,PI*state.open*(i%2)*(1-kick(state)*.4),a-PI/2);
        panel.scale.setScalar(.75+.4*state.lift);
      });
    }
  },
  mirrorball(build,centre) {
    const {THREE}=build;
    const ball=part(build,kit=>kit.add(new THREE.SphereGeometry(2.15,40,24),{slot:LIGHT,kind:MIRROR,smooth:true,ownUv:[1,1],outline:.06}));
    centre.add(ball);
    const mount=part(build,kit=>{
      kit.box(.12,6,.12,{at:[0,5,0],slot:LIGHT,shade:.6,kind:SMOOTH});
      kit.cylinder(.5,.7,.4,12,{at:[0,2.2,0],slot:PRIMARY,kind:CHROME});
    });
    centre.add(mount);
    const petals=part(build,kit=>{for (let i=0;i<12;i++) {const a=i/12*PI*2;kit.plate([[-.45,2.6],[.45,2.6],[.75,3.7],[0,4.15],[-.75,3.7]],.22,{turn:[0,0,a],slot:[PRIMARY,SECONDARY,ACCENT][i%3],kind:i%2 ? SMOOTH : HALFTONE,glow:.45,channel:i%2 ? ODD : EVEN,outline:.06});}});
    centre.add(petals);
    build.moving.push(state=>{ball.rotation.y=state.beat*PI/16;ball.position.y=mount.position.y=.6-.5*state.open;petals.position.set(0,.6-.5*state.open,-1.6);petals.rotation.z=PI/24*(Math.floor(max(0,state.beat))+1-kick(state));petals.scale.setScalar(.55+.5*state.open);});
  },
  halo(build,centre) {
    for (let i=0;i<5;i++) {
      const arc=part(build,kit=>{
        const r=1.2+i*.66;
        kit.ring(r,.15,{slot:i%2 ? LIGHT : PRIMARY,kind:CHROME,outline:.04},PI*(1.25+.12*i),8,48);
        kit.ring(r+.25,.075,{slot:i%2 ? SECONDARY : PRIMARY,glow:1.4,kind:CHASE,outline:0},PI*(1.25+.12*i),5,48);
        for (const end of [0,PI*(1.25+.12*i)]) kit.add(new build.THREE.SphereGeometry(.27,14,10),{at:[cos(end)*r,sin(end)*r,0],smooth:true,slot:LIGHT,glow:.9,channel:i%2 ? ODD : EVEN,kind:SMOOTH,outline:.03});
      });
      centre.add(arc);
      build.moving.push(state=>{
        arc.rotation.set(.5*state.open*sin(state.beat*PI/16+i*.9),.55*state.open*cos(state.beat*PI/16+i*.7),-.4+state.beat*PI/32*(i%2 ? 1 : -1.3));
        arc.position.z=-i*.22;
        arc.scale.setScalar(.82+.22*state.open+.02*kick(state));
      });
    }
    const core=part(build,kit=>kit.add(new build.THREE.IcosahedronGeometry(.6,2),{slot:LIGHT,glow:1.1,channel:BREATHE,kind:SMOOTH,smooth:true}));
    centre.add(core);
    build.moving.push(state=>core.scale.setScalar(.8+.4*state.open+.15*kick(state)));
  },
};

function deck(build:Build) {
  const {theme}=build;
  part(build,kit=>{
    if (theme.deck==='angular') {
      for (let i=0;i<3;i++) kit.plate(polygon(6,3.9-i*.75,PI/6).map(([x,y])=>[x*1.35,y*.85]),.34,{at:[0,.34*i,-5],turn:[-PI/2,0,0],slot:BASE,shade:2.2,kind:PLATE,outline:.05});
      for (let i=0;i<3;i++) kit.ring(3.9-i*.75,.05,{at:[0,.34*i+.36,-5],turn:[-PI/2,0,PI/6],scale:[1.35,.85,1],slot:i%2 ? SECONDARY : PRIMARY,glow:1.1,channel:i%2 ? ODD : EVEN,outline:0,kind:CHASE},PI*2,4,6);
    } else if (theme.deck==='round') for (let i=0;i<3;i++) {
      kit.cylinder(3.9-i*.8,4.05-i*.8,.34,44,{at:[0,.17+.34*i,-5],slot:i%2 ? DEEP : LIGHT,shade:i%2 ? 1.2 : .8,kind:i%2 ? SMOOTH : CHROME,outline:.05});
      kit.ring(3.98-i*.8,.06,{at:[0,.35+.34*i,-5],turn:[PI/2,0,0],slot:i%2 ? SECONDARY : PRIMARY,glow:1.15,kind:CHASE,channel:i%2 ? ODD : EVEN,outline:0},PI*2,5,48);
    } else if (theme.deck==='steps') for (let i=0;i<4;i++) {
      const w=9.6-i*1.7;
      kit.box(w,.36,3.4-i*.55,{at:[0,.18+.36*i,-4.6-i*.3],slot:[PRIMARY,SECONDARY,ACCENT,DEEP][i],shade:theme.brightness>1.5 ? .95 : .5,kind:i%2 ? STRIPE : SMOOTH,outline:.07});
      kit.box(w*.98,.07,.07,{at:[0,.33+.36*i,-2.86-i*.03-i*.02],slot:LIGHT,glow:.8,channel:i%2 ? ODD : EVEN,outline:0});
    } else {
      kit.box(5.2,.5,14,{at:[0,.25,-2],slot:BASE,shade:2.4,kind:PLATE,outline:.05});
      kit.box(.12,.1,14,{at:[2.62,.5,-2],both:true,slot:LIGHT,glow:1.1,channel:PULSE,outline:0,kind:CHASE});
      kit.box(12,.7,3.2,{at:[0,.35,-6],slot:BASE,shade:2,kind:GRILLE,lit:SECONDARY,glow:.6,channel:LOW,outline:.05});
    }
  });
}

/** Trusses, speakers, monitors, pit wall and hall. Every venue needs them, and their colours come from the palette. */
function house(build:Build) {
  const {theme}=build, playful=theme.brightness>1.5;
  part(build,kit=>{
    for (const [y,z,w] of [[9.7,1.2,23],[10.6,-5.5,25]]) {
      for (const [dy,dz] of [[0,0],[.75,0],[.37,.65]]) kit.box(w,.11,.11,{at:[0,y+dy,z+dz],slot:LIGHT,shade:.42,kind:SMOOTH,outline:0});
      for (let i=0;i<w;i++) kit.box(1.12,.06,.06,{at:[i-w/2+.5,y+.37,z],turn:[0,0,i%2 ? .74 : -.74],slot:LIGHT,shade:.34,kind:SMOOTH,outline:0});
    }
    // Curved line arrays.
    for (let i=0;i<8;i++) kit.box(1.75,.56,.95,{at:[10.6-.02*i*i,8.9-i*.59,2.3+.025*i*i],turn:[.03+.045*i,-.38,0],both:true,slot:playful ? SECONDARY : BASE,shade:playful ? .9 : 2.3,kind:GRILLE,lit:PRIMARY,glow:.35,channel:LOW,outline:.05});
    for (let i=0;i<3;i++) kit.box(1.5,.5,.8,{at:[1.9+i*2.7,.22,4.25],turn:[-.5,0,0],both:true,slot:playful ? DEEP : BASE,shade:playful ? 1 : 2.1,kind:GRILLE,lit:SECONDARY,glow:.35,channel:LOW,outline:.05});
    kit.box(30,2.4,.5,{at:[0,-1.24,4.95],slot:DEEP,shade:.7,kind:playful ? HALFTONE : GRILLE,lit:PRIMARY,glow:.4,channel:LOW,outline:0});
    kit.box(30,.14,.14,{at:[0,-.02,5.22],slot:PRIMARY,glow:1.25,channel:PULSE,outline:0,kind:CHASE});
    // The hall: faceted walls and ceiling with rows of small lights, so nothing fades into empty space.
    for (let i=0;i<7;i++) {
      const z=8-i*3.4;
      kit.box(.7,15,3.2,{at:[15.4,5.5,z],turn:[0,i%2 ? .18 : -.18,0],both:true,slot:DEEP,shade:.95,kind:PLATE,outline:0});
      for (let row=0;row<4;row++) kit.box(.16,.16,1.3,{at:[14.8,1.6+row*2.6,z],both:true,slot:row%2 ? SECONDARY : PRIMARY,glow:.5,channel:(row+i)%2 ? ODD : EVEN,outline:0});
      kit.box(31,.7,3.2,{at:[0,14.2,z],turn:[i%2 ? .16 : -.16,0,0],slot:DEEP,shade:.4,kind:PLATE,outline:0});
      for (let k=0;k<5;k++) kit.cylinder(.16,.16,.1,10,{at:[2+k*2.7,13.6,z],both:true,slot:LIGHT,lit:k%2 ? ACCENT : LIGHT,glow:.6,channel:(k+i)%2 ? ODD : EVEN,outline:0});
    }
    kit.box(34,18,.5,{at:[0,6.5,-13.5],slot:DEEP,shade:.85,kind:PLATE,outline:0});
  });
  const cans=theme.lightRig.count;
  for (let i=0;i<cans;i++) {
    const can=part(build,kit=>{
      kit.cylinder(.26,.36,.7,12,{slot:BASE,shade:2.6,kind:SMOOTH,outline:.03});
      kit.cylinder(.31,.31,.05,12,{at:[0,-.37,0],slot:LIGHT,lit:i%2 ? SECONDARY : PRIMARY,glow:1.5,channel:STEADY,outline:0});
    });
    build.moving.push(state=>{const pose=lampPose(theme,i,state);can.position.set(pose.x,pose.y,pose.z);can.rotation.set(pose.rx,0,pose.rz);});
  }

}
export function lampPose(theme:Theme,i:number,state:StageState) {
  const {count,spread,sway}=theme.lightRig, back=i%2, x=(i-(count-1)/2)/count*20;
  const swing=sin(state.beat*PI/8+i*.8)*sway*(.25+.75*state.lift);
  return {x,y:back ? 10.3 : 9.4,z:back ? -5.2 : 1.4,rx:(back ? -.28 : .12)+.12*swing-.2*state.tilt*(back ? 1 : -.4),
    rz:-x*.045*spread*(1-1.7*state.open)+.32*swing};
}

const layouts:Screen[][] = [
  [{at:[0,5.4,-10.6],size:[9,8]},{at:[-7,5.4,-9.4],size:[5,9],turn:.42},{at:[7,5.4,-9.4],size:[5,9],turn:-.42}],
  [{at:[0,5.6,-11],size:[19,8.6]}],
  [-7.4,-3.8,0,3.8,7.4].map((x,i)=>({at:[x,4.7+(2-abs(i-2))*.7,-10.6+abs(i-2)*.4],size:[3.2,7.6+(2-abs(i-2))*1.4]} as Screen)),
  [{at:[0,5.5,-11.6],size:[15,9]}],
  [{at:[-5.6,6.3,-10.4],size:[7.4,6],roll:.09,turn:.12},{at:[4.2,4.2,-11],size:[8.4,5.4],roll:-.06},{at:[6.9,9,-10],size:[4.6,3.6],roll:.12,turn:-.2}],
  [{at:[-4.9,5.6,-10],size:[8.4,8.4],turn:.3},{at:[4.9,5.6,-10],size:[8.4,8.4],turn:-.3}],
  [{at:[0,8.2,-10.4],size:[18,3.2]},{at:[-6.7,3.7,-9.6],size:[4.6,4.4],turn:.25},{at:[6.7,3.7,-9.6],size:[4.6,4.4],turn:-.25}],
  [{at:[0,5.6,-11],size:[8.4,8.4],roll:PI/4},{at:[-7.6,5.4,-9.6],size:[4,7],turn:.35},{at:[7.6,5.4,-9.6],size:[4,7],turn:-.35}],
  [{at:[0,6,-11],size:[17,8]}],
  [{at:[0,5.8,-11.2],size:[13,9.4]},{at:[-8.4,4.6,-9.8],size:[2.6,6.6],turn:.3},{at:[8.4,4.6,-9.8],size:[2.6,6.6],turn:-.3}],
];

export function buildVenue(THREE:Three,theme:Theme,set:Three,material:Three,ink:Three) {
  const build:Build={THREE,theme,set,material,ink,moving:[],screens:layouts[theme.led]};
  house(build);
  deck(build);
  sides[theme.sides](build);
  const centre=new THREE.Group();
  centre.position.set(0,theme.focal==='monoliths' ? 4.1 : 4.75,-5);
  set.add(centre);
  focals[theme.focal](build,centre);
  part(build,kit=>{
    // Screens sit in real frames with depth behind them.
    for (const {at,size,turn=0,roll=0} of build.screens) kit.box(size[0]+.36,size[1]+.36,.4,{at:[at[0]-sin(turn)*.24,at[1],at[2]-cos(turn)*.24],turn:[0,turn,roll],slot:BASE,shade:1.8,kind:PLATE,outline:.05});
  });
  return build;
}
