import {useEffect,useRef,useState,type ReactNode} from 'react';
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
    <h2 id="camera-issue">{issue.title}</h2>
    <p>{issue.detail}</p>
    <div className="controls"><button className="primary" onClick={retry} autoFocus>Try again</button>
      <button onClick={back}>Back</button></div>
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

export function Preparation({loaded,waiting,tracking,ready,guide,cue,mode,busy,duel,back,cancelCountdown,sound,toggleSound,children}:{
  loaded:boolean;waiting:boolean;tracking:boolean;ready:boolean;guide:string;cue:string;
  mode:EntryMode;busy:boolean;duel:boolean;back:()=>void;cancelCountdown?:boolean;sound:boolean;toggleSound:()=>void;children?:ReactNode;
}) {
  const stage=!loaded?0:!tracking?1:ready?3:2;
  const instruction=!loaded ? waiting?'Allow camera access':'Getting tracking ready…' :
    ready ? (busy?'Connecting…':duel?'Ready! Confirm in the lobby.':mode==='play'||mode==='ranked'?'Ready!':'Ready to practice') :
    cue || guide;
  return <section className="preparation-panel" aria-label="Get ready">
    {!loaded && <span className="entry-loader" aria-hidden="true"/>}
    <p className="preparation-kicker">{mode==='practice'?'Practice':'Get ready'}</p>
    <h2 className="setup-status" role="status">{instruction}</h2>
    <progress aria-label="Camera readiness" max={3} value={stage}/>
    <div className="controls"><button onClick={back}>{cancelCountdown?'Cancel countdown':'Back'}</button>
      <button aria-pressed={sound} onClick={toggleSound}>Sound {sound?'on':'off'}</button></div>
    {children}
  </section>;
}
