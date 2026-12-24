import type {Ref} from 'react';
import {bestAt} from './effort';
import {ScoreValue} from './score-feedback';
import './fitness.css';

export type Exercise = 'squats'|'jacks'|'pushups';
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
