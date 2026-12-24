import {CasualResult,casualHref,useCasualScore} from './casual';
import {ResultTicket} from './results';
import {useEffect, useRef, useState, useSyncExternalStore, type ReactNode} from 'react';
import {Camera} from './camera';
import type {DuelGame} from './duel-client';
import {DuelBoard} from './duel-board';
import {ValidationCapture, ValidationControls} from './validation';
import {SkeletonPreview} from './skeleton';
import {RivalVideo} from './rival-video';
import {ArenaAudio} from './arena-audio';
import {getAudioPreferences,subscribeAudioPreferences,updateAudioPreferences} from './audio-preferences';
import type {StagePose} from './arcade-canvas';
import {createArcadeRenderer, type RenderQuality} from './arcade-renderer';
import {OBSTACLE_PROFILE, RAPID_PROFILE, TACTICAL_PROFILE, ArcadePractice, ArcadeTracking, ObstacleRun, type Slot} from './obstacle-run';
import {COUNTDOWN_MS} from './round';
import {competition, fetchCategories, OnlineSolo, readPlayer, type Category, type OnlineResult} from './competition';
import {ArcadeCover} from './arcade-art';
import {CameraRecovery,EntryActions,IntroFacts,PreviewGuide,Preparation,cameraAdvanced,cameraCpu,useAutoCountdown,type EntryMode} from './game-entry';
import {MovementDiagnostics} from './movement-diagnostics';
import {AttackGesture} from './tactical';
import {ScoreFeedback, ScoreValue, isNewRecord, useScoreFeedback} from './score-feedback';

const label = (slot: Slot) => slot.action === 'duck' ? '↓ Duck' :
  slot.lane === -1 ? '← Step left' : slot.lane === 1 ? 'Step right →' : '↑ Step to center';
function localBest(key: string, maximum: number) {
  try {
    const n = Number(localStorage.getItem(key));
    return Number.isInteger(n) && n >= 0 && n <= maximum && n % 100 === 0 ? n : 0;
  } catch { return 0; }
}

export function Arcade({chrome, duel, rapid = false, tactical = false}: {chrome: ReactNode; duel?: DuelGame; rapid?: boolean; tactical?: boolean}) {
  const activity = tactical ? TACTICAL_PROFILE : rapid ? RAPID_PROFILE : OBSTACLE_PROFILE;
  const maximum = activity.course.length * 100;
  const bestKey = 'motionleague.' + activity.id + '.best';
  const title = tactical ? 'Tactical Obstacle Duel' : rapid ? 'Rapid Dodge' : 'Obstacle Run';
  const feedback = useScoreFeedback();
  const casual = useCasualScore(()=>{ if (feedback.emit('casual-record','record')) audio.current.feedback('record',.23); });
  const readyCharge = useRef(false);
  const gesture = useRef(new AttackGesture());
  const duelRef = useRef(duel);
  duelRef.current = duel;
  const duelStarted = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLCanvasElement>(null);
  const camera = useRef<Camera | null>(null);
  const validation = useRef(new ValidationCapture());
  const delegate = useRef('Unknown');
  const preview = useRef<SkeletonPreview | null>(null);
  const tracker = useRef(new ArcadeTracking());
  const run = useRef<ObstacleRun | null>(null);
  const network = useRef<OnlineSolo | null>(null);
  const pending = useRef<{session: OnlineSolo; cancel: boolean; complete: boolean} | null>(null);
  const generation = useRef(0);
  const audio = useRef<ArenaAudio>(null!);
  audio.current ??= new ArenaAudio();
  const lastPose = useRef(-Infinity);
  const posted = useRef(0);
  const streak = useRef(0);
  const previousOpponent = useRef({round:'',score:0});
  const practice = useRef(new ArcadePractice());
  const [phase, setPhase] = useState<'setup' | 'countdown' | 'active' | 'result' | 'stopped'>('setup');
  const [status, setStatus] = useState('Camera off');
  const [entry,setEntry]=useState<EntryMode|null>(null);
  const [advanced]=useState(cameraAdvanced);
  const opening=useRef(false);
  const [message, setMessage] = useState('Enable the camera to begin.');
  const [tracking, setTracking] = useState(false);
  const [ready, setReady] = useState(false);
  const [part, setPart] = useState(0);
  const [aspect, setAspect] = useState(4/3);
  const [steps, setSteps] = useState({left: false, right: false, duck: false});
  const [diag, setDiag] = useState('');
  const [cpu, setCpu] = useState(cameraCpu);
  const [showCamera,setShowCamera] = useState(true);
  const [quality,setQuality] = useState<RenderQuality>('auto');
  const qualityRef = useRef(quality);
  qualityRef.current = quality;
  const sound=useSyncExternalStore(subscribeAudioPreferences,getAudioPreferences).enabled;
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => localBest(bestKey, maximum));
  const bestRef = useRef(best);
  bestRef.current = best;
  const [seconds, setSeconds] = useState(activity.duration / 1000);
  const [cue, setCue] = useState('Stand upright in center');
  const [index, setIndex] = useState(0);
  const [category, setCategory] = useState<Category | null>(null);
  const [profile, setProfile] = useState(false);
  const [starting, setStarting] = useState(false);
  const [result, setResult] = useState<OnlineResult | null>(null);
  const [sending, setSending] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const playing = phase === 'countdown' || phase === 'active';
  const inGame=phase==='active';
  const done = phase === 'result' || phase === 'stopped';
  useEffect(()=>{
    audio.current.setTheme(playing ? 'arcade' : phase==='result' && !duel ? 'results' : undefined);
  },[playing,phase,!!duel]);
  const previousTracking = useRef(false);
  useEffect(()=>{
    if (playing && previousTracking.current!==tracking) audio.current.feedback(tracking?'recovered':'lost');
    previousTracking.current=tracking;
  },[playing,tracking]);

  function runIsActive() { return !!run.current; }

  async function send(record: NonNullable<typeof pending.current>) {
    setSending(true);
    setNetworkError('');
    try {
      const receipt = await record.session.finish(record.cancel, record.complete);
      if (pending.current === record) setResult(receipt);
      if (receipt.state === 'confirmed') {
        const before = await record.session.bestBefore;
        if (pending.current === record && before !== null && isNewRecord(receipt.score,before) &&
            feedback.emit('online-record','record')) audio.current.feedback('record',.23);
      }
    } catch {
      if (pending.current === record) setNetworkError('Score confirmation unavailable. Your local score is shown.');
    } finally {
      if (pending.current === record) setSending(false);
    }
  }

  function dispose(cancel: boolean) {
    generation.current++;
    setStarting(false);
    camera.current?.stop();
    preview.current?.clear();
    const session = network.current;
    network.current = null;
    if (session) {
      const record = {session, cancel, complete: !!tracker.current.latest};
      pending.current = record;
      void send(record);
    }
    tracker.current.lose();
    setTracking(false);
    setReady(false);
    setStatus('Camera off');
  }

  function stop() {
    opening.current=false;
    audio.current.close();
    gesture.current.reset();
    if (duelRef.current) {
      if (runIsActive() || duelRef.current.snapshot.meReady) duelRef.current.cancel();
      duelRef.current.cameraReady(false);
    }
    validation.current.finish(performance.now(), 'Camera stopped', run.current?.score);
    if (run.current) {
      setScore(run.current.score);
      run.current = null;
      setPhase('stopped');
    } else setEntry(null);
    dispose(true);
    setMessage('Camera stopped. Enable it to recalibrate.');
  }

  useEffect(() => {
    let alive = true;
    if (competition) Promise.all([fetchCategories(), readPlayer()]).then(([categories, player]) => {
      if (!alive) return;
      setCategory(categories.find(c => c.id === activity.id && c.version === 1 && c.kind === 'slot') ?? null);
      setProfile(!!player);
    }).catch(() => { if (alive) setNetworkError('Online service unavailable. Local play is unranked.'); });
    const hide = () => { if (document.hidden) stop(); };
    const offline = () => { network.current?.connectionLost(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') stop(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('orientationchange', stop);
    window.addEventListener('pagehide', stop);
    window.addEventListener('offline', offline);
    window.addEventListener('keydown', escape);
    return () => {
      alive = false;
      generation.current++;
      camera.current?.stop();
      audio.current.close();
      if (network.current) void network.current.finish(true, false).catch(() => {});
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('orientationchange', stop);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('offline', offline);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  useEffect(() => {
    if (!playing && !done) return;
    window.scrollTo(0, 0);
    document.querySelector('main')?.focus({preventScroll: true});
  }, [playing, done]);

  useEffect(() => {
    if (!tactical || !duel || !run.current || duel.snapshot.state!=='scheduled') return;
    const charged = (duel.snapshot.charge ?? 0)>=3;
    if (charged && !readyCharge.current &&
        feedback.emit('charge-'+duel.snapshot.revision,'ready')) audio.current.feedback('ready');
    readyCharge.current = charged;
    for (const attack of duel.snapshot.attacks ?? []) {
      const kind = attack.incoming && attack.state==='hit' ? 'counter' :
        !attack.incoming && attack.state==='miss' ? 'bonus' :
        attack.incoming && ['committed','armed'].includes(attack.state) ? 'incoming' : null;
      if (!kind) continue;
      const afterImpact = Date.now()-Date.parse(attack.impact);
      const visible = kind==='incoming' ? afterImpact<0 : afterImpact<=1600;
      if (!visible) continue;
      const fresh = kind==='counter' ? feedback.confirm(attack.id+'-counter','counter') :
        feedback.emit(attack.id+'-'+kind,kind);
      if (fresh) audio.current.feedback(kind,0,attack.id+'-'+kind);
    }
  },[duel?.snapshot,tactical]);

  useEffect(()=>{
    const next=duel?.snapshot;
    if(!next) return;
    const previous=previousOpponent.current;
    if(previous.round===next.round && next.otherScore>previous.score)
      audio.current.feedback('opponent',0,next.round+'-opponent-'+next.otherScore);
    previousOpponent.current={round:next.round,score:next.otherScore};
  },[duel?.snapshot.round,duel?.snapshot.otherScore]);

  function flush(active: ObstacleRun) {
    while (posted.current < active.results.length) {
      const event = active.results[posted.current++];
      if (event.success && event.startedAt !== undefined) {
        const id = 'slot-'+event.slot.id;
        const confirm = event.attack ? undefined : () => { if (run.current===active) feedback.confirm(id,'obstacle'); };
        if (event.attack && feedback.emit(event.attack+'-counter','counter',true))
          audio.current.feedback('counter',0,event.attack+'-counter');
        if (!event.attack && feedback.emit(id,'obstacle',!!(network.current || duelRef.current))) {
          audio.current.feedback('obstacle');
          if (++streak.current%3===0) audio.current.feedback('streak',.2);
          if (tactical) audio.current.feedback('charge',.12);
        }
        network.current?.claim({start: event.startedAt, end: active.start + event.slot.impact},event.slot.id,confirm);
        duelRef.current?.claim(event.startedAt-active.start,event.slot.impact,event.slot.id,event.attack,confirm);
      } else {
        if (event.attack) duelRef.current?.missedCounter(event.attack,event.observed);
        streak.current=0;
        audio.current.feedback('miss');
      }
    }
  }

  useEffect(() => {
    const canvas = inGame ? stage.current : null;
    if (!canvas) return;
    const resize = ({width,height}: Pick<DOMRectReadOnly,'width'|'height'>) => {
      const ratio = Math.min(devicePixelRatio || 1, quality === 'lite' ? 1 : 1.5);
      const nextWidth = Math.max(1,Math.floor(width*ratio));
      const nextHeight = Math.max(1,Math.floor(height*ratio));
      if (canvas.width !== nextWidth) canvas.width = nextWidth;
      if (canvas.height !== nextHeight) canvas.height = nextHeight;
    };
    resize(canvas.getBoundingClientRect());
    const observer = new ResizeObserver(([entry]) => resize(entry.contentRect));
    observer.observe(canvas);
    return () => observer.disconnect();
  },[inGame,quality]);

  useEffect(() => {
    let handle = 0;
    let lastUi = -Infinity;
    let cueId = -1;
    let countdown = -1;
    const renderer = createArcadeRenderer();
    let activeAudioRound: ObstacleRun | null = null;
    let finalTick = -1;
    const prefersMotion = matchMedia('(prefers-reduced-motion: no-preference)');
    const draw = (now: number) => {
      const active = run.current;
      const detector = tracker.current;
      if (detector.latest && now - lastPose.current > 150) {
        detector.lose();
        duelRef.current?.cameraReady(false);
        active?.observe(null, now);
        preview.current?.clear();
        setTracking(false);
        setReady(false);
        setMessage(detector.message);
      }
      if (active) {
        const game = duelRef.current;
        if (tactical && game && detector.latest && now-lastPose.current<=150) {
          for (const attack of game.snapshot.attacks ?? []) {
            if (!attack.incoming) continue;
            if (attack.state==='reserved') game.acknowledge('attack_ack',attack.id);
            if ((attack.state==='committed' || attack.state==='armed') &&
                active.installReplacement(attack.slot,attack.id,attack.lane,now) && attack.state==='committed') {
              game.acknowledge('attack_seen',attack.id);
            }
          }
        }
        active.tick(now);
        flush(active);
        const slot = active.next;
        const elapsed = now - active.start;
        const warned = slot && elapsed >= slot.cue && elapsed < slot.impact;
        if (warned && cueId !== slot.id) {
          cueId = slot.id;
          audio.current.play(400);
        }
        if (elapsed < 0) {
          const remaining = Math.ceil(-elapsed / 1000);
          if (remaining !== countdown) audio.current.feedback('countdown');
          countdown = remaining;
        } else {
          countdown = -1;
          if (activeAudioRound!==active) {
            activeAudioRound=active;
            finalTick=-1;
            audio.current.feedback('start');
          }
          const remaining=Math.ceil((active.end-now)/1000);
          if (remaining>0 && remaining<=5 && remaining!==finalTick) {
            finalTick=remaining;
            audio.current.feedback('final');
          }
        }
        if (now - lastUi >= 45) {
          lastUi = now;
          setPhase(elapsed < 0 ? 'countdown' : 'active');
          setSeconds(Math.max(0, Math.ceil((elapsed < 0 ? -elapsed : active.end - now) / 1000)));
          setScore(active.score);
          setIndex(active.results.length);
          const lane = detector.latest?.lane;
          const tooFar = warned && lane != null && (slot.action === 'duck' ? lane !== slot.lane : Math.abs(lane - slot.lane) > 1);
          setCue(elapsed < 0 ? 'Stand upright in center' : !detector.latest ? 'Tracking lost. Stand upright in view.' :
            tooFar ? 'Skip this obstacle. Reset to center safely.' : warned ? (game?.snapshot.attacks?.some(a => a.incoming && a.slot===slot.id && (a.state==='committed'||a.state==='armed')) ? 'Counter · ' : '') + label(slot) : slot ? 'Get ready for the next cue' : 'Finish line');
        }
        if (now >= active.end) {
          run.current = null;
          setScore(active.score);
          audio.current.feedback('finish');
          if (!duelRef.current && !network.current && isNewRecord(active.score,bestRef.current)) {
            setBest(active.score);
            if (feedback.emit('local-record','record')) audio.current.feedback('record',.23);
            try { localStorage.setItem(bestKey, String(active.score)); } catch { /* Current-tab best remains available. */ }
          }
          if (!duelRef.current && !network.current) casual.finish(active.score);
          validation.current.finish(now, 'Round complete', active.score);
          duelRef.current?.finish(!!detector.latest && now - lastPose.current <= 150);
          dispose(false);
          setPhase('result');
        }
      } else { cueId = -1; countdown = -1; }
      if (stage.current && active) {
        const canvas = stage.current;
        const current = detector.latest, base = detector.calibration;
        const pose: StagePose = {lane: detector.visualLane,
          lateral: current && base ? Math.max(-1,Math.min(1,(current.hip.x-base.hip.x)/(.35*base.length))) : undefined,
          duck: !!(current && base && current.hip.y-base.hip.y >= .15*base.length &&
            current.shoulder.y-base.shoulder.y >= .18*base.length &&
            current.knee.some((angle,i)=>base.knee[i]-angle>=25))};
        renderer.draw(canvas,now,active,pose,!prefersMotion.matches,qualityRef.current);
      }
      handle = requestAnimationFrame(draw);
    };
    handle = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(handle);
  }, []);

  function enable(mode:EntryMode=entry ?? 'play') {
    if (opening.current || !video.current || !overlay.current) return;
    if (getAudioPreferences().enabled) void audio.current.enable();
    audio.current.setTheme();
    audio.current.resetEvents();
    streak.current=0;
    dispose(true);
    opening.current=true;
    setEntry(mode);
    setStatus('Waiting for camera permission');
    pending.current = null;
    setResult(null);
    setSending(false);
    setNetworkError('');
    setPhase('setup');
    setMessage('Face the camera with both feet visible.');
    setDiag('');
    setSteps({left: false, right: false, duck: false});
    practice.current = new ArcadePractice();
    tracker.current = new ArcadeTracking();
    camera.current ??= new Camera(video.current);
    preview.current ??= new SkeletonPreview(overlay.current);
    let size = '';
    let samples: {time: number; valid: boolean; delay: number}[] = [];
    let report = -Infinity;
    void camera.current.start(cpu, (frame, inference) => {
      const dimensions = frame.width + ' × ' + frame.height;
      if (size && size !== dimensions) {
        stop();
        setEntry(mode);
        setStatus('Camera framing changed. Try again to recalibrate.');
        return;
      }
      if (!size) setAspect(frame.width / frame.height);
      size = dimensions;
      const now = performance.now();
      if (now - frame.time <= 150) preview.current?.draw(frame);
      else preview.current?.clear();
      const detector = tracker.current;
      const observation = detector.observe(frame, now);
      if (observation === undefined) return;
      if (observation) lastPose.current = frame.time;
      duelRef.current?.cameraReady(!!detector.ready);
      duelRef.current?.observe(frame.time, !!observation);
      if (run.current) {
        const current = run.current;
        const game = duelRef.current;
        const slot = current.next;
        const elapsed = frame.time-current.start;
        const betweenCues = !slot || elapsed<slot.cue;
        const cooldown = Date.parse(game?.snapshot.cooldownUntil ?? '');
        const available = tactical && elapsed>=0 && betweenCues && !!game?.snapshot.connected &&
          (game.snapshot.charge ?? 0)>=3 && !(cooldown>Date.now()) &&
          !game.snapshot.attacks?.some(a => !a.incoming && ['reserved','committed','armed'].includes(a.state));
        if (tactical && gesture.current.observe(frame,now,
            observation?.lane===0 && observation.upright && observation.settled,available)) game?.attack();
        current.observe(observation, frame.time);
        flush(run.current);
        network.current?.observe(frame.time, !!observation);
      } else {
        const previous = practice.current.progress;
        practice.current.observe(observation,detector.calibration);
        if (previous!==practice.current.progress) setSteps(practice.current.progress);
      }
      const sample = {time: frame.time, valid: !!observation, delay: performance.now() - frame.time};
      validation.current.sample({time: sample.time, valid: sample.valid, pose: frame.joints.length > 0,
        proxy: sample.delay, inference}, size, delegate.current);
      samples.push(sample);
      while (samples[0].time < frame.time - 5000) samples.shift();
      if (frame.time - report < 400) return;
      report = frame.time;
      setTracking(detector.visible);
      setReady(!!detector.ready);
      setPart(detector.progress);
      setMessage(detector.message);
      const duration = frame.time - samples[0].time;
      if (duration < 1000) return;
      let validTime = 0, observed = 0;
      for (let i = 1; i < samples.length; i++) {
        const gap = samples[i].time - samples[i-1].time;
        if (samples[i].valid) observed++;
        if (gap <= 150 && samples[i].valid && samples[i-1].valid) validTime += gap;
      }
      const p95 = samples.map(s => s.delay).sort((a,b) => a-b)[Math.ceil(samples.length*.95)-1];
      setDiag(size + ' · ' + (observed*1000/duration).toFixed(1) + ' valid pose Hz · ' +
        (validTime/duration*100).toFixed(1) + '% coverage · ' + p95.toFixed(1) +
        ' ms p95 callback-to-result proxy · ' + inference.toFixed(1) + ' ms latest inference');
    }, value => {
      if (!['GPU','CPU','Waiting for camera permission','Loading pose model','GPU failed. Loading CPU fallback'].includes(value)) {stop();setEntry(mode);}
      if (value === 'CPU' || value === 'GPU') {opening.current=false; delegate.current = value;}
      setStatus(value);
    });
  }

  async function begin(ranked: boolean) {
    if (getAudioPreferences().enabled) void audio.current.enable();
    const detector = tracker.current;
    if (starting || run.current || !detector.ready || !detector.calibration || performance.now() - lastPose.current > 150) return;
    const serial = ++generation.current;
    let now = performance.now();
    if (ranked && category && profile) {
      setStarting(true);
      try {
        const session = await OnlineSolo.open(category, activity.duration);
        if (serial !== generation.current || !detector.ready || performance.now() - lastPose.current > 150) {
          void session.finish(true, false).catch(() => {});
          return;
        }
        network.current = session;
        now = session.start - COUNTDOWN_MS;
      } catch {
        if (serial !== generation.current || !detector.ready || performance.now() - lastPose.current > 150) return;
        setNetworkError('Online service unavailable. This round is unranked.');
        now = performance.now();
      } finally { if (serial === generation.current) setStarting(false); }
    }
    casual.start(!duel && !network.current ? rapid ? 'casual-rapid-motion-v1' : 'casual-runner-lightweight-v1' : undefined);
    run.current = new ObstacleRun(now, detector.calibration, activity);
    posted.current = 0;
    feedback.clear();
    readyCharge.current = false;
    setScore(0);
    setIndex(0);
    setSeconds(3);
    setCue('Stand upright in center');
    setPhase('countdown');
  }

  async function toggleSound() {
    const enabled=!getAudioPreferences().enabled;
    updateAudioPreferences({enabled,...(enabled ? {muted:false} : {})});
    if (enabled) await audio.current.enable();
  }

  useEffect(() => {
    const base = tracker.current.calibration;
    if (duel?.localStart == null || duelStarted.current || !base) return;
    duelStarted.current = true;
    run.current = new ObstacleRun(duel.localStart - COUNTDOWN_MS, base, activity);
    posted.current = 0;
    feedback.clear();
    readyCharge.current = false;
    setScore(0);
    setIndex(0);
    setSeconds(3);
    setPhase('countdown');
  }, [duel?.localStart]);

  const loaded = status === 'GPU' || status === 'CPU';
  const busy = /waiting|loading/i.test(status);
  const error = !loaded && !busy && status !== 'Camera off';
  const preparing=!!entry && !done && !inGame;
  useAutoCountdown(!!entry && entry!=='practice' && !duel && loaded && ready && !playing && !done && !starting,
    ()=>void begin(entry==='ranked'));
  function backFromCamera() {
    stop();
    setEntry(null);
    setPhase('setup');
  }
  useEffect(()=>{
    if (preparing) document.querySelector<HTMLElement>('main')?.focus({preventScroll:true});
  },[preparing]);

  return <>{!playing && (!entry || !!duel || done) && chrome}<main className={preparing ? 'game-preparing' :
    inGame ? 'game-screen arcade-game' : 'wrap challenge arcade-challenge'} tabIndex={-1}>
    {!entry && !done && <section className="challenge-intro arcade-intro">
      <div><a href="#arcade">← Motion Arcade</a><h1>{title}</h1>
        <p>{rapid?'Step or duck on nine timed cues.':'Step between three lanes and duck beneath overhead barriers.'}</p>
        <IntroFacts items={[activity.duration/1000+' seconds','Face the camera','Whole body in view']}/>
        {tactical && <p>Clear obstacles to build charge. Hold both hands up between cues to send an attack.</p>}
        <EntryActions activity={activity.id} duel={!!duel} ranked={!!category && profile} start={enable} options={
          <label className="arcade-quality">Graphics <select value={quality}
            onChange={event=>setQuality(event.currentTarget.value as RenderQuality)}>
            <option value="auto">Auto</option><option value="high">Enhanced</option>
            <option value="lite">Lightweight</option>
          </select></label>}/>
      </div><ArcadeCover rapid={rapid}/>
    </section>}
    {inGame && duel && <DuelBoard game={duel}/>}
    {entry && duel?.rival && <RivalVideo room={duel.snapshot.room} round={duel.snapshot.round}
      camera={()=>video.current?.srcObject instanceof MediaStream ? video.current.srcObject : null}
      playing={inGame} exit={()=>{duel.cancel();location.hash='#home';}}/>}

    {inGame && <div className="game-hud">
      <div><span>{duel || network.current ? 'DETECTED POINTS' : 'POINTS'}</span><ScoreValue value={score}/></div>
      <span className={'chip ' + (tracking ? 'tracking' : 'warning')}>{tracking ? 'Body detected' : 'Tracking unavailable'}</span>
      <div><span>SECONDS</span><strong>{seconds}</strong></div>
    </div>}
    {playing && <ScoreFeedback events={feedback.events}/>}
    <div className={'preview-set game-entry-preview'+(inGame?' arcade-live':'')}
      hidden={!entry || done || error || (inGame&&!showCamera)}>
      <div className="squat-preview" style={inGame ? {aspectRatio:aspect} : undefined}>
        <video ref={video} muted playsInline/><canvas ref={overlay} aria-hidden="true"/>
        {preparing && phase!=='countdown' && <PreviewGuide live={loaded} waiting={status.startsWith('Waiting')} tracking={tracking} ready={ready} stance="front"/>}
        {phase==='countdown' && <div className="countdown" role="status" aria-label={'Starting in '+seconds}>{seconds}</div>}
      </div>
      {entry && preparing && <Preparation loaded={loaded} waiting={status.startsWith('Waiting')} tracking={tracking}
        ready={ready} part={part} guide="Face the camera with both feet visible." cue={phase==='countdown'?'Stand in center.':message}
        mode={entry} busy={starting} duel={!!duel} back={backFromCamera} cancelCountdown={phase==='countdown'} sound={sound} toggleSound={()=>void toggleSound()}>
        {entry==='practice' && <ul className="move-checks" aria-label="Detected movements">{([['Step left',steps.left],['Step right',steps.right],['Duck',steps.duck]] as const).map(([name,seen])=>
          <li key={name} data-done={seen || undefined}>{name}{seen?' ✓':''}</li>)}</ul>}
        {networkError && <p role="status">{networkError}</p>}
        {advanced && <details className="diagnostics"><summary>Advanced camera tools</summary>
          <p>{status}</p><output>{diag}</output>
          <label><input type="checkbox" checked={cpu} onChange={event=>setCpu(event.target.checked)}/> Force CPU on next start</label>
          <button onClick={()=>enable(entry)}>Reset camera</button>
          <ValidationControls capture={validation.current} label={activity.id} available={loaded && tracking}/>
          <MovementDiagnostics read={()=>({activity:activity.id,...tracker.current.diagnostics(),
            practice:practice.current.diagnostic,gameplay:run.current?.diagnostics()})}/>
        </details>}
      </Preparation>}
    </div>
    {entry && error && <CameraRecovery error={status} retry={()=>enable(entry)} back={backFromCamera}/>}
    {inGame && <>
      <div className="arcade-stage">
        <canvas ref={stage} aria-hidden="true"/><span className="stage-index">{rapid ? 'DODGES' : 'OBSTACLES'} {index} / {activity.course.length}</span>
      </div>
      {tactical && duel && <p className="tactical-status" role="status">
        Charge {duel.snapshot.charge ?? 0} / 6
        {duel.snapshot.attacks?.some(a=>a.incoming && ['committed','armed'].includes(a.state)) ? ' · Incoming counter' :
          duel.snapshot.attacks?.some(a=>!a.incoming && ['reserved','committed','armed'].includes(a.state)) ? ' · Challenge sent' :
          Date.parse(duel.snapshot.cooldownUntil ?? '')>Date.now() ? ' · Cooling down' :
          (duel.snapshot.charge ?? 0)>=3 ? ' · At center between cues, hold both hands above your head' : ' · Clear ordinary obstacles to charge'}
      </p>}
      <div className="game-controls"><p role="status">{cue}</p>
        <button className="quiet" aria-pressed={showCamera} onClick={()=>setShowCamera(value=>!value)}>{showCamera ? 'Hide preview' : 'Show preview'}</button>
        <button className="quiet" aria-pressed={sound} onClick={()=>void toggleSound()}>Sound {sound?'on':'off'}</button><button className="quiet" onClick={stop}>Exit</button></div>
    </>}
    {done && duel && <p className="notice-panel" role="status">Waiting for the confirmed private match result.</p>}
    {done && !duel && <ResultTicket
      chip={result?.state === 'confirmed' ? 'Confirmed' : sending || pending.current && networkError ? 'Pending' : phase === 'stopped' ? 'Cancelled' : 'Unranked'}
      title={phase === 'stopped' ? 'Run stopped' : 'Run complete'}
      score={result?.state === 'confirmed' ? result.score : score} unit={'points out of '+maximum}
      record={<ScoreFeedback events={feedback.events.filter(event=>event.kind==='record')} result/>}
      facts={[['Game',title],[rapid?'Dodged':'Cleared',(result?.state === 'confirmed' ? result.score : score)/100+' / '+activity.course.length],['Personal best',best]]}
      actions={<><button className="primary" onClick={()=>enable(entry==='ranked'?'ranked':'play')}>Play again</button>
        <a className="button" href={result?.state==='confirmed' ? '#rankings' : casualHref(rapid?'rapid-dodge':'obstacles',casual.result?.rule)}>Leaderboard</a>
        <a className="button quiet" href="#arcade">Change game</a></>}>
      {phase==='result' && <CasualResult result={casual.result} game={rapid?'rapid-dodge':'obstacles'}/>}
      {advanced && <ValidationControls capture={validation.current} label={activity.id} available={false}/>}
      {sending && <p role="status">Confirming score…</p>}
      {networkError && <p role="status">{networkError}</p>}
      {pending.current && networkError && <button onClick={() => { if (pending.current) void send(pending.current); }}>Retry confirmation</button>}
    </ResultTicket>}
  </main></>;
}
