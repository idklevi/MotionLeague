/* Composes the MotionLeague city from shared art parts. Layouts are a pure function of the chunk index,
 * so scenery never consumes gameplay randomness and never affects collision. */
(() => {
  const LENGTH = 45, TAU = Math.PI * 2;
  const ZONES = {
    SUNNY_METRO: [['city', 4], ['yard', 3], ['station', 3], ['park', 4], ['tunnel', 2], ['city', 3]],
    METRO_STATION: [['station', 4], ['yard', 3], ['tunnel', 2], ['station', 3], ['city', 3], ['park', 2]],
    MOUNTAIN_CANYON: [['canyon', 5], ['tunnel', 2], ['park', 3], ['yard', 3], ['canyon', 4]],
    CYBER_METROPOLIS: [['city', 5], ['tunnel', 2], ['station', 3], ['yard', 3], ['city', 4]]
  };
  const MOODS = {
    SUNNY_METRO: {top: 0x2f8ff0, middle: 0x8fd8ff, low: 0xffe9c4, sun: 0xfff3c0, sunAt: [.34, .42, -1], hemiSky: 0xd9ecff, hemiGround: 0xa58bd0, hemi: .74, key: 0xffeccb, keyLevel: .92, fog: 0xc6e6fb, density: .0052, glow: .22, tint: 0xffffff, rim: 0x3c4a78, stars: 0},
    METRO_STATION: {top: 0x6b62d9, middle: 0xffa98f, low: 0xffdf9e, sun: 0xffe9a8, sunAt: [-.4, .2, -1], hemiSky: 0xffe0d8, hemiGround: 0x8a6cc4, hemi: .72, key: 0xffd3a0, keyLevel: .92, fog: 0xffc6a6, density: .0056, glow: .5, tint: 0xfff0ea, rim: 0x7a4a48, stars: 0},
    MOUNTAIN_CANYON: {top: 0x2d7fd8, middle: 0xa6e3ee, low: 0xffd9a0, sun: 0xfff0b0, sunAt: [.5, .32, -1], hemiSky: 0xe4f2ff, hemiGround: 0xc99a7c, hemi: .76, key: 0xffe2b0, keyLevel: .96, fog: 0xffdfba, density: .0050, glow: .2, tint: 0xfff6ea, rim: 0x6a5648, stars: 0},
    CYBER_METROPOLIS: {top: 0x120c3a, middle: 0x4a2a9c, low: 0xff5fae, sun: 0xffb3dc, sunAt: [.2, .16, -1], hemiSky: 0x9a93ff, hemiGround: 0x7a3fa8, hemi: .82, key: 0xb9c4ff, keyLevel: .55, fog: 0x6a3db0, density: .0062, glow: 1.1, tint: 0xb4a2dc, rim: 0x6a50d0, stars: 1}
  };
  const SIGNS = {}; // name -> [u0, v0, u1, v1]

  function signAtlas() {
    const face = '"Arial Black", "Helvetica Neue", system-ui, sans-serif';
    const strips = [
      ['league', 'MOTIONLEAGUE', '#6900c8', '#ffd900'], ['move', 'KEEP MOVING', '#ffd900', '#18151b'], ['jump', 'JUMP IT', '#f50092', '#ffffff'],
      ['lazy', 'NOT LAZY TODAY', '#a7d82e', '#18151b'], ['play', 'YOU ARE THE CONTROLLER', '#00c4e0', '#18151b'], ['dodge', 'DODGE · DUCK · DASH', '#18151b', '#a7d82e'],
      ['metro', 'ML METRO', '#fff9ed', '#6900c8'], ['run', 'RUN YOUR CITY', '#ff6a2b', '#ffffff']
    ];
    return Art.canvasTexture(1024, 1024, (ctx, w, h) => {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const cell = (name, x, y, cw, ch, back, ink, text, size, bolt = true) => {
        SIGNS[name] = [(x + 3) / w, 1 - (y + ch - 3) / h, (x + cw - 3) / w, 1 - (y + 3) / h];
        ctx.fillStyle = back; ctx.fillRect(x, y, cw, ch);
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, cw, ch); ctx.clip();
        if (bolt) {
          ctx.globalAlpha = .16; ctx.fillStyle = ink;
          for (let i = 0; i < 6; i++) { Art.boltPath(ctx, x + cw * (.08 + i * .18), y + ch * (i % 2 ? .3 : .7), ch * .8); ctx.fill(); }
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = ink; ctx.font = `900 ${size}px ${face}`;
        ctx.fillText(text, x + cw / 2, y + ch * .54, cw * .9);
        ctx.restore();
      };
      strips.forEach(([name, text, back, ink], i) => cell(name, i % 2 * 512, Math.floor(i / 2) * 117, 512, 117, back, ink, text, 62));
      cell('start', 0, 470, 1024, 190, '#6900c8', '#ffd900', 'MOTIONLEAGUE', 128);
      cell('station', 0, 662, 700, 120, '#18151b', '#ffffff', 'LEAGUE CENTRAL', 72, false);
      ctx.fillStyle = '#ffd900'; ctx.fillRect(0, 768, 700, 12);
      cell('tunnel', 0, 784, 512, 104, '#18151b', '#ffd900', 'BOLT TUNNEL', 66);
      [['yard', 'FREIGHT YARD', '#ff6a2b', '#ffffff'], ['park', 'POCKET PARK', '#a7d82e', '#18151b'], ['city', 'DOWNTOWN', '#00c4e0', '#18151b'], ['works', 'WORKS AHEAD', '#ffd900', '#18151b'], ['slow', 'MIND THE GAP', '#fff9ed', '#6900c8'], ['next', 'NEXT STOP: YOU', '#f50092', '#ffffff']]
        .forEach(([name, text, back, ink], i) => cell(name, i % 3 * 341, 890 + Math.floor(i / 3) * 67, 341, 66, back, ink, text, 36));
      for (let i = 0; i < 3; i++) {
        const x = 702 + i * 107, y = 662;
        cell('poster' + i, x, y, 105, 160, ['#f50092', '#ffd900', '#00c4e0'][i], ['#ffd900', '#6900c8', '#18151b'][i], ['HOP', 'DUCK', 'STEP'][i], 34, false);
        ctx.fillStyle = ['#ffffff', '#f50092', '#ffffff'][i]; Art.boltPath(ctx, x + 52, y + 42, 62); ctx.fill();
      }
    });
  }

  // Quads: [sign, x, y, z, yaw, width, height]
  function signGeometry(list) {
    const position = [], uv = [], index = [];
    list.forEach(([name, x, y, z, yaw, w, h], i) => {
      const [u0, v0, u1, v1] = SIGNS[name], c = Math.cos(yaw), s = Math.sin(yaw);
      for (const [px, py, u, v] of [[-w / 2, -h / 2, u0, v0], [w / 2, -h / 2, u1, v0], [w / 2, h / 2, u1, v1], [-w / 2, h / 2, u0, v1]]) {
        position.push(x + px * c, y + py, z - px * s); uv.push(u, v);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index); g.computeBoundingSphere(); g._isShared = true;
    return g;
  }

  function random(seed) {
    let s = seed * 2654435761 >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  const WIDTH = {A: 5.2, B: 6.95, C: 5.2, D: 6.95, E: 8.65, F: 8.65, G: 8.65, H: 8.65};
  const face = side => side > 0 ? -Math.PI / 2 : Math.PI / 2; // Fronts turn towards the track.

  class Scenery {
    constructor(scene) {
      this.scene = scene; this.cache = new Map();
      Art.textures.signs = signAtlas();
      this.signMaterial = new THREE.MeshBasicMaterial({map: Art.textures.signs});
      Art.materials.signs = this.signMaterial;
      this.group = new THREE.Group(); scene.add(this.group);
      this.buildSky();
    }

    // A pure function of the chunk index, shared with the course so obstacles suit the place they stand in.
    static zoneOf(theme, index) {
      const plan = ZONES[theme], total = plan.reduce((sum, [, n]) => sum + n, 0);
      let at = index % total;
      for (const [zone, n] of plan) { if (at < n) return [zone, at, n]; at -= n; }
    }

    chunk(theme, index, first) {
      const [zone, at, count] = Scenery.zoneOf(theme, index);
      const variant = zone === 'tunnel' ? (at === 0 ? 0 : at === count - 1 ? 2 : 1) : zone === 'city' ? (at * 3 + index) % 5 : (at + index) % 3;
      const entering = !first && at === 0 && zone !== 'tunnel'; // A landmark marks every change of place.
      const key = zone + (first ? '-first' : variant + (entering ? '-enter' : ''));
      if (!this.cache.has(key)) {
        const layout = {parts: [], signs: []};
        this[zone](layout, first ? 1 : variant, random(zone.length * 97 + variant * 31 + (first ? 7 : 0)));
        if (first) this.start(layout);
        if (entering) this.landmark(layout, zone);
        this.cache.set(key, [Art.merge(layout.parts), layout.signs.length ? signGeometry(layout.signs) : undefined]);
      }
      const [body, signs] = this.cache.get(key), group = new THREE.Group();
      const mesh = new THREE.Mesh(body, Art.materials.world);
      mesh.receiveShadow = true;
      group.add(mesh);
      if (signs) group.add(new THREE.Mesh(signs, this.signMaterial));
      for (const child of group.children) { child.matrixAutoUpdate = false; child.updateMatrix(); }
      group.zone = zone;
      return group;
    }

    landmark(layout, zone) {
      const {parts, signs} = layout;
      if (zone === 'canyon') { parts.push(['rockarch', 0, 0, -5, 0, [1.15, 1.25, 1.3]]); return; }
      parts.push(['footbridge', 0, 0, -4]);
      signs.push([zone, 0, 10.15, -2.2, 0, zone === 'station' ? 6.6 : 6, 1.13]);
    }

    // Close, repeating pieces between the lanes and the scenery. They give speed and scale, and never collide.
    trackside({parts}, rng, offset = 0, every = 3) {
      for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
        const z = -2.2 - i * 5 - (side > 0 ? 2.4 : 0), pick = (i + offset + (side > 0 ? 1 : 0)) % every;
        if (pick === 0) parts.push(['signal', side * 3.98, .2, z, side > 0 ? -.12 : .12, .9]);
        else if (pick === 1 && rng() > .35) parts.push(['relay', side * 4.05, .2, z, 0, .62]);
      }
    }

    wires({parts}) {
      for (let i = 0; i < 3; i++) parts.push(['catenary', 0, 0, -7.5 - i * 15], ['wires', 0, 0, -i * 15]);
    }

    yard(layout, variant, rng) {
      this.base(layout);
      const {parts} = layout, rolling = ['train_freight', 'tanker', 'train_cyan', 'train_freight', 'train_yellow', 'train_purple'];
      this.wires(layout); this.trackside(layout, rng, variant);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) parts.push(['track', side * 8.45, -.03, -15 * i]);
        for (const [lane, x] of [[0, 6.5], [1, 8.75], [2, 10.95]]) for (let i = 0; i < 2; i++) {
          if ((lane + i + variant + (side > 0 ? 1 : 0)) % 4 === 3) continue; // Gaps let the background through.
          parts.push([rolling[Math.floor(rng() * rolling.length)], side * x, 0, -11 - i * 22.5 - rng() * 1.5, side > 0 ? 0 : Math.PI]);
        }
        for (let i = 0; i < 7; i++) {
          const z = -3 - i * 6.4, tint = [[1, .5, .35], [1, 1, 1], [1.2, .9, .4], [.9, .6, 1.2]][Math.floor(rng() * 4)];
          for (let up = 0; up < 1 + Math.floor(rng() * 3.4); up++) parts.push(['container', side * (14.6 + (i % 2) * 2.3), up * 2.55, z, 0, [1, 1, 1.45], tint]);
        }
        parts.push(['silo', side * 20.5, 0, -10 - variant * 9, 0, 1.25], ['silo', side * 25.5, 0, -12 - variant * 9, 0, 1.4], ['crane', side * 22, 0, -34 + variant * 8, side > 0 ? 0 : Math.PI, .82]);
        parts.push(['watertower', side * 18.5, 8.2, -27, 0, 1.4], ['streetlight', side * 5.0, 0, -16, side > 0 ? 0 : Math.PI, 1.35], ['streetlight', side * 5.0, 0, -38, side > 0 ? 0 : Math.PI, 1.35]);
        this.towers(layout, rng, side, 34);
      }
      if (variant === 1) this.gantry(layout, -30, 'yard', 8, 1.5);
    }

    base({parts}, ground = 'plaza') {
      for (let i = 0; i < 3; i++) parts.push(['track', 0, 0, -15 * i]);
      parts.push([ground, 0, 0, 0, 0, [2.6, 1, 1]]);
    }

    boards({parts, signs}, rng, skip = () => false) {
      const names = ['league', 'move', 'jump', 'lazy', 'play', 'dodge', 'metro', 'run'];
      let at = Math.floor(rng() * names.length);
      for (const side of [-1, 1]) for (let i = 0; i < 12; i++) {
        const z = -1.9 - i * 3.75;
        if (skip(side, i)) continue;
        parts.push(['hoarding', side * 4.42, .1, z, side > 0 ? 0 : Math.PI]);
        signs.push([names[at++ % names.length], side * 4.35, .82, z, face(side), 3.44, .76]);
      }
    }

    street({parts}, rng, side, gap) {
      for (let i = 0; i < 3; i++) parts.push(['sidewalk', side * 6.1, 0, -15 * i, 0, [side, 1, 1]]);
      const props = ['tree_a', 'flag', 'streetlight', 'tree_b', 'bench', 'tree_pink', 'flag', 'streetlight', 'tree_a', 'hydrant'];
      props.forEach((name, i) => {
        const z = -2.4 - i * 4.45;
        if (gap && Math.abs(z - gap) < 6) return;
        if (name.startsWith('tree')) {
          parts.push(['planter', side * 5.7, .16, z], [name, side * 5.7, .7, z, rng() * TAU, .92 + rng() * .3]);
        } else if (name === 'flag') parts.push(['flag_' + ['pink', 'cyan', 'lime'][Math.floor(rng() * 3)], side * 5.1, .16, z, side > 0 ? 0 : Math.PI]);
        else if (name === 'streetlight') parts.push([name, side * 5.3, .16, z, side > 0 ? 0 : Math.PI, 1.15]);
        else parts.push([name, side * 5.9, .18, z, face(side)]);
      });
    }

    towers({parts}, rng, side, distance = 27) {
      for (let i = 0; i < 3; i++) {
        const name = 'tower_' + 'abcd'[Math.floor(rng() * 4)];
        parts.push([name, side * (distance + rng() * 5), 0, -7.5 - i * 15, side > 0 ? 0 : Math.PI, [1.15, .85 + rng() * .5, 1.12]]);
      }
    }

    city(layout, variant, rng) {
      this.base(layout);
      const {parts, signs} = layout, crossing = variant === 2 ? -22 : 0;
      this.boards(layout, rng, (side, i) => crossing && Math.abs(-1.9 - i * 3.75 - crossing) < 5 || (i + variant + (side > 0 ? 2 : 0)) % 6 === 5);
      for (const side of [-1, 1]) {
        let z = 0;
        const kinds = 'ABCDEFGH';
        while (z > -LENGTH + 4.5) {
          if (crossing && z <= crossing + 6.5 && z > crossing - 6.5) { z = crossing - 6.5; continue; }
          let kind = kinds[Math.floor(rng() * 8)], width = WIDTH[kind];
          const end = crossing && z > crossing ? crossing + 6.5 : -LENGTH, room = z - end;
          if (room < 5) { z = end; continue; }
          // The last house on each stretch is stretched slightly, so rows never leave a gap.
          if (room - width < 5) { kind = room > 7.8 ? 'EFGH'[Math.floor(rng() * 4)] : room > 6 ? 'BD'[Math.floor(rng() * 2)] : 'AC'[Math.floor(rng() * 2)]; width = room; }
          const tall = 1 + Math.floor(rng() * 3) * .16;
          parts.push(['building_' + kind, side * 11.2, .1, z - width / 2, face(side), [width / WIDTH[kind] * .99, tall, 1]]);
          if (rng() > .62) parts.push(['watertower', side * 11.6, {A: 6.6, B: 6.6}[kind] * tall || (kind === 'H' ? 0 : 9.6 * tall) || 12.6, z - width / 2, 0, .9]);
          z -= width;
        }
        this.street(layout, rng, side, crossing);
        this.towers(layout, rng, side);
        if (crossing) {
          parts.push(['road', side * 8.4, .22, crossing, Math.PI / 2 * -side, [1.5, 1, 1.6]], ['trafficlight', side * 4.7, .16, crossing + 5.2, side > 0 ? 0 : Math.PI]);
          parts.push([side > 0 ? 'car_taxi' : 'car_hatchback', side * 9.5, .24, crossing + 1.9, face(side)], [side > 0 ? 'car_wagon' : 'car_taxi', side * 14.5, .24, crossing - 1.9, -face(side)]);
        }
      }
      this.trackside(layout, rng, variant, 4);
      // One side of some streets is being rebuilt; the other gets a shelter and a billboard.
      const works = variant % 2 ? -1 : 1;
      if (variant !== 2) {
        for (let i = 0; i < 4; i++) parts.push(['scaffold', works * 7.5, .15, -5 - i * 6.6, works > 0 ? 0 : Math.PI, [1, 1.2, 1]]);
        for (let i = 0; i < 9; i++) parts.push(['worksfence', works * 4.95, .15, -3 - i * 2.9, 0, 1.05]);
        parts.push(['crates', works * 6.3, .15, -31, .3, .8], ['digger', works * 6.5, .15, -36.5, works * .5, 1.05], ['crane', works * 19, 0, -24, works > 0 ? 0 : Math.PI, .95]);
        signs.push(['works', works * 6.4, 3.4, -1.4, 0, 3.6, .7]);
      }
      parts.push(['busstop', -works * 7.1, .16, -13, works > 0 ? Math.PI : 0], ['billboard', -works * 7.4, 0, -29]);
      signs.push([['league', 'dodge', 'run'][variant % 3], -works * 7.4, 5.78, -28.82, 0, 5.3, 1.24], [['next', 'move', 'lazy'][variant % 3], -works * 7.4, 4.5, -28.82, 0, 5.3, 1.1]);
      if (variant === 1 || variant === 4) parts.push(['bunting', 0, 0, -12], ['bunting', 0, 0, -31]);
      if (variant === 3) this.gantry(layout, -20, 'start', 8, 1.5);
    }

    gantry({parts, signs}, z, sign, width, height) {
      const y = 9.5 + height / 2;
      parts.push(['hoarding', 0, y - .72 * height / .82, z, Math.PI / 2, [1.4, height / .82, width / 3.5]]);
      parts.push(['gantry', 0, 0, z]);
      signs.push([sign, 0, y, z + .11, 0, width * .985, height * .96]);
    }

    start({parts, signs}) {
      parts.push(['arch', 0, 0, -20]);
      signs.push(['start', 0, 10.6, -19.2, 0, 7.4, 1.25]);
    }

    station(layout, variant, rng) {
      this.base(layout);
      const {parts, signs} = layout;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const z = -15 * i;
          parts.push(['platform', side * 4.14, 0, z, 0, [side, 1, 1]], ['canopy', side * 4.4, .1, z, 0, [side, 1, 1]], ['terminal', side * 9.4, 0, z, 0, [side, 1, 1]]);
          parts.push([(i + variant) % 2 ? 'kiosk' : 'bench', side * 7.7, .95, z - 7.4, (i + variant) % 2 ? (side > 0 ? 0 : Math.PI) : face(side)]);
          parts.push(['planter', side * 7.6, .95, z - 13.6, 0, .8], ['tree_b', side * 7.6, 1.4, z - 13.6, rng() * TAU, .5]);
          signs.push(['station', side * 6.3, 4.35, z - 3.2, 0, 3.0, .56], ['poster' + (i + variant) % 3, side * 8.68, 3.0, z - 7.5, face(side), 1.0, 1.5]);
          parts.push(['hoarding', side * 6.3, 4.35 - .5, z - 3.27, Math.PI / 2, [1, .7, .9]]);
        }
        this.towers(layout, rng, side, 21);
      }
      this.trackside(layout, rng, variant, 3);
      for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
        const z = -4 - i * 7.3 - (side > 0 ? 3 : 0);
        parts.push([['luggage', 'vending', 'cart'][(i + variant) % 3], side * ((i + variant) % 3 === 1 ? 8.1 : 5.9), .95, z, (i + variant) % 3 === 1 ? face(side) : rng() * .8, (i + variant) % 3 === 1 ? .8 : .85]);
        if (i % 2) signs.push(['slow', side * 4.16, .56, z, face(side), 3.2, .6]);
      }
      if (variant === 1) parts.push(['bunting', 0, 0, -22]);
      if (variant === 2) this.gantry(layout, -26, 'next', 6.6, 1.27);
    }

    park(layout, variant, rng, canyon = false) {
      this.base(layout, 'ground');
      const {parts} = layout;
      const hill = x => { const p = [[0, 0], [.25, .5], [1.4, 1.1], [4, 1.7], [9, 2.4], [19, 3.6]]; for (let i = 1; i < p.length; i++) if (x < p[i][0]) return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); return 3.6; };
      const sand = canyon ? [1.18, .86, .72] : undefined;
      for (const side of [-1, 1]) {
        parts.push(['berm', side * 4.14, 0, 0, 0, [side * 1.9, 1.15, 1], sand]);
        for (let i = 0; i < 3; i++) parts.push(['fence', side * 5.0, .55, -15 * i]);
        const count = canyon ? 6 : 15;
        for (let i = 0; i < count; i++) {
          const x = 2.4 + (i % 3) * 4.6 + rng() * 3, name = ['tree_a', 'tree_b', 'tree_pink', 'pine', 'tree_a'][Math.floor(rng() * 5)];
          parts.push([canyon ? 'pine' : name, side * (4.4 + x * 1.5), hill(x) * 1.15 - .15, -(i + .5) / count * LENGTH, rng() * TAU, 1 + rng() * .7]);
        }
        const rocks = canyon ? 7 : 3;
        for (let i = 0; i < rocks; i++) {
          const x = canyon ? 6.4 + (i % 2) * 5 + rng() * 2 : 1.6 + rng() * 2;
          parts.push([canyon ? (i % 2 ? 'rock_b' : 'rock_a') : 'rock_c', side * (4.6 + x), hill(x) - .3, -(i + .5) / rocks * LENGTH, rng() * TAU, canyon ? 1.1 + rng() * .6 : .8 + rng() * .5]);
        }
        for (let i = 0; i < 9; i++) parts.push(['bush', side * (5.9 + rng() * 1.8), .32, -(i + rng()) * 5, rng() * TAU, 1.1 + rng() * .5]);
        parts.push(['flag_' + ['lime', 'cyan', 'pink'][variant], side * 5.4, .6, -9 - variant * 11, side > 0 ? 0 : Math.PI]);
        parts.push(['peaks', side * (54 + rng() * 8), -2, -22, rng() * .6, [1, canyon ? 1.25 : .9, 1], canyon ? [1.35, .86, .7] : undefined]);
      }
      this.trackside(layout, rng, variant, 4);
      if (canyon) {
        this.wires(layout);
        if (variant === 2) parts.push(['rockarch', 0, 0, -28, .06, [1.15, 1.2, 1.2]]);
        for (const side of [-1, 1]) for (let i = 0; i < 9; i++) parts.push([['rock_c', 'boulder', 'rocks'][(i + variant) % 3], side * (5.6 + rng() * 1.3), .25, -2 - i * 5 - rng() * 2, rng() * TAU, (i + variant) % 3 === 1 ? .55 + rng() * .3 : .95]);
      } else {
        const side = variant % 2 ? 1 : -1;
        parts.push(['gazebo', side * 9.4, 1.6, -21, 0, 1.15], ['log', -side * 6.2, .5, -16, .5], ['log', -side * 6.6, .5, -34, -.4]);
        for (const at of [-1, 1]) for (let i = 0; i < 4; i++) parts.push(['streetlight', at * 5.2, .3, -5 - i * 11.2, at > 0 ? 0 : Math.PI, 1.05], ['bench', at * 5.9, .55, -9.6 - i * 11.2, face(at)], ['flag_' + ['pink', 'cyan', 'lime'][(i + variant) % 3], at * 5.3, .5, -1.6 - i * 11.2, at > 0 ? 0 : Math.PI]);
      }
      if (!canyon && variant === 2) parts.push(['bunting', 0, 0, -24]);
    }

    canyon(layout, variant, rng) { this.park(layout, variant, rng, true); }

    tunnel(layout, variant, rng) {
      this.base(layout);
      const {parts, signs} = layout;
      for (let i = 0; i < 3; i++) parts.push(['tunnel', 0, 0, -15 * i]);
      for (let i = 0; i < 9; i++) parts.push(['wall_lamp', 0, 0, -2.5 - i * 5]);
      this.trackside(layout, rng, variant, 2);
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) signs.push([['slow', 'move', 'next', 'dodge'][(i + variant + (side > 0 ? 2 : 0)) % 4], side * 4.45, 3.5, -7.5 - i * 15, face(side), 4.2, .85]);
      if (variant === 0) { parts.push(['portal', 0, 0, .3]); signs.push(['tunnel', 0, 11.75, .72, 0, 8.9, 1.62]); }
      if (variant === 2) parts.push(['portal', 0, 0, -45.2, Math.PI]);
      for (const side of [-1, 1]) this.towers(layout, rng, side, 25);
    }

    buildSky() {
      const u = this.sky = {top: {value: new THREE.Color()}, middle: {value: new THREE.Color()}, low: {value: new THREE.Color()}, sun: {value: new THREE.Color()}, at: {value: new THREE.Vector3()}, stars: {value: 0}};
      const dome = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 20), new THREE.ShaderMaterial({uniforms: u, side: THREE.BackSide, depthWrite: false,
        vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); gl_Position = p.xyww; }',
        fragmentShader: `uniform vec3 top, middle, low, sun, at; uniform float stars; varying vec3 d;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          void main(){ vec3 n = normalize(d); float h = n.y + .12;
            vec3 c = mix(low, middle, smoothstep(-.02, .22, h)); c = mix(c, top, smoothstep(.18, .75, h));
            float s = max(dot(n, normalize(at)), 0.); c = mix(c, sun, smoothstep(.9965, .9978, s)); c += sun * (pow(s, 90.) * .35 + pow(s, 9.) * .13);
            vec2 q = n.xy / max(.25, abs(n.z)) * 46.; vec2 g = floor(q); float r = hash(g);
            c += stars * step(.955, r) * smoothstep(.16, .03, length(fract(q) - .5)) * smoothstep(.1, .5, h) * (.4 + r * .5);
            gl_FragColor = vec4(c, 1.); }`}));
      dome.renderOrder = -2; dome.frustumCulled = false;
      this.group.add(dome);

      // Soft stylised clouds: overlapping spheres merged into one mesh.
      const pieces = [], rng = random(77);
      const ball = new THREE.IcosahedronGeometry(1, 2);
      const count = ball.attributes.position.count, clouds = 13, puffs = 6;
      const position = new Float32Array(count * clouds * puffs * 3), normal = new Float32Array(position.length);
      let at = 0;
      for (let c = 0; c < clouds; c++) {
        const a = (c / clouds - .5) * 2.5, r = 190 + rng() * 40, cx = Math.sin(a) * r, cz = -Math.cos(a) * r, cy = 62 + rng() * 46, size = 6 + rng() * 6;
        for (let p = 0; p < puffs; p++) {
          const off = (p - (puffs - 1) / 2) * size * .82, s = size * (1.05 - Math.abs(p - 2.5) * .2) * (.85 + rng() * .3);
          for (let i = 0; i < count; i++) {
            const x = ball.attributes.position.getX(i), y = ball.attributes.position.getY(i), z = ball.attributes.position.getZ(i);
            position[at] = cx + Math.cos(a) * off + x * s; position[at + 1] = cy + Math.max(y, -.32) * s * .8; position[at + 2] = cz + Math.sin(a) * off + z * s * .7;
            normal[at] = x; normal[at + 1] = y; normal[at + 2] = z; at += 3;
          }
        }
      }
      ball.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
      this.cloudMaterial = new THREE.ShaderMaterial({uniforms: {light: {value: new THREE.Color()}, shade: {value: new THREE.Color()}},
        vertexShader: 'varying vec3 n; void main(){ n = normal; vec4 p = projectionMatrix * viewMatrix * vec4(position + vec3(cameraPosition.x, 0., cameraPosition.z), 1.); gl_Position = p; }',
        fragmentShader: 'uniform vec3 light, shade; varying vec3 n; void main(){ gl_FragColor = vec4(mix(shade, light, smoothstep(-.35, .65, normalize(n).y)), 1.); }'});
      this.clouds = new THREE.Mesh(g, this.cloudMaterial); this.clouds.frustumCulled = false; this.clouds.renderOrder = -1;
      this.group.add(this.clouds);

      const far = [];
      for (let i = 0; i < 26; i++) far.push(['tower_' + 'abcd'[i % 4], (i - 12.5) * 15 + rng() * 6, 0, rng() * 26, i % 2 ? 0 : Math.PI / 2, [1.5, 1.35 + rng() * 1.5, 1.5]]);
      this.skyline = new THREE.Mesh(Art.merge(far), Art.materials.world);
      const range = [];
      for (let i = 0; i < 9; i++) range.push(['peaks', (i - 4) * 38 + rng() * 12, -6, rng() * 30, rng() * TAU, 1.5 + rng() * .9, [1.35, .9, .78]]);
      this.range = new THREE.Mesh(Art.merge(range), Art.materials.world);
      for (const mesh of [this.skyline, this.range]) { mesh.frustumCulled = false; this.group.add(mesh); }
    }

    // Sky, fog, key light and glow move together, so every theme stays coherent.
    mood(theme, lights, blend = 1) {
      const m = MOODS[theme];
      if (!m) return;
      const to = (color, hex, convert) => { const c = Scenery.temp.set(hex); if (convert) c.convertSRGBToLinear(); color.lerp(c, blend); };
      const near = (object, key, value) => { object[key] += (value - object[key]) * blend; };
      for (const name of ['top', 'middle', 'low', 'sun']) to(this.sky[name].value, m[name]);
      this.sky.at.value.fromArray(m.sunAt); near(this.sky.stars, 'value', m.stars);
      to(this.cloudMaterial.uniforms.light.value, m.stars ? 0x8f6ae0 : 0xffffff); to(this.cloudMaterial.uniforms.shade.value, m.stars ? 0x3a2482 : m.fog);
      to(this.scene.fog.color, m.fog); near(this.scene.fog, 'density', m.density * (this.lite ? 2.2 : 1));
      to(lights.hemi.color, m.hemiSky, true); to(lights.hemi.groundColor, m.hemiGround, true); near(lights.hemi, 'intensity', m.hemi);
      to(lights.key.color, m.key, true); near(lights.key, 'intensity', m.keyLevel);
      const canyon = theme === 'MOUNTAIN_CANYON';
      this.skyline.visible = !canyon && !this.lite; this.range.visible = canyon;
      near(Art.uniforms.night, 'value', m.stars); near(Art.uniforms.glow, 'value', m.glow); to(Art.uniforms.tint.value, m.tint, true); to(Art.uniforms.rim.value, m.rim, true);
    }

    // Lite draws a shorter street and hides the pop-in with thicker fog. Obstacles are unaffected.
    update(focus, chunks = []) {
      this.skyline.position.set(0, 4, focus.z - 236); this.range.position.copy(this.skyline.position);
      for (const {mesh, z} of chunks) mesh.visible = !this.lite || focus.z - z < 118;
    }
  }
  Scenery.temp = new THREE.Color();
  Scenery.ZONES = ZONES;
  window.Scenery = Scenery;
})();
