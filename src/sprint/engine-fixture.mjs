// Runs the shipped Obstacle Run scripts in Node. No GPU, camera or physical motion is involved.
import {existsSync, readFileSync} from 'node:fs';
import vm from 'node:vm';

const files = ['js/art.js', 'js/fx.js', 'js/hero.js', 'js/scenery.js', 'js/course.js', 'js/storage.js', 'js/audio.js', 'js/missions.js',
  'js/collectibles.js', 'js/player.js', 'js/chaser.js', 'js/world.js'];

/** Boots the shipped scripts from `root`. art: also load the real models, otherwise the built-in shapes are used. */
export async function boot(art, root = 'public/sprint/') {
  const context2d = new Proxy({}, {get: (_, name) => name === 'measureText' ? () => ({width: 1})
    : /create.*Gradient/.test(String(name)) ? () => ({addColorStop() {}}) : () => {}, set: () => true});
  const element = () => ({getContext: () => context2d, style: {}, classList: {add() {}, remove() {}}, addEventListener() {}});
  const store = new Map();
  const sandbox = {console, performance, setTimeout, clearTimeout, TextDecoder, URL, Blob,
    document: {createElement: element, createElementNS: element, getElementById: () => null, querySelectorAll: () => [], addEventListener() {}},
    localStorage: {getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: key => store.delete(key)},
    navigator: {userAgent: 'node'}, addEventListener() {}};
  sandbox.window = sandbox.self = sandbox;
  vm.createContext(sandbox);
  const run = file => vm.runInContext(readFileSync(root + file, 'utf8'), sandbox, {filename: file});
  run('lib/three.min.js'); run('lib/GLTFLoader.js');
  files.filter(file => existsSync(root + file)).forEach(run);
  vm.runInContext('Audio.enabled=false;globalThis.Storage=Storage;', sandbox);
  const {Art, THREE} = sandbox;
  if (art) {
    const parse = name => new Promise((resolve, reject) => {
      const bytes = readFileSync(root + 'assets/' + name + '.glb');
      new THREE.GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '', resolve, reject);
    });
    THREE.GLTFLoader.prototype.load = function (path, done, progress, fail) { parse(path.match(/(\w+)\.glb/)[1]).then(done, fail); };
    Art.environment = () => {};
    if (!await Art.start(() => {})) throw Error('Models did not load: ' + Art.failed);
    Art.init({});
  }
  const scene = new THREE.Scene();
  const collectibles = new sandbox.CollectibleManager(scene);
  const world = new sandbox.WorldManager(scene, collectibles);
  const setRandom = vm.runInContext('(next) => { Math.random = next; }', sandbox);
  return {sandbox, setRandom, Art, THREE, scene, collectibles, world, player: new sandbox.Player(scene)};
}

/** Runs the world past a passive marker and records when each obstacle reaches and clears it, moving trains included.
 *  Works on any version of the engine, because it only reads collision boxes. */
export function passing({world, player}, speedAt, seconds, start) {
  const marker = {mesh: {position: player.mesh.position.clone().set(0, 0, 0)}, y: 50, hasJetpack: true, isGrounded: false, setGroundHeight() {},
    getCollider: () => ({minX: 90, maxX: 91, minY: 90, maxY: 91, minZ: 0, maxZ: 0})};
  start?.();
  world.clear();
  const seen = new Map(), dt = 1 / 30;
  let distance = 0;
  for (let t = 0; t < seconds; t += dt) {
    distance += speedAt(distance) * dt;
    marker.mesh.position.z = -distance;
    world.update(dt, marker, speedAt(distance), () => {}, () => {}, distance);
    for (const o of world.activeObstacles) {
      const b = o.getBounds();
      if (!seen.has(o) && b.maxZ > -distance) seen.set(o, {type: o.type, minX: b.minX, maxX: b.maxX, from: distance, to: Infinity});
      const s = seen.get(o);
      if (s && s.to === Infinity && b.minZ > -distance) s.to = distance;
    }
  }
  return {distance, hazards: [...seen.values()].map(h => ({kind: h.type === 'high_girder' ? 'high' : h.type === 'train' || h.type === 'block' ? 'solid' : 'low', type: h.type,
    lanes: [-2.2, 0, 2.2].flatMap((x, i) => x + .4 > h.minX + .18 && x - .4 < h.maxX - .18 ? [i] : []), from: h.from - .15, to: Math.min(h.to, distance) + .15})).sort((a, b) => a.from - b.from)};
}
