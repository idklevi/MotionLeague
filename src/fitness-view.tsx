import {useState,type Ref} from 'react';
import {bestAt} from './effort';
import {ScoreValue} from './score-feedback';
import './fitness.css';

export type Exercise = 'squats'|'jacks'|'pushups';
type Pose = {head:[number,number]; arms:string; body:string; legs:string};
// Each exercise as the camera should see it: side on, face on, and low in front.
const poses: Record<Exercise,[Pose,Pose]> = {
  squats:[
    {head:[156,52],arms:'M151 84 157 107 160 130',body:'M151 84 150 104 150 128',legs:'M150 132 153 168 149 203 167 204'},
    {head:[166,86],arms:'M152 112 178 118 206 113',body:'M152 112 138 130 124 146',legs:'M121 152 166 162 149 203 167 204'},
  ],
  jacks:[
    {head:[160,56],arms:'M140 92 133 114 132 138M180 92 187 114 188 138',body:'M160 94 160 112 160 130',legs:'M153 138 149 170 147 204M167 138 171 170 173 204'},
    {head:[160,48],arms:'M140 84 121 62 116 34M180 84 199 62 204 34',body:'M160 86 160 104 160 122',legs:'M153 130 133 166 114 204M167 130 187 166 206 204'},
  ],
  pushups:[
    {head:[160,80],arms:'M124 108 118 154 114 200M196 108 202 154 206 200',body:'M136 112 160 118 184 112',legs:'M150 132 146 146 146 158M170 132 174 146 174 158'},
    {head:[160,142],arms:'M124 168 84 164 114 200M196 168 236 164 206 200',body:'M136 172 160 176 184 172',legs:'M150 186 148 190 148 194M170 186 172 190 172 194'},
  ],
};
const colors: Record<Exercise,[string,string]> = {squats:['#a7d82e','#ffd900'],jacks:['#ffd900','#00d4e8'],pushups:['#6900c8','#ffd900']};
const beat: Record<Exercise,string> = {squats:'3s',jacks:'1.1s',pushups:'2.4s'};

/** A looping demonstration. With reduced motion it shows both ends of the movement at once. */
export function MoveFigure({exercise}:{exercise:Exercise}) {
  const [still]=useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [rest,far]=poses[exercise], [back,sun]=colors[exercise], wide=exercise==='pushups';
  const loop=(name:string,a:string|number,b:string|number)=>still ? null :
    <animate attributeName={name} dur={beat[exercise]} repeatCount="indefinite" values={[a,b,b,a,a].join(';')}
      keyTimes="0;.42;.5;.92;1" calcMode="spline" keySplines=".45 0 .55 1;0 0 1 1;.45 0 .55 1;0 0 1 1"/>;
  const limb=(part:'arms'|'body'|'legs',color:string,width:number,pose:Pose)=>[
    <path key={part} d={pose[part]} stroke="#18151b" strokeWidth={width+7}>{loop('d',rest[part],far[part])}</path>,
    <path key={part+'-fill'} d={pose[part]} stroke={color} strokeWidth={width}>{loop('d',rest[part],far[part])}</path>];
  const figure=(pose:Pose)=><>
    {limb('legs','#00d4e8',wide ? 15 : 14,pose)}{limb('body','#f50092',wide ? 34 : exercise==='jacks' ? 32 : 24,pose)}{limb('arms','#fff9ed',wide ? 13 : 10,pose)}
    <circle cx={pose.head[0]} cy={pose.head[1]} r={wide ? 22 : 18} fill="#fff9ed" stroke="#18151b" strokeWidth="4">
      {loop('cx',rest.head[0],far.head[0])}{loop('cy',rest.head[1],far.head[1])}</circle>
  </>;
  return <svg className="squat-art move-figure" viewBox="0 0 320 240" preserveAspectRatio="xMidYMid meet" aria-hidden="true"
    fill="none" strokeLinecap="round" strokeLinejoin="round">
    <rect x="-400" y="-200" width="1120" height="640" fill={back}/><circle cx="160" cy="124" r="88" fill={sun} stroke="#18151b" strokeWidth="4"/>
    <path d="M-400 210h1120v300H-400Z" fill="#273522"/><path d="M-400 210h1120" stroke="#18151b" strokeWidth="5"/>
    {still && <g opacity=".35">{figure(rest)}</g>}{figure(still ? far : rest)}
    <path d="M58 46V24h22M262 46V24h-22M58 180v14h22M262 180v14h-22" stroke="#fff9ed" strokeWidth="6"/>
  </svg>;
}

/** Fills as the player moves. The mark is the range the detector needs. */
export function MoveGauge({ref,exercise}:{ref:Ref<HTMLDivElement>;exercise:Exercise}) {
  return <div ref={ref} className="move-gauge" data-way={exercise==='jacks' ? 'up' : 'down'} aria-hidden="true"><i/><b/></div>;
}

const paths = {
  exit:'M6 6l12 12M18 6 6 18',
  sound:'M3 9v6h4l5 4V5L7 9ZM16 8.5q3 3.5 0 7M19 5.5q5.5 6.5 0 13',
  mute:'M3 9v6h4l5 4V5L7 9Zm13 0 6 6m0-6-6 6',
};
function Icon({name}:{name:keyof typeof paths}) {
  return <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

export type Rival = {best:number;splits:number[]};
export function LiveHud({score,seconds,duration,untimed,elapsed,rival,sound,toggleSound,exit}:{
  score:number;seconds:number;duration:number;untimed:boolean;elapsed:number;rival:Rival;sound:boolean;toggleSound:()=>void;exit:()=>void;
}) {
  const target=bestAt(rival.best,rival.splits,elapsed,duration), lead=score-target, scale=Math.max(rival.best,score,1);
  return <>
    <div className="game-hud fit-card fit-reps"><h2>Reps</h2><ScoreValue value={score}/></div>
    <div className="fit-card fit-time" data-late={!untimed && elapsed>0 && seconds<=10 || undefined}>
      <h2>{untimed ? 'Practice' : 'Time'}</h2><strong>{untimed ? '∞' : seconds}</strong>
      {!untimed && <i style={{'--left':1-Math.min(1,Math.max(0,elapsed/duration))} as React.CSSProperties}/>}</div>
    {rival.best>0 && !untimed && <div className="fit-card fit-pace" data-lead={Math.sign(lead)}>
      <h2>Best {rival.best}</h2><strong>{lead>0 ? '+'+lead : lead<0 ? '−'+-lead : 'Level'}</strong>
      <div role="img" aria-label={`${score} reps. Your best round had ${target} by now.`}>
        <span data-you style={{width:100*score/scale+'%'}}/><span style={{width:100*target/scale+'%'}}/></div>
    </div>}
    <div className="fit-tools">
      <button className="quiet" aria-label={'Sound '+(sound ? 'on' : 'off')} aria-pressed={sound} onClick={toggleSound}><Icon name={sound ? 'sound' : 'mute'}/></button>
      <button className="quiet" aria-label="Exit" onClick={exit}><Icon name="exit"/></button></div>
  </>;
}

/** Every rep of the round along its length, with the previous best below for comparison. */
export function RepChart({splits,rival,duration}:{splits:number[];rival:Rival;duration:number}) {
  if (!splits.length) return null;
  const row=(times:number[],y:number,color:string)=>times.map((time,i)=><rect key={i} x={4+Math.min(1,time/duration)*286} y={y} width="6" height="16" rx="2" fill={color} stroke="#18151b" strokeWidth="1.5"/>);
  const both=rival.splits.length>0;
  return <figure className="rep-chart">
    <svg viewBox={'0 0 300 '+(both ? 50 : 26)} role="img" aria-label={`${splits.length} reps across the round`}>
      <path d={'M2 13h296'+(both ? 'M2 37h296' : '')} stroke="#18151b" strokeOpacity=".25" strokeWidth="2"/>
      {row(splits,5,'#a7d82e')}{both && row(rival.splits,29,'#c9a6ef')}
    </svg>
    <figcaption>{both ? <><span data-you>This round</span><span>Previous best</span></> : 'Your reps across the round'}</figcaption>
  </figure>;
}
