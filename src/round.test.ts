import {expect, it} from 'vitest';
import {SquatRound} from './round';

it('uses monotonic deadlines for the full countdown and round', () => {
  const round = new SquatRound(100);
  expect([100, 1100, 3099, 3100, 48099, 48100].map(t => [round.phase(t), round.seconds(t)])).toEqual([
    ['countdown', 3], ['countdown', 2], ['countdown', 1],
    ['active', 45], ['active', 1], ['finished', 0]
  ]);
});

it('scores only fresh completions observed and processed inside the round', () => {
  const round = new SquatRound(0);
  for (const [observed, processed] of [[2999, 2999], [2999, 3000], [5000, 5151], [5100, 5000], [47999, 48000]]) {
    round.award(observed, processed);
  }
  expect(round.score).toBe(0);
  round.award(5000, 5150);
  expect(round.score).toBe(1);
  expect(new SquatRound(49000).score).toBe(0);
});
