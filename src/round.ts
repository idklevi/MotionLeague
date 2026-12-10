export const COUNTDOWN_MS = 3000;
export const ROUND_MS = 45000;

export class SquatRound {
  readonly start: number;
  readonly end: number;
  score = 0;

  constructor(now: number, duration = ROUND_MS, countdown = COUNTDOWN_MS) {
    this.start = now + countdown;
    this.end = this.start + duration;
  }

  phase(now: number) {
    if (now < this.start) return 'countdown';
    if (now < this.end) return 'active';
    return 'finished';
  }

  seconds(now: number) {
    const deadline = this.phase(now) === 'countdown' ? this.start : this.end;
    return Math.max(0, Math.ceil((deadline - now) / 1000));
  }

  award(observedAt: number, now: number) {
    if (observedAt >= this.start && observedAt <= now && now - observedAt <= 150 &&
        this.phase(now) === 'active') this.score++;
  }
}
