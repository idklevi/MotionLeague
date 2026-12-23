/* Pooled particles, shock rings and speed streaks. One draw call each, no per-frame allocation. */
(() => {
  const CAPACITY = 220, RINGS = 6, STREAKS = 46;
  class Effects {
    constructor(scene, reduced) {
      this.scene = scene; this.reduced = reduced; this.next = 0; this.budget = 1;
      const n = CAPACITY;
      this.life = new Float32Array(n); this.span = new Float32Array(n).fill(1); this.velocity = new Float32Array(n * 3); this.pull = new Float32Array(n);
      this.position = new Float32Array(n * 3); this.color = new Float32Array(n * 3); this.look = new Float32Array(n * 2); this.base = new Float32Array(n); this.alpha = new Float32Array(n);
      const g = this.geometry = new THREE.BufferGeometry();
      for (const [name, array, size] of [['position', this.position, 3], ['color', this.color, 3], ['look', this.look, 2]]) {
        g.setAttribute(name, new THREE.BufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage));
      }
      this.points = new THREE.Points(g, new THREE.ShaderMaterial({transparent: true, depthWrite: false, uniforms: {scale: {value: 600}},
        vertexShader: `attribute vec3 color; attribute vec2 look; uniform float scale; varying vec3 c; varying float a;
          void main(){ c = color; a = look.y; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          #include <project_vertex>
          gl_PointSize = look.x * scale / max(.1, -mvPosition.z); }`.replace('#include <project_vertex>', 'mvPosition.y -= .00062 * mvPosition.z * mvPosition.z; gl_Position = projectionMatrix * mvPosition;'),
        fragmentShader: 'varying vec3 c; varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(c + smoothstep(.55, .0, d) * .35, a * smoothstep(1., .72, d)); }'}));
      this.points.frustumCulled = false; this.points.renderOrder = 3;
      scene.add(this.points);

      const ring = new THREE.RingGeometry(.72, 1, 40); ring._isShared = true;
      this.rings = Array.from({length: RINGS}, () => {
        const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide}));
        mesh.visible = false; mesh.life = 0; scene.add(mesh);
        return mesh;
      });
      const lines = this.streak = new Float32Array(STREAKS * 6);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(lines, 3).setUsage(THREE.DynamicDrawUsage));
      this.lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({color: 0xffffff, transparent: true, opacity: 0, depthWrite: false}));
      this.lines.frustumCulled = false; this.lines.visible = false;
      this.seeds = Array.from({length: STREAKS}, (_, i) => {
        const side = i % 2 ? 1 : -1;
        return {x: side * (4.2 + (i * 7 % 10) * .55), y: .6 + (i * 13 % 11) * .62, z: -(i * 29 % 60), length: 1.4 + (i * 5 % 7) * .3};
      });
      scene.add(this.lines);
    }

    emit(x, y, z, hex, {vx = 0, vy = 0, vz = 0, life = .4, size = .16, gravity = 0, alpha = 1} = {}) {
      const i = this.next; this.next = (i + 1) % CAPACITY;
      this.life[i] = this.span[i] = life; this.base[i] = size; this.pull[i] = gravity; this.alpha[i] = alpha;
      this.position.set([x, y, z], i * 3); this.velocity.set([vx, vy, vz], i * 3);
      this.color.set([(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255], i * 3);
    }

    burst(x, y, z, hex, count = 12, speed = 4) {
      const n = Math.ceil(count * this.budget * (this.reduced ? .5 : 1));
      for (let i = 0; i < n; i++) {
        const a = i * 2.399 + this.next, up = .25 + (i * 7 % 10) / 10;
        this.emit(x, y, z, i % 4 ? hex : 0xffffff, {vx: Math.cos(a) * speed * .7, vy: up * speed, vz: Math.sin(a) * speed * .7 - 4, life: .32 + (i % 5) * .05, size: .1 + (i % 3) * .045, gravity: -11});
      }
    }

    ring(x, y, z, hex, {size = 1.3, life = .38, flat = true} = {}) {
      const mesh = this.rings.reduce((a, b) => a.life <= b.life ? a : b);
      mesh.life = mesh.span = life; mesh.size = size; mesh.visible = true;
      mesh.position.set(x, y, z); mesh.rotation.x = flat ? -Math.PI / 2 : 0; mesh.material.color.setHex(hex);
    }

    dust(x, y, z, hex = 0xe9e2ff, amount = 1) {
      for (let i = 0; i < Math.ceil(amount * this.budget); i++) {
        const s = (i * 37 + this.next * 17) % 20 / 10 - 1;
        this.emit(x + s * .22, y + .06, z + .2, hex, {vx: s * 1.1, vy: .7 + i % 3 * .4, vz: 1.2, life: .34, size: .24, alpha: .32});
      }
    }

    update(delta, focus, speedRatio, streaks) {
      for (let i = 0; i < CAPACITY; i++) {
        if (this.life[i] <= 0) { this.look[i * 2] = 0; continue; }
        this.life[i] -= delta;
        const k = i * 3;
        this.velocity[k + 1] += this.pull[i] * delta;
        for (let q = 0; q < 3; q++) this.position[k + q] += this.velocity[k + q] * delta;
        const t = Math.max(0, this.life[i] / this.span[i]);
        this.look[i * 2] = this.base[i] * (.55 + .45 * Math.min(1, t * 2));
        this.look[i * 2 + 1] = this.alpha[i] * Math.min(1, t * 1.8);
      }
      for (const name of ['position', 'color', 'look']) this.geometry.attributes[name].needsUpdate = true;
      for (const mesh of this.rings) if (mesh.visible) {
        mesh.life -= delta;
        const t = 1 - Math.max(0, mesh.life) / mesh.span;
        mesh.scale.setScalar(mesh.size * (.25 + .75 * (1 - (1 - t) ** 3)));
        mesh.material.opacity = (1 - t) * .85;
        if (mesh.life <= 0) mesh.visible = false;
      }
      const opacity = streaks && !this.reduced ? Math.max(0, speedRatio - .3) * .5 : 0;
      this.lines.visible = opacity > .01;
      if (this.lines.visible) {
        this.lines.material.opacity = opacity;
        this.seeds.forEach((s, i) => {
          s.z += delta * (30 + speedRatio * 50);
          if (s.z > 6) s.z -= 62;
          this.streak.set([s.x, s.y, focus.z + s.z, s.x, s.y, focus.z + s.z - s.length * (1 + speedRatio * 2)], i * 6);
        });
        this.lines.geometry.attributes.position.needsUpdate = true;
      }
    }

    clear() {
      this.life.fill(0);
      for (const mesh of this.rings) { mesh.visible = false; mesh.life = 0; }
      this.lines.visible = false;
    }
  }
  window.Effects = Effects;
})();
