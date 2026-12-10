import {useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Camera} from './camera';
import {SquatProbe} from './squat';
import './style.css';

function App() {
  const video = useRef<HTMLVideoElement>(null);
  const camera = useRef<Camera | null>(null);
  const [status, setStatus] = useState('Camera off');
  const [metrics, setMetrics] = useState('');
  const [cue, setCue] = useState('');
  const [cpu, setCpu] = useState(false);
  const [count, setCount] = useState(0);

  function stop() {
    camera.current?.stop();
    setStatus('Camera off');
    setCue('');
  }

  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('orientationchange', stop);
    window.addEventListener('pagehide', stop);
    return () => {
      camera.current?.stop();
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('orientationchange', stop);
      window.removeEventListener('pagehide', stop);
    };
  }, []);

  function start() {
    const element = video.current;
    if (!element) return;
    camera.current ??= new Camera(element);
    let probe = new SquatProbe();
    let dimensions = '';
    let samples: {time: number; valid: boolean; age: number; inference: number}[] = [];
    let lastReport = -Infinity;
    setCount(0);
    setMetrics('');
    setCue('');
    void camera.current.start(cpu, (frame, inference) => {
      const size = frame.width + ' × ' + frame.height;
      if (dimensions !== size) {
        dimensions = size;
        probe = new SquatProbe();
        samples = [];
        setCount(0);
      }
      const now = performance.now();
      if (probe.observe(frame, now)) {
        setCount(probe.count);
        setCue(probe.cue);
      }
      samples.push({time: frame.time, valid: probe.valid, age: now - frame.time, inference});
      while (samples[0].time < frame.time - 5000) samples.shift();
      if (frame.time - lastReport < 200) return;
      lastReport = frame.time;
      setCue(probe.cue);
      let validTime = 0;
      for (let i = 1; i < samples.length; i++) {
        const interval = samples[i].time - samples[i - 1].time;
        if (interval <= 150 && samples[i].valid && samples[i - 1].valid) validTime += interval;
      }
      const elapsed = frame.time - samples[0].time;
      if (elapsed < 1000) { setMetrics(size + ' · Sampling…'); return; }
      const p95 = (key: 'age' | 'inference') => samples.map(s => s[key]).sort((a, b) => a - b)[Math.ceil(samples.length * .95) - 1].toFixed(1);
      setMetrics(size + ' · ' + ((samples.length - 1) * 1000 / elapsed).toFixed(1) + ' unique pose Hz · ' +
        (100 * validTime / elapsed).toFixed(1) + '% coverage · ' + p95('age') + ' ms p95 callback-to-result proxy · ' +
        p95('inference') + ' ms p95 inference');
    }, setStatus);
  }

  return <main>
    <h1>Fitness camera probe</h1>
    <p>Keep your shoulder, hip, knee and ankle in frame. Set the device on a stable surface with clear space to move.</p>
    <p>Camera images are processed in this tab. No microphone is requested.</p>
    <div className="controls"><button onClick={start}>Enable / reset camera</button><button onClick={stop}>Stop camera</button>
      <label><input type="checkbox" checked={cpu} onChange={event => setCpu(event.target.checked)} /> Force CPU on next start</label></div>
    <p role="status">{status}</p>
    <video ref={video} muted playsInline />
    <p role="status">{cue}</p>
    <p>Practice reps <strong>{count}</strong></p>
    <output>{metrics}</output>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App />);
