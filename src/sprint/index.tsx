import {useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {Arcade} from '../arcade';
import {ArcadeCover} from '../arcade-art';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from '../audio-preferences';
import {Camera} from '../camera';
import {cameraAdvanced,cameraCpu,CameraRecovery,Preparation} from '../game-entry';
import {MovementDiagnostics} from '../movement-diagnostics';
import {SprintMotion,type RunnerAction} from './motion';
import './style.css';

type Input='motion'|'keyboard'|'touch';
type Quality='auto'|'high'|'lite';
type Bridge={configure(input:Input,graphics:Quality):void;start():void;move(action:RunnerAction):boolean;pause():void;
  resume():void;sound(enabled:boolean,music:number,effects:number):void;lock():void;focus():void;dispose():void};

export default function Sprint({chrome}:{chrome:ReactNode}) {
  const [fallback,setFallback]=useState(new URLSearchParams(location.hash.split('?')[1]).has('classic'));
  if(fallback)return <Arcade chrome={chrome}/>;
  return <SprintRun chrome={chrome} fallback={()=>setFallback(true)}/>;
}

function SprintRun({chrome,fallback}:{chrome:ReactNode;fallback:()=>void}) {
  const [input,setInput]=useState<Input>('motion');
  const [quality,setQuality]=useState<Quality>('auto');
  const [opened,setOpened]=useState(false);
  const [loading,setLoading]=useState(false);
  const [preparing,setPreparing]=useState(false);
  const [preview,setPreview]=useState(true);
  const [tracking,setTracking]=useState(false);
  const [lost,setLost]=useState(false);
  const [status,setStatus]=useState('Camera off');
  const [error,setError]=useState('');
  const [graphicsError,setGraphicsError]=useState('');
  const [fps,setFps]=useState(0);
  const [cue,setCue]=useState('');
  const [warning,setWarning]=useState('');
  const audio=useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences);
  const iframe=useRef<HTMLIFrameElement>(null);
  const video=useRef<HTMLVideoElement>(null);
  const camera=useRef<Camera | undefined>(undefined);
  const bridge=useRef<Bridge | undefined>(undefined);
  const detector=useRef(new SprintMotion());
  const launching=useRef(false), running=useRef(false), calibrated=useRef(false);
  const lastSeen=useRef(-Infinity), lostSince=useRef(false), recovered=useRef(0);
  const cueTimer=useRef(0);
  const advanced=cameraAdvanced();
  const sound=audio.enabled&&!audio.muted;
  const inputs={left:'Step left',right:'Step right',slide:'Duck',jump:'Raise both hands'};

  function toggleSound(){
    updateAudioPreferences({enabled:!sound,muted:false});
    const prefs=getAudioPreferences();
    bridge.current?.sound(!sound,prefs.music,prefs.effects);
  }
  function stopCamera(){
    camera.current?.stop();camera.current=undefined;
    calibrated.current=false;
    lastSeen.current=-Infinity;lostSince.current=false;recovered.current=0;
    setLost(false);setTracking(false);setPreparing(false);setStatus('Camera off');
  }
  function exit(){
    bridge.current?.dispose();
    bridge.current=undefined;launching.current=false;running.current=false;
    stopCamera();setOpened(false);setLoading(false);setError('');setCue('');setWarning('');setFps(0);
    clearTimeout(cueTimer.current);
  }
  function startIfReady(){
    if(!launching.current||!bridge.current||input==='motion'&&!calibrated.current)return;
    launching.current=false;
    setLoading(false);setPreparing(false);
    const prefs=getAudioPreferences();
    bridge.current.sound(prefs.enabled&&!prefs.muted,prefs.music,prefs.effects);
    bridge.current.start();
    if(input==='keyboard')bridge.current.focus();
  }
  function startCamera(){
    if(!video.current)return;
    camera.current?.stop();
    launching.current=true;calibrated.current=false;
    detector.current=new SprintMotion();
    setPreparing(true);setError('');setStatus('Waiting for camera permission');
    const device=camera.current=new Camera(video.current);
    void device.start(cameraCpu(),(frame)=>{
      const now=performance.now();
      const action=detector.current.observe(frame,now,running.current&&!lostSince.current);
      const visible=detector.current.tracker.visible;
      if(visible)lastSeen.current=now;
      setTracking(visible);
      const detail=detector.current.tracker.message;
      setStatus(detail);
      if(detector.current.tracker.ready){
        if(!calibrated.current){calibrated.current=true;startIfReady();}
        if(lostSince.current){
          recovered.current||=now;
          if(now-recovered.current>=400){
            lostSince.current=false;setLost(false);bridge.current?.resume();
          }
        }
      }else recovered.current=0;
      if(action&&bridge.current?.move(action)){
        setCue(({left:'LEFT',right:'RIGHT',slide:'SLIDE',jump:'JUMP'})[action]);
        clearTimeout(cueTimer.current);
        cueTimer.current=window.setTimeout(()=>setCue(''),640);
      }
    },message=>{
      if(['GPU','CPU','Loading pose model','Waiting for camera permission','GPU failed. Loading CPU fallback'].includes(message))setStatus(message);
      else {stopCamera();setError(message);}
    });
  }
  function open(play:boolean){
    setGraphicsError('');setOpened(true);setLoading(true);
    launching.current=play;
    if(play&&input==='motion')startCamera();
  }
  useEffect(()=>{
    if(!opened)return;
    const receive=(event:MessageEvent)=>{
      if(event.origin!==location.origin||event.source!==iframe.current?.contentWindow||event.data?.source!=='motionleague-sprint')return;
      switch(event.data.type){
        case 'ready': {
          const child=iframe.current?.contentWindow as (Window&{sprintHost?:Bridge})|null;
          bridge.current=child?.sprintHost;
          bridge.current?.configure(input,quality);
          const prefs=getAudioPreferences();
          bridge.current?.sound(prefs.enabled&&!prefs.muted,prefs.music,prefs.effects);
          setLoading(false);startIfReady();
          break;
        }
        case 'state':
          running.current=event.data.detail.active;
          if(event.data.detail.state==='GAMEOVER'&&input==='motion'){
            bridge.current?.lock();stopCamera();
          }
          break;
        case 'camera-request': if(input==='motion'&&!camera.current)startCamera();break;
        case 'menu': launching.current=false;stopCamera();break;
        case 'error': setGraphicsError(String(event.data.detail));setLoading(false);stopCamera();break;
        case 'warning': setWarning(String(event.data.detail));break;
        case 'fps': if(advanced)setFps(Number(event.data.detail));break;
      }
    };
    function interrupt(){
      if(input!=='motion'||!running.current||!camera.current||lostSince.current)return;
      lostSince.current=true;recovered.current=0;detector.current.reset();
      bridge.current?.pause();setLost(true);
    }
    const heartbeat=window.setInterval(()=>{if(performance.now()-lastSeen.current>800)interrupt();},200);
    const visibility=()=>{if(document.hidden){if(input==='motion')interrupt();else bridge.current?.pause();}};
    const boot=window.setTimeout(()=>{if(!bridge.current){setGraphicsError('The 3D game could not finish loading.');setLoading(false);stopCamera();}},12000);
    window.addEventListener('message',receive);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      window.removeEventListener('message',receive);
      document.removeEventListener('visibilitychange',visibility);
      clearInterval(heartbeat);clearTimeout(boot);clearTimeout(cueTimer.current);
      camera.current?.stop();
      bridge.current?.dispose();
    };
  // The selected input and quality are fixed for this opened game.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[opened]);
  return <>{chrome}<main className="wrap challenge sprint" tabIndex={-1}>
    {!opened&&<section className="challenge-intro arcade-intro"><div>
      <a href="#arcade">← Motion Arcade</a><h1>Obstacle Run</h1>
      <p>Run the tracks, dodge trains and collect coins in an endless solo run.</p>
      <p className="entry-mode">Casual solo · Unranked</p>
      <div className="controls sprint-options">
        <label>Input <select aria-label="Input" value={input} onChange={event=>setInput(event.target.value as Input)}>
          <option value="motion">Motion camera</option><option value="keyboard">Casual keyboard</option><option value="touch">Casual touch</option>
        </select></label>
        <label>Graphics <select aria-label="Graphics" value={quality} onChange={event=>setQuality(event.target.value as Quality)}>
          <option value="auto">Auto</option><option value="high">High</option><option value="lite">Reduced 3D</option>
        </select></label>
      </div>
      <div className="controls"><button className="primary play-cta" onClick={()=>open(true)}>Play</button>
        <button onClick={()=>open(false)}>Gear and missions</button></div>
      <details><summary>Controls and modes</summary>
        <ul className="sprint-guide">{Object.entries(inputs).map(([action,label])=><li key={action}>
          <svg viewBox="0 0 54 44" aria-hidden="true">
            <circle cx={action==='left'?20:action==='right'?34:27} cy={action==='slide'?21:11} r="5"/>
            <path d={{left:'M20 17L27 28L18 41M27 28L38 37M24 21L11 28M24 21L36 25',
              right:'M34 17L27 28L36 41M27 28L16 37M30 21L43 28M30 21L18 25',
              slide:'M27 27L23 31L34 34L38 41M23 31L14 38M24 29L37 26',
              jump:'M27 17V28L20 41M27 28L34 41M27 21L16 19L13 8M27 21L38 19L41 8'}[action]}/>
          </svg><strong>{label}</strong></li>)}</ul>
        <p>Raise both wrists above your shoulders to jump in-game. Keep your feet on the floor.</p>
        <div className="controls">{import.meta.env.VITE_PRIVATE_DUEL_VALIDATION==='true'&&<>
          <a className="button" href="#duel?activity=obstacle-run-v1">Private Duel</a>
          <a className="button" href="#duel?activity=obstacle-duel-v1">Tactical Duel</a>
          {import.meta.env.VITE_LIVE_RIVAL_VALIDATION==='true'&&<a className="button" href="#rival?activity=obstacle-run-v1">Live Rival</a>}
        </>}<button onClick={fallback}>Lightweight Obstacle Run</button></div>
      </details>
    </div><ArcadeCover/></section>}

    <section className={preparing?'preview-set game-entry-preview sprint-setup':'sprint-camera'} hidden={!preparing&&(!opened||input!=='motion'||!tracking||!preview)}>
      <div className="squat-preview"><video ref={video} muted playsInline/></div>
      {preparing&&<Preparation loaded={!/permission|loading/i.test(status)} waiting={status.includes('permission')}
        tracking={tracking} ready={false} guide="Stand with both feet in view." cue={status} mode="play" busy={false} duel={false}
        back={exit} sound={sound} toggleSound={toggleSound}/>}
    </section>
    {opened&&<section className="sprint-stage" hidden={preparing||!!error||!!graphicsError} aria-label="Obstacle Run 3D">
      {loading&&<p className="notice-panel" role="status">Loading 3D game…</p>}
      <iframe ref={iframe} src="/sprint/index.html" title="Obstacle Run 3D game" allow="camera 'none'; microphone 'none'" />
      {lost&&<div className="sprint-loss"><h2>Tracking paused</h2><p>Return to center with both feet visible to resume.</p></div>}
      <p className="sprint-cue" role="status">{cue}</p>
      <div className="controls sprint-toolbar">
        <span className="chip">{input==='motion'?'Motion · Unranked':input==='touch'?'Touch · Unranked':'Keyboard · Unranked'}</span>
        {input==='motion'&&<><span>{warning||'Step to move · Duck to slide · Both hands up to jump'}</span><button onClick={()=>setPreview(v=>!v)}>{preview?'Hide camera':'Show camera'}</button></>}
        <button aria-pressed={sound} onClick={toggleSound}>Sound {sound?'on':'off'}</button><button onClick={exit}>Exit</button>
      </div>
    </section>}
    {error&&<CameraRecovery error={error} retry={startCamera} back={exit}/>}
    {graphicsError&&<section className="notice-panel"><h2>3D graphics unavailable</h2><p>{graphicsError}</p>
      <div className="controls"><button className="primary" onClick={()=>{exit();fallback();}}>Play lightweight Obstacle Run</button>
      <button onClick={()=>{exit();setGraphicsError('');}}>Back</button></div></section>}
    {opened&&advanced&&<><p>3D frame rate: {fps||'waiting'}</p><MovementDiagnostics read={()=>detector.current.tracker.diagnostics()}/></>}
  </main></>;
}
