/* Obstacle Run course generator. Pure data in, pure data out: no rendering, no Math.random, no DOM.
 *
 * A pattern is a list of rows. Each row names what stands in the left, middle and right lane, and which lane the
 * safe route uses. The generator turns rows into metres, using the speed the runner will have at that distance, so
 * the time to react stays the same however fast the run gets. Route changes always wait a full beat; rows that need
 * no action may stand close together. That is how a motion course can look busy without asking for more movement.
 *
 * Lane codes:  .  clear     l  low, jump      h  high, duck     b  block, change lane
 *              t  parked train   r  train with ramp   f  train joined to the one before   x  oncoming train
 */
(() => {
  const RULES = 2; // Scores from different rule versions are never compared.
  const LENGTH = { l: .6, h: .5, b: 4, t: 18, r: 22.4, f: 18, x: 54 }; // x reserves the track it travels along.
  const SOLID = 'btrfx';

  /* Four separate difficulty settings. Pairs run from the first metre to `full` metres.
   * speed, row (obstacle density), beat (movement frequency) and level (complexity) change independently.
   * vertical: shortest time between moves that force a jump or a duck. jitter: input delay the route must survive. cue: seconds before a barrier at which JUMP or DUCK appears. */
  const MODES = {
    keyboard:     { cue: 0.9, speed: [13, 38], ramp: .60, full: 2600, beat: [1.00, .62], row: [.62, .40], vertical: [1.6, .62], rest: [1.1, .55], burst: 6, moves: 4, lead: 34, jitter: .08, settle: .30, fast: true, coins: 2.6, powers: ['magnet', 'multiplier', 'hoverboard', 'jetpack', 'sneakers'] },
    touch:        { cue: 0.9, speed: [12, 32], ramp: .48, full: 2800, beat: [1.15, .74], row: [.68, .46], vertical: [2.0, .80], rest: [1.2, .70], burst: 5, moves: 4, lead: 34, jitter: .14, settle: .38, fast: true, coins: 2.6, powers: ['magnet', 'multiplier', 'hoverboard', 'jetpack', 'sneakers'] },
    motion:       { cue: 0.91, speed: [11, 20], ramp: .40, full: 2200, beat: [2.70, 2.10], row: [.80, .62], vertical: [11, 8], rest: [1.2, .90], burst: 4, moves: 2, lead: 42, jitter: .40, settle: 1.5, fast: false, coins: 3.0, powers: ['magnet', 'multiplier', 'hoverboard'] },
    'low-impact': { cue: 0.96, speed: [10, 16], ramp: .28, full: 2200, beat: [4.20, 3.60], row: [.88, .72], vertical: [18, 15], rest: [1.6, 1.3], burst: 3, moves: 2, lead: 44, jitter: .50, settle: 2.0, fast: false, coins: 3.0, powers: ['magnet', 'multiplier', 'hoverboard'] },
  };
  const STAGES = [[0, 1, 'starting'], [260, 2, 'intermediate'], [1100, 3, 'advanced']]; // [from metres, highest level, name]

  // id | level | rows "cells:route" | options. Every pattern may be mirrored, which doubles the readable variety.
  const LIBRARY = [
    ['side-step', 1, '.b.:0'],
    ['first-hurdle', 1, '.l.:0 ..b:0'],
    ['twin-blocks', 1, 'b.b:1 l.b:1'],
    ['staggered-posts', 1, 'b..:1 ..l:1 b.h:1 ..b:1'],
    ['parked-corridor', 1, 't.t:1 b.l:1'],
    ['long-corridor', 1, 'tt.:2 bt.:2'],
    ['corridor-shift', 1, 't.t:1 .bt:0 .lb:0'],
    ['wide-gates', 1, 'h.h:1 b.h:1 h.b:1'],
    ['split-hurdles', 1, 'l.l:1 .bl:0 .l.:0'],
    ['overhead-gate', 1, 'b.b:1 hhh:1', { kind: 'duck' }],
    ['low-wall', 1, 'l.l:1 lll:1', { kind: 'jump' }],
    ['ramp-approach', 1, 'r.b:1 f.l:1 ..b:1', { roof: true }],
    ['coin-fork', 1, 'l.l:1 .b.:0 .bl:0', { fork: true, fast: true }],
    ['crate-stair', 2, '..b:1 .bb:0 .lb:0'],
    ['alternating-lanes', 2, '.bb:0 b.b:1 bb.:2', { moves: 2 }],
    ['gate-between-blocks', 2, 'b.b:1 bhb:1 l.b:1', { kind: 'duck' }],
    ['hurdle-between-trains', 2, 't.t:1 blb:1', { kind: 'jump' }],
    ['twin-ramps', 2, 'r.r:1 f.f:1 b.l:1', { roof: true }],
    ['roof-run', 2, '.rb:0 .ft:0 .fb:0', { roof: true }],
    ['mixed-shoulders', 2, 'l.h:1 h.l:1 t.b:1'],
    ['side-door', 2, 'bt.:2 b.t:1 l.b:1'],
    ['train-and-hurdles', 2, 't..:1 .lb:0 ..l:0'],
    ['oncoming-express', 2, 'x.l:1 ..b:1 ..h:1', { fast: true }],
    ['express-and-freight', 2, 'xt.:2 .b.:2', { fast: true }],
    ['works-zone', 1, 'l.b:1 b.l:1 .bb:0 .lb:0', { zones: ['city', 'yard', 'park'] }],
    ['street-crossing', 2, 'b.l:1 bb.:2 .l.:2 lb.:2', { zones: ['city'] }],
    ['freight-yard', 1, 't.b:1 ..t:1 b..:1 b.l:1', { zones: ['yard', 'canyon'] }],
    ['shunting-line', 2, 'tt.:2 b.t:1 t.b:1', { zones: ['yard'] }],
    ['platform-rush', 1, 'l.l:1 b.h:1 .lb:0 .bl:0', { zones: ['station'] }],
    ['departure-boards', 1, 'b.l:1 hhh:1 l.b:1', { zones: ['station'], kind: 'duck' }],
    ['tunnel-squeeze', 1, 'b.b:1 h.h:1 b.b:1 l.h:1', { zones: ['tunnel'] }],
    ['tunnel-pipes', 1, 't.b:1 hhh:1', { zones: ['tunnel'], kind: 'duck' }],
    ['rockfall', 1, 'b..:1 .bl:0 ..b:0 .b.:0', { zones: ['canyon'] }],
    ['canyon-pinch', 2, 'b.b:1 bb.:2 l..:2', { zones: ['canyon'] }],
    ['fallen-logs', 1, 'l.l:1 .lb:0 .b.:0', { zones: ['park', 'canyon'] }],
    ['garden-gates', 1, 'h.l:1 l.h:1 .bh:0', { zones: ['park'] }],
    ['slalom', 3, '.bl:0 b.b:1 lb.:2 b.b:1', { fast: true }],
    ['weave', 3, 'b.b:1 .bb:0 b.b:1 bb.:2', { fast: true }],
    ['double-hop', 2, 'lll:1 .ll:0 .bb:0', { fast: true, kind: 'jump' }],
    ['duck-and-dash', 2, 'hhh:1 .bb:0 .lh:0', { fast: true, kind: 'duck' }],
    ['jump-then-duck', 3, 'lll:1 bhb:1', { fast: true, kind: 'jump' }],
    ['switchback', 3, 't.t:1 .tt:0 b.t:1', { fast: true }],
    ['three-questions', 3, 'lbb:0 b.l:1 bbh:2', { fast: true, kind: 'jump' }],
    // Recovery: something to look at and collect, nothing to do.
    ['open-shoulders', 0, 'b..:1 ..l:1'],
    ['easy-street', 0, '..b:1 l..:1 ..h:1'],
    ['bonus-lane', 0, 'l.b:1', { bonus: true }],
  ];
  const LANES = [0, 1, 2];
  const flip = lane => 2 - lane;

  const PATTERNS = LIBRARY.map(([id, level, text, options = {}]) => {
    const rows = text.split(' ').map(row => ({ cells: row.slice(0, 3), route: Number(row[4]) }));
    const actions = rows.map((row, i) => row.cells[row.route] === 'l' ? 'jump' : row.cells[row.route] === 'h' ? 'duck' : i && row.route !== rows[i - 1].route ? 'move' : '');
    const inner = actions.filter(Boolean).length;
    return {
      id, level, rows, actions, zones: options.zones, roof: Boolean(options.roof), fork: Boolean(options.fork), bonus: Boolean(options.bonus),
      modes: Object.keys(MODES).filter(mode => (!options.fast || MODES[mode].fast) && inner <= MODES[mode].moves),
      safePath: rows.map(row => row.route), entry: rows[0].route, exit: rows[rows.length - 1].route,
      required: inner, vertical: actions.filter(action => action === 'jump' || action === 'duck').length,
      // Seconds, by mode: [at the start of a run, at full difficulty].
      reaction: Object.fromEntries(Object.entries(MODES).map(([mode, m]) => [mode, m.beat])),
      recovery: Object.fromEntries(Object.entries(MODES).map(([mode, m]) => [mode, m.rest])),
      maxSpeed: 38, coins: options.fork ? 'both sides of the fork' : options.roof ? 'route and roof' : 'route',
    };
  });

  // Obstacle bodies by place. All bodies in a list share one collision box, so a skin never changes difficulty.
  const SKINS = {
    city:    { l: ['hurdle', 'barricade', 'cones'], h: ['gate'], b: ['crates', 'digger', 'container'], t: ['train_cyan', 'train_yellow', 'train_purple'] },
    station: { l: ['luggage', 'cart', 'hurdle'], h: ['board'], b: ['vending', 'container', 'crates'], t: ['train_yellow', 'train_cyan', 'train_purple'] },
    yard:    { l: ['barricade', 'cones', 'hurdle'], h: ['pipes', 'gate'], b: ['container', 'generator', 'digger'], t: ['train_freight', 'train_purple', 'train_freight'] },
    park:    { l: ['log', 'hurdle', 'log'], h: ['branch'], b: ['crates', 'digger', 'crates'], t: ['train_cyan', 'train_yellow', 'train_purple'] },
    canyon:  { l: ['rocks', 'log', 'rocks'], h: ['branch', 'pipes'], b: ['boulder', 'boulder', 'crates'], t: ['train_freight', 'train_yellow', 'train_freight'] },
    tunnel:  { l: ['barricade', 'cones', 'hurdle'], h: ['pipes'], b: ['generator', 'crates', 'generator'], t: ['train_purple', 'train_cyan', 'train_yellow'] },
  };

  function random(seed) {
    let s = (Number(seed) * 2654435761 >>> 0) || 1;
    const next = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    for (let i = 0; i < 4; i++) next();
    return next;
  }
  const stageAt = at => STAGES.reduce((found, stage) => at >= stage[0] ? stage : found);

  class Course {
    constructor({ mode = 'keyboard', seed = 1, zoneAt = () => 'city', start = 0 } = {}) {
      this.mode = MODES[mode] ? mode : 'keyboard';
      this.config = MODES[this.mode];
      this.seed = seed; this.rng = random(seed); this.zoneAt = zoneAt;
      this.lane = 1; this.end = start; this.free = [start, start, start]; // free: where each lane's last solid body ends
      this.lastAction = -Infinity; this.lastVertical = -Infinity;
      this.recent = []; this.sinceRest = 0; this.placed = 0; this.sincePower = 0; this.sinceLetter = 0; this.sinceBonus = 0;
      this.route = []; this.log = [];
    }

    speedAt(at) { const { speed: [low, high], ramp } = this.config; return Math.min(high, low + Math.max(0, at) / 100 * ramp); }
    pick(pair, at) { return pair[0] + (pair[1] - pair[0]) * Math.min(1, at / this.config.full); }
    chance(value) { return this.rng() < value; }
    choose(list) { return list[Math.floor(this.rng() * list.length)]; }

    candidates(at, zone) {
      const level = stageAt(at)[1], resting = this.sinceRest >= this.config.burst;
      const calm = (at - this.lastVertical) / this.speedAt(at) >= this.pick(this.config.vertical, at);
      const out = [];
      for (const pattern of PATTERNS) {
        if (resting ? pattern.level !== 0 : pattern.level === 0 || pattern.level > level) continue;
        if (!pattern.modes.includes(this.mode) || pattern.zones && !pattern.zones.includes(zone)) continue;
        if (pattern.vertical && !calm) continue;
        if (pattern.vertical > 1 && !this.config.fast) continue;
        for (const mirrored of [false, true]) {
          const entry = mirrored ? flip(pattern.entry) : pattern.entry;
          if (Math.abs(entry - this.lane) > 1) continue; // Never ask for two lane changes at once.
          const age = this.recent.indexOf(pattern.id);
          let weight = age < 0 ? 1 : age < 4 ? 0 : age / 14;
          if (pattern.zones) weight *= 2.2;
          if (pattern.level === level) weight *= 1.5;
          if (pattern.vertical) weight *= 1.7;
          if (weight > 0) out.push([pattern, mirrored, weight]);
        }
      }
      return out;
    }

    next() {
      const zone = this.zoneAt(this.end + 12), options = this.candidates(this.end, zone);
      let at = this.rng() * options.reduce((sum, option) => sum + option[2], 0), found = options[0];
      for (const option of options) { at -= option[2]; if (at <= 0) { found = option; break; } }
      if (!found) found = [PATTERNS.find(pattern => pattern.id === 'open-shoulders'), false];
      return this.place(found[0], found[1], zone);
    }

    place(pattern, mirrored, zone) {
      const first = !this.placed, begin = this.end, obstacles = [], items = [], path = [];
      const skins = SKINS[zone] || SKINS.city;
      let last = begin;
      pattern.rows.forEach((row, index) => {
        const lane = mirrored ? flip(row.route) : row.route;
        const cells = mirrored ? [...row.cells].reverse().join('') : row.cells;
        const code = cells[lane], v = this.speedAt(last), beat = this.pick(this.config.beat, last) * v;
        const action = code === 'l' ? 'jump' : code === 'h' ? 'duck' : lane !== this.lane ? 'move' : '';
        const from = this.lane, opened = [...this.free];
        let at = first && !index ? this.config.lead : last + this.pick(index ? this.config.row : this.config.rest, last) * v;
        if (action) {
          // A full beat after the previous action, and after the lane we are moving into has opened.
          at = Math.max(at, last + beat, this.lastAction + beat);
          if (lane !== from) at = Math.max(at, this.free[lane] + beat);
          if (lane !== from && action !== 'move') at += beat; // Step first, then jump or duck.
        } else at = Math.max(at, last + 7);
        // Solid bodies never overlap the one before them in the same lane.
        for (const l of LANES) if (SOLID.includes(cells[l]) && cells[l] !== 'f') at = Math.max(at, this.free[l] + 2.5);
        // Trains keep a low or high hazard readable: nothing jumpable right behind a taller body.
        for (const l of LANES) if ('lh'.includes(cells[l])) at = Math.max(at, this.free[l] + 3);

        this.fill(obstacles, skins, pattern, cells, last, at, v, [from, lane]);
        for (const l of LANES) {
          const kind = cells[l];
          if (kind === '.') continue;
          const start = kind === 'f' ? this.free[l] + .05 : at;
          const skin = kind === 'x' ? 'train_express' : this.choose(skins['rf'.includes(kind) ? 't' : kind]);
          obstacles.push({ kind, skin, lane: l, at: start, length: kind === 'x' ? 18 : LENGTH[kind], pattern: pattern.id });
          if (SOLID.includes(kind)) this.free[l] = start + LENGTH[kind];
          if ((kind === 'r' || kind === 'f') && this.config.fast) this.roofCoins(items, kind, l, start);
        }
        // Measured before this row takes its place in the lane.
        const open = lane === from ? last : Math.max(last, opened[lane]) + 1.5;
        if (action) {
          this.lastAction = at;
          if (action !== 'move') this.lastVertical = at;
        }
        const step = { at, lane, from, open, action: lane !== from && action !== 'move' ? 'move+' + action : action, pattern: pattern.id };
        path.push(step);
        this.guide(items, step, last, pattern, v);
        this.lane = lane; last = at;
      });

      this.end = last + 1;
      this.extras(items, pattern, begin, last);
      this.recent.unshift(pattern.id); this.recent.length = Math.min(this.recent.length, 12);
      this.sinceRest = pattern.level === 0 ? 0 : this.sinceRest + 1;
      this.placed++;
      this.route.push(...path);
      return { id: pattern.id, level: pattern.level, stage: stageAt(begin)[2], zone, mirrored, begin, end: last, obstacles, items, route: path };
    }

    // While the player waits out a beat, obstacles pass in lanes the route is not using. They need no action,
    // so slower modes keep their recovery time without running through an empty street.
    fill(obstacles, skins, pattern, cells, last, at, v, busy) {
      const gap = Math.max(8, this.pick(this.config.row, last) * v * 1.15);
      if (!this.placed && last < this.config.lead) return;
      for (let spot = last + gap; spot < at - gap * .8; spot += gap) for (const l of LANES) {
        if (busy.includes(l) || cells[l] === 'f' || !this.chance(pattern.level ? .72 : .45)) continue;
        const roll = this.rng(), kind = roll < .4 ? 'l' : roll < .55 ? 'h' : 'b';
        if (spot < this.free[l] + 3 || spot + LENGTH[kind] > at - 4) continue;
        obstacles.push({ kind, skin: this.choose(skins[kind]), lane: l, at: spot, length: LENGTH[kind], pattern: 'filler' });
        if (kind === 'b') this.free[l] = spot + LENGTH.b;
      }
    }

    roofCoins(items, kind, lane, start) {
      if (kind === 'r') for (const [ahead, y] of [[1.2, .9], [2.8, 2.1], [4.4, 3.2]]) items.push({ type: 'coin', lane, y, at: start + ahead });
      for (let d = kind === 'r' ? 7.5 : 1.5; d < LENGTH[kind] - 2; d += 3) items.push({ type: 'coin', lane, y: 3.2, at: start + d });
    }

    // Coins sit on the safe route only, so following them is always a correct answer.
    guide(items, step, last, pattern, v) {
      const gap = this.config.coins, turning = step.lane !== step.from;
      if (!step.action && !pattern.bonus && this.chance(.55)) return;
      if (step.action.endsWith('jump')) {
        // Peak of the arc over the hazard, spaced by the real flight of a jump.
        for (let i = -2; i <= 2; i++) items.push({ type: 'coin', lane: step.lane, y: 1.75 * (1 - i * i / 6.5), at: step.at + .3 + i * v * .13 });
        return;
      }
      const stop = step.at + (step.action === 'duck' ? 2 : 0), ready = step.open + 1.5;
      const start = Math.max(ready, stop - gap * (turning || pattern.bonus ? 7 : 4));
      for (let at = start; at <= stop; at += gap) items.push({ type: 'coin', lane: step.lane, y: 0, at });
      if (pattern.fork && turning) for (let at = start; at <= stop; at += gap) items.push({ type: 'coin', lane: flip(step.lane), y: 0, at });
    }

    extras(items, pattern, begin, end) {
      const v = this.speedAt(end), seconds = (end - begin) / v;
      const row = this.lane, spot = end + 5; // Straight after the last row, on the route.
      this.sincePower += seconds; this.sinceLetter += seconds; this.sinceBonus += seconds;
      if (this.sincePower > (this.config.fast ? 13 : 16) && this.chance(.6)) {
        this.sincePower = 0; items.push({ type: 'power', power: this.choose(this.config.powers), lane: row, y: 0, at: spot });
      } else if (this.sinceLetter > 8 && this.chance(.6)) {
        this.sinceLetter = 0; items.push({ type: 'letter', lane: row, y: .4, at: spot });
      } else if (pattern.bonus || this.sinceBonus > 24) {
        this.sinceBonus = 0; items.push({ type: 'bonus', lane: row, y: .45, at: spot });
      } else return;
      this.end = Math.max(this.end, spot + 2);
    }

    // What a player at `at` in `lane` should do next, and how far away it is. Drives the on-screen cue.
    advise(at, lane, range = 45) {
      while (this.route.length && this.route[0].at < at - 1) this.route.shift();
      for (const step of this.route) {
        if (step.at - at > range) return undefined;
        if (step.lane !== lane) return { action: step.lane < lane ? 'left' : 'right', distance: step.at - at, step };
        if (step.action.endsWith('jump') || step.action.endsWith('duck')) return { action: step.action.endsWith('jump') ? 'jump' : 'duck', distance: step.at - at, step };
      }
      return undefined;
    }
  }

  // Words for the current moment. `act` marks the instant to move; before that the text only prepares the player.
  Course.prototype.cue = function (at, lane, speed) {
    const next = this.advise(at, lane);
    if (!next) return { text: '', act: false };
    const { action, step } = next, seconds = next.distance / speed;
    if (action === 'left' || action === 'right') {
      if (at < step.open) return { text: '', act: false, step }; // The other lane is still occupied.
      const act = seconds <= this.config.settle + 1.4;
      return { text: act ? 'STEP ' + action.toUpperCase() : action === 'left' ? 'Left lane next' : 'Right lane next', act, action, step };
    }
    // A jump clears a barrier for 0.6 s. These leads let any answer between 0.4 s and 0.8 s late land safely.
    if (seconds > this.config.cue) return { text: action === 'duck' ? 'Overhead barrier ahead' : 'Low barrier ahead', act: false, action, step };
    return { text: action === 'duck' ? 'DUCK' : this.mode === 'low-impact' ? 'RAISE BOTH HANDS' : 'JUMP', act: true, action, step };
  };

  Object.assign(Course, { RULES, MODES, PATTERNS, SKINS, STAGES, LENGTH, stageAt });
  window.Course = Course;
})();
