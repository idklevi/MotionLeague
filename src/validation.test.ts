import {expect, it} from 'vitest';
import {ValidationCapture} from './validation';

it('reports bounded timing summaries without recording landmarks or counting tracking gaps', () => {
  const capture = new ValidationCapture();
  capture.start(0, 'test-profile', 'test-browser');
  const add = (time: number, proxy: number) =>
    capture.sample({time, proxy, inference: 4.2, valid: true, pose: true}, '640×480', 'GPU');
  add(50, 7.2);
  add(100, 4);
  add(100, 99);
  add(300, 9);
  const report = JSON.parse(capture.finish(400, 'Complete', 100));
  expect(report).toMatchObject({samples: 3, uniquePoseHz: 7.5, coveragePercent: 12.5, largestFrameGapMs: 200,
    p95CallbackToDetectorMsProxy: 9, p95InferenceMs: 5, resolutions: ['640×480'], delegates: ['GPU'], localScore: 100});
  expect(report).not.toHaveProperty('landmarks');
  expect(capture.recording).toBe(false);
});

it('does not infer a pass without samples', () => {
  const capture = new ValidationCapture();
  capture.start(500, 'test-profile', 'test-browser');
  expect(JSON.parse(capture.finish(1500, 'Stopped'))).toMatchObject({samples: 0, coveragePercent: 0, p95InferenceMs: null});
});
