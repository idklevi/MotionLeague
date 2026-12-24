/* MotionLeague art runtime: asset loading, shared materials, quality tiers and small procedural textures.
 * Everything here is visual. Collision, scoring and controls never read from it. */
(() => {
  const FILES = [['hero', 'assets/hero.glb'], ['world', 'assets/world.glb'], ['course', 'assets/course.glb']];
  const BEND = 0.00062; // Gentle horizon roll-off in view space. Visual only.

  // Every visible material shares the horizon bend. Shadow maps keep the flat projection.
  const flat = THREE.ShaderChunk.project_vertex;
  for (const name of ['depth', 'distanceRGBA']) {
    THREE.ShaderLib[name].vertexShader = THREE.ShaderLib[name].vertexShader.replace('#include <project_vertex>', flat);
  }
  THREE.ShaderChunk.project_vertex = flat.replace('gl_Position = projectionMatrix * mvPosition;',
    `mvPosition.y -= ${BEND.toFixed(6)} * mvPosition.z * mvPosition.z;\n\tgl_Position = projectionMatrix * mvPosition;`);

  const uniforms = {glow: {value: 0.55}, night: {value: 0}, rim: {value: new THREE.Color(0x000000)}, tint: {value: new THREE.Color(0xffffff)}};
  const linear = hex => new THREE.Color(hex).convertSRGBToLinear();

  // Vertex colours are authored in sRGB; alpha is a glow mask, not transparency.
  function patch(material, {rim = false, tint = false} = {}) {
    material.vertexColors = true;
    material.onBeforeCompile = shader => {
      shader.uniforms.uGlow = uniforms.glow;
      shader.uniforms.uNight = uniforms.night;
      shader.uniforms.uRim = uniforms.rim;
      shader.uniforms.uTint = uniforms.tint;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;\nuniform float uNight;\nuniform vec3 uRim;\nuniform vec3 uTint;')
        .replace('#include <color_fragment>', `vec3 paint = pow(vColor.rgb, vec3(2.2));
          diffuseColor.rgb *= paint${tint ? ' * mix(uTint, vec3(1.0), vColor.a)' : ''};`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' +
          // After dark, soft-glow glass turns into warm lamplight. Neon (full mask) keeps its colour.
          `totalEmissiveRadiance += mix(paint, vec3(1.0, .56, .2), ${tint ? 'uNight * step(vColor.a, .7)' : '0.0'}) * vColor.a * uGlow;`);
      if (rim) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>',
        `#include <dithering_fragment>
          float edge = pow(1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))), 2.6);
          gl_FragColor.rgb += uRim * edge * (0.35 + 0.65 * saturate(normal.y + 0.35));`);
    };
    material.customProgramCacheKey = () => 'ml-' + rim + tint;
    return material;
  }

  function canvasTexture(width, height, draw, repeat) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    draw(canvas.getContext('2d'), width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.encoding = THREE.sRGBEncoding;
    texture.anisotropy = 4;
    if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    return texture;
  }

  function boltPath(ctx, x, y, size) {
    const points = [[167, 9], [110, 117], [156, 117], [147, 193], [213, 89], [165, 89], [189, 9]];
    ctx.beginPath();
    for (const [px, py] of points) ctx.lineTo(x + (px - 161) / 184 * size, y + (py - 101) / 184 * size);
    ctx.closePath();
  }

  const Art = window.Art = {
    ready: false, failed: '', hero: undefined, parts: {}, uniforms, linear, boltPath, canvasTexture,
    materials: {}, textures: {}, merged: [],

    init(renderer) {
      this.renderer = renderer;
      const m = this.materials;
      m.world = patch(new THREE.MeshLambertMaterial(), {tint: true});
      m.prop = patch(new THREE.MeshStandardMaterial({roughness: 0.62, metalness: 0.0, envMapIntensity: 0.55}));
      m.gloss = patch(new THREE.MeshStandardMaterial({roughness: 0.28, metalness: 0.12, envMapIntensity: 0.9}));
      m.gold = patch(new THREE.MeshStandardMaterial({roughness: 0.24, metalness: 0.55, envMapIntensity: 1.25}));
      m.hero = patch(new THREE.MeshStandardMaterial({roughness: 0.7, metalness: 0.0, envMapIntensity: 0.5, skinning: true}), {rim: true});
      m.heroRigid = patch(new THREE.MeshStandardMaterial({roughness: 0.55, metalness: 0.0, envMapIntensity: 0.6}), {rim: true});
      this.environment();
    },

    // A tiny studio lights glossy materials, so no HDR download is needed.
    environment() {
      const scene = new THREE.Scene();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({side: THREE.BackSide,
        vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 d; void main(){
          vec3 c = mix(vec3(.62,.55,.72), vec3(.42,.72,1.15), smoothstep(-.05,.75,d.y));
          c = mix(c, vec3(.25,.2,.42), smoothstep(.0,-.5,d.y));
          c += vec3(4.6,4.1,3.2) * smoothstep(.90,.97,dot(d, normalize(vec3(.45,.75,.5))));
          c += vec3(1.5,1.3,1.6) * smoothstep(.12,.0,abs(d.y-.42)) * smoothstep(.2,.7,abs(d.x));
          gl_FragColor = vec4(c, 1.0);
          #include <encodings_fragment>
        }`}));
      scene.add(dome);
      const generator = new THREE.PMREMGenerator(this.renderer);
      const target = generator.fromScene(scene, 0.03);
      for (const name of ['prop', 'gloss', 'gold', 'hero', 'heroRigid']) this.materials[name].envMap = target.texture;
      this.environmentTarget = target;
      generator.dispose(); dome.geometry.dispose(); dome.material.dispose();
    },

    // Resolves false instead of throwing, so a slow or broken download falls back to the procedural models.
    async start(progress, stall = 8000) {
      let timer, stalled;
      const patience = new Promise(resolve => { stalled = () => resolve(false); });
      const alive = () => { clearTimeout(timer); timer = setTimeout(stalled, stall); };
      alive();
      const ok = await Promise.race([patience, this.load(value => { alive(); progress(value); }).catch(error => { this.failed = error.message; return false; })]);
      clearTimeout(timer);
      if (!ok) { this.failed = this.failed || 'Timed out'; this.disposed = true; this.ready = false; }
      return ok;
    },

    load(progress = () => {}) {
      const loaded = {}, totals = {};
      const report = () => {
        const done = Object.values(loaded).reduce((a, b) => a + b, 0), total = Object.values(totals).reduce((a, b) => a + b, 0);
        if (Object.keys(totals).length === FILES.length && total) progress(Math.min(1, done / total));
      };
      const loader = new THREE.GLTFLoader();
      this.loading = Promise.all(FILES.map(([name, path]) => new Promise((resolve, reject) => {
        loader.load(path, resolve, event => {
          if (!event.lengthComputable) return;
          loaded[name] = event.loaded; totals[name] = event.total; report();
        }, () => reject(Error('Could not load ' + path)));
      }))).then(([hero, ...sets]) => {
        if (this.disposed) return false;
        this.hero = hero;
        // The first course can place gear pickups before the runner exists.
        this.gearModels = {hoverboard: hero.scene.getObjectByName('board'), jetpack: hero.scene.getObjectByName('jetpack')};
        for (const set of sets) for (const node of [...set.scene.children]) if (node.isMesh) this.parts[node.name] = node.geometry;
        this.ready = true;
        return true;
      });
      return this.loading;
    },

    // Shared geometry in, mesh out. Cached geometry is flagged so chunk recycling never disposes it.
    mesh(name, material = 'prop', shadow = true) {
      const geometry = this.parts[name];
      if (!geometry) throw Error('Missing art part: ' + name);
      geometry._isShared = true;
      const mesh = new THREE.Mesh(geometry, typeof material === 'string' ? this.materials[material] : material);
      mesh.castShadow = shadow;
      return mesh;
    },

    // Many copies of one part in a single draw call. `draw` takes [x, y, z, yaw, scale or [x, y, z]] rows.
    batch(name, material, capacity, shadow = false) {
      const mesh = new THREE.InstancedMesh(this.parts[name], this.materials[material], capacity), helper = new THREE.Object3D();
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.count = 0;
      mesh.draw = (list, place) => {
        mesh.count = Math.min(capacity, list.length);
        for (let i = 0; i < mesh.count; i++) {
          place(helper, list[i]); helper.updateMatrix(); mesh.setMatrixAt(i, helper.matrix);
        }
        mesh.instanceMatrix.needsUpdate = true;
      };
      return mesh;
    },

    // Soft blob that grounds a model even when shadow maps are off.
    prepareContact() {
      if (!this.materials.contact) {
        this.textures.contact = canvasTexture(64, 64, ctx => {
          const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
          g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.55, 'rgba(255,255,255,.62)'); g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
        });
        this.materials.contact = new THREE.MeshBasicMaterial({color: 0x1c1440, map: this.textures.contact, transparent: true, opacity: .42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2});
        this.parts.contact = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
        this.parts.contact._isShared = true;
      }
    },

    contactShadow(width, depth) {
      this.prepareContact();
      const mesh = new THREE.Mesh(this.parts.contact, this.materials.contact), group = new THREE.Group();
      mesh.scale.set(width, 1, depth); mesh.position.y = .075; mesh.renderOrder = 1;
      group.add(mesh);
      return group;
    },

    // Wearable gear shown as a pickup: the same model the runner uses, centred on its origin.
    gear(type) {
      const source = this.gearModels[type], g = source.geometry;
      g.computeBoundingBox();
      g._isShared = true;
      const mesh = new THREE.Mesh(g, this.materials.heroRigid), holder = new THREE.Group();
      g.boundingBox.getCenter(mesh.position).negate();
      if (type === 'hoverboard') holder.rotation.x = -.9;
      holder.add(mesh);
      return holder;
    },

    letterFace(char) {
      const key = 'letter-' + char;
      if (!this.materials[key]) {
        this.textures[key] = canvasTexture(128, 128, ctx => {
          ctx.fillStyle = '#fff6e6'; ctx.fillRect(0, 0, 128, 128);
          ctx.fillStyle = '#6900c8'; ctx.font = '900 104px "Arial Black", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(char, 64, 70);
        });
        this.materials[key] = new THREE.MeshBasicMaterial({map: this.textures[key]});
      }
      this.parts.letterFace = this.parts.letterFace || new THREE.PlaneGeometry(.56, .56);
      this.parts.letterFace._isShared = true;
      const faces = new THREE.Group();
      for (const side of [0, Math.PI]) {
        const face = new THREE.Mesh(this.parts.letterFace, this.materials[key]);
        face.rotation.y = side; face.position.z = side ? -.27 : .27;
        faces.add(face);
      }
      return faces;
    },

    // Bakes many placed parts into one geometry. entries: [name, x, y, z, yaw, scale, [r,g,b] tint]
    merge(entries) {
      let vertices = 0, indices = 0;
      const list = entries.map(entry => {
        const g = this.parts[entry[0]];
        if (!g) throw Error('Missing art part: ' + entry[0]);
        vertices += g.attributes.position.count; indices += g.index.count;
        return [g, entry];
      });
      const position = new Float32Array(vertices * 3), normal = new Int8Array(vertices * 3), color = new Uint8Array(vertices * 4);
      const index = new Uint32Array(indices);
      let v = 0, i = 0;
      for (const [g, [, x = 0, y = 0, z = 0, yaw = 0, scale = 1, tint]] of list) {
        const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, cos = Math.cos(yaw), sin = Math.sin(yaw);
        const [sx, sy, sz] = Array.isArray(scale) ? scale : [scale, scale, scale];
        const stride = n.isInterleavedBufferAttribute ? n.data.stride : 3, na = n.isInterleavedBufferAttribute ? n.data.array : n.array;
        const flip = sx * sy * sz < 0;
        for (let k = 0; k < p.count; k++) {
          const px = p.array[k * 3] * sx, pz = p.array[k * 3 + 2] * sz, at = v + k;
          position[at * 3] = px * cos + pz * sin + x;
          position[at * 3 + 1] = p.array[k * 3 + 1] * sy + y;
          position[at * 3 + 2] = pz * cos - px * sin + z;
          let nx = na[k * stride] / sx, ny = na[k * stride + 1] / sy, nz = na[k * stride + 2] / sz;
          const len = 127 / (Math.hypot(nx, ny, nz) || 1);
          nx *= len; ny *= len; nz *= len;
          normal[at * 3] = nx * cos + nz * sin; normal[at * 3 + 1] = ny; normal[at * 3 + 2] = nz * cos - nx * sin;
          for (let q = 0; q < 4; q++) color[at * 4 + q] = c.array[k * 4 + q] * (tint && q < 3 ? tint[q] : 1);
        }
        const order = g.index.array;
        for (let k = 0; k < order.length; k += 3) {
          index[i++] = order[k] + v; index[i++] = order[k + (flip ? 2 : 1)] + v; index[i++] = order[k + (flip ? 1 : 2)] + v;
        }
        v += p.count;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3, true));
      geometry.setAttribute('color', new THREE.BufferAttribute(color, 4, true));
      geometry.setIndex(new THREE.BufferAttribute(index, 1));
      geometry.computeBoundingSphere(); geometry._isShared = true;
      this.merged.push(geometry);
      return geometry;
    },

    dispose() {
      this.disposed = true;
      for (const geometry of [...Object.values(this.parts), ...this.merged]) geometry.dispose();
      for (const material of Object.values(this.materials)) material.dispose();
      for (const texture of Object.values(this.textures)) texture.dispose();
      this.environmentTarget?.dispose();
    }
  };
})();
