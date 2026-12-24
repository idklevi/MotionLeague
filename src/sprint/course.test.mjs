// Course generation, fairness and pacing. Everything here is simulated input against the shipped scripts.
// It shows that courses can be cleared within stated limits. It says nothing about real camera play.
import {beforeAll, describe, expect, it} from 'vitest';
import {readFileSync} from 'node:fs';
import {boot} from './engine-fixture.mjs';
import {measure, solve, spans} from './course-check.mjs';

let game, Course;
beforeAll(async () => { game = await boot(false); ({Course} = game.sandbox); }, 30000);

const LANES = [-2.2, 0, 2.2], ZONES = ['city', 'yard', 'station', 'park', 'canyon', 'tunnel'], MODES = ['keyboard', 'touch', 'motion', 'low-impact'];
const HALF = {l: .95, h: 1, b: 1, t: 1, r: 1, f: 1, x: 1}, TYPE = {l: 'low_barrier', h: 'high_girder', b: 'block'};
function lay(mode, seed, distance) {
  const course = new Course({mode, seed, zoneAt: at => ZONES[Math.floor(at / 200) % 6]}), patterns = [];
  while (course.end < distance + 120) patterns.push(course.next());
  const obstacles = patterns.flatMap(p => p.obstacles);
  return {course, patterns, obstacles, speedAt: at => course.speedAt(at), hazards: spans(obstacles.map(o => ({type: TYPE[o.kind] ?? 'train',
    minX: LANES[o.lane] - HALF[o.kind], maxX: LANES[o.lane] + HALF[o.kind], maxZ: -o.at, minZ: -(o.at + o.length), ...(o.kind === 'x' ? {meet: o.at, ratio: .6} : {})})))};
}
const LINE = [0, 1, 2];
const row = (from, kind, lanes = [0, 1, 2], length = 1) => ({kind, lanes, from, to: from + length});

describe('fairness solver', () => {
  const steady = () => 12, limits = {settle: .3, jitter: .1};
  it('rejects courses that cannot be cleared', () => {
    expect(solve([row(40, 'solid')], steady, 80, limits).ok).toBe(false);
    expect(solve([row(40, 'low'), row(41, 'high')], steady, 80, limits).ok).toBe(false); // Land and duck in the same instant.
    expect(solve([row(40, 'low', LINE, 4), row(46, 'low', LINE, 4)], steady, 80, limits).ok).toBe(false); // Second jump before landing.
    expect(solve([row(40, 'solid', [0, 1]), row(43, 'solid', [1, 2])], steady, 80, limits).ok).toBe(false); // Two lanes in a quarter second.
    expect(solve([row(40, 'solid', [0, 1]), row(58, 'solid', [1, 2])], steady, 90, {settle: 2, jitter: .4}).ok).toBe(false); // Fine on a keyboard, too quick for a body.
    expect(solve([row(40, 'solid', [0, 1]), row(58, 'solid', [1, 2])], steady, 90, limits).ok).toBe(true);
  });
  it('counts the fewest actions', () => {
    expect(solve([], steady, 80, limits).actions).toBe(0);
    expect(solve([row(40, 'solid', [0])], steady, 80, limits).actions).toBe(0);
    expect(solve([row(40, 'solid', [1])], steady, 80, limits).actions).toBe(1);
    expect(solve([row(30, 'solid', [0, 1]), row(60, 'low'), row(90, 'high')], steady, 120, limits).actions).toBe(3);
  });
});

describe('pattern library', () => {
  it('holds at least 25 distinct, fully described patterns', () => {
    expect(Course.PATTERNS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(Course.PATTERNS.map(p => p.rows.map(r => r.cells + r.route).join())).size).toBe(Course.PATTERNS.length);
    for (const p of Course.PATTERNS) {
      expect(p.modes.length, p.id).toBeGreaterThan(0);
      expect(p.safePath, p.id).toHaveLength(p.rows.length);
      for (const mode of MODES) { expect(p.reaction[mode][1], p.id).toBeGreaterThan(.5); expect(p.recovery[mode][1], p.id).toBeGreaterThan(.5); }
      p.rows.forEach((r, i) => {
        expect(r.cells, p.id).toMatch(/^[.lhbtrfx]{3}$/);
        expect('.lh', p.id + ' keeps its route clear of solid bodies').toContain(r.cells[r.route]);
        if (i) expect(Math.abs(r.route - p.rows[i - 1].route), p.id + ' moves one lane at a time').toBeLessThan(2);
      });
    }
  });
  it('keeps fast patterns, double moves and oncoming trains away from body control', () => {
    for (const p of Course.PATTERNS) for (const mode of ['motion', 'low-impact']) if (p.modes.includes(mode)) {
      expect(p.required, p.id).toBeLessThanOrEqual(2);
      expect(p.vertical, p.id).toBeLessThanOrEqual(1);
      expect(p.rows.some(r => r.cells.includes('x')), p.id).toBe(false);
    }
  });
  it('uses a different setting for every input', () => {
    const settings = MODES.map(mode => JSON.stringify(Course.MODES[mode]));
    expect(new Set(settings).size).toBe(4);
    for (const [a, b] of [['keyboard', 'touch'], ['touch', 'motion'], ['motion', 'low-impact']]) for (const key of ['beat', 'row', 'vertical'])
      expect(Course.MODES[a][key][1], key).toBeLessThan(Course.MODES[b][key][1]);
  });
});

describe('generated courses', () => {
  it('repeat exactly from a seed and differ between seeds', () => {
    for (const mode of MODES) {
      expect(lay(mode, 9, 900).patterns).toEqual(lay(mode, 9, 900).patterns);
      expect(lay(mode, 9, 900).obstacles).not.toEqual(lay(mode, 10, 900).obstacles);
    }
  });

  it.each(MODES)('%s: every seed has a route inside the mode’s own limits', mode => {
    const {settle, jitter} = Course.MODES[mode];
    for (let seed = 1; seed <= 50; seed++) {
      const {hazards, speedAt} = lay(mode, seed, 2600);
      const result = solve(hazards, speedAt, 2600, {settle, jitter});
      expect(result.ok, `${mode} seed ${seed} blocked at ${result.at}`).toBe(true);
    }
  }, 60000);

  it.each(MODES)('%s: spaces moves, never overlaps solid bodies and never sends coins into a crash', mode => {
    for (let seed = 1; seed <= 30; seed++) {
      const {course, patterns, obstacles} = lay(mode, seed, 3000), config = Course.MODES[mode];
      let action = -Infinity, vertical = -Infinity, lane = 1;
      for (const step of patterns.flatMap(p => p.route)) {
        expect(Math.abs(step.lane - lane)).toBeLessThan(2);
        lane = step.lane;
        if (!step.action) continue;
        const v = course.speedAt(step.at);
        // The gap was sized with the speed at its start, so allow for a little acceleration.
        expect((step.at - action) / v).toBeGreaterThan(config.beat[1] * .9);
        if (step.action !== 'move') { expect((step.at - vertical) / v).toBeGreaterThan(config.vertical[1] * .9); vertical = step.at; }
        if (step.lane !== step.from) expect((step.at - step.open) / v, 'time to cross once the lane is open').toBeGreaterThan(config.beat[1] * .8);
        action = step.at;
      }
      const solid = obstacles.filter(o => 'btrfx'.includes(o.kind));
      for (const a of solid) for (const b of solid) if (a !== b && a.lane === b.lane) expect(a.at + a.length <= b.at + .001 || b.at + b.length <= a.at + .001).toBe(true);
      for (const coin of patterns.flatMap(p => p.items)) for (const o of obstacles) if (o.lane === coin.lane && coin.at > o.at - .3 && coin.at < o.at + (o.kind === 'x' ? 54 : o.length) + .3) {
        if (o.kind === 'l') expect(coin.y).toBeGreaterThan(.9);
        else if (o.kind === 'h') expect(coin.y).toBeLessThan(.5);
        else expect(coin.y, 'only a ramp or roof may carry coins').toBeGreaterThan(.5);
      }
    }
  }, 60000);

  it('varies: no pattern repeats within four, and a run meets most of the library', () => {
    for (const mode of MODES) {
      const met = new Set();
      for (let seed = 1; seed <= 20; seed++) {
        const ids = lay(mode, seed, 2500).patterns.map(p => p.id);
        ids.forEach((id, i) => { met.add(id); if (id !== 'open-shoulders') expect(ids.slice(Math.max(0, i - 3), i)).not.toContain(id); });
      }
      expect(met.size).toBeGreaterThanOrEqual(Course.PATTERNS.filter(p => p.modes.includes(mode)).length - 1);
    }
  });

  it('gets denser and harder, with recovery sections between bursts', () => {
    for (const mode of MODES) {
      const early = [], late = [];
      for (let seed = 1; seed <= 25; seed++) {
        const {hazards, speedAt, patterns} = lay(mode, seed, 4200);
        early.push(measure(hazards, speedAt, 0, 30).obstaclesPerMinute); late.push(measure(hazards, speedAt, 100, 130).obstaclesPerMinute);
        expect(patterns.filter(p => p.begin < 250).every(p => p.level <= 1)).toBe(true);
        let burst = 0;
        for (const p of patterns) { burst = p.level ? burst + 1 : 0; expect(burst).toBeLessThanOrEqual(Course.MODES[mode].burst); }
      }
      const mean = list => list.reduce((a, b) => a + b) / list.length;
      expect(mean(late)).toBeGreaterThan(mean(early) * 1.08);
      expect(mean(early)).toBeGreaterThan(mode === 'low-impact' ? 36 : mode === 'motion' ? 48 : 75);
    }
  });
});

describe('the shipped engine', () => {
  // Reads the same cues as a player and answers late, by a random reaction time. Uses real collision and jump physics.
  function run(mode, seed, seconds, [quick, slow]) {
    const {world, player, collectibles} = game;
    let s = seed; const random = () => (s = s * 16807 % 2147483647) / 2147483647;
    world.mode = mode; world.seed = seed; collectibles.clear(); world.clear(); player.reset();
    let distance = 0, crash, answered, due, moves = 0;
    for (let t = 0; t < seconds && !crash; t += 1 / 60) {
      const speed = world.course.speedAt(distance);
      distance += speed / 60; player.mesh.position.z = -distance;
      player.update(1 / 60, speed, player.groundHeight || 0);
      world.update(1 / 60, player, speed, o => { crash = `${o.type} at ${Math.round(distance)}`; }, () => {}, distance);
      if (due && t >= due.at) {
        moves++;
        ({left: () => player.moveLeft(), right: () => player.moveRight(), jump: () => player.jump(), duck: () => player.slide()})[due.action]();
        due = undefined;
      }
      const cue = world.course.cue(distance, player.currentLane + 1, speed), id = cue.step && cue.step.at + cue.action;
      const now = mode === 'motion' || mode === 'low-impact' ? cue.act : cue.action === 'left' || cue.action === 'right' ? cue.act : cue.act && (cue.step.at - distance) / speed < .5;
      if (now && id !== answered && !due) { answered = id; due = {action: cue.action, at: t + quick + random() * (slow - quick)}; }
    }
    return {crash, distance, moves};
  }
  it.each([['motion', [.35, .8]], ['low-impact', [.4, .85]], ['touch', [.1, .28]], ['keyboard', [.06, .24]]])('%s: a late but attentive player survives 90 seconds', (mode, reaction) => {
    for (let seed = 1; seed <= 6; seed++) {
      const {crash, moves} = run(mode, seed, 90, reaction);
      expect(crash, `${mode} seed ${seed}`).toBeUndefined();
      expect(moves).toBeGreaterThan(8);
    }
  }, 60000);
  it('still ends the run of a player who does nothing', () => {
    let crashes = 0;
    for (let seed = 1; seed <= 12; seed++) if (run('motion', seed, 60, [999, 999]).crash) crashes++;
    expect(crashes).toBe(12);
  });
  it('brings an oncoming train to the runner exactly when the course says so', () => {
    const {world} = game;
    world.clear();
    const train = world.spawnObstacle({kind: 'x', skin: 'train_express', lane: 0, at: 150});
    for (const z of [0, -100, -149.9]) {
      train.mesh.position.z = -(train.meet + 9 + train.ratio * Math.min(60, train.meet + z));
      expect(-train.getBounds().maxZ).toBeGreaterThanOrEqual(-z);
    }
    expect(-train.getBounds().maxZ).toBeCloseTo(150, 0);
  });
});

it('sends scores to boards that match the course version', () => {
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
  expect(Course.RULES).toBe(2);
  expect(read('./index.tsx')).toContain("'casual-runner-standard-'+selection.current.input+'-v2'");
  const sql = read('../../supabase/migrations/202612230001_runner_v2.sql');
  expect(sql).toContain("'casual-runner-standard-' || input || '-v2'");
  for (const mode of MODES) expect(sql).toContain(`'${mode}'`);
});
