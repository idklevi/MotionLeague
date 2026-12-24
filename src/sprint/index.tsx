import {CasualResult,casualHref,useCasualScore} from '../casual';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {Arcade} from '../arcade';
import {ArcadeCover} from '../arcade-art';
import {ArenaAudio} from '../arena-audio';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from '../audio-preferences';
import {RunnerCamera} from './runner-camera';
import {cameraAdvanced,cameraCpu,CameraRecovery,IntroFacts,Preparation,PreviewGuide} from '../game-entry';
import {ResultTicket} from '../results';
import {MovementDiagnostics} from '../movement-diagnostics';
import {ScoreFeedback,ScoreValue,useScoreFeedback} from '../score-feedback';
import {RunnerOverlay} from './runner-overlay';
import {SprintMotion,type RunnerAction} from './motion';
import {SprintDialog,SprintPanel,titles,type Panel,type Profile} from './panels';
import './style.css';

type Input='motion'|'low-impact'|'keyboard'|'touch';
type Quality='auto'|'high'|'lite';
type Phase='menu'|'setup'|'practice'|'countdown'|'run'|'paused'|'result';
type Bridge={configure(input:Input,graphics:Quality):void;start():void;move(action:RunnerAction):boolean;pause():void;
  resume():void;focus():void;dispose():void;menu():void;profile():Profile;progress(panel:Panel,id?:string):string};
type Stats={score:number;coins:number;multiplier:number;word:{word:string;collected:string[]}};
type Result={score:number;coins:number;distance:number;best:number;record:boolean};
const actions:Record<RunnerAction,string>={left:'Step left',right:'Step right',slide:'Duck',jump:'Hop'};
const gear:Panel[]=['skins','boards','theme','achievement','help'];
const inputs:[Input,string,string][]=[['motion','Full motion','Step, duck and hop'],['low-impact','Low impact','Feet stay down'],['keyboard','Keyboard','Arrow keys'],['touch','Touch','Swipe']];
const audioCues={jump:'start',slide:'counter',coin:'rep',power:'ready',collision:'miss',reward:'record',move:'opponent'} as const;
function HudButton({label,icon,act,pressed,disabled}:{label:string;icon:string;act:()=>void;pressed?:boolean;disabled?:boolean}) {
  return <button className="hud-button" aria-label={label} title={label} aria-pressed={pressed} disabled={disabled} onClick={act}>
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={icon}/></svg></button>;
}
const motionInput=(input:Input)=>input==='motion'||input==='low-impact';

export default function Sprint({chrome}:{chrome:ReactNode}) {
  const [fallback,setFallback]=useState(new URLSearchParams(location.hash.split('?')[1]).has('classic'));
  return fallback?<Arcade chrome={chrome}/>:<SprintRun chrome={chrome} fallback={()=>setFallback(true)}/>;
}

function SprintRun({chrome,fallback}:{chrome:ReactNode;fallback:()=>void}) {
  const [input,setInput]=useState<Input>('motion');
  const [quality,setQuality]=useState<Quality>('auto');
  const [loaded,setLoaded]=useState(false);
  const [opened,setOpened]=useState(false);
  const [phase,setPhase]=useState<Phase>('menu');
  const [panel,setPanel]=useState<Panel>();
  const [profile,setProfile]=useState<Profile>();
  const [notice,setNotice]=useState('');
  const [result,setResult]=useState<Result>();
  const [stats,setStats]=useState<Stats>();
  const [part,setPart]=useState(0);
  const [preview,setPreview]=useState(true);
  const [skeleton,setSkeleton]=useState(true);
  const [tracking,setTracking]=useState(false);
  const [lost,setLost]=useState(false);
  const [status,setStatus]=useState('Camera off');
  const [error,setError]=useState('');
  const [graphicsError,setGraphicsError]=useState('');
  const [fps,setFps]=useState(0);
  const [download,setDownload]=useState(0);
  const [cue,setCue]=useState('');
  const [warning,setWarning]=useState('');
  const [count,setCount]=useState(3);
  const [go,setGo]=useState(false);
  const [checks,setChecks]=useState<RunnerAction[]>([]);
  const prefs=useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences);
  const sound=prefs.enabled&&!prefs.muted;
  const audio=useRef(new ArenaAudio());
  const feedback=useScoreFeedback();
  const casual=useCasualScore(()=>{ if (feedback.emit('casual-record','record')) audio.current.feedback('record'); });
  const eventId=useRef(0);
  const iframe=useRef<HTMLIFrameElement>(null);
  const video=useRef<HTMLVideoElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const overlay=useRef<RunnerOverlay | undefined>(undefined);
  const camera=useRef<RunnerCamera | undefined>(undefined);
  const bridge=useRef<Bridge | undefined>(undefined);
  const [initialDetector]=useState(()=>new SprintMotion());
  const detector=useRef(initialDetector);
  const lastAction=useRef<Record<string,unknown>>({});
  const selection=useRef({input,quality});
  selection.current={input,quality};
  const gamePhase=useRef<Phase>('menu');
  const target=useRef<'run'|'practice' | undefined>(undefined);
  const lastSeen=useRef(-Infinity), interrupted=useRef(false);
  const countdown=useRef<number | undefined>(undefined), cueTimer=useRef<number | undefined>(undefined), goTimer=useRef<number | undefined>(undefined);
  const ready=useRef(false);
  const advanced=cameraAdvanced();
  const showOverlay=useRef(true);
  showOverlay.current=skeleton&&(phase==='setup'||phase==='practice'||preview);

  function phaseTo(value:Phase){gamePhase.current=value;setPhase(value);}
  function refresh(){if(bridge.current)setProfile(bridge.current.profile());}
  function unlock(){if(getAudioPreferences().enabled)void audio.current.enable();}
  function toggleSound(){updateAudioPreferences({enabled:!sound,muted:false});unlock();}
  function freeTimers(){
    clearInterval(countdown.current);clearTimeout(cueTimer.current);clearTimeout(goTimer.current);
    countdown.current=cueTimer.current=goTimer.current=undefined;
    setGo(false);
  }
  const stopCamera=useCallback(()=>{
    camera.current?.stop();camera.current=undefined;
    overlay.current?.clear();
    lastSeen.current=-Infinity;interrupted.current=false;ready.current=false;
    setLost(false);setTracking(false);setStatus('Camera off');
  },[]);
  function menu(){
    freeTimers();stopCamera();target.current=undefined;setError('');
    bridge.current?.menu();audio.current.setTheme(undefined);phaseTo('menu');refresh();
  }
  function start(){
    const runner=bridge.current;
    if(!runner||!target.current||(motionInput(selection.current.input)&&!ready.current))return;
    const next=target.current;
    target.current=undefined;
    if(next==='practice'){phaseTo('practice');return;}
    clearInterval(countdown.current);
    phaseTo('countdown');
    let remaining=3;
    setCount(remaining);audio.current.feedback('countdown');
    // A timer exists only once both the game and the camera are ready.
    countdown.current=window.setInterval(()=>{
      if(motionInput(selection.current.input)&&performance.now()-lastSeen.current>250){remaining=3;setCount(3);return;}
      if(--remaining>0){setCount(remaining);audio.current.feedback('countdown');return;}
      clearInterval(countdown.current);
      detector.current.prepareRun();
      phaseTo('run');setGo(true);goTimer.current=window.setTimeout(()=>setGo(false),650);setWarning('');setStats(undefined);setResult(undefined);feedback.clear();
      // v2 is the denser course. Its scores never join the v1 boards.
      casual.start('casual-runner-standard-'+selection.current.input+'-v2');
      runner.start();audio.current.setTheme('arcade');audio.current.feedback('start');
      if(selection.current.input==='keyboard')runner.focus();
    },1000);
  }
  function startCamera(){
    if(!video.current)return;
    stopCamera();
    detector.current=new SprintMotion(selection.current.input==='low-impact');
    phaseTo('setup');setError('');setStatus('Waiting for camera permission');
    const device=camera.current=new RunnerCamera(video.current);
    if(canvas.current)overlay.current=new RunnerOverlay(canvas.current);
    void device.start(cameraCpu(),(frame,inference)=>{
      const now=performance.now();
      const {current:motion}=detector;
      const movements=motion.observe(frame,now,['run','practice'].includes(gamePhase.current)&&!interrupted.current);
      const visible=motion.visible;
      if(visible)lastSeen.current=now;
      if(showOverlay.current&&now-frame.time<=150)overlay.current?.draw(frame);else overlay.current?.clear();
      setTracking(visible);setStatus(motion.message);setPart(motion.progress);
      ready.current=motion.ready;
      if(ready.current){
        if(gamePhase.current==='setup')start();
        if(interrupted.current){
          interrupted.current=false;setLost(false);bridge.current?.resume();audio.current.setTheme('arcade');
        }
      }
      for(const action of movements){
        const dispatchedAt=performance.now();
        const practice=gamePhase.current==='practice';
        const accepted=practice||!!bridge.current?.move(action);
        lastAction.current={action,accepted,inferenceMs:inference,recognitionMs:dispatchedAt-now,
          dispatchMs:performance.now()-dispatchedAt,callbackAgeMs:now-frame.time};
        if(practice)setChecks(value=>value.includes(action)?value:[...value,action]);
        if(accepted){
          setCue(({left:'LEFT',right:'RIGHT',slide:'DUCK',jump:'JUMP'})[action]);
          clearTimeout(cueTimer.current);cueTimer.current=window.setTimeout(()=>setCue(''),700);
        }
      }
    },message=>{
      if(['GPU','CPU','Loading pose model','Waiting for camera permission','GPU failed. Loading CPU fallback'].includes(message))setStatus(message);
      else{stopCamera();setError(message);}
    });
  }
  function play(next:'run'|'practice'='run'){
    unlock();freeTimers();setPanel(undefined);setNotice('');setGraphicsError('');
    if(next==='practice')setChecks([]);
    target.current=next;
    bridge.current?.configure(input,quality);
    setOpened(true);
    if(motionInput(input))startCamera();
    else{phaseTo('setup');start();}
  }
  function openPanel(next:Panel){
    if(next!=='settings'&&next!=='help')setOpened(true);
    setNotice('');refresh();setPanel(next);
  }
  function progress(action:Panel,id?:string){
    unlock();
    const message=bridge.current?.progress(action,id);
    setNotice(message??'');
    refresh();
  }

  useEffect(()=>{
    if(!opened)return;
    const receive=(event:MessageEvent)=>{
      if(event.origin!==location.origin||event.source!==iframe.current?.contentWindow||event.data?.source!=='motionleague-sprint')return;
      const detail=event.data.detail;
      switch(event.data.type){
        case 'progress':setDownload(Math.round(Number(detail)*100));waitForBoot();break;
        case 'ready':{
          const child=iframe.current?.contentWindow as (Window&{sprintHost?:Bridge})|null;
          bridge.current=child?.sprintHost;
          bridge.current?.configure(selection.current.input,selection.current.quality);
          setLoaded(true);refresh();start();break;
        }
        case 'stats': setStats(detail);break;
        case 'coin': feedback.emit(String(eventId.current++),'points',false,detail*10);break;
        case 'dodge': setCue('NICE DODGE');clearTimeout(cueTimer.current);
          cueTimer.current=window.setTimeout(()=>setCue(''),700);audio.current.feedback('obstacle');break;
        case 'sound':{
          const kind=audioCues[detail as keyof typeof audioCues];
          if(kind)audio.current.feedback(kind);
          break;
        }
        case 'state':
          if(detail.state==='PAUSED'&&gamePhase.current==='run'&&!interrupted.current){
            phaseTo('paused');audio.current.setTheme(undefined);
          }
          else if(detail.state==='PLAYING'&&gamePhase.current==='paused'){phaseTo('run');audio.current.setTheme('arcade');}
          break;
        case 'bonus': feedback.emit(String(eventId.current++),'points',false,Number(detail));break;
        case 'result':
          casual.finish(detail.score,{distance:Math.floor(detail.distance),coins:detail.coins});
          phaseTo('result');setResult(detail);refresh();stopCamera();audio.current.setTheme(undefined);
          feedback.clear();
          if(detail.record){feedback.emit(String(eventId.current++),'record');audio.current.feedback('record');}
          else audio.current.feedback('finish');
          break;
        case 'error': setGraphicsError(String(detail));freeTimers();stopCamera();break;
        case 'warning':setWarning(String(detail));break;
        case 'fps':if(advanced)setFps(Number(detail));break;
      }
    };
    function interrupt(){
      if(!motionInput(selection.current.input)||gamePhase.current!=='run'||!camera.current||interrupted.current)return;
      interrupted.current=true;detector.current.reset();bridge.current?.pause();audio.current.setTheme(undefined);setLost(true);
    }
    const heartbeat=window.setInterval(()=>{if(performance.now()-lastSeen.current>800)interrupt();},200);
    const visibility=()=>{if(document.hidden&&gamePhase.current==='run'){
      if(motionInput(selection.current.input))interrupt();else bridge.current?.pause();
    }};
    // Each download step restarts the wait, so a slow connection is not reported as a failure.
    let boot=0;
    function waitForBoot(){
      clearTimeout(boot);
      boot=window.setTimeout(()=>{if(!bridge.current){setGraphicsError('The 3D game could not finish loading.');freeTimers();stopCamera();}},15000);
    }
    waitForBoot();
    window.addEventListener('message',receive);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      window.removeEventListener('message',receive);document.removeEventListener('visibilitychange',visibility);
      clearInterval(heartbeat);clearTimeout(boot);freeTimers();camera.current?.stop();bridge.current?.dispose();audio.current.close();
    };
  },[opened]);

  const setup=phase==='setup'&&motionInput(input);
  const stage=phase!=='menu'&&!setup&&phase!=='practice'&&!graphicsError&&!error;
  const live=opened&&stage;
  const moves=(['left','right','slide','jump'] as const).map(action=><li key={action} data-done={checks.includes(action)&&phase==='practice'||undefined}>
      <svg viewBox="0 0 54 44" aria-hidden="true"><circle cx={action==='left'?20:action==='right'?34:27} cy={action==='slide'?21:11} r="5"/>
        <path d={{left:'M20 17L27 28L18 41M27 28L38 37M24 21L11 28M24 21L36 25',
          right:'M34 17L27 28L36 41M27 28L16 37M30 21L43 28M30 21L18 25',
          slide:'M27 27L23 31L34 34L38 41M23 31L14 38M24 29L37 26',
          jump:input==='low-impact'?'M27 17V28L20 41M27 28L34 41M27 21L16 19L13 8M27 21L38 19L41 8':'M27 17V27L19 35L14 30M27 27L35 35L40 30M27 21L16 25M27 21L38 25'}[action]}/>
      </svg><strong>{action==='jump'&&input==='low-impact'?'Raise both hands':actions[action]}{phase==='practice'&&checks.includes(action)?' ✓':''}</strong></li>);
  const instructions=!motionInput(input)?<table className="sprint-keys"><tbody>{(input==='keyboard'?
      [['← →','Change lane'],['↑','Jump'],['↓','Slide'],['H','Hoverboard']]:
      [['Swipe left or right','Change lane'],['Swipe up','Jump'],['Swipe down','Slide'],['Double tap','Hoverboard']]).map(([key,action])=>
      <tr key={key}><th scope="row"><kbd>{key}</kbd></th><td>{action}</td></tr>)}</tbody></table>:<>
    <ul className="sprint-guide">{moves}</ul>
    <p>{input==='low-impact'?'Keep your feet down. Raise both hands to jump.':
      'Stay in place while the runner moves forward. Leave clear space around you and above your head.'}</p></>;
  return <>{!live&&!setup&&phase!=='practice'&&chrome}<main className={live?'sprint sprint-live':setup||phase==='practice'?'game-preparing sprint':'wrap challenge sprint'} tabIndex={-1}>
    {phase==='menu'&&!graphicsError&&<section className="challenge-intro arcade-intro sprint-intro"><div>
      <a href="#arcade">← Motion Arcade</a><h1>Obstacle Run</h1>
      <p>Run the tracks, dodge trains and collect coins.</p>
      <IntroFacts items={['Endless run','Casual score',...(motionInput(input)?['Upper body in view']:[])]}/>
      <fieldset className="input-choice"><legend>How do you want to play?</legend>{inputs.map(([value,name,detail])=><label key={value}>
        <input type="radio" name="runner-input" value={value} checked={input===value} onChange={()=>{setInput(value);bridge.current?.configure(value,quality);refresh();}}/>
        <strong>{name}</strong><span>{detail}</span></label>)}</fieldset>
      <div className="controls"><button className="primary play-cta" onClick={()=>play()}>Play</button>
        {motionInput(input)&&<button onClick={()=>play('practice')}>Practice moves</button>}</div>
      <div className="sprint-gear" role="group" aria-label="Customise">{gear.map(item=><button className="quiet" key={item} onClick={()=>openPanel(item)}>{titles[item]}</button>)}</div>
      <details><summary>More options</summary>
        <label className="sprint-quality">Graphics <select aria-label="Graphics" value={quality} onChange={event=>setQuality(event.target.value as Quality)}>
          <option value="auto">Auto</option><option value="high">High</option><option value="lite">Lite</option>
        </select></label>
        <div className="controls"><button className="quiet" onClick={()=>openPanel('settings')}>Sound</button>{import.meta.env.VITE_PRIVATE_DUEL_VALIDATION==='true'&&<>
          <a className="button quiet" href="#duel?activity=obstacle-run-v1">Private Duel</a><a className="button quiet" href="#duel?activity=obstacle-duel-v1">Tactical Duel</a>
          {import.meta.env.VITE_LIVE_RIVAL_VALIDATION==='true'&&<a className="button quiet" href="#rival?activity=obstacle-run-v1">Live Rival</a>}
        </>}<button className="quiet" onClick={fallback}>Lightweight 2D version</button></div>
      </details>
    </div><ArcadeCover/></section>}

    <section className={setup||phase==='practice'?'preview-set game-entry-preview sprint-setup':'sprint-camera'}
      hidden={!setup&&phase!=='practice'&&(!stage||!motionInput(input)||!tracking||!preview||phase==='result')}>
      <div className="squat-preview"><video ref={video} muted playsInline/><canvas ref={canvas} hidden={!skeleton} aria-hidden="true"/>
        {setup&&<PreviewGuide live={!/permission/.test(status)} waiting={status.includes('permission')} tracking={tracking} ready={false} stance="upper"/>}</div>
      {setup&&<Preparation loaded={!/permission|loading/i.test(status)} waiting={status.includes('permission')} part={part}
        tracking={tracking} ready={tracking&&part>=1} guide="Keep your shoulders and hips in view, with clear space above your head."
        cue={status} mode={target.current==='practice'?'practice':'play'} busy={!loaded&&part>=1} duel={false} back={menu} sound={sound} toggleSound={toggleSound}/>}
      {phase==='practice'&&<div className="preparation-panel"><p className="preparation-kicker chip">Practice</p><h2 className="setup-status" role="status" data-state={checks.length===4?'ready':'hold'}>
          {checks.length===4?'All four moves work.':'Try each move.'}</h2>
        <ul className="sprint-guide" aria-label="Detected movements">{moves}</ul>
        <div className="controls setup-actions"><button className="primary" onClick={()=>{target.current='run';start();}}>Start run</button><button className="quiet" onClick={menu}>Back</button></div>
      </div>}
    </section>

    {opened&&<section className="sprint-stage" data-phase={phase} hidden={!stage} aria-label="Obstacle Run 3D">
      <iframe ref={iframe} src="/sprint/index.html" title="Obstacle Run 3D viewport" allow="camera 'none'; microphone 'none'"/>
      {phase==='setup'&&!loaded&&<p className="sprint-loading" role="status"><span className="entry-loader" aria-hidden="true"/> Loading 3D game…{download>0&&` ${download}%`}</p>}
      {['countdown','run','paused'].includes(phase)&&<div className="sprint-hud">
        <div className="sprint-score"><span>Score</span><ScoreValue value={stats?.score??0}/></div>
        <div className="sprint-chips"><span className="chip sprint-coins"><i aria-hidden="true"/><span className="sr-only">Coins </span><ScoreValue value={stats?.coins??0}/></span>
          {stats?.multiplier===2&&<span className="chip sprint-double">2× score</span>}
          {motionInput(input)&&!tracking&&<span className="chip warning">Find the camera</span>}</div>
        <div className="sprint-toolbar">
          {motionInput(input)&&<HudButton label={preview?'Hide camera':'Show camera'} pressed={preview} act={()=>setPreview(v=>!v)} icon="M3 8h11v9H3Zm11 3 7-4v11l-7-4"/>}
          <HudButton label={sound?'Sound on':'Sound off'} pressed={sound} act={toggleSound} icon={sound?'M4 9h4l5-4v14l-5-4H4Zm12 0q3 3 0 6m2.500-9q6 6 0 12':'M4 9h4l5-4v14l-5-4H4Zm12 1 5 5m0-5-5 5'}/>
          <HudButton label="Pause" act={()=>bridge.current?.pause()} disabled={phase!=='run'} icon="M8 5v14M16 5v14"/>
          <HudButton label="Exit" act={menu} icon="M6 6l12 12M18 6 6 18"/></div>
      </div>}
      {(phase==='countdown'||phase==='run'&&go)&&<div className="sprint-transition" role="status"
        aria-label={phase==='countdown'?'Starting in '+count:'Go'}>
        <span key={phase==='countdown'?count:'go'} className={phase==='run'?'sprint-count sprint-go':'sprint-count'}>
          {phase==='countdown'?count:'GO!'}</span>
      </div>}
      {lost&&<div className="sprint-loss"><h2>Step into view</h2><p>Run paused. It resumes when your upper body is visible.</p><button className="quiet" onClick={menu}>Exit run</button></div>}
      {phase==='run'&&!lost&&<><div className="sprint-events"><ScoreFeedback events={feedback.events}/></div>
        <p className="sprint-cue" role="status">{warning||cue}</p>
        {stats?.word&&stats.word.collected.length>0&&<span className="chip sprint-word" role="img" aria-label={`Word hunt: ${stats.word.collected.length} of ${stats.word.word.length} letters`}>
          {stats.word.word.split('').map((letter,index)=><b key={index} data-found={stats.word.collected.includes(letter)||undefined}>{letter}</b>)}</span>}</>}
      {phase==='paused'&&<SprintDialog title="Run paused" close={()=>bridge.current?.resume()}>
        <dl className="result-facts"><div><dt>Score</dt><dd>{(stats?.score??0).toLocaleString()}</dd></div><div><dt>Coins</dt><dd>{stats?.coins??0}</dd></div></dl>
        <div className="result-actions"><button className="primary" onClick={()=>bridge.current?.resume()} autoFocus>Resume</button>
          <button className="quiet" aria-pressed={sound} onClick={toggleSound}>Sound {sound?'on':'off'}</button><button className="quiet" onClick={menu}>Exit run</button></div>
      </SprintDialog>}
      {phase==='result'&&result&&<ResultTicket className="sprint-results" label="Run results" title="Run complete" chip={inputs.find(([value])=>value===input)![1]}
        score={result.score.toLocaleString()} unit={result.record?'your best score yet':'points'}
        record={result.record&&<p className="record-ribbon" role="status">New record!</p>}
        facts={[['Distance',result.distance.toLocaleString()+' m'],['Coins',result.coins.toLocaleString()],['Personal best',result.best.toLocaleString()]]}
        actions={<><button className="primary" onClick={()=>play()}>Play again</button><button onClick={menu}>Return to menu</button>
          <a className="button quiet" href={casualHref('obstacles',casual.result?.rule)}>Leaderboard</a></>}>
        <CasualResult result={casual.result} game="obstacles"/>
      </ResultTicket>}
    </section>}
    {panel&&<SprintPanel panel={panel} profile={profile} notice={notice} act={progress} close={()=>setPanel(undefined)}>{instructions}</SprintPanel>}
    {error&&<CameraRecovery error={error} retry={startCamera} back={menu}/>}
    {graphicsError&&<section className="notice-panel wrap"><h2>3D graphics unavailable</h2><p>{graphicsError}</p>
      <div className="controls"><button className="primary" onClick={fallback}>Play lightweight Obstacle Run</button>
      <button onClick={()=>{menu();setGraphicsError('');setOpened(false);setLoaded(false);bridge.current=undefined;}}>Back</button></div></section>}
    {opened&&advanced&&<div className="controls"><label><input type="checkbox" checked={skeleton} onChange={e=>setSkeleton(e.target.checked)}/> Show skeleton</label>
      <span>3D frame rate: {fps||'waiting'}</span><MovementDiagnostics read={()=>({...detector.current.diagnostics(),lastAction:lastAction.current})}/></div>}
  </main></>;
}
