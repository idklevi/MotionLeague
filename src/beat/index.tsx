import {lazy,Suspense,useEffect,useMemo,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from '../audio-preferences';
import {CameraRecovery,PreviewGuide,SetupStatus,cameraAdvanced,cameraCpu} from '../game-entry';
import {ResultTicket} from '../results';
import {Cover} from './covers';
import type {CalibrationState} from './hands';
import {renderOriginal,renderTutorial} from './jobs';
import {LOCAL_BUILD,chartFor,chartStatus,keptFiles,libraryAvailable,originals,readFile,savedTracks} from './library';
import {localScores,saveScore,type LocalScore} from './scores';
import type {Summary} from './session';
import {readSettings,writeSettings,type BeatSettings} from './settings';
import {Show,type PauseReason,type Round} from './show';
import {themeOf} from './themes';
import {tutorialChart,tutorialEndMs,tutorialTrack} from './tutorial';
import {targetIds,targets} from './targets';
import {Dialog,Icon} from './ui';
import {difficulties,difficultyNames,modeNames,type InputMode,type Track} from './types';
import '../game-entry.css';
import './beat.css';

// Release builds have no personal music, and this branch keeps the whole library out of them.
const Music=LOCAL_BUILD ? lazy(()=>import('./music')) : null;
type Phase='select'|'setup'|'play'|'result';
type Panel='options'|'music'|'sync';
type Outcome={summary:Summary;round:Round;rows:LocalScore[];place:number;best:boolean;stored:boolean};
class MissingAudio extends Error {}

const clockText=(ms:number)=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
const pauseTitles:Record<PauseReason,string>={user:'Paused',hidden:'Paused',tracking:'Step into view',audio:'Sound was interrupted'};
const inputs=[['camera','Camera'],['keyboard','Keyboard'],['touch','Touch']] as const;

export default function BeatStrike({chrome}:{chrome:ReactNode}) {
  const [phase,setPhase]=useState<Phase>('select');
  const [settings,setSettings]=useState(readSettings);
  const [tracks,setTracks]=useState<Track[]>([]);
  const [kept,setKept]=useState<Set<string>>(new Set());
  const [selected,setSelected]=useState(settings.lastTrack || originals[0].id);
  const [panel,setPanel]=useState<Panel>();
  const [paused,setPaused]=useState<PauseReason|null>(null);
  const [calibration,setCalibration]=useState<CalibrationState>({cue:'',part:0,tracking:false,ready:false});
  const [cameraStatus,setCameraStatus]=useState('');
  const [cameraError,setCameraError]=useState('');
  const [busy,setBusy]=useState('');
  const [notice,setNotice]=useState('');
  const [previewing,setPreviewing]=useState('');
  const [outcome,setOutcome]=useState<Outcome>();
  const [warm,setWarm]=useState(false);
  const [flat,setFlat]=useState(false);
  const [mode,setMode]=useState<InputMode>('camera');
  const advanced=cameraAdvanced();
  const host=useRef<HTMLDivElement>(null), field=useRef<HTMLCanvasElement>(null), hud=useRef<HTMLDivElement>(null);
  const video=useRef<HTMLVideoElement>(null), overlay=useRef<HTMLCanvasElement>(null), diagnostics=useRef<HTMLOutputElement>(null);
  const show=useRef<Show|undefined>(undefined);
  const files=useRef(new Map<string,Blob>());
  const buffers=useRef(new Map<string,Promise<AudioBuffer>>());
  const intent=useRef(0);
  const waiting=useRef<(()=>void)|undefined>(undefined);
  const prefs=useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences);

  const library=useMemo(()=>[...tracks,...originals],[tracks]);
  const track=library.find(item=>item.id===selected) ?? library[0];
  const chart=useMemo(()=>chartFor(track,settings.difficulty),[track,settings.difficulty]);
  const status=chartStatus(track,chart);
  const theme=themeOf(track.themeId);
  const playable=track.origin==='original' || files.current.has(track.id) || kept.has(track.id);
  const modeNow:InputMode=settings.input==='camera' && settings.comfort ? 'camera-comfort' : settings.input;
  const best=localScores(chart,modeNow)[0];
  const change=(value:Partial<BeatSettings>)=>{const next=writeSettings(value);setSettings(next);show.current?.applySettings(next);};

  useEffect(()=>{
    const stage=show.current=new Show(host.current!,field.current!,readSettings());
    stage.hud=hud.current;
    const motion=matchMedia('(prefers-reduced-motion: reduce)'), still=()=>{stage.reduced=motion.matches;};
    still();
    motion.addEventListener('change',still);
    stage.openStage().catch(()=>setFlat(true));
    let timer=0;
    if (advanced) timer=window.setInterval(()=>{
      const {stats,view,audio}=stage;
      if (diagnostics.current) diagnostics.current.value=[`frame ${stats.frameMs.toFixed(1)} ms`,`worst ${stats.worstMs.toFixed(0)} ms`,`stage ${view?.stats.quality ?? 'off'} · ${view?.stats.calls ?? 0} calls`,
        `camera ${stats.cameraFps.toFixed(0)} fps · pose ${stats.inferenceMs.toFixed(0)} ms · age ${stats.ageMs.toFixed(0)} ms · ${stats.captureTimes ? 'capture times' : 'estimated delay'}`,
        `audio ${audio.latencyMs} ms · ${audio.clock.map.source}`].join('\n');
    },500);
    if (LOCAL_BUILD && libraryAvailable()) void Promise.all([savedTracks(),keptFiles()]).then(([saved,ids])=>{if (show.current===stage) {setTracks(saved);setKept(ids);}}).catch(()=>{});
    return ()=>{
      intent.current++;
      clearInterval(timer);
      motion.removeEventListener('change',still);
      stage.dispose();
      show.current=undefined;
      buffers.current.clear();
      files.current.clear();
    };
  },[]);
  useEffect(()=>{if (phase==='select') show.current?.setTrack(track);},[track,phase]);
  useEffect(()=>{
    document.documentElement.classList.toggle('beat-live',phase!=='select');
    return ()=>document.documentElement.classList.remove('beat-live');
  },[phase]);

  /** One decoded song is kept at a time, because a full song needs tens of megabytes. */
  function audioFor(item:Track):Promise<AudioBuffer> {
    const cached=buffers.current.get(item.id);
    if (cached) return cached;
    const {audio}=show.current!;
    const loading=(async()=>{
      if (item.id==='tutorial') return audio.buffer(await renderTutorial());
      if (item.origin==='original') return audio.buffer(await renderOriginal(item.id));
      const file=files.current.get(item.id) ?? (LOCAL_BUILD ? await readFile(item.id) : undefined);
      if (!file) throw new MissingAudio('Add this song’s audio file again to play it.');
      return audio.decode(await file.arrayBuffer());
    })();
    for (const id of buffers.current.keys()) if (id!=='tutorial' && item.id!=='tutorial') buffers.current.delete(id);
    buffers.current.set(item.id,loading);
    loading.catch(()=>{if (buffers.current.get(item.id)===loading) buffers.current.delete(item.id);});
    return loading;
  }
  function choose(id:string) {
    show.current?.stopPreview();
    setPreviewing('');
    setNotice('');
    setSelected(id);
    change({lastTrack:id});
  }
  async function preview() {
    const stage=show.current!, token=++intent.current;
    if (previewing) {stage.stopPreview();setPreviewing('');return;}
    setPreviewing('loading');
    try {
      await stage.audio.open();
      const buffer=await audioFor(track);
      if (token!==intent.current) return;
      const hook=track.sections.find(section=>section.kind==='chorus') ?? track.sections[Math.floor(track.sections.length/2)];
      stage.preview(buffer,Math.max(0,(track.excerpt?.startMs ?? hook.startMs)-4000));
      setPreviewing('on');
    } catch (error) {if (token===intent.current) {setPreviewing('');setNotice(problem(error));}}
  }
  useEffect(()=>{
    if (previewing!=='on') return;
    const timer=window.setInterval(()=>{if (!show.current?.isPreviewing) setPreviewing('');},300);
    return ()=>clearInterval(timer);
  },[previewing]);
  const problem=(error:unknown)=>error instanceof MissingAudio ? error.message : 'This song could not be loaded. Try again or choose another song.';

  function openCamera() {
    const stage=show.current!;
    setCameraError('');
    setCalibration({cue:'',part:0,tracking:false,ready:false});
    setCameraStatus('Waiting for camera permission');
    stage.events.camera=message=>{if (Show.isCameraProblem(message)) setCameraError(message);else setCameraStatus(message);};
    stage.events.calibration=state=>{
      setCalibration(old=>old.cue===state.cue && old.ready===state.ready && old.tracking===state.tracking && Math.abs(old.part-state.part)<.08 ? old : state);
      if (state.ready) waiting.current?.();
    };
    stage.startCamera(video.current!,overlay.current,readSettings().comfort,cameraCpu());
  }
  /** One path for every round: load, get the camera ready, warm up the first time, then count in. */
  async function play({practice=false,tutorial=false}={}) {
    const stage=show.current!, token=++intent.current, now=readSettings(), current=()=>token===intent.current;
    const input:InputMode=now.input==='camera' && now.comfort ? 'camera-comfort' : now.input;
    stage.quit();
    setPreviewing('');setNotice('');setPaused(null);setOutcome(undefined);setPanel(undefined);
    setMode(input);
    setBusy('Loading song');
    try {
      const opened=stage.audio.open();
      const needsCamera=now.input==='camera' && !stage.calibrated;
      if (now.input!=='camera') stage.stopCamera();
      const calibrated=needsCamera ? new Promise<void>(resolve=>{waiting.current=resolve;}) : Promise.resolve();
      if (needsCamera) {setPhase('setup');openCamera();}
      await opened;
      const warmup=tutorial || !now.tutorialDone, lesson=warmup ? tutorialTrack(track) : undefined;
      const [buffer,lessonBuffer]=await Promise.all([tutorial ? undefined : audioFor(track),lesson && audioFor(lesson)]);
      await calibrated;
      if (!current()) return;
      setBusy('');
      setPhase('play');
      const song:Round|undefined=buffer && {track,chart,buffer,mode:input,save:!practice,startMs:track.excerpt?.startMs ?? 0,
        endMs:Math.min(track.excerpt?.endMs ?? Infinity,track.durationMs,buffer.duration*1000),excerpt:!!track.excerpt,tutorial:false};
      const begin=(round:Round)=>{setWarm(round.tutorial);stage.start(round);};
      stage.events.paused=reason=>{if (current()) setPaused(reason);};
      stage.events.done=(summary,round)=>{
        if (!current()) return;
        if (round.tutorial) {
          change({tutorialDone:true});
          if (song) begin(song);else leave();
          return;
        }
        const saved=round.save ? saveScore(round.chart,round.mode,summary) : {rows:localScores(round.chart,round.mode),place:0,best:false,stored:true};
        setOutcome({summary,round,...saved});
        setPhase('result');
      };
      if (lesson && lessonBuffer) begin({track:lesson,chart:tutorialChart(),buffer:lessonBuffer,mode:input,save:false,startMs:0,endMs:tutorialEndMs,excerpt:false,tutorial:true});
      else if (song) begin(song);
    } catch (error) {
      if (!current()) return;
      leave();
      setNotice(problem(error));
    }
  }
  function skipWarmup() {change({tutorialDone:true});if (warmOnly.current) leave();else void play({practice:practising.current});}
  const warmOnly=useRef(false), practising=useRef(false);
  const begin=(options:{practice?:boolean;tutorial?:boolean}={})=>{warmOnly.current=!!options.tutorial;practising.current=!!options.practice;void play(options);};
  function leave() {
    intent.current++;
    waiting.current=undefined;
    show.current?.quit();
    show.current?.stopCamera();
    setBusy('');setPaused(null);setCameraError('');setOutcome(undefined);setPhase('select');setPreviewing('');
  }

  useEffect(()=>{
    if (phase!=='play') return;
    const down=(event:KeyboardEvent)=>{
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code==='Escape') {if (show.current?.playing) {event.preventDefault();show.current.pause();}return;}
      if (mode!=='keyboard' || !show.current?.playing) return;
      const id=targetIds.find(target=>targets[target].code===event.code);
      if (id) {event.preventDefault();show.current.press(id,event.timeStamp);}
    };
    window.addEventListener('keydown',down);
    return ()=>window.removeEventListener('keydown',down);
  },[phase,mode]);

  const live=phase==='play', camera=settings.input==='camera';
  const permission=cameraStatus.includes('permission');
  const toggles=<div className="beat-toggles">
    <label><input type="checkbox" checked={settings.musicOn && !prefs.muted} onChange={event=>{const on=event.currentTarget.checked;if (on) updateAudioPreferences({muted:false});change({musicOn:on});}}/> Music</label>
    <label><input type="checkbox" checked={settings.effectsOn && !prefs.muted} onChange={event=>{const on=event.currentTarget.checked;if (on) updateAudioPreferences({muted:false});change({effectsOn:on});}}/> Hit sounds</label>
  </div>;

  return <>{phase==='select' && chrome}<main className="beat" data-phase={phase} data-flat={flat || undefined} tabIndex={-1}>
    <div className="beat-stage" ref={host}>
      {flat && <div className="beat-flat" aria-hidden="true"><i/><i/><i/><i/><i/></div>}
      <canvas ref={field} className="beat-field" hidden={!live} aria-label="Targets" role="img" onPointerDown={event=>{
        if (mode!=='touch') return;
        const box=event.currentTarget.getBoundingClientRect();
        show.current?.touch(event.clientX-box.left,event.clientY-box.top,event.timeStamp);
      }}/>
    </div>

    <div ref={hud} className="beat-hud" hidden={!live}>
      <div className="beat-score"><span className="sr-only">Score </span><strong data-hud="score">0</strong><b data-hud="combo" hidden/></div>
      <div className="beat-progress" data-hud="progress" aria-hidden="true"><span>{warm ? 'Warm-up' : track.title}</span><i data-hud="beat"/></div>
      <div className="beat-tools">{warm && <button className="quiet" onClick={skipWarmup}>Skip</button>}
        {live && <button className="quiet beat-icon" aria-label="Pause" onClick={()=>show.current?.pause()}><Icon d="M8 5v14M16 5v14"/></button>}</div>
      <p className="beat-count" data-hud="count" aria-hidden="true" hidden/>
      <p className="beat-coach" data-hud="coach" role="status" hidden/>
      <p className="beat-lost" data-hud="lost" role="status" hidden>Step into view</p>
    </div>

    <section className={phase==='setup' ? 'beat-setup preview-set' : 'beat-mini'} hidden={!(phase==='setup' || live && camera && settings.showCamera)} aria-label="Camera">
      <div className="beat-camera"><video ref={video} muted playsInline/><canvas ref={overlay} hidden={phase!=='setup'} aria-hidden="true"/>
        {phase==='setup' && <PreviewGuide live={!permission} waiting={permission} tracking={calibration.tracking} ready={calibration.ready} stance="upper"/>}</div>
      {phase==='setup' && <div className="preparation-panel">
        <SetupStatus loaded={!/permission|loading/i.test(cameraStatus)} waiting={permission} tracking={calibration.tracking} ready={calibration.ready}
          guide="Show your head, shoulders and both hands." cue={calibration.tracking ? calibration.cue : ''} part={calibration.part} readyText={busy ? 'Loading song…' : 'Ready'}/>
        <label className="beat-switch"><input type="checkbox" checked={settings.comfort} onChange={event=>{const comfort=event.currentTarget.checked;change({comfort});setMode(comfort ? 'camera-comfort' : 'camera');
          intent.current++;void play({practice:practising.current,tutorial:warmOnly.current});}}/> Short reach or seated</label>
        <div className="controls setup-actions"><button className="quiet" onClick={leave}>Back</button>
          <button className="quiet" onClick={()=>{change({input:'keyboard'});begin({practice:practising.current,tutorial:warmOnly.current});}}>Use keyboard</button></div>
      </div>}
    </section>

    {phase==='select' && <div className="beat-menu">
      <section className="beat-songs" aria-label="Songs">
        <header><h2>Songs</h2>{Music && libraryAvailable() && <button className="beat-add" onClick={()=>{show.current?.stopPreview();setPreviewing('');setPanel('music');}}>My Music</button>}</header>
        <ul>{library.map(item=><li key={item.id}><button aria-pressed={item.id===track.id} onClick={()=>choose(item.id)}>
          <Cover track={item}/><span><strong>{item.title}</strong><small>{item.origin==='original' ? 'Test track' : item.artist || 'My Music'}</small></span></button></li>)}</ul>
      </section>
      <section className="beat-song" aria-label="Selected song">
        <Cover key={track.id} track={track}/>
        <div className="beat-title"><a href="#arcade" className="beat-back">← Motion Arcade</a><p className="beat-game">Beat Strike</p><h1>{track.title}</h1>
          <p>{track.artist}{track.album && ' · '+track.album}</p></div>
        <dl className="beat-facts"><div><dt>Tempo</dt><dd>{track.timing.beats ? '~' : ''}{Math.round(track.timing.bpm)}</dd></div>
          <div><dt>Length</dt><dd>{clockText(track.excerpt ? track.excerpt.endMs-track.excerpt.startMs : track.durationMs)}</dd></div>
          <div><dt>Stage</dt><dd>{theme.name}</dd></div><div><dt>Best</dt><dd>{best ? best.score.toLocaleString() : '—'}</dd></div></dl>
        <fieldset className="beat-pick"><legend className="sr-only">Difficulty</legend>{difficulties.map(value=><label key={value}><input type="radio" name="beat-difficulty" checked={settings.difficulty===value}
          onChange={()=>change({difficulty:value})}/><span>{difficultyNames[value]}</span></label>)}</fieldset>
        <fieldset className="beat-pick beat-input"><legend className="sr-only">Controls</legend>{inputs.map(([value,name])=><label key={value}><input type="radio" name="beat-input" checked={settings.input===value}
          onChange={()=>change({input:value})}/><span>{name}</span></label>)}</fieldset>
        {status==='provisional' && <p className="beat-note">Automatic chart, not reviewed yet.</p>}
        {!playable && <p className="beat-note">Audio is not loaded. Add the file again in My Music.</p>}
        {notice && <p className="beat-note" role="alert">{notice}</p>}
        <div className="beat-actions"><button className="primary play-cta" disabled={!playable || !!busy} onClick={()=>begin()}>{busy ? 'Loading…' : 'Play'}</button>
          <button className="quiet" disabled={!playable} aria-pressed={!!previewing} onClick={()=>void preview()}><Icon d={previewing ? 'M7 6h10v12H7Z' : 'M8 5v14l11-7Z'}/>{previewing==='loading' ? 'Loading…' : previewing ? 'Stop' : 'Listen'}</button>
          <button className="quiet" disabled={!playable || !!busy} onClick={()=>begin({practice:true})}>Practice</button>
          <button className="quiet" onClick={()=>setPanel('options')}>Options</button></div>
      </section>
    </div>}

    {live && paused && <Dialog title={pauseTitles[paused]} close={()=>void show.current?.resume()} className="beat-pause">
      {paused==='tracking' && <p>The song continues when your shoulders are back in view.</p>}
      {toggles}
      <div className="result-actions"><button className="primary" autoFocus onClick={()=>void show.current?.resume()}>Resume</button>
        <button onClick={()=>begin({practice:practising.current,tutorial:warmOnly.current})}>Restart</button><button className="quiet" onClick={leave}>Change song</button></div>
    </Dialog>}

    {phase==='result' && outcome && <div className="beat-result"><ResultTicket title={outcome.round.track.title} chip={difficultyNames[outcome.round.chart.difficulty]+' · '+modeNames[outcome.round.mode]}
      score={outcome.summary.score.toLocaleString()} unit={outcome.summary.accuracy.toFixed(1)+'% accuracy'} label="Song results"
      record={outcome.best && <p className="record-ribbon" role="status">New best!</p>}
      facts={[['Perfect',outcome.summary.counts.perfect],['Great',outcome.summary.counts.great],['Good',outcome.summary.counts.good],['Miss',outcome.summary.counts.miss],['Max combo',outcome.summary.maxCombo]]}
      actions={<><button className="primary" autoFocus onClick={()=>begin({practice:!outcome.round.save})}>Play again</button><button onClick={leave}>Change song</button><a className="button quiet" href="#arcade">Motion Arcade</a></>}>
      <p className="beat-grade" data-grade={outcome.summary.grade} aria-label={'Grade '+outcome.summary.grade}>{outcome.summary.grade}</p>
      {outcome.summary.fullCombo && <p className="beat-full">Full combo</p>}
      {outcome.rows.length>0 ? <table className="beat-table"><caption>Best on this device</caption><tbody>{outcome.rows.map((row,i)=><tr key={row.at+'-'+i} data-now={outcome.place===i+1 || undefined}>
        <th scope="row">{i+1}</th><td>{row.score.toLocaleString()}</td><td>{row.grade}</td><td>{row.accuracy.toFixed(1)}%</td><td>{new Date(row.at).toLocaleDateString()}</td></tr>)}</tbody></table> : null}
      {!outcome.round.save && <p className="beat-note">Practice round. Score not saved.</p>}
      {!outcome.stored && <p className="beat-note">This browser blocked saving the score.</p>}
    </ResultTicket></div>}

    {panel==='options' && <Dialog title="Options" close={()=>setPanel(undefined)}>
      {toggles}
      <label className="beat-switch"><input type="checkbox" checked={settings.comfort} onChange={event=>change({comfort:event.currentTarget.checked})}/> Short reach or seated</label>
      <label className="beat-switch"><input type="checkbox" checked={settings.showCamera} onChange={event=>change({showCamera:event.currentTarget.checked})}/> Show camera while playing</label>
      <label className="beat-field-row">Stage detail <select value={settings.quality} onChange={event=>change({quality:event.target.value as BeatSettings['quality']})}><option value="auto">Automatic</option><option value="high">High</option><option value="lite">Lite</option></select></label>
      <label className="beat-field-row">Sound delay <input type="range" min={-100} max={400} step={5} value={settings.audioDelayMs} onChange={event=>change({audioDelayMs:Number(event.currentTarget.value)})}/><output>{settings.audioDelayMs} ms</output></label>
      <label className="beat-field-row">Camera delay <input type="range" min={0} max={250} step={5} value={settings.cameraDelayMs} onChange={event=>change({cameraDelayMs:Number(event.currentTarget.value)})}/><output>{settings.cameraDelayMs} ms</output></label>
      <p className="beat-hint">Camera delay is used only when the browser does not report when each picture was taken.</p>
      <div className="controls"><button onClick={()=>setPanel('sync')}>Measure sound delay</button><button className="quiet" onClick={()=>begin({tutorial:true})}>Play the warm-up</button></div>
    </Dialog>}
    {panel==='sync' && <SyncTest show={show.current!} current={settings.audioDelayMs} save={value=>{change({audioDelayMs:value});setPanel('options');}} close={()=>setPanel('options')}/>}
    {panel==='music' && Music && <Suspense fallback={null}><Music show={show.current!} tracks={tracks} setTracks={setTracks} files={files.current} kept={kept} setKept={setKept} settings={settings} change={change}
      buffer={audioFor} forget={id=>buffers.current.delete(id)} select={choose} close={()=>{show.current?.quit();setPanel(undefined);}}/></Suspense>}
    {cameraError && <CameraRecovery error={cameraError} retry={()=>{if (phase==='setup') openCamera();else begin({practice:practising.current,tutorial:warmOnly.current});}} back={leave}/>}
    {advanced && <output ref={diagnostics} className="beat-diagnostics"/>}
  </main></>;
}

/** Tap along with clicks. The median difference is the delay the browser does not know about. */
function SyncTest({show,current,save,close}:{show:Show;current:number;save:(value:number)=>void;close:()=>void}) {
  const [taps,setTaps]=useState<number[]>([]);
  const [running,setRunning]=useState(false);
  const STEP=600, COUNT=16;
  const middle=taps.length ? [...taps].sort((a,b)=>a-b)[taps.length>>1] : 0;
  const spread=taps.length ? [...taps].map(tap=>Math.abs(tap-middle)).sort((a,b)=>a-b)[taps.length>>1] : 0;
  const value=Math.max(-100,Math.min(400,Math.round(middle/5)*5));
  const start=async()=>{
    await show.audio.open();
    const rate=44100, samples=new Float32Array(rate*(COUNT*STEP/1000+.6));
    for (let k=0;k<COUNT;k++) for (let i=0;i<rate*.05;i++) samples[Math.round((k*STEP+300)/1000*rate)+i]=Math.sin(2*Math.PI*(k%4 ? 1000 : 1500)*i/rate)*Math.exp(-i/rate*70)*.8;
    setTaps([]);
    show.audio.play(show.audio.buffer({channels:[samples],rate}),0);
    setRunning(true);
  };
  useEffect(()=>()=>{show.audio.pause();},[show]);
  const tap=(stamp:number)=>{
    if (!running) return;
    const now=performance.now(), at=show.audio.now(now-stamp>=0 && now-stamp<250 ? stamp : now)-300, near=Math.round(at/STEP);
    // The first beats teach the tempo and are not measured.
    if (near>=3 && near<COUNT) setTaps(old=>[...old,at-near*STEP]);
  };
  return <Dialog title="Measure sound delay" close={close}>
    <p>Tap the button on every click you hear. Only needed when hits feel early or late, for example with wireless speakers.</p>
    <button className="beat-tap" onPointerDown={event=>tap(event.timeStamp)} onKeyDown={event=>{if (event.code==='Space' && !event.repeat) {event.preventDefault();tap(event.timeStamp);}}} disabled={!running}>Tap</button>
    <p role="status">{taps.length<6 ? running ? `Measured ${taps.length} of 6 taps` : `Current setting: ${current} ms` : spread>45 ? 'Your taps varied too much. Try again.' : `Measured delay: ${value} ms`}</p>
    <div className="controls"><button className="primary" onClick={()=>void start()}>{running ? 'Start again' : 'Start'}</button>
      <button disabled={taps.length<6 || spread>45} onClick={()=>save(value)}>Use this delay</button></div>
  </Dialog>;
}
