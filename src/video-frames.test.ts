import {expect, it} from 'vitest';
import {FrameGate} from './video-frames';

it('accepts only new presented frame IDs, even when callbacks run faster than capture', () => {
  const gate = new FrameGate();
  expect([0, 1, 1, 1, 2, 2, 1, 4, NaN, 4, 5].filter(frame => gate.accept(frame)))
    .toEqual([1, 2, 4, 5]);
});
