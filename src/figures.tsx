import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {Exercise} from './fitness-view';
import squats from './art/figures/squats.webp';
import jacks from './art/figures/jacks.webp';
import pushups from './art/figures/pushups.webp';
import squatStill from './art/figures/squats-still.webp';
import jackStill from './art/figures/jacks-still.webp';
import pushupStill from './art/figures/pushups-still.webp';
import run from './art/figures/run.webp';
import strike from './art/figures/strike.webp';
import stack from './art/figures/stack.webp';
import moves from './art/figures/moves.webp';

// scripts/render-figures.mjs draws these from the Obstacle Run athlete. A strip runs from rest to the far point.
const FRAMES=18;
const loops:Record<Exercise,{src:string;still:string;width:number;seconds:number;place:[number,number,number]}>={
  squats:{src:squats,still:squatStill,width:400,seconds:3,place:[56,4,208]},
  jacks:{src:jacks,still:jackStill,width:400,seconds:1.1,place:[56,2,208]},
  pushups:{src:pushups,still:pushupStill,width:480,seconds:2.4,place:[34,18,210]},
};
const scenes:Record<Exercise,[string,string,string]>={squats:['#a7d82e','#ffd900','#6900c8'],jacks:['#ffd900','#00d4e8','#f50092'],pushups:['#6900c8','#ffd900','#00d4e8']};

/** Down, a short hold, up, a short rest. Returns how far through the movement the figure is. */
function travel(t:number) {
  const ease=(x:number)=>(1-Math.cos(Math.PI*x))/2;
  return t<.42 ? ease(t/.42) : t<.5 ? 1 : t<.92 ? 1-ease((t-.5)/.42) : 0;
}

function Backdrop({exercise,children}:{exercise:Exercise;children:ReactNode}) {
  const [back,sun,floor]=scenes[exercise];
  return <>
    <rect x="-400" y="-200" width="1120" height="640" fill={back}/>
    <path d="M-400 30h1120M-400 65h1120M-400 100h1120M-400 135h1120M-400 170h1120M20-200v400M55-200v400M90-200v400M125-200v400M160-200v400M195-200v400M230-200v400M265-200v400M300-200v400M335-200v400M-15-200v400M-50-200v400M370-200v400" stroke="#18151b" opacity=".12" strokeWidth="1.5"/>
    <circle cx="160" cy="112" r="90" fill={sun} stroke="#18151b" strokeWidth="4"/>
    <path d="M-400 190h1120v300H-400Z" fill={floor}/><path d="M-400 190h1120" stroke="#18151b" strokeWidth="4"/>
    <ellipse cx={exercise==='pushups' ? 172 : 160} cy={exercise==='pushups' ? 196 : 204} rx={exercise==='pushups' ? 104 : 62} ry="11" fill="#18151b" opacity=".32"/>
    {children}
  </>;
}

/** A looping demonstration. With reduced motion it shows the far point and a faint start position. */
export function MoveFigure({exercise}:{exercise:Exercise}) {
  const [still]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const view=useRef<SVGSVGElement>(null);
  const {src,width,seconds,place:[x,y,height]}=loops[exercise], wide=height*width/400;
  useEffect(()=>{
    if (still) return;
    let frame=0, shown=-1;
    const draw=(now:number)=>{
      const next=Math.round(travel(now/1000/seconds%1)*(FRAMES-1));
      if (next!==shown) view.current?.setAttribute('viewBox',`${(shown=next)*width} 0 ${width} 400`);
      frame=requestAnimationFrame(draw);
    };
    frame=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(frame);
  },[still,seconds,width]);
  const figure=(at:number)=><image href={src} x="0" y="0" width={width*FRAMES} height="400" data-frame={at}/>;
  return <svg className="squat-art move-figure" viewBox={exercise==='pushups' ? '31 6 258 222' : '45 -8 230 232'} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <Backdrop exercise={exercise}>
      {still && <svg x={x} y={y} width={wide} height={height} viewBox={`0 0 ${width} 400`} opacity=".35">{figure(0)}</svg>}
      <svg ref={view} x={x} y={y} width={wide} height={height} viewBox={`${still ? (FRAMES-1)*width : 0} 0 ${width} 400`}>{figure(FRAMES-1)}</svg>
    </Backdrop>
  </svg>;
}

/** One frame on the same stage, for menus and cards. */
export function ExerciseCover({exercise}:{exercise:Exercise}) {
  const {still,width,place:[x,y,height]}=loops[exercise];
  return <svg className="squat-art" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <Backdrop exercise={exercise}><image href={still} x={x} y={y} width={height*width/400} height={height}/></Backdrop>
  </svg>;
}

/** The three athletes together, at the top of the Fitness Arena. */
export function FitnessCover() {
  return <svg className="squat-art" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <Backdrop exercise="jacks">{null}</Backdrop>
    <ellipse cx="74" cy="203" rx="46" ry="8" fill="#18151b" opacity=".32"/><ellipse cx="236" cy="222" rx="76" ry="9" fill="#18151b" opacity=".32"/>
    <image href={jackStill} x="72" y="-4" width="206" height="206"/>
    <image href={squatStill} x="-24" y="26" width="188" height="188"/>
    <image href={pushupStill} x="148" y="82" width="180" height="150"/>
  </svg>;
}

/** Characters for the arcade covers. The feet rest on `foot`. */
export function CoverAthlete({pose,x,foot,size}:{pose:'run'|'strike'|'stack';x:number;foot:number;size:number}) {
  return <image href={{run,strike,stack}[pose]} x={x-size/2} y={foot-size*.965} width={size} height={size}/>;
}

/** One of the seven PhysTris camera moves, in the order the strip was drawn. */
export function MovePose({index}:{index:number}) {
  return <svg viewBox={`${index*240} 0 240 184`} aria-hidden="true"><image href={moves} width={240*7} height="184"/></svg>;
}
