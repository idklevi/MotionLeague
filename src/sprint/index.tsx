import {CasualResult,useCasualScore} from '../casual';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {Arcade} from '../arcade';
import {ArcadeCover} from '../arcade-art';
import {ArenaAudio} from '../arena-audio';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from '../audio-preferences';
import {RunnerCamera} from './runner-camera';
import {cameraAdvanced,cameraCpu,CameraRecovery,Preparation} from '../game-entry';
import {MovementDiagnostics} from '../movement-diagnostics';
import {ScoreFeedback,ScoreValue,useScoreFeedback} from '../score-feedback';
import {RunnerOverlay} from './runner-overlay';
import {SprintMotion,type RunnerAction} from './motion';
import {SprintDialog,SprintPanel,titles,type Panel,type Profile} from './panels';
import './style.css';

type Input='motion'|'low-impact'|'keyboard'|'touch';
type Quality='auto'|'high'|'lite';
type Phase='menu'|'setup'|'practice'|'countdown'|'run'|'paused'|'revive'|'result';
type Bridge={configure(input:Input,graphics:Quality):void;start(revive?:boolean):void;holdRevive():void;move(action:RunnerAction):boolean;pause():void;
  resume():void;focus():void;dispose():void;skipRevive():void;menu():void;profile():Profile;progress(panel:Panel,id?:string):string};
type Stats={score:number;coins:number;multiplier:number;word:{word:string;collected:string[]}};
type Result={score:number;coins:number;distance:number;best:number;record:boolean;cost:number};
const actions:Record<RunnerAction,string>={left:'Step left',right:'Step right',slide:'Duck',jump:'Hop'};
const gear:Panel[]=['skins','boards','theme','upgrade','mission','achievement','daily','spin','mystery'];
const audioCues={jump:'start',slide:'counter',coin:'rep',power:'ready',collision:'miss',reward:'record',move:'opponent'} as const;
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
  const [reviveCost,setReviveCost]=useState(2);
  const [preview,setPreview]=useState(true);
  const [skeleton,setSkeleton]=useState(true);
  const [tracking,setTracking]=useState(false);
  const [lost,setLost]=useState(false);
  const [status,setStatus]=useState('Camera off');
  const [error,setError]=useState('');
  const [graphicsError,setGraphicsError]=useState('');
  const [fps,setFps]=useState(0);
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
  const target=useRef<'run'|'practice'|'revive' | undefined>(undefined);
  const lastSeen=useRef(-Infinity), interrupted=useRef(false);
  const countdown=useRef<number | undefined>(undefined), cueTimer=useRef<number | undefined>(undefined), goTimer=useRef<number | undefined>(undefined), reviveTimer=useRef<number | undefined>(undefined);
  const ready=useRef(false);
  const advanced=cameraAdvanced();
  const showOverlay=useRef(true);
  showOverlay.current=skeleton&&(phase==='setup'||phase==='practice'||preview);

  function phaseTo(value:Phase){gamePhase.current=value;setPhase(value);}
  function refresh(){if(bridge.current)setProfile(bridge.current.profile());}
  function unlock(){if(getAudioPreferences().enabled)void audio.current.enable();}
  function toggleSound(){updateAudioPreferences({enabled:!sound,muted:false});unlock();}
  function freeTimers(){
    clearInterval(countdown.current);clearTimeout(cueTimer.current);clearTimeout(reviveTimer.current);clearTimeout(goTimer.current);
    countdown.current=cueTimer.current=goTimer.current=reviveTimer.current=undefined;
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
      const upgraded=runner.profile().upgrades.some(item=>item.level>0);
      const mode=next==='revive'?(upgraded?'revived-upgraded':'revived'):(upgraded?'upgraded':'standard');
      casual.start('casual-runner-'+mode+'-'+selection.current.input+'-v1');
      runner.start(next==='revive');audio.current.setTheme('arcade');audio.current.feedback('start');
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
      setTracking(visible);setStatus(motion.message);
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
  function play(next:'run'|'practice'|'revive'='run'){
    unlock();freeTimers();setPanel(undefined);setNotice('');setGraphicsError('');
    if(next==='practice')setChecks([]);
    target.current=next;
    if(next==='revive')bridge.current?.holdRevive();
    else bridge.current?.configure(input,quality);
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
        case 'revive':
          phaseTo('revive');setReviveCost(detail.cost);audio.current.setTheme(undefined);
          refresh();
          if(motionInput(selection.current.input))stopCamera();
          break;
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
    const boot=window.setTimeout(()=>{if(!bridge.current){setGraphicsError('The 3D game could not finish loading.');freeTimers();stopCamera();}},15000);
    window.addEventListener('message',receive);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      window.removeEventListener('message',receive);document.removeEventListener('visibilitychange',visibility);
      clearInterval(heartbeat);clearTimeout(boot);freeTimers();camera.current?.stop();bridge.current?.dispose();audio.current.close();
    };
  },[opened]);

  const setup=phase==='setup'&&motionInput(input);
  const stage=phase!=='menu'&&!setup&&phase!=='practice'&&!graphicsError&&!error;
  const instructions=!motionInput(input)?<p>{input==='keyboard'?'Use the arrow keys to change lanes, jump and slide.':'Swipe left or right to change lanes. Swipe up to jump or down to slide.'}</p>:<>
    <ul className="sprint-guide">{(['left','right','slide','jump'] as const).map(action=><li key={action}>
      <svg viewBox="0 0 54 44" aria-hidden="true"><circle cx={action==='left'?20:action==='right'?34:27} cy={action==='slide'?21:11} r="5"/>
        <path d={{left:'M20 17L27 28L18 41M27 28L38 37M24 21L11 28M24 21L36 25',
          right:'M34 17L27 28L36 41M27 28L16 37M30 21L43 28M30 21L18 25',
          slide:'M27 27L23 31L34 34L38 41M23 31L14 38M24 29L37 26',
          jump:input==='low-impact'?'M27 17V28L20 41M27 28L34 41M27 21L16 19L13 8M27 21L38 19L41 8':'M27 17V27L19 35L14 30M27 27L35 35L40 30M27 21L16 25M27 21L38 25'}[action]}/>
      </svg><strong>{action==='jump'&&input==='low-impact'?'Raise both hands':actions[action]}</strong></li>)}</ul>
    <p>{input==='low-impact'?'Keep your feet down. Raise both hands to jump in this low-impact mode.':
      'Move sideways, crouch or make a small hop. Stay in place as the runner moves forward. Use a clear space with safe headroom.'}</p>
    <p>Keyboard uses arrows and H for a hoverboard. Touch uses swipes and a double tap for a hoverboard.</p></>;
  async function share(){
    if(!result)return;
    const text=`MotionLeague Obstacle Run · ${result.score} points · ${result.distance} m · Casual ${input}`;
    try{
      if(navigator.share)await navigator.share({text});
      else{await navigator.clipboard.writeText(text);setNotice('Score copied');}
    }catch{setNotice('Score sharing was cancelled or is unavailable.');}
  }

  return <>{chrome}<main className="wrap challenge sprint" tabIndex={-1}>
    {phase==='menu'&&!graphicsError&&<section className="challenge-intro arcade-intro"><div>
      <a href="#arcade">← Motion Arcade</a><h1>Obstacle Run</h1>
      <p>Run the tracks, dodge trains and collect coins.</p><p className="entry-mode">Casual solo · Unranked</p>
      <div className="controls sprint-options">
        <label>Input <select aria-label="Input" value={input} onChange={event=>{const value=event.target.value as Input;setInput(value);bridge.current?.configure(value,quality);refresh();}}>
          <option value="motion">Physical motion</option><option value="low-impact">Low-impact motion</option>
          <option value="keyboard">Casual keyboard</option><option value="touch">Casual touch</option>
        </select></label>
        <label>Graphics <select aria-label="Graphics" value={quality} onChange={event=>setQuality(event.target.value as Quality)}>
          <option value="auto">Auto</option><option value="high">High</option><option value="lite">Reduced 3D</option>
        </select></label>
      </div>
      <div className="controls"><button className="primary play-cta" onClick={()=>play()}>Play</button>
        {motionInput(input)&&<button onClick={()=>play('practice')}>Practice moves</button>}
        <button onClick={()=>openPanel('help')}>Controls</button></div>
      <details><summary>Gear, progression and modes</summary>
        <div className="controls sprint-options">{gear.map(item=><button key={item} onClick={()=>openPanel(item)}>{titles[item]}</button>)}
          <button onClick={()=>openPanel('settings')}>Settings</button></div>
        <div className="controls">{import.meta.env.VITE_PRIVATE_DUEL_VALIDATION==='true'&&<>
          <a className="button" href="#duel?activity=obstacle-run-v1">Private Duel</a><a className="button" href="#duel?activity=obstacle-duel-v1">Tactical Duel</a>
          {import.meta.env.VITE_LIVE_RIVAL_VALIDATION==='true'&&<a className="button" href="#rival?activity=obstacle-run-v1">Live Rival</a>}
        </>}<button onClick={fallback}>Lightweight Obstacle Run</button></div>
      </details>
    </div><ArcadeCover/></section>}

    <section className={setup||phase==='practice'?'preview-set game-entry-preview sprint-setup':'sprint-camera'}
      hidden={!setup&&phase!=='practice'&&(!stage||!motionInput(input)||!tracking||!preview||phase==='result')}>
      <div className="squat-preview"><video ref={video} muted playsInline/><canvas ref={canvas} hidden={!skeleton} aria-hidden="true"/></div>
      {setup&&<Preparation loaded={!/permission|loading/i.test(status)} waiting={status.includes('permission')}
        tracking={tracking} ready={false} guide="Keep shoulders and hips visible. Use a clear space with room above your head."
        cue={status} mode="play" busy={false} duel={false} back={menu} sound={sound} toggleSound={toggleSound}>
        <p>Keep shoulders and hips visible. Clear space around you and above your head.</p>
      </Preparation>}
      {phase==='practice'&&<div className="preparation-panel"><h2>Practice moves</h2>{instructions}
        <ul className="sprint-practice" aria-label="Detected movements">{(['left','right','jump','slide'] as const).map(action=>
          <li className="chip" key={action}>{action==='jump'&&input==='low-impact'?'Raise both hands':actions[action]}{checks.includes(action)?' ✓':''}</li>)}</ul>
        <div className="controls"><button className="primary" onClick={()=>{target.current='run';start();}}>Start run</button><button onClick={menu}>Back</button></div>
      </div>}
    </section>

    {opened&&<section className="sprint-stage" data-phase={phase} hidden={!stage} aria-label="Obstacle Run 3D">
      <iframe ref={iframe} src="/sprint/index.html" title="Obstacle Run 3D viewport" allow="camera 'none'; microphone 'none'"/>
      {phase==='setup'&&!loaded&&<p className="sprint-loading" role="status"><span className="entry-loader" aria-hidden="true"/> Loading 3D game…</p>}
      {['countdown','run','paused','revive'].includes(phase)&&<div className="sprint-hud">
        <div className="game-hud"><div><span>SCORE</span><ScoreValue value={stats?.score??0}/></div>
          {motionInput(input)&&<span className={'chip '+(tracking?'tracking':'warning')}>{tracking?'Body detected':'Tracking unavailable'}</span>}
          <div><span>COINS</span><ScoreValue value={stats?.coins??0}/></div></div>
        <div className="controls sprint-toolbar"><button aria-pressed={sound} onClick={toggleSound}>Sound {sound?'on':'off'}</button>
          {motionInput(input)&&<button aria-pressed={preview} onClick={()=>setPreview(v=>!v)}>{preview?'Hide camera':'Show camera'}</button>}
          <button onClick={()=>bridge.current?.pause()} disabled={phase!=='run'}>Pause</button><button onClick={menu}>Exit</button></div>
      </div>}
      {(phase==='countdown'||phase==='run'&&go)&&<div className="sprint-transition" role="status"
        aria-label={phase==='countdown'?'Starting in '+count:'Go'}>
        <span key={phase==='countdown'?count:'go'} className={phase==='run'?'sprint-count sprint-go':'sprint-count'}>
          {phase==='countdown'?count:'GO!'}</span>
      </div>}
      {lost&&<div className="sprint-loss"><h2>Tracking paused</h2><p>Show both shoulders and hips to resume.</p><button onClick={menu}>Exit run</button></div>}
      {phase==='run'&&!lost&&<><div className="sprint-events"><ScoreFeedback events={feedback.events}/></div>
        <p className="sprint-cue" role="status">{warning||cue}</p>
        {stats?.word&&<span className="chip sprint-word" aria-label="Word Hunt">{stats.word.word.split('').map(letter=>stats.word.collected.includes(letter)?letter:'·').join(' ')}</span>}</>}
      {phase==='paused'&&<SprintDialog title="Run paused" close={()=>bridge.current?.resume()}><div className="controls">
        <button className="primary" onClick={()=>bridge.current?.resume()}>Resume</button><button onClick={menu}>Exit run</button>
      </div></SprintDialog>}
      {phase==='revive'&&<SprintDialog title="Continue run?" close={()=>bridge.current?.skipRevive()}>
        <p>Revive for {reviveCost} keys, or finish this run.</p><div className="controls"><button className="primary" disabled={(profile?.keys??0)<reviveCost} onClick={()=>play('revive')}>Revive</button>
          <button onClick={()=>bridge.current?.skipRevive()}>View results</button></div>
      </SprintDialog>}
      {phase==='result'&&result&&<section className="results-frame sprint-results" aria-label="Run results">
        <div className="score-ticket"><span className="chip">Casual · {input}</span><h1>Run Complete</h1>
          <ScoreFeedback events={feedback.events.filter(event=>event.kind==='record')} result/>
          <p className="result-count">{result.score.toLocaleString()}</p>
          <p>{result.coins} coins · {result.distance.toLocaleString()} m · Best {result.best.toLocaleString()}</p>
          <CasualResult result={casual.result} game="obstacles"/>
          <div className="controls"><button className="primary" onClick={()=>play()}>Play Again</button>
            <button onClick={menu}>Return to menu</button></div>
          <details><summary>More run options</summary><div className="controls">
            <button disabled={(profile?.keys??0)<result.cost} onClick={()=>play('revive')}>Revive · {result.cost} keys</button>
            <button onClick={()=>openPanel('mystery')}>Mystery boxes</button><button onClick={()=>openPanel('upgrade')}>Shop</button>
            <button onClick={()=>void share()}>Share score</button>
          </div></details>{notice&&!panel&&<p role="status">{notice}</p>}
        </div>
      </section>}
    </section>}
    {panel&&<SprintPanel panel={panel} profile={profile} notice={notice} act={progress} close={()=>setPanel(undefined)}>{instructions}</SprintPanel>}
    {error&&<CameraRecovery error={error} retry={startCamera} back={menu}/>}
    {graphicsError&&<section className="notice-panel"><h2>3D graphics unavailable</h2><p>{graphicsError}</p>
      <div className="controls"><button className="primary" onClick={fallback}>Play lightweight Obstacle Run</button>
      <button onClick={()=>{menu();setGraphicsError('');setOpened(false);setLoaded(false);bridge.current=undefined;}}>Back</button></div></section>}
    {opened&&advanced&&<div className="controls"><label><input type="checkbox" checked={skeleton} onChange={e=>setSkeleton(e.target.checked)}/> Show skeleton</label>
      <span>3D frame rate: {fps||'waiting'}</span><MovementDiagnostics read={()=>({...detector.current.diagnostics(),lastAction:lastAction.current})}/></div>}
  </main></>;
}
