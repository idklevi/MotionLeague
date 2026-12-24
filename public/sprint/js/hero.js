/* Rigged MotionLeague runner. Reads the Player's gameplay state each frame and never writes to it. */
(() => {
  // Must match the palette slots in scripts/obstacle-run-art/hero.py.
  const SLOTS = ['skin', 'hoodie', 'accent', 'pants', 'shoes', 'sole', 'hair', 'dark', 'glow', 'trim', 'eye', 'ink', 'cap', 'pack', 'ribbon', 'mouth'];
  const TONES = [0xf2b48c, 0xc98258, 0x8f5636, 0xffcfa8, 0x6f4029];
  const ONE_SHOT = {jump: 1, land: 1, stumble: 1, crash: 1, rise: 1, slide_in: 1, cheer: 1};
  const CADENCE = speed => 1.45 + speed * 0.036; // stride cycles per second

  const channel = (hex, shift) => hex >> shift & 255;
  function shade(hex, amount) {
    const mix = c => Math.round(Math.max(0, Math.min(255, amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)));
    return mix(channel(hex, 16)) << 16 | mix(channel(hex, 8)) << 8 | mix(channel(hex, 0));
  }
  const luminance = hex => (channel(hex, 16) * .3 + channel(hex, 8) * .59 + channel(hex, 0) * .11) / 255;

  function paint(geometry, palette) {
    const source = geometry.userData.slots || (geometry.userData.slots = geometry.attributes.color.array.slice());
    const target = geometry.attributes.color.array;
    for (let i = 0; i < source.length; i += 4) {
      const hex = palette[source[i] >> 3], ao = Math.pow(source[i + 1] / 255, .6);
      // Creases lean violet instead of grey, which keeps the toy-like colour saturated.
      target[i] = channel(hex, 16) * (0.30 + 0.70 * ao);
      target[i + 1] = channel(hex, 8) * (0.24 + 0.76 * ao);
      target[i + 2] = channel(hex, 0) * (0.38 + 0.62 * ao);
      target[i + 3] = source[i + 3];
    }
    geometry.attributes.color.needsUpdate = true;
  }

  class HeroRig {
    constructor(gltf) {
      this.group = new THREE.Group();
      this.scene = gltf.scene;
      this.group.add(this.scene);
      this.bones = {}; this.bodies = {}; this.pieces = {}; this.sway = [];
      const nodes = [];
      this.scene.traverse(node => nodes.push(node));
      for (const node of nodes) {
        if (node.isBone) this.bones[node.name] = node;
        else if (node.isSkinnedMesh) {
          node.material = Art.materials.hero; node.castShadow = true; node.frustumCulled = false;
          this.bodies[node.name] = node;
        }
      }
      const {skeleton} = this.bodies.body_m;
      for (const node of nodes) {
        if (!node.isMesh || node.isSkinnedMesh) continue;
        node.material = Art.materials.heroRigid; node.castShadow = true;
        this.pieces[node.name] = node;
        const {bone, pivot} = node.userData;
        if (!bone) { node.parent.remove(node); continue; }
        const at = skeleton.bones.findIndex(b => b.name === bone);
        const holder = new THREE.Group();
        holder.applyMatrix4(skeleton.boneInverses[at]);
        this.bones[bone].add(holder);
        if (pivot) {
          const hinge = new THREE.Group();
          hinge.position.fromArray(pivot); node.position.set(-pivot[0], -pivot[1], -pivot[2]);
          hinge.add(node); holder.add(hinge); this.sway.push(hinge);
        } else holder.add(node);
      }
      this.mixer = new THREE.AnimationMixer(this.scene);
      this.actions = {};
      for (const clip of gltf.animations) {
        const action = this.actions[clip.name] = this.mixer.clipAction(clip);
        if (ONE_SHOT[clip.name]) { action.setLoop(THREE.LoopOnce); action.clampWhenFinished = true; }
        action.play(); action.setEffectiveWeight(0);
        action.level = 0;
      }
      this.phase = 0; this.lean = 0; this.pitch = 0; this.turn = Math.PI; this.bob = 0; this.swayX = 0; this.swayZ = 0;
      this.state = 'idle';
      this.actions.idle.level = 1;
    }

    applySkin(skin) {
      const order = Object.keys(this.skinIndex || {});
      const seed = order.indexOf(skin.id) + skin.id.length;
      const hoodie = skin.hoodie, bright = luminance(hoodie) > .82;
      // Near-black trousers and hair lose all form in shadow, so they get a small lift.
      const lift = hex => luminance(hex) < .13 ? shade(hex, .14) : hex;
      const same = Math.abs(luminance(skin.accent) - luminance(hoodie)) < .06;
      const colors = {
        skin: TONES[seed % TONES.length], hoodie: lift(hoodie), accent: lift(same ? shade(skin.accent, bright ? -.35 : .45) : skin.accent),
        pants: lift(skin.pants), shoes: lift(skin.shoes), sole: 0xfff9ed, hair: lift(skin.hair), dark: 0x2b2438,
        glow: skin.board === hoodie ? 0xc6ff3d : skin.board, trim: bright ? 0x6900c8 : 0xffffff, eye: 0xffffff, ink: 0x21182b,
        cap: lift(skin.cap || skin.accent), pack: luminance(hoodie) > .5 ? 0x6900c8 : 0xffd900, ribbon: skin.ribbon || skin.accent, mouth: 0x7a2036
      };
      const palette = SLOTS.map(name => colors[name]);
      const female = skin.gender === 'female';
      this.body = this.bodies[female ? 'body_f' : 'body_m'];
      for (const body of Object.values(this.bodies)) body.visible = body === this.body;
      paint(this.body.geometry, palette);
      const wanted = new Set(['hair_' + skin.hairStyle, 'tail_' + skin.hairStyle, 'acc_' + skin.accessory, 'pack', 'jetpack']);
      if (!this.pieces['hair_' + skin.hairStyle]) wanted.add('hair_cap');
      for (const [name, piece] of Object.entries(this.pieces)) {
        if (name === 'board') continue;
        piece.visible = wanted.has(name);
        if (piece.visible) paint(piece.geometry, palette);
      }
      this.pieces.jetpack.visible = false;
    }

    board(data) {
      const mesh = this.pieces.board;
      const palette = SLOTS.map(name => ({hoodie: data.deck, dark: 0x2b2438, glow: data.neon, trim: 0xfff9ed, accent: data.thruster})[name] || 0xffffff);
      paint(mesh.geometry, palette);
      mesh.geometry._isShared = true;
      return mesh;
    }

    stateOf(player, menu) {
      if (menu) return 'idle';
      if (player.isDead) return 'crash';
      if (player.hasJetpack) return 'fly';
      if (player.isStumbling) return 'stumble';
      if (player.isSliding) return 'slide';
      if (!player.isGrounded) return player.vy > 0 ? 'jump' : 'air';
      return player.hasHoverboard ? 'board' : 'run';
    }

    enter(next) {
      const from = this.state;
      this.state = next;
      const restart = {jump: ['jump', .34, 1.5], stumble: ['stumble', .05, 1.25], crash: ['crash', .12, 1.25], slide: ['slide_in', .28, 2.4]}[next];
      if (restart) {
        const [name, time, rate] = restart, action = this.actions[name];
        action.reset().play(); action.time = time; action.setEffectiveTimeScale(rate); action.setEffectiveWeight(action.level);
      }
      if ((from === 'air' || from === 'jump') && (next === 'run' || next === 'board')) this.squash = 1;
      if (next === 'slide' || next === 'jump') this.squash = .55;
    }

    update(delta, player, speed, menu = false) {
      const next = this.stateOf(player, menu);
      if (next !== this.state) this.enter(next);
      const {actions} = this;
      const sprint = THREE.MathUtils.clamp((speed - 9) / 12, 0, 1);
      const target = {idle: {idle: 1}, run: {jog: 1 - sprint, sprint}, jump: {jump: 1}, air: {air: 1}, slide: {slide: 1}, board: {board: 1},
        fly: {fly: 1}, stumble: {stumble: 1}, crash: {crash: 1}}[this.state];
      // Fast attack on player actions keeps controls immediate; recoveries are softer.
      const rate = {jump: 20, slide: 20, stumble: 18, crash: 22, air: 10, run: 11, board: 9, fly: 7, idle: 9}[this.state];
      const blend = 1 - Math.exp(-rate * delta);
      let sum = 0;
      for (const [name, action] of Object.entries(actions)) {
        action.level += ((target[name] || 0) - action.level) * blend;
        if (action.level < .002) action.level = 0;
        sum += action.level;
      }
      for (const action of Object.values(actions)) action.setEffectiveWeight(action.level / (sum || 1));
      this.phase = (this.phase + delta * CADENCE(speed)) % 1;
      for (const name of ['jog', 'sprint']) actions[name].time = this.phase * actions[name].getClip().duration;
      this.mixer.update(delta);

      // Procedural layer: banking, forward pitch, landing squash and secondary motion.
      const lateral = player.targetX - player.mesh.position.x;
      const bank = menu || player.isDead ? 0 : THREE.MathUtils.clamp(lateral * .2, -.34, .34);
      this.lean += (bank - this.lean) * (1 - Math.exp(-14 * delta));
      const pitch = {run: .07 + sprint * .06, fly: -.95, board: .04, jump: .05}[this.state] || 0;
      this.pitch += (pitch - this.pitch) * (1 - Math.exp(-9 * delta));
      const facing = menu ? .18 + Math.sin(performance.now() * .0008) * .12 : Math.PI + (this.state === 'board' ? -1.05 : 0) - this.lean * .9;
      this.turn += (facing - this.turn) * (1 - Math.exp(-(menu ? 9 : 13) * delta));
      this.squash = (this.squash || 0) * Math.exp(-11 * delta);
      const s = 1 - this.squash * .13;
      this.group.scale.set(1 + this.squash * .07, s, 1 + this.squash * .07);
      // Yaw first, then lean in world space: the group is rotated about Y, its parent about X and Z.
      this.group.rotation.set(0, this.turn, 0);
      const lift = this.state === 'board' ? .16 : 0;
      this.bob += (lift - this.bob) * (1 - Math.exp(-10 * delta));
      this.group.position.y = this.bob + (this.state === 'fly' ? .35 : 0);
      this.tilt?.rotation.set(-this.pitch, 0, -this.lean * .8);

      const wind = menu ? .05 : .35 + sprint * .5;
      this.swayX += ((wind + Math.sin(this.phase * Math.PI * 4) * (menu ? .02 : .16)) - this.swayX) * (1 - Math.exp(-10 * delta));
      this.swayZ += (this.lean * 1.4 - this.swayZ) * (1 - Math.exp(-6 * delta));
      for (const hinge of this.sway) hinge.rotation.set(this.swayX, 0, this.swayZ);
      this.pieces.jetpack.visible = player.hasJetpack;
      this.pieces.pack.visible = !player.hasJetpack;
    }
  }
  window.HeroRig = HeroRig;
})();
