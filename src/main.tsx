import {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Camera} from './camera';
import {SquatProbe} from './squat';
import {SquatRound} from './round';
import {SkeletonPreview} from './skeleton';
import './style.css';

function App() {
  const video = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const skeleton = useRef<SkeletonPreview | null>(null);
  const [poseSeen, setPoseSeen] = useState(false);
  const camera = useRef<Camera | null>(null);
  const [status, setStatus] = useState('Camera off');
  const [metrics, setMetrics] = useState('');
  const [cue, setCue] = useState('');
  const [cpu, setCpu] = useState(false);
  const [count, setCount] = useState(0);

  const probe = useRef(new SquatProbe());
  const round = useRef<SquatRound | null>(null);
  const [phase, setPhase] = useState<'practice' | 'countdown' | 'active' | 'finished' | 'cancelled'>('practice');
  const [seconds, setSeconds] = useState(45);
  const [ready, setReady] = useState(false);
  const [score, setScore] = useState(0);
  const lastFrame = useRef(-Infinity);

  function clearPreview() {
    skeleton.current?.clear();
    setPoseSeen(false);
  }

  function stop() {
    clearPreview();
    if (round.current) {
      setScore(round.current.score);
      round.current = null;
      setPhase('cancelled');
    }
    setReady(false);
    lastFrame.current = -Infinity;
    probe.current = new SquatProbe();
    camera.current?.stop();
    setStatus('Camera off');
    setCue('');
  }

  function beginRound() {
    const now = performance.now();
    if (round.current || !probe.current.ready || now - lastFrame.current > 150) return;
    round.current = new SquatRound(now);
    setScore(0);
    setSeconds(3);
    setPhase('countdown');
  }

  useEffect(() => {
    const clock = window.setInterval(() => {
      const now = performance.now();
      if (lastFrame.current !== -Infinity && now - lastFrame.current > 150) {
        lastFrame.current = -Infinity;
        clearPreview();
        probe.current.lose();
        setReady(false);
        setCue(probe.current.cue);
      }
      const current = round.current;
      if (!current) return;
      const next = current.phase(now);
      setSeconds(current.seconds(now));
      setPhase(next);
      if (next === 'finished') {
        setScore(current.score);
        round.current = null;
        camera.current?.stop();
        clearPreview();
        setReady(false);
        probe.current = new SquatProbe();
        lastFrame.current = -Infinity;
        setStatus('Camera off');
        setCue('');
      }
    }, 50);
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('orientationchange', stop);
    window.addEventListener('pagehide', stop);
    return () => {
      window.clearInterval(clock);
      camera.current?.stop();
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
    setPhase('practice');
    probe.current = new SquatProbe();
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
        probe.current = new SquatProbe();
        samples = [];
        setCount(0);
      }
      const now = performance.now();
      skeleton.current?.draw(frame);
      setPoseSeen(frame.joints.length > 0);
      lastFrame.current = frame.time;
      const current = round.current;
      const activeFrame = current?.phase(now) === 'active' && frame.time >= current.start;
      const detector = probe.current;
      if (activeFrame && !roundWasActive) detector.lose();
      roundWasActive = activeFrame;
      if (detector.observe(frame, now)) {
        if (current && activeFrame) {
          current.award(frame.time, now);
          setScore(current.score);
        } else if (!current) setCount(n => n + 1);
        setCue(detector.cue);
      }
      setReady(detector.ready);
      samples.push({time: frame.time, valid: detector.valid, pose: frame.joints.length > 0, age: now - frame.time, inference});
      while (samples[0].time < frame.time - 5000) samples.shift();
      if (frame.time - lastReport < 200) return;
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
        (100 * validTime / elapsed).toFixed(1) + '% squat joint coverage · ' + p95('age') + ' ms p95 callback-to-result proxy · ' +
        p95('inference') + ' ms p95 inference');
    }, message => {
      const expected = ['GPU', 'CPU', 'Waiting for camera permission', 'Loading pose model', 'GPU failed. Loading CPU fallback'];
      if (!expected.includes(message)) stop();
      setStatus(message);
    });
  }

  return <main>
    <h1>Squat Challenge</h1>
    <p>Start side-on or at a slight diagonal. Step back until your head and both feet fit in the preview with room around them. Keep the near shoulder, hip, knee and ankle visible. Set the device on a stable surface with clear space to move.</p>
    <p>Camera images are processed in this tab. No microphone is requested.</p>
    <div className="controls"><button onClick={start} disabled={phase === 'countdown' || phase === 'active'}>{phase === 'finished' || phase === 'cancelled' ? 'Play again' : 'Enable / reset camera'}</button><button onClick={stop}>Stop camera</button>
      <label><input type="checkbox" checked={cpu} onChange={event => setCpu(event.target.checked)} /> Force CPU on next start</label></div>
    <p role="status">{status}</p>
    <div className="squat-preview"><video ref={video} muted playsInline /><canvas ref={overlay} aria-hidden="true" /></div>
    {(status === 'GPU' || status === 'CPU') && <p>{poseSeen ? 'Body detected' : 'No body detected'} · {
      phase === 'practice' ? ready ? 'Ready to start' : 'Waiting for stable standing pose' : 'Squat tracking'
    }</p>}
    <p role="status">{phase !== 'countdown' && cue}</p>
    {phase === 'practice' && <>
      <p>Unranked practice · Reps <strong>{count}</strong></p>
      <button disabled={!ready} onClick={beginRound}>Start 45-second challenge</button>
    </>}
    {phase === 'countdown' && <p className="hud" role="status">Starting in {seconds}. Stand tall.</p>}
    {phase === 'active' && <p className="hud">Reps <strong>{score}</strong> · <strong>{seconds}</strong> seconds left</p>}
    {(phase === 'finished' || phase === 'cancelled') && <section aria-label="Results">
      <h2>{phase === 'finished' ? 'Round complete' : 'Round stopped'}</h2>
      <p className="hud">{score} {score === 1 ? 'rep' : 'reps'}</p>
      <p>Bodyweight squats · 45-second challenge · Unranked</p>
    </section>}
    <output>{metrics}</output>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
