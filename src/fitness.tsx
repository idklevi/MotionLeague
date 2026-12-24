import {CasualResult,casualHref,useCasualScore} from './casual';
import {ResultTicket} from './results';
import {useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode} from 'react';
import {CameraRecovery,EntryActions,IntroFacts,Preparation,PreviewGuide,cameraAdvanced,cameraCpu,useAutoCountdown,type EntryMode} from './game-entry';
import {MovementDiagnostics} from './movement-diagnostics';
import {Camera} from './camera';
import type {DuelGame} from './duel-client';
import {DuelBoard} from './duel-board';
import {ValidationCapture, ValidationControls} from './validation';
import {SquatProbe} from './squat';
import {PushupProbe,PUSHUPS_CAMERA,PUSHUPS_COUNTDOWN_MS,PUSHUPS_RULES} from './pushups';
import {JackProbe, JACKS_RULES, JACKS_CASUAL} from './jumping-jacks';
import {COUNTDOWN_MS, ROUND_MS, SquatRound} from './round';
import {competition, fetchCategories, OnlineSolo, readPlayer, SQUAT_CATEGORY, type Category, type OnlineResult} from './competition';
import {SkeletonPreview} from './skeleton';
import {effort,readSplits,writeSplits,RepWatch} from './effort';
import {coach} from './coach';
import {LiveHud,MoveFigure,MoveGauge,RepChart,type Exercise,type Rival} from './fitness-view';
import {Trophy} from './trophy';
import {RivalVideo} from './rival-video';
import {ArenaAudio} from './arena-audio';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from './audio-preferences';
import {ScoreFeedback, ScoreValue, isNewRecord, useScoreFeedback} from './score-feedback';

/** Average time between reps. One rep has no interval to measure. */
function secondsPerRep(times:number[]) {
  return times.length>1 ? ((times[times.length-1]-times[0])/(times.length-1)/1000).toFixed(1)+' s' : '–';
}

export default function Challenge({chrome, duel, jacks = false, pushups=false}: {chrome: ReactNode; duel?: DuelGame; jacks?: boolean; pushups?:boolean}) {
  const exercise: Exercise = pushups?'pushups':jacks?'jacks':'squats';
  const duration = jacks ? 30000 : ROUND_MS;
  const countdownMs=pushups?PUSHUPS_COUNTDOWN_MS:COUNTDOWN_MS;
  const categoryId = pushups?PUSHUPS_RULES:jacks ? JACKS_RULES : SQUAT_CATEGORY;
  const key = 'motionleague.' + categoryId + '.best';
  const [best, setBest] = useState(() => {
    try {
      const value = Number(localStorage.getItem(key));
      return Number.isInteger(value) && value >= 0 && value <= (pushups?150:jacks ? 100 : 30) ? value : 0;
    } catch { return 0; }
  });
  const feedback = useScoreFeedback();
  const casual = useCasualScore(()=>{ if (feedback.emit('casual-record','record')) audio.current.feedback('record',.23); });
  const bestRef = useRef(best);
  bestRef.current = best;
  const createProbe = () => pushups?new PushupProbe():jacks ? new JackProbe() : new SquatProbe();
  const duelRef = useRef(duel);
  duelRef.current = duel;
  const duelStarted = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const skeleton = useRef<SkeletonPreview | null>(null);
  const [poseSeen, setPoseSeen] = useState(false);
  const [part, setPart] = useState(0);
  const [tracking, setTracking] = useState(false);
  const [aspect, setAspect] = useState(4 / 3);
  const camera = useRef<Camera | null>(null);
  const validation = useRef(new ValidationCapture());
  const delegate = useRef('Unknown');
  const [status, setStatus] = useState('Camera off');
  const [entry,setEntry]=useState<EntryMode|null>(null);
  const modeRef=useRef(entry);
  modeRef.current=entry;
  const [advanced]=useState(cameraAdvanced);
  const opening=useRef(false);
  const [metrics, setMetrics] = useState('');
  const [cue, setCue] = useState('');
  const [cpu, setCpu] = useState(cameraCpu);
  const audio = useRef<ArenaAudio>(null!);
  audio.current ??= new ArenaAudio();
  const audioPreferences=useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences);
  const soundEnabled=audioPreferences.enabled&&(!pushups||!audioPreferences.muted);
  const [audioError, setAudioError] = useState(false);
  const lastTick = useRef(0);
  const [count, setCount] = useState(0);

  const [detector] = useState(createProbe);
  const probe = useRef(detector);
  const round = useRef<SquatRound | null>(null);
  const [phase, setPhase] = useState<'practice' | 'countdown' | 'active' | 'finished' | 'cancelled'>('practice');
  const [seconds, setSeconds] = useState(duration / 1000);
  const movementTrail = useRef<{time:number;from:string;to:string;checks:object}[]>([]);
  const lastMovement = useRef('waiting');
  const [ready, setReady] = useState(false);
  const [score, setScore] = useState(0);
  const [enabledCategory, setEnabledCategory] = useState<Category | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [connection, setConnection] = useState('');
  const [receipt, setReceipt] = useState<OnlineResult | null>(null);
  const [sending, setSending] = useState(false);
  const [receiptError, setReceiptError] = useState(false);
  const online = useRef<OnlineSolo | null>(null);
  const pending = useRef<{solo: OnlineSolo; cancelled: boolean; complete: boolean} | null>(null);
  const startGeneration = useRef(0);
  const lastFrame = useRef(-Infinity);

  // The movement bar follows every camera frame, so it is painted directly instead of through React.
  const gauge = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const watch = useRef(new RepWatch());
  const reached = useRef(false);
  const [miss,setMiss] = useState({word:'',id:0});
  const splits = useRef<number[]>([]);
  const [rival,setRival] = useState<Rival>({best:0,splits:[]});
  const [newBest,setNewBest] = useState(false);

  function paintEffort(detector:ReturnType<typeof createProbe>, rep:boolean, playing:boolean) {
    const now = effort(detector);
    if (now?.reached && !reached.current && playing) audio.current.play(540,0,{length:.09,level:.07});
    if (now) {
      reached.current = now.reached;
      gauge.current?.style.setProperty('--travel',String(now.reached ? Math.max(.12,now.travel) : now.travel));
      gauge.current?.toggleAttribute('data-reached',reached.current);
      if (stage.current) stage.current.dataset.state = now.reached ? 'reached' : now.attempt>.2 ? 'moving' : 'rest';
    }
    const word = watch.current.update(detector,now,rep);
    if (word && playing) {
      setMiss(old=>({word,id:old.id+1}));
      audio.current.feedback('miss');
    } else if (rep || now?.reached) setMiss(old=>old.word ? {word:'',id:old.id} : old);
  }
  useEffect(()=>{
    if (!miss.word) return;
    const timer=window.setTimeout(()=>setMiss(old=>({...old,word:''})),1400);
    return ()=>window.clearTimeout(timer);
  },[miss]);

  function runIsActive() { return !!round.current; }

  function clearPreview() {
    skeleton.current?.clear();
    setPoseSeen(false);
    setTracking(false);
  }

  async function submitResult(run: NonNullable<typeof pending.current>) {
    setSending(true);
    setReceiptError(false);
    try {
      const result = await run.solo.finish(run.cancelled, run.complete);
      if (pending.current === run) setReceipt(result);
      if (result.state === 'confirmed') {
        const before = await run.solo.bestBefore;
        if (pending.current === run && before !== null && isNewRecord(result.score,before) &&
            feedback.emit('online-record','record')) audio.current.feedback('record',.23);
      }
    } catch {
      if (pending.current === run) setReceiptError(true);
    } finally {
      if (pending.current === run) setSending(false);
    }
  }

  function finishOnline(cancelled: boolean) {
    if (!online.current) return;
    const run = {solo: online.current, cancelled, complete: probe.current.valid};
    online.current = null;
    pending.current = run;
    void submitResult(run);
  }

  function stop() {
    opening.current=false;
    audio.current.close();
    if (duelRef.current) {
      if (runIsActive() || duelRef.current.snapshot.meReady) duelRef.current.cancel();
      duelRef.current.cameraReady(false);
    }
    startGeneration.current++;
    setStarting(false);
    finishOnline(true);
    validation.current.finish(performance.now(), 'Camera stopped', round.current?.score);
    clearPreview();
    if (round.current) {
      setScore(round.current.score);
      round.current = null;
      setPhase('cancelled');
    } else setEntry(null);
    setReady(false);
    lastFrame.current = -Infinity;
    probe.current = createProbe();
    camera.current?.stop();
    setStatus('Camera off');
    setCue('');
  }

  async function toggleSound() {
    const prefs=getAudioPreferences();
    const enabled=!prefs.enabled||pushups&&prefs.muted;
    updateAudioPreferences({enabled,...(enabled ? {muted:false} : {})});
    setAudioError(enabled && !await audio.current.enable());
  }

  async function beginRound(ranked: boolean) {
    if (getAudioPreferences().enabled) void audio.current.enable();
    const now = performance.now();
    if (starting || round.current || !probe.current.ready || now - lastFrame.current > 150) return;
    const generation = ++startGeneration.current;
    let start = now;
    if (ranked && enabledCategory && profileReady) {
      setStarting(true);
      setConnection('');
      try {
        const session = await OnlineSolo.open(enabledCategory, duration);
        if (generation !== startGeneration.current || !probe.current.ready || performance.now() - lastFrame.current > 150) {
          void session.finish(true, false).catch(() => {});
          return;
        }
        online.current = session;
        start = session.start - COUNTDOWN_MS;
      } catch {
        if (generation !== startGeneration.current || !probe.current.ready || performance.now() - lastFrame.current > 150) return;
        start = performance.now();
        setConnection('Online service unavailable. This round is unranked.');
      } finally {
        if (generation === startGeneration.current) setStarting(false);
      }
    }
    casual.start(!duel && !online.current && entry !== 'practice' ?
      pushups ? 'casual-pushups-motion-v1' : jacks ? JACKS_CASUAL : 'casual-squats-motion-v1' : undefined);
    round.current = new SquatRound(start,pushups&&entry==='practice'?Infinity:duration,countdownMs);
    feedback.clear();
    splits.current = [];
    setRival({best:bestRef.current,splits:readSplits(key,bestRef.current)});
    setNewBest(false);
    setMiss({word:'',id:0});
    setScore(0);
    lastTick.current = countdownMs/1000;
    audio.current.feedback('countdown');
    setSeconds(lastTick.current);
    setPhase('countdown');
  }

  useEffect(() => {
    if (!competition || pushups) return;
    let alive = true;
    Promise.all([fetchCategories(), readPlayer()]).then(([categories, profile]) => {
      if (!alive) return;
      setEnabledCategory(categories.find(category => category.id === categoryId && category.version === (jacks?2:1) && category.kind === 'rep') ?? null);
      setProfileReady(!!profile);
    }).catch(() => { if (alive) setConnection('Online service unavailable. Local play is unranked.'); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const clock = window.setInterval(() => {
      const now = performance.now();
      if (lastFrame.current !== -Infinity && now - lastFrame.current > (pushups?600:jacks?300:150)) {
        lastFrame.current = -Infinity;
        clearPreview();
        probe.current.lose();
        duelRef.current?.cameraReady(false);
        setReady(false);
        setTracking(false);
        setCue(probe.current.cue);
      }
      const current = round.current;
      if (!current) return;
      if(probe.current instanceof PushupProbe && current.phase(now)==='countdown' &&
          (probe.current.leftPosition||now-lastFrame.current>600)) {
        if(duelRef.current){stop();return;}
        round.current=null;
        probe.current.lose('Return to the raised push-up position to restart the countdown.');
        setReady(false);
        setPhase('practice');
        setCue(probe.current.cue);
        return;
      }
      const next = current.phase(now);
      const remaining = current.seconds(now);
      if (next === 'countdown' && remaining !== lastTick.current) audio.current.feedback('countdown');
      if (next==='active' && remaining!==lastTick.current) {
        if (remaining===Math.ceil((current.end-current.start)/1000)) audio.current.feedback('start');
        if (remaining<=5 && remaining>0) audio.current.feedback('final');
      }
      lastTick.current = remaining;
      setSeconds(remaining);
      setPhase(next);
      if (next === 'finished') {
        duelRef.current?.finish(probe.current.valid && now - lastFrame.current <= 150);
        const local = !duelRef.current && !online.current;
        finishOnline(false);
        if (local) casual.finish(current.score);
        validation.current.finish(now, 'Round complete', current.score);
        audio.current.feedback('finish');
        setScore(current.score);
        if (local && isNewRecord(current.score,bestRef.current)) {
          setBest(current.score);
          setNewBest(true);
          writeSplits(key,splits.current);
          if (feedback.emit('local-record','record')) audio.current.feedback('record',.23);
          try {
            if (current.score > Number(localStorage.getItem(key))) localStorage.setItem(key, String(current.score));
          } catch { /* Current-tab best is still available. */ }
        }
        round.current = null;
        camera.current?.stop();
        clearPreview();
        setReady(false);
        probe.current = createProbe();
        lastFrame.current = -Infinity;
        setStatus('Camera off');
        setCue('');
      }
    }, 50);
    const hide = () => { if (document.hidden) stop(); };
    const offline = () => {
      if (!online.current) return;
      online.current.connectionLost();
      setConnection('Connection lost. Keep playing locally.');
    };
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('orientationchange', stop);
    window.addEventListener('pagehide', stop);
    return () => {
      startGeneration.current++;
      const session = online.current;
      online.current = null;
      if (session) void session.finish(true, false).catch(() => {});
      audio.current.close();
      window.clearInterval(clock);
      camera.current?.stop();
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('orientationchange', stop);
      window.removeEventListener('pagehide', stop);
    };
  }, []);

  function start(mode:EntryMode=entry ?? 'play') {
    if (opening.current) return;
    const element = video.current;
    if (!element || !overlay.current) return;
    skeleton.current ??= new SkeletonPreview(overlay.current,pushups ? .35 : 0);
    camera.current ??= new Camera(element,pushups?PUSHUPS_CAMERA:undefined);
    stop();
    opening.current=true;
    setEntry(mode);
    setStatus('Waiting for camera permission');
    if (getAudioPreferences().enabled) void audio.current.enable();
    feedback.clear();
    movementTrail.current = [];
    lastMovement.current = 'waiting';
    pending.current = null;
    setReceipt(null);
    setReceiptError(false);
    setSending(false);
    setPhase('practice');
    probe.current = createProbe();
    lastFrame.current = -Infinity;
    let roundWasActive = false;
    let dimensions = '';
    let samples: {time: number; valid: boolean; pose: boolean; age: number; inference: number}[] = [];
    let lastReport = -Infinity;
    setCount(0);
    setMetrics('');
    setCue('');
    void camera.current.start(cpu, (frame, inference) => {
      const size = frame.width + ' × ' + frame.height;
      if (dimensions !== size) {
        if (dimensions && round.current) { stop(); return; }
        dimensions = size;
        setAspect(frame.width / frame.height);
        probe.current = createProbe();
        samples = [];
        setCount(0);
      }
      const now = performance.now();
      if (now - frame.time <= 150) skeleton.current?.draw(frame,reached.current);
      else skeleton.current?.clear();
      lastFrame.current = frame.time;
      const current = round.current;
      const activeFrame = current?.phase(now) === 'active' && frame.time >= current.start;
      const detector = probe.current;
      if (activeFrame && !roundWasActive) {
        if(detector instanceof JackProbe)detector.startRound();
        else if(detector instanceof PushupProbe)detector.resetRep();
        else detector.lose();
      }
      if (activeFrame && !roundWasActive) watch.current.reset();
      roundWasActive = activeFrame;
      const wasReady=detector.ready;
      const rep=detector instanceof PushupProbe?detector.observe(frame,now,!!activeFrame):detector.observe(frame,now);
      paintEffort(detector,rep,current ? !!activeFrame : modeRef.current==='practice');
      if(pushups&&detector.ready&&!wasReady&&!current)audio.current.feedback('ready');
      if (rep) {
        if (current && activeFrame) {
          current.award(frame.time, now);
          const id = 'rep-'+current.score;
          const confirm = () => { if (round.current===current) feedback.confirm(id,'rep'); };
          if (feedback.emit(id,'rep',!!(duelRef.current || online.current)))
            audio.current.feedback(current.score%5 ? 'rep' : 'streak');
          if (splits.current.length<current.score) splits.current.push(frame.time-current.start);
          if (!duelRef.current && !online.current && modeRef.current!=='practice' && bestRef.current>0 && current.score===bestRef.current+1 &&
              feedback.emit('passed-best','record')) audio.current.feedback('record',.2);
          if (detector.completedCycle) duelRef.current?.claim(detector.completedCycle.start-current.start,
            detector.completedCycle.end-current.start,undefined,undefined,confirm);
          if (detector.completedCycle && current.phase(now) === 'active') online.current?.claim(detector.completedCycle,undefined,confirm);
          setScore(current.score);
        } else if (!current) {setCount(n => n + 1);audio.current.feedback('rep');}
        setCue(detector.cue);
      }
      if (detector.cue!==lastMovement.current) {
        movementTrail.current = [...movementTrail.current.slice(-23),{time:frame.time,from:lastMovement.current,to:detector.cue,checks:detector.diagnostics()}];
        lastMovement.current = detector.cue;
      }
      duelRef.current?.cameraReady(detector.ready);
      duelRef.current?.observe(frame.time, detector.valid);
      online.current?.observe(frame.time, detector.valid);
      const sample = {time: frame.time, valid: detector.valid, pose: frame.joints.length > 0, age: performance.now() - frame.time, inference};
      validation.current.sample({...sample, proxy: sample.age}, size, delegate.current);
      samples.push(sample);
      while (samples[0].time < frame.time - 5000) samples.shift();
      if (frame.time - lastReport < 400) return;
      setPoseSeen(sample.pose);
      setReady(detector.ready);
      setPart(detector instanceof SquatProbe ? detector.progress : 0);
      setTracking(detector.valid);
      lastReport = frame.time;
      setCue(detector.cue);
      let validTime = 0;
      for (let i = 1; i < samples.length; i++) {
        const interval = samples[i].time - samples[i - 1].time;
        if (interval <= 150 && samples[i].valid && samples[i - 1].valid) validTime += interval;
      }
      const elapsed = frame.time - samples[0].time;
      if (elapsed < 1000) { setMetrics(size + ' · Sampling…'); return; }
      const p95 = (key: 'age' | 'inference') => samples.map(s => s[key]).sort((a, b) => a - b)[Math.ceil(samples.length * .95) - 1].toFixed(1);
      const poses = samples.filter(sample => sample.pose).length;
      const poseIntervals = poses - Number(samples[0].pose);
      setMetrics(size + ' · ' + (poseIntervals * 1000 / elapsed).toFixed(1) + ' pose Hz · ' + ((samples.length - 1) * 1000 / elapsed).toFixed(1) + ' inference Hz · ' + poses + '/' + samples.length + ' pose returns · ' +
        (100 * validTime / elapsed).toFixed(1) + '% required-joint coverage · ' + p95('age') + ' ms p95 callback-to-result proxy · ' +
        p95('inference') + ' ms p95 inference');
    }, message => {
      const expected = ['GPU', 'CPU', 'Waiting for camera permission', 'Loading pose model', 'GPU failed. Loading CPU fallback'];
      if (!expected.includes(message)) {stop(); setEntry(mode);}
      if (message === 'CPU' || message === 'GPU') {opening.current=false; delegate.current = message;}
      setStatus(message);
    });
  }

  useEffect(() => {
    if (duel?.localStart == null || duelStarted.current) return;
    duelStarted.current = true;
    feedback.clear();
    round.current = new SquatRound(duel.localStart - countdownMs, duration,countdownMs);
    setScore(0);
    setSeconds(countdownMs/1000);
    setPhase('countdown');
  }, [duel?.localStart]);

  const playing = phase === 'active' || phase === 'countdown';
  useEffect(()=>{
    audio.current.setTheme(playing ? 'fitness' : phase==='finished' && !duel ? 'results' : undefined);
  },[playing,phase,!!duel]);
  const previousOpponent=useRef({round:'',score:0});
  useEffect(()=>{
    const next=duel?.snapshot;
    if(!next) return;
    const previous=previousOpponent.current;
    if(previous.round===next.round && next.otherScore>previous.score)
      audio.current.feedback('opponent',0,next.round+'-opponent-'+next.otherScore);
    previousOpponent.current={round:next.round,score:next.otherScore};
  },[duel?.snapshot.round,duel?.snapshot.otherScore]);
  const previousTracking=useRef(false);
  useEffect(()=>{
    if (playing && tracking!==previousTracking.current) audio.current.feedback(tracking?'recovered':'lost');
    previousTracking.current=tracking;
  },[playing,tracking]);
  const loaded = status === 'GPU' || status === 'CPU';
  const [spoken,setSpoken]=useState(false);
  const [showForm,setShowForm]=useState(false);
  useEffect(()=>{
    if(!pushups||!spoken||!soundEnabled||audioPreferences.muted||!window.speechSynthesis||!entry||!loaded)return;
    const phrase=phase==='countdown'?'Hold the raised position.':phase==='active'?'Lower, then press back up.':
      phase==='practice'?'Face the low camera and hold the top of a push-up.':'';
    if(!phrase)return;
    const line=new SpeechSynthesisUtterance(phrase);
    line.volume=audioPreferences.effects;
    if(!getAudioPreferences().muted)window.speechSynthesis.speak(line);
    return ()=>window.speechSynthesis.cancel();
  },[pushups,spoken,soundEnabled,audioPreferences.muted,audioPreferences.effects,phase,entry,loaded]);
  const finished = phase === 'finished' || phase === 'cancelled';
  const busy = status.startsWith('Loading') || status.startsWith('Waiting') || status.startsWith('GPU failed');
  const trouble = !loaded && !busy && status !== 'Camera off';
  // Solo rounds count down on the play screen, so the picture does not move when the round starts.
  const live=playing && !duel;
  const preparing=!!entry && !finished && phase!=='active' && !live;
  useAutoCountdown(!!entry && (pushups||entry!=='practice') && !duel && loaded && ready && !playing && !finished && !starting,
    ()=>void beginRound(entry==='ranked'));
  function backFromCamera() {
    stop();
    setEntry(null);
    setPhase('practice');
  }


  useEffect(() => {
    if (preparing || playing || finished) {
      window.scrollTo(0, 0);
      document.querySelector<HTMLElement>('main')?.focus({preventScroll: true});
    }
  }, [preparing,playing,finished]);

  // Enter starts and replays, unless a control already has the key.
  const idle=!duel && (finished || !entry);
  const startLatest=useRef(start);
  startLatest.current=start;
  useEffect(() => {
    if (!idle) return;
    const enter = (event: KeyboardEvent) => {
      if (event.key!=='Enter' || event.repeat || (event.target as Element).closest?.('a,button,input,summary,select,textarea,dialog')) return;
      event.preventDefault();
      startLatest.current(modeRef.current==='ranked'?'ranked':'play');
    };
    window.addEventListener('keydown', enter);
    return () => window.removeEventListener('keydown', enter);
  }, [idle]);

  useEffect(() => {
    if (!playing) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [playing]);

  return <>{(!playing && (!entry || !!duel || finished)) && chrome}<main className={preparing ? 'game-preparing' :
    playing ? 'game-screen'+(live?' fit-live':'')+(pushups?' pushup-screen':'')+(duel?.rival ? ' rival-fitness' : '') : 'wrap challenge'} tabIndex={-1}>
    {!entry && !finished && <section className="challenge-intro">
      <div><a href="#fitness">← Fitness Arena</a><h1>{pushups?'Push-up Battle':jacks ? 'Jumping Jacks' : 'Squat Challenge'}</h1>
        <p>{pushups?'Hold the raised position, lower, then press back up.':jacks ? 'Jump with arms up and feet apart, then return to standing.' :
          'Lower into a squat, then stand tall.'}</p>
        <IntroFacts best={best} items={pushups?['45 seconds','Low camera, facing you','Hands and shoulders in view']:jacks?['30 seconds','Face the camera','Whole body in view']:
          ['45 seconds','Stand sideways','Whole body in view']}/>
        <EntryActions activity={categoryId} duel={!!duel} ranked={!!enabledCategory && profileReady} start={start}
          options={pushups&&<><label><input type="checkbox" checked={spoken} onChange={event=>setSpoken(event.target.checked)}/> Spoken movement guidance</label>
            <label><input type="checkbox" checked={showForm} onChange={event=>setShowForm(event.target.checked)}/> Show form tips</label></>}/>
      </div><MoveFigure exercise={exercise}/>
    </section>}
    {connection && !finished && <p className="connection-note" role="status">{connection}</p>}
    {phase==='active' && duel && <DuelBoard game={duel}/>}
    {entry && duel?.rival && <RivalVideo room={duel.snapshot.room} round={duel.snapshot.round}
      camera={()=>video.current?.srcObject instanceof MediaStream ? video.current.srcObject : null}
      playing={phase==='active'} exit={()=>{duel.cancel();location.hash='#home';}}/>}

    {live && <LiveHud score={score} seconds={phase==='active'?seconds:duration/1000} duration={duration} untimed={pushups&&entry==='practice'}
      elapsed={phase==='active'&&round.current?performance.now()-round.current.start:0} rival={entry==='practice'?{best:0,splits:[]}:rival}
      sound={soundEnabled} toggleSound={()=>void toggleSound()} exit={stop}/>}
    {phase==='active' && duel && <div className="game-hud">
      <div><span>DETECTED REPS</span><ScoreValue value={score}/></div>
      <span className={'chip ' + (tracking ? 'tracking' : 'warning')}>{tracking ? 'Body detected' : 'Tracking unavailable'}</span>
      <div><span>SECONDS</span><strong>{seconds}</strong></div>
    </div>}
    {playing && duel && <ScoreFeedback events={feedback.events}/>}
    <div className="preview-set game-entry-preview" hidden={!entry || finished || trouble}>
      <div ref={stage} className="squat-preview" style={live ? {'--aspect':aspect} as CSSProperties :
        phase==='active' ? {width: 'min(calc(100vw - 38px), calc(min(62dvh, 720px) * ' + aspect + '))', aspectRatio: aspect} : undefined}>
        <video ref={video} muted playsInline />
        <canvas ref={overlay} aria-hidden="true" />
        {preparing && phase!=='countdown' && <PreviewGuide live={loaded} waiting={status.startsWith('Waiting')} tracking={poseSeen}
          ready={ready} stance={pushups?'pushup':jacks?'front':'side'}/>}
        {phase === 'countdown' && <div className="countdown" role="status" aria-label={'Starting in ' + seconds}>{seconds}</div>}
        {(phase==='active' || entry==='practice' && loaded) && <MoveGauge ref={gauge} exercise={exercise}/>}
        {miss.word && <span key={miss.id} className="move-word" data-way={jacks?'up':'down'} role="status">{miss.word}</span>}
        {live && <ScoreFeedback events={feedback.events}/>}
        {live && phase==='active' && <>
          {score>0 && <span key={score} className="rep-burst" data-five={score%5===0||undefined} aria-hidden="true">{score}</span>}
          {!tracking && <p className="fit-lost" role="status">{coach(cue || 'back in view').text}</p>}
          {showForm&&probe.current instanceof PushupProbe&&probe.current.formTip&&<p className="fit-tip">{probe.current.formTip}</p>}
        </>}
      </div>
      {entry && preparing && <Preparation loaded={loaded} waiting={status.startsWith('Waiting')}
        tracking={poseSeen} ready={ready} guide={pushups?'Place the camera low in front of you.':jacks?'Face the camera with your whole body in view.':'Stand sideways with your whole body in view.'}
        part={part}
        cue={phase==='countdown'?(pushups?'Hold the raised position.':'Stand tall.'):loaded ? cue : ''} mode={entry} busy={starting} duel={!!duel&&!pushups}
        back={backFromCamera} cancelCountdown={phase==='countdown'} sound={soundEnabled} toggleSound={()=>void toggleSound()}>
        {audioError && <p role="status">Sound unavailable. Visual cues are still on.</p>}
        {entry==='practice' && !pushups && !duel && loaded && <><p className="practice-count" role="status"><strong>{count}</strong> {count===1?'rep':'reps'}</p>
          <button className="primary" onClick={()=>setEntry('play')}>Start a round</button></>}
        {advanced && <details className="diagnostics"><summary>Advanced camera tools</summary>
          <p>{status}</p><output>{metrics}</output>
          <label><input type="checkbox" checked={cpu} onChange={event=>setCpu(event.target.checked)}/> Force CPU on next start</label>
          <button onClick={()=>start(entry)}>Reset camera</button>
          <ValidationControls capture={validation.current} label={categoryId} available={loaded && tracking}/>
          <MovementDiagnostics read={()=>({activity:categoryId,...probe.current.diagnostics(),transitions:movementTrail.current})}/>
        </details>}
      </Preparation>}
    </div>
    {entry && trouble && <CameraRecovery error={status} retry={()=>start(entry)} back={backFromCamera}/>}
    {phase==='active' && duel && <div className="game-controls">
      <p role="status" className={cue === 'Rep counted' ? 'rep-cue' : ''}>{cue === 'Rep counted' ? 'Ready for the next rep' : cue}</p>
      {showForm&&probe.current instanceof PushupProbe&&probe.current.formTip&&<p>{probe.current.formTip}</p>}
      <button className="quiet" aria-pressed={soundEnabled} onClick={()=>void toggleSound()}>Sound {soundEnabled?'on':'off'}</button><button className="quiet" onClick={stop}>Exit</button>
    </div>}
    {finished && duel && <p className="notice-panel" role="status">Waiting for the confirmed private match result.</p>}
    {finished && !duel && <ResultTicket
      chip={receipt?.state === 'confirmed' ? 'Confirmed' : sending || receiptError ? 'Pending' : phase === 'finished' ? 'Unranked' : 'Cancelled'}
      title={phase === 'finished' ? 'Round complete' : 'Round stopped'}
      score={receipt?.state === 'confirmed' ? receipt.score : score} unit={(receipt?.state === 'confirmed' ? receipt.score : score)===1?'rep':'reps'}
      record={<>{newBest && !receipt && <p className="fit-stamp">New best!</p>}{receipt?.state === 'confirmed' && <Trophy/>}<ScoreFeedback events={feedback.events.filter(event=>event.id==='casual-record'||event.id==='online-record')} result/></>}
      facts={[['Round',pushups&&entry==='practice'?'Practice':duration/1000+' sec'],['Per rep',secondsPerRep(splits.current)],['Personal best',best]]}
      actions={<><button className="primary" onClick={()=>start(entry==='ranked'?'ranked':'play')}>Play again</button>
        <a className="button" href={receipt?.state === 'confirmed' ? '#rankings' : casualHref(pushups?'pushups':jacks?'jacks':'squats',casual.result?.rule)}>Leaderboard</a>
        <a className="button quiet" href="#fitness">Change game</a></>}>
      {entry!=='practice' && <RepChart splits={splits.current} rival={rival} duration={duration}/>}
      {phase==='finished' && entry!=='practice' && <CasualResult result={casual.result} game={pushups?'pushups':jacks?'jacks':'squats'}/>}
      {advanced && <ValidationControls capture={validation.current} label={categoryId} available={false}/>}
      {sending && <p role="status">Confirming score…</p>}
      {receiptError && <p role="status">Score confirmation is unavailable. Your local count is shown.</p>}
      {receiptError && <button onClick={() => { if (pending.current) void submitResult(pending.current); }}>Retry confirmation</button>}
    </ResultTicket>}
  </main></>;
}
