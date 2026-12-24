import type {ReactNode} from 'react';
import {MovePose} from '../figures';

export type Action='left'|'right'|'ccw'|'cw'|'down'|'drop'|'hold';
const actionPaths: Record<Action,string> = {
  left:'M20 12H4m7-7-7 7 7 7', right:'M4 12h16m-7-7 7 7-7 7',
  ccw:'M5 12a7.5 7.5 0 1 1 2.6 5.7M5 5v7h7', cw:'M19 12a7.5 7.5 0 1 0-2.6 5.7M19 5v7h-7',
  down:'M12 4v14m-6-6 6 6 6-6', drop:'M12 2v11m-5-5 5 5 5-5M4 20h16', hold:'M4 9V4h16v5M4 15v5h16v-5M8.5 9.5h7v5h-7Z',
};
export function ActionIcon({action}:{action:Action}) {
  return <svg className="pt-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={actionPaths[action]}/></svg>;
}

// In the order the figures were drawn. The player sees them as in a mirror.
const poses: [Action,string,string][] = [
  ['left','Lean left','Move'], ['right','Lean right','Move'], ['ccw','Raise left hand','Turn left'], ['cw','Raise right hand','Turn right'],
  ['drop','Raise both hands','Drop'], ['down','Arms out wide','Fall faster'], ['hold','Cross your wrists','Hold'],
];
/** `check` adds the marks that the practice screen fills in as each move is recognized. */
export function PoseGuide({check=false}:{check?:boolean}) {
  return <ul className="pt-poses" aria-label="Camera controls">{poses.map(([action,move,effect],index)=>
    <li key={action} data-control={action} data-gesture={check ? action : undefined}>
      <MovePose index={index}/><strong>{effect}</strong><span>{move}</span>
    </li>)}</ul>;
}

const keys: [Action[],string[],string][] = [
  [['left','right'],['←','→'],'Move'], [['cw'],['↑'],'Turn'], [['ccw'],['Z'],'Turn back'],
  [['down'],['↓'],'Fall faster'], [['drop'],['Space'],'Drop'], [['hold'],['C'],'Hold'],
];
export function KeyGuide() {
  return <ul className="pt-keys" aria-label="Keyboard controls">{keys.map(([actions,caps,label])=><li key={label}>
    <span>{caps.map((cap,i)=><kbd key={cap} data-control={actions[i]}>{cap}</kbd>)}</span><strong>{label}</strong></li>)}</ul>;
}

const swipes: [string,string,ReactNode][] = [
  ['Tap','Turn',<><circle cx="27" cy="20" r="13" strokeDasharray="5 6"/></>],
  ['Slide','Move',<path d="M9 20h36M16 12l-8 8 8 8M38 12l8 8-8 8"/>],
  ['Flick down','Drop',<path d="M27 5v26M18 22l9 9 9-9M13 40h28"/>],
];
export function TouchGuide() {
  return <ul className="pt-poses pt-swipes" aria-label="Touch controls">{swipes.map(([move,effect,art])=><li key={move}>
    <svg viewBox="0 0 54 46" aria-hidden="true" fill="none" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">{art}<circle cx="27" cy="20" r="5" fill="var(--pink)" strokeWidth="3"/></svg>
    <strong>{effect}</strong><span>{move}</span></li>)}</ul>;
}

const pads: Record<Action,string> = {
  left:'Move left', right:'Move right', down:'Fall faster', hold:'Hold piece', ccw:'Turn left', cw:'Turn right', drop:'Drop',
};
export function Pads({actions}:{actions:Action[]}) {
  return <>{actions.map(action=><button key={action} type="button" data-action={action} aria-label={pads[action]}><ActionIcon action={action}/></button>)}</>;
}
