import {useEffect, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {MovementDiagnostics} from './movement-diagnostics';
import {Camera} from './camera';
import type {DuelGame} from './duel-client';
import {DuelBoard} from './duel-board';
import {ValidationCapture, ValidationControls} from './validation';
import {SquatProbe} from './squat';
import {JackProbe, JACKS_RULES} from './jumping-jacks';
import {COUNTDOWN_MS, ROUND_MS, SquatRound} from './round';
import {competition, fetchCategories, OnlineSolo, readPlayer, SQUAT_CATEGORY, type Category, type OnlineResult} from './competition';
import {SkeletonPreview} from './skeleton';
import {JackArt, SquatArt} from './arena';
import {Trophy} from './trophy';
import {RivalVideo} from './rival-video';
import {ArenaAudio} from './arena-audio';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from './audio-preferences';
import {ScoreFeedback, ScoreValue, isNewRecord, useScoreFeedback} from './score-feedback';

export default function Challenge({chrome, duel, jacks = false}: {chrome: ReactNode; duel?: DuelGame; jacks?: boolean}) {
  const duration = jacks ? 30000 : ROUND_MS;
  const categoryId = jacks ? JACKS_RULES : SQUAT_CATEGORY;
  const key = 'motionleague.' + categoryId + '.best';
  const [best, setBest] = useState(() => {
    try {
      const value = Number(localStorage.getItem(key));
      return Number.isInteger(value) && value >= 0 && value <= (jacks ? 37 : 30) ? value : 0;
    } catch { return 0; }
  });
  const feedback = useScoreFeedback();
  const bestRef = useRef(best);
  bestRef.current = best;
  const createProbe = () => jacks ? new JackProbe() : new SquatProbe();
  const duelRef = useRef(duel);
  duelRef.current = duel;
  const duelStarted = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const skeleton = useRef<SkeletonPreview | null>(null);
  const [poseSeen, setPoseSeen] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [aspect, setAspect] = useState(4 / 3);
  const camera = useRef<Camera | null>(null);
  const validation = useRef(new ValidationCapture());
  const delegate = useRef('Unknown');
  const [status, setStatus] = useState('Camera off');
  const [metrics, setMetrics] = useState('');
  const [cue, setCue] = useState('');
  const [cpu, setCpu] = useState(false);
  const audio = useRef<ArenaAudio>(null!);
  audio.current ??= new ArenaAudio();
  const soundEnabled=useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences).enabled;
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
    }
    setReady(false);
    lastFrame.current = -Infinity;
    probe.current = createProbe();
    camera.current?.stop();
    setStatus('Camera off');
    setCue('');
  }

  async function toggleSound() {
    const enabled=!getAudioPreferences().enabled;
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
    round.current = new SquatRound(start, duration);
    feedback.clear();
    setScore(0);
    lastTick.current = 3;
    audio.current.feedback('countdown');
    setSeconds(3);
    setPhase('countdown');
  }

  useEffect(() => {
    if (!competition) return;
    let alive = true;
    Promise.all([fetchCategories(), readPlayer()]).then(([categories, profile]) => {
      if (!alive) return;
      setEnabledCategory(categories.find(category => category.id === categoryId && category.version === 1 && category.kind === 'rep') ?? null);
      setProfileReady(!!profile);
    }).catch(() => { if (alive) setConnection('Online service unavailable. Local play is unranked.'); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const clock = window.setInterval(() => {
      const now = performance.now();
      if (lastFrame.current !== -Infinity && now - lastFrame.current > 150) {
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
        validation.current.finish(now, 'Round complete', current.score);
        audio.current.feedback('finish');
        setScore(current.score);
        if (local && isNewRecord(current.score,bestRef.current)) {
          setBest(current.score);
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

  function start() {
    const element = video.current;
    if (!element || !overlay.current) return;
    skeleton.current ??= new SkeletonPreview(overlay.current);
    camera.current ??= new Camera(element);
    stop();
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
      if (now - frame.time <= 150) skeleton.current?.draw(frame);
      else skeleton.current?.clear();
      lastFrame.current = frame.time;
      const current = round.current;
      const activeFrame = current?.phase(now) === 'active' && frame.time >= current.start;
      const detector = probe.current;
      if (activeFrame && !roundWasActive) detector.lose();
      roundWasActive = activeFrame;
      if (detector.observe(frame, now)) {
        if (current && activeFrame) {
          current.award(frame.time, now);
          const id = 'rep-'+current.score;
          const confirm = () => { if (round.current===current) feedback.confirm(id,'rep'); };
          if (feedback.emit(id,'rep',!!(duelRef.current || online.current)))
            audio.current.feedback('rep');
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
      if (!expected.includes(message)) stop();
      if (message === 'CPU' || message === 'GPU') delegate.current = message;
      setStatus(message);
    });
  }

  useEffect(() => {
    if (duel?.localStart == null || duelStarted.current) return;
    duelStarted.current = true;
    feedback.clear();
    round.current = new SquatRound(duel.localStart - COUNTDOWN_MS, duration);
    setScore(0);
    setSeconds(3);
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
  const finished = phase === 'finished' || phase === 'cancelled';
  const loaded = status === 'GPU' || status === 'CPU';
  const busy = status.startsWith('Loading') || status.startsWith('Waiting') || status.startsWith('GPU failed');
  const trouble = !loaded && !busy && status !== 'Camera off';

  useEffect(() => {
    if (playing || finished) {
      window.scrollTo(0, 0);
      document.querySelector<HTMLElement>('main')?.focus({preventScroll: true});
    }
  }, [playing, finished]);

  useEffect(() => {
    if (!playing) return;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [playing]);

  return <>{!playing && chrome}<main className={playing ? 'game-screen'+(duel?.rival ? ' rival-fitness' : '') : 'wrap challenge'} tabIndex={-1}>
    {!playing && !finished && <section className="challenge-intro">
      <div><a href="#fitness">← Fitness Arena</a><h1>{jacks ? 'Jumping Jacks' : 'Squat Challenge'}</h1><p>{jacks ? 'Raise both arms and widen your stance, then return to arms down and feet close. Controlled step-jacks can qualify. The game scores open–close movement, without detecting flight.' : 'Stand tall, lower into a squat, then return to standing. Complete as many qualifying reps as you comfortably can in 45 seconds.'}</p></div>
      {jacks ? <JackArt/> : <SquatArt/>}
    </section>}
    {connection && !finished && <p className="connection-note" role="status">{connection}</p>}
    {playing && duel && <DuelBoard game={duel}/>}
    {duel?.rival && <RivalVideo room={duel.snapshot.room} round={duel.snapshot.round}
      camera={()=>video.current?.srcObject instanceof MediaStream ? video.current.srcObject : null}
      playing={playing} exit={()=>{duel.cancel();location.hash='#home';}}/>}

    {playing && <div className="game-hud">
      <div><span>{duel || online.current ? 'DETECTED REPS' : 'REPS'}</span><ScoreValue value={score}/></div>
      <span className={'chip ' + (tracking ? 'tracking' : 'warning')}>{tracking ? 'Body detected' : 'Tracking unavailable'}</span>
      <div><span>SECONDS</span><strong>{phase === 'countdown' ? duration / 1000 : seconds}</strong></div>
    </div>}
    {playing && <ScoreFeedback events={feedback.events}/>}
    <div className={finished ? 'preview-set hidden' : 'preview-set'}>
      <div className="squat-preview" style={playing ? {width: 'min(calc(100vw - 38px), calc(min(50dvh, 540px) * ' + aspect + '))', aspectRatio: aspect} : undefined}>
        <video ref={video} muted playsInline />
        <canvas ref={overlay} aria-hidden="true" />
        {!loaded && !playing && <p className="preview-placeholder">{busy ? status : 'Camera preview'}</p>}
        {loaded && !playing && <div className="framing-guide" aria-hidden="true"/>}
        {phase === 'countdown' && <div className="countdown" role="status" aria-label={'Starting in ' + seconds}>{seconds}</div>}
      </div>
      {!playing && <section className="setup-panel">
        <h2>Camera setup</h2>
        <p>{jacks ? 'Face forward. Keep your head, hands overhead and both feet in view. Stand with arms down and feet close to calibrate.' :
          'Start side-on or slightly diagonal. Keep your head and both feet in view, with the near shoulder, hip, knee and ankle visible. Set your device on a stable surface and clear the area.'}</p>
        <p>Video is processed here. No microphone is requested.</p>
        <p className={trouble ? 'setup-status warning' : 'setup-status'} role="status">{trouble
          ? /denied|notallowed/i.test(status) ? 'Camera permission denied. Allow camera access in Chrome’s site settings, then retry.'
          : /notfound|not found/i.test(status) ? 'Camera not found. Connect a camera and retry.'
          : /notreadable|could not start/i.test(status) ? 'Camera unavailable. Close other apps using the camera, then retry.'
          : status + ' Check your connection or try Chrome on localhost or HTTPS, then retry.'
          : loaded ? (poseSeen ? 'Body detected' : 'Looking for your body') + ' · ' + status
          : status}</p>
        <div className="controls">
          <button className="primary" onClick={start} disabled={busy}>{trouble ? 'Retry camera' : loaded ? 'Reset camera' : 'Enable camera'}</button>
          <button onClick={stop}>Stop camera</button>
          <button type="button" aria-pressed={soundEnabled} onClick={() => void toggleSound()}>Sound {soundEnabled ? 'on' : 'off'}</button>
        </div>
        {audioError && <p role="status">Sound unavailable. Visual cues are still on.</p>}
        <details className="diagnostics">
          <summary>Camera diagnostics</summary>
          <label><input type="checkbox" checked={cpu} onChange={event => setCpu(event.target.checked)} /> Force CPU on next start</label>
          <output>{metrics}</output>
          <ValidationControls capture={validation.current} label={categoryId} available={loaded && tracking}/>
        </details>
        <MovementDiagnostics read={() => ({activity:categoryId,...probe.current.diagnostics(),transitions:movementTrail.current})}/>
      </section>}
    </div>
    {!playing && !finished && <section className="practice-panel">
      <div><h2>Unranked practice · {count} {count === 1 ? 'rep' : 'reps'}</h2>
        <p role="status">{ready ? 'Ready to start' : cue || 'Enable the camera to begin setup.'}</p>
        {enabledCategory && !profileReady && <a href="#rankings">Set a display name for online scores</a>}</div>
      {!duel && <div className="controls">
        <button className="primary" disabled={!ready || starting} onClick={() => void beginRound(false)}>Start {duration / 1000}-second challenge</button>
        {enabledCategory && profileReady && <button disabled={!ready || starting} onClick={() => void beginRound(true)}>{starting ? 'Connecting…' : 'Start ranked challenge'}</button>}
      </div>}
    </section>}
    {playing && <div className="game-controls">
      <p role="status" className={cue === 'Rep counted' ? 'rep-cue' : ''}>{phase === 'countdown' ? 'Stand tall' : cue === 'Rep counted' ? 'Ready for the next rep' : cue}</p>
      <button onClick={stop}>Stop camera</button>
    </div>}
    {finished && duel && <p className="notice-panel" role="status">Waiting for the confirmed private match result.</p>}
    {finished && !duel && <section className="results-frame" aria-label="Results">
      <div className="score-ticket"><span className="chip">{receipt?.state === 'confirmed' ? 'Confirmed' :
          sending || receiptError ? 'Pending' : phase === 'finished' ? 'Unranked' : 'Cancelled'}</span>
        {receipt?.state === 'confirmed' && <Trophy/>}
        <h1>{phase === 'finished' ? 'Round complete' : 'Round stopped'}</h1>
        <ScoreFeedback events={feedback.events.filter(event=>event.kind==='record')} result/>
        <p className="result-count">{receipt?.state === 'confirmed' ? receipt.score : score}</p>
        <p>{jacks ? 'Jumping Jacks · 30 sec challenge' : 'Bodyweight squats · 45 sec challenge'}</p>
        <p>Local personal best: <strong>{best}</strong></p>
        <ValidationControls capture={validation.current} label={categoryId} available={false}/>
        {sending && <p role="status">Confirming score…</p>}
        {receiptError && <p role="status">Score confirmation is unavailable. Your local count is shown.</p>}
        {receiptError && <button onClick={() => { if (pending.current) void submitResult(pending.current); }}>Retry confirmation</button>}
        {receipt?.state === 'confirmed' && <a href="#rankings">View rankings</a>}
        <div className="controls"><button className="primary" onClick={start}>Play again</button><a className="button" href="#fitness">Change activity</a></div>
      </div>
    </section>}
  </main></>;
}
