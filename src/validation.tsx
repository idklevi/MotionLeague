import {useState} from 'react';

type Sample = {time: number; pose: boolean; valid: boolean; proxy: number; inference: number};
type Run = {start: number; label: string; browser: string; previous?: Sample; frameCount: number; poses: number;
  valid: number; covered: number; maxGap: number; proxy: Map<number, number>; inference: Map<number, number>;
  formats: Set<string>; delegates: Set<string>};

function bucket(histogram: Map<number, number>, ms: number) {
  const upper = Math.min(1000, Math.ceil(Math.max(0, ms)));
  histogram.set(upper, (histogram.get(upper) ?? 0) + 1);
}

function percentile(histogram: Map<number, number>, count: number) {
  let remaining = Math.ceil(.95 * count);
  for (const [ms, occurrences] of [...histogram].sort(([a], [b]) => a - b)) {
    remaining -= occurrences;
    if (remaining <= 0) return ms === 1000 ? '≥999 ms' : ms;
  }
  return null;
}

export class ValidationCapture {
  private run?: Run;
  report = '';

  get recording() { return !!this.run; }

  start(now: number, label: string, browser: string) {
    this.report = '';
    this.run = {start: now, label, browser, frameCount: 0, poses: 0, valid: 0, covered: 0, maxGap: 0,
      proxy: new Map(), inference: new Map(), formats: new Set(), delegates: new Set()};
  }

  sample(sample: Sample, format: string, delegate: string) {
    const run = this.run;
    if (!run || sample.time < run.start || (run.previous && sample.time <= run.previous.time)) return;
    const gap = sample.time - (run.previous?.time ?? run.start);
    run.maxGap = Math.max(run.maxGap, gap);
    if (run.previous?.valid && sample.valid && gap <= 150) run.covered += gap;
    run.previous = sample;
    run.frameCount++;
    if (sample.pose) run.poses++;
    if (sample.valid) run.valid++;
    bucket(run.proxy, sample.proxy);
    bucket(run.inference, sample.inference);
    run.formats.add(format);
    run.delegates.add(delegate);
  }

  finish(now: number, reason: string, score?: number) {
    const run = this.run;
    if (!run) return '';
    const elapsed = Math.max(0, now - run.start);
    const rate = (count: number) => elapsed ? Number((count * 1000 / elapsed).toFixed(2)) : 0;
    this.report = JSON.stringify({
      measurement: 'Local diagnostics. Physical acceptance requires operator observations.',
      profile: run.label, browser: run.browser, reason, ...(score === undefined ? {} : {localScore: score}),
      durationSeconds: Number((elapsed / 1000).toFixed(1)),
      resolutions: [...run.formats], delegates: [...run.delegates],
      inferenceHz: rate(run.frameCount), uniquePoseHz: rate(run.poses), validPoseHz: rate(run.valid),
      coveragePercent: elapsed ? Number((100 * run.covered / elapsed).toFixed(2)) : 0,
      largestFrameGapMs: Math.ceil(Math.max(run.maxGap, now - (run.previous?.time ?? run.start))),
      p95CallbackToDetectorMsProxy: percentile(run.proxy, run.frameCount),
      p95InferenceMs: percentile(run.inference, run.frameCount),
      samples: run.frameCount,
    }, null, 2);
    this.run = undefined;
    return this.report;
  }
}

export function ValidationControls({capture, label, available}: {
  capture: ValidationCapture; label: string; available: boolean;
}) {
  const [, refresh] = useState(0);
  const [copy, setCopy] = useState('');
  function change() {
    if (capture.recording) capture.finish(performance.now(), 'Stopped measurement');
    else capture.start(performance.now(), label, navigator.userAgent);
    setCopy('');
    refresh(n => n+1);
  }
  if (!available && !capture.report) return null;
  return <div className="validation-controls">
    {available && <button type="button" onClick={change}>{capture.recording ? 'Save measurement' : 'Measure validation run'}</button>}
    {capture.recording && <p role="status">Measuring locally. Save after the steady tracking test, or finish the round.</p>}
    {!!capture.report && <>
      <label>Validation report<textarea readOnly rows={5} value={capture.report} onFocus={event => event.target.select()}/></label>
      <button type="button" onClick={() => void navigator.clipboard.writeText(capture.report)
        .then(() => setCopy('Report copied.')).catch(() => setCopy('Select and copy the report above.'))}>Copy report</button>
      <p role="status">{copy}</p>
    </>}
  </div>;
}
