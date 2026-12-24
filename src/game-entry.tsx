import {useEffect,useRef,useState,type ReactNode} from 'react';
import {coach,type SetupState} from './coach';
import './game-entry.css';

export type EntryMode = 'play'|'practice'|'ranked';
const advancedKey='motionleague.advanced-camera';
const cpuKey='motionleague.camera-delegate';

export function cameraCpu() {
  try {return localStorage.getItem(cpuKey)==='cpu';} catch {return false;}
}

export function cameraAdvanced() {
  try {return localStorage.getItem(advancedKey)==='on';} catch {return false;}
}

export function AdvancedCameraSettings() {
  const [enabled,setEnabled]=useState(cameraAdvanced);
  const [cpu,setCpu]=useState(cameraCpu);
  return <details className="audio-settings">
    <summary>Advanced developer settings</summary>
    <label><input type="checkbox" checked={enabled} onChange={event=>{
      const value=event.currentTarget.checked;
      setEnabled(value);
      try {localStorage.setItem(advancedKey,value?'on':'off');} catch { /* Current settings view still works. */ }
    }}/> Show game camera diagnostics and recovery controls</label>
    {enabled && <label><input type="checkbox" checked={cpu} onChange={event=>{
      const value=event.currentTarget.checked;
      setCpu(value);
      try {localStorage.setItem(cpuKey,value?'cpu':'auto');} catch { /* Keep the browser default. */ }
    }}/> Force CPU delegate for new camera sessions</label>}
  </details>;
}

export function useAutoCountdown(enabled:boolean,start:()=>void) {
  const latest=useRef(start);
  latest.current=start;
  useEffect(()=>{
    if (!enabled) return;
    const timer=window.setInterval(()=>latest.current(),550);
    return ()=>clearInterval(timer);
  },[enabled]);
}

export function cameraProblem(error:string, browser=navigator.userAgent) {
  if (/denied|notallowed|permission|securityerror/i.test(error)) {
    const guidance=/Firefox\//i.test(browser) ? 'In Firefox, use the permissions icon next to the address bar to clear the Camera block.' :
      /Safari\//.test(browser) && !/Chrome\/|CriOS\/|Chromium\/|Edg\//.test(browser) ? 'In Safari, open website settings and allow Camera access for this site.' :
      'In your browser’s site settings, change Camera to Allow. Reload if your browser asks.';
    return {title:'Camera permission denied',detail:guidance};
  }
  if (/notfound|not found|no camera|devicesnotfound/i.test(error)) return {
    title:'Camera not found',detail:'Connect a camera or check that your device camera is enabled, then try again.',
  };
  if (/notreadable|could not start|in use|disconnect|trackstarterror/i.test(error)) return {
    title:'Camera unavailable',detail:'Close other apps using the camera, check the connection, then try again.',
  };
  return {title:'Tracking couldn’t start',detail:'Check your connection and try again. If it still fails, reload this page.'};
}

export function CameraRecovery({error,retry,back}:{error:string;retry:()=>void;back:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog?.showModal();
    return ()=>{dialog?.close();};
  },[]);
  const issue=cameraProblem(error);
  return <dialog ref={ref} className="camera-recovery" aria-labelledby="camera-issue"
    onCancel={event=>{event.preventDefault();back();}}>
    <svg className="camera-recovery-icon" viewBox="0 0 64 56" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
      <rect x="4" y="14" width="40" height="32" rx="7" fill="var(--pink)"/><path d="m44 26 15-8v25l-15-8Z" fill="var(--yellow)"/><path d="M6 52 52 4" stroke="var(--paper)" strokeWidth="11"/><path d="M6 52 52 4"/></svg>
    <h2 id="camera-issue">{issue.title}</h2>
    <p>{issue.detail}</p>
    <div className="controls"><button className="primary" onClick={retry} autoFocus>Try again</button>
      <button className="quiet" onClick={back}>Back</button></div>
  </dialog>;
}

export function EntryActions({duel,ranked,activity,start,options}:{
  duel:boolean;ranked:boolean;activity:string;start:(mode:EntryMode)=>void;options?:ReactNode;
}) {
  const [rated,setRated]=useState(false);
  const privateDuel=!duel && import.meta.env.VITE_PRIVATE_DUEL_VALIDATION==='true';
  const rival=privateDuel && import.meta.env.VITE_LIVE_RIVAL_VALIDATION==='true';
  return <div className="entry-actions">
    <p className="entry-mode">{duel?'Private multiplayer':rated?'Solo · Ranked':'Solo · Unranked'}</p>
    {ranked && !duel && <label><input type="checkbox" checked={rated} onChange={event=>setRated(event.currentTarget.checked)}/> Ranked round</label>}
    <div className="controls"><button className="primary play-cta" onClick={()=>start(rated?'ranked':'play')}>Play</button>
      {!duel && <button onClick={()=>start('practice')}>Practice</button>}</div>
    <details><summary>Game options and modes</summary>{options}
      {privateDuel && <a href={'#duel?activity='+activity}>Private Duel</a>}
      {privateDuel && activity==='obstacle-run-v1' && <a href="#duel?activity=obstacle-duel-v1">Tactical Duel</a>}
      {rival && <a href={'#rival?activity='+activity}>Live Rival</a>}
      <a href="#settings">Audio and advanced settings</a>
    </details>
  </div>;
}

type Stance = 'front'|'side'|'upper'|'pushup';
const silhouettes: Record<Stance,string> = {
  front:'M50 6a9 9 0 1 1-.1 0M36 28q14-6 28 0l7 34-6 2-6-22v36l4 38h-9l-4-34-4 34h-9l4-38V42l-6 22-6-2Z',
  side:'M50 6a9 9 0 1 1-.1 0M43 28q8-5 14 1l2 33-3 18 1 36H45l-2-36V62Z',
  upper:'M50 12a15 15 0 1 1-.1 0M22 57q28-13 56 0l9 43-11 3-7-25v38H31V78l-7 25-11-3Z',
  pushup:'M50 34a10 10 0 1 1-.1 0M26 60q24-11 48 0l5 36h9v7H70l-6-26H36l-6 26H12v-7h9Z',
};

/** Positioning help drawn over the live preview. It shows state only and never affects tracking. */
export function PreviewGuide({live,waiting,tracking,ready,stance}:{
  live:boolean;waiting:boolean;tracking:boolean;ready:boolean;stance:Stance;
}) {
  return <div className="preview-guide" data-state={ready?'ready':tracking?'tracking':live?'search':'waiting'} aria-hidden="true">
    <i/><i/><i/><i/>
    {!tracking && !waiting && <svg className="preview-silhouette" viewBox="0 0 100 120"><path d={silhouettes[stance]}/></svg>}
    {waiting && <span className="preview-allow"><svg viewBox="0 0 64 56" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round">
      <rect x="4" y="12" width="40" height="32" rx="7" fill="var(--pink)"/><path d="m44 24 15-8v25l-15-8Z" fill="var(--yellow)"/><circle cx="24" cy="28" r="8" fill="var(--paper)"/></svg>
      Choose Allow in your browser</span>}
    {ready && <span className="preview-stamp">✓</span>}
  </div>;
}

const steps = ['Camera','In frame','Calibrate'];

/** One instruction, one real progress bar. `part` is measured calibration progress where a detector reports it. */
export function SetupStatus({loaded,waiting,tracking,ready,guide,cue,part=0,readyText='Calibration complete.',kicker='Get ready'}:{
  loaded:boolean;waiting:boolean;tracking:boolean;ready:boolean;guide:string;cue:string;part?:number;readyText?:string;kicker?:string;
}) {
  const stage=!loaded?0:ready?3:!tracking?1:2;
  const advice=coach(cue || guide);
  const state:SetupState=!loaded?'waiting':ready?'ready':!tracking&&advice.state==='hold'?'search':advice.state;
  const instruction=!loaded ? waiting?'Allow camera access':'Getting tracking ready…' : ready ? readyText : advice.text;
  const hint=!loaded ? 'Video stays on this device.' : !tracking && !ready ? guide : '';
  return <>
    <p className="preparation-kicker chip">{kicker}</p>
    <h2 className="setup-status" role="status" data-state={state}>{!loaded && <span className="entry-loader" aria-hidden="true"/>}{instruction}</h2>
    <div className="setup-progress">
      <progress aria-label="Camera readiness" max={3} value={stage===2 ? 2+Math.min(.95,Math.max(0,part)) : stage}/>
      <ol aria-hidden="true">{steps.map((step,index)=><li key={step} data-done={stage>index || undefined}
        data-now={stage===index || undefined}>{step}</li>)}</ol>
    </div>
    {hint && hint!==instruction && <p className="setup-hint">{hint}</p>}
  </>;
}

export function Preparation({loaded,waiting,tracking,ready,guide,cue,part,mode,busy,duel,back,cancelCountdown,sound,toggleSound,children}:{
  loaded:boolean;waiting:boolean;tracking:boolean;ready:boolean;guide:string;cue:string;part?:number;
  mode:EntryMode;busy:boolean;duel:boolean;back:()=>void;cancelCountdown?:boolean;sound:boolean;toggleSound:()=>void;children?:ReactNode;
}) {
  const readyText=busy?'Connecting…':duel?'Ready! Confirm in the lobby.':mode==='practice'?'Ready to practice':'Calibration complete.';
  return <section className="preparation-panel" aria-label="Get ready">
    <SetupStatus {...{loaded,waiting,tracking,guide,cue,part,readyText}} ready={ready && !cancelCountdown}
      kicker={mode==='practice'?'Practice':cancelCountdown?'Starting':'Get ready'}/>
    {children}
    <div className="controls setup-actions"><button className="quiet" onClick={back}>{cancelCountdown?'Cancel countdown':'Back'}</button>
      <button className="quiet" aria-pressed={sound} onClick={toggleSound}>Sound {sound?'on':'off'}</button></div>
  </section>;
}

export function IntroFacts({items,best=0}:{items:string[];best?:number}) {
  return <ul className="intro-facts" aria-label="Before you start">{items.map(item=><li key={item}>{item}</li>)}{best>0 && <li data-best>Your best {best}</li>}</ul>;
}
