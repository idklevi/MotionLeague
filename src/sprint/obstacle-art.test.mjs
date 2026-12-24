// Runs the shipped game scripts in Node with the real GLB files. No GPU, camera or physical motion is involved.
import {beforeAll, describe, expect, it} from 'vitest';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {boot} from './engine-fixture.mjs';

const root = 'public/sprint/';

function course(game, chunks, mode = 'motion', seed = 5) {
  const {world, collectibles} = game;
  world.mode = mode; world.seed = seed; collectibles.clear(); world.clear();
  while (world.chunks.length < chunks) world.spawnChunk();
  return {
    obstacles: world.activeObstacles.map(o => ({type: o.type, moving: Boolean(o.isMoving), ...o.getBounds()})),
    items: collectibles.items.map(i => [i.type, ...i.mesh.position.toArray().map(v => +v.toFixed(4))]),
  };
}

let art, plain;
beforeAll(async () => { [art, plain] = await Promise.all([boot(true), boot(false)]); }, 30000);

describe('Obstacle Run art keeps gameplay intact', () => {
  it('builds the same course from the same seed, with and without authored models', () => {
    for (const mode of ['keyboard', 'low-impact']) {
      const upgraded = course(art, 40, mode), original = course(plain, 40, mode);
      expect(upgraded).toEqual(original);
      expect(upgraded.obstacles.length).toBeGreaterThan(90);
      expect(course(art, 40, mode, 6).obstacles).not.toEqual(upgraded.obstacles);
    }
  });

  it('draws hazards that match their collision boxes', () => {
    const {world, THREE, sandbox} = art, {SKINS, LENGTH} = sandbox.Course;
    for (const zone of Object.values(SKINS)) for (const [group, skins] of Object.entries(zone)) for (const skin of skins) {
      const obstacle = world.spawnObstacle({kind: group, skin, lane: 1, at: 0}), bounds = obstacle.getBounds();
      const box = new THREE.Box3().setFromObject(obstacle.mesh.children[0]);
      expect(bounds.maxZ, skin).toBeCloseTo(0);
      expect(bounds.maxZ - bounds.minZ, skin).toBeCloseTo(LENGTH[group]);
      expect(box.max.x, skin).toBeLessThan(bounds.maxX + .17);
      expect(box.min.x, skin).toBeGreaterThan(bounds.minX - .17);
      expect(box.max.x - box.min.x, skin).toBeGreaterThan(1.5);
      expect(Math.abs(box.max.y - bounds.maxY), skin).toBeLessThan(.2);
      if (group === 'h') expect(box.min.y, skin).toBeLessThan(.1); // Posts reach the ground.
      world.removeObstacle(world.activeObstacles.indexOf(obstacle));
    }
  });

  it('moves the player identically through jump, slide and lane changes', () => {
    const trace = game => {
      const {player} = game, out = [];
      player.reset();
      for (let i = 0; i < 240; i++) {
        if (i === 5) player.moveLeft();
        if (i === 30) player.jump();
        if (i === 110) player.slide();
        if (i === 130) player.moveRight();
        player.update(1 / 60, 14, 0);
        const c = player.getCollider();
        out.push([c.minX, c.minY, c.maxY, player.isGrounded, player.isSliding]);
      }
      return out;
    };
    expect(trace(art)).toEqual(trace(plain));
  });
});

describe('Obstacle Run art library', () => {
  it('composes every zone of every theme from parts that exist', () => {
    const {world, sandbox} = art;
    expect(Object.keys(sandbox.Scenery.ZONES)).toEqual(world.THEMES.map(theme => theme.id));
    for (const theme of world.THEMES) for (let i = 0; i < 40; i++) {
      expect(world.scenery.chunk(theme.id, i, i === 0).children.length).toBeGreaterThan(0);
    }
    expect(world.scenery.cache.size).toBeLessThan(45);
  });

  it('dresses all 26 runners and boards, and poses every state without invalid numbers', () => {
    const {player} = art, {rig} = player;
    expect(Object.keys(player.skins).filter(id => !['saurabh', 'default'].includes(id))).toHaveLength(26);
    for (const id of Object.keys(player.skins)) {
      const skin = player.skins[id];
      player.applySkin(id);
      expect(rig.pieces['hair_' + skin.hairStyle]?.visible, id).toBe(true);
      if (skin.accessory && skin.accessory !== 'none') expect(rig.pieces['acc_' + skin.accessory]?.visible, id).toBe(true);
      expect(rig.body.name).toBe(skin.gender === 'female' ? 'body_f' : 'body_m');
    }
    expect(Object.keys(player.boards)).toHaveLength(26);
    for (const id of Object.keys(player.boards)) { player.applyBoard(id); expect(player.currentBoard).toBe(id); }
    const poses = [() => player.jump(), () => player.slide(), () => player.stumble(), () => player.activateHoverboard(), () => player.activateJetpack(), () => player.playCrashKnockdown()];
    for (const pose of poses) {
      pose();
      for (let i = 0; i < 20; i++) player.animate(1 / 60, 15);
      for (const bone of Object.values(rig.bones)) expect([...bone.quaternion.toArray(), ...bone.position.toArray()].every(Number.isFinite)).toBe(true);
    }
    player.reset();
  });

  it('never disposes shared geometry while chunks and hazards recycle', () => {
    const {world, Art, collectibles} = art;
    let disposed = 0;
    for (const geometry of Object.values(Art.parts)) geometry.addEventListener('dispose', () => disposed++);
    course(art, 30); ['magnet', 'multiplier', 'hoverboard', 'jetpack', 'sneakers'].forEach(type => collectibles.spawnPowerUp(type, 0, 0, -5));
    collectibles.spawnLetter('M', 0, 0, -9); collectibles.spawnBonus(0, 0, -12);
    collectibles.clear(); world.clear();
    expect(disposed).toBe(0);
  });

  it('reports failure instead of throwing when models cannot load', async () => {
    const {Art, THREE} = plain.sandbox;
    THREE.GLTFLoader.prototype.load = (path, done, progress, fail) => fail(Error('offline'));
    expect(await Art.start(() => {})).toBe(false);
    expect(Art.ready).toBe(false);
    expect(Art.failed).toContain('Could not load');
  });
});

describe('Obstacle Run release files', () => {
  const release = readFileSync('scripts/build-release.mjs', 'utf8');
  const walk = (directory, prefix = '') => readdirSync(directory, {withFileTypes: true})
    .flatMap(entry => entry.isDirectory() ? walk(join(directory, entry.name), prefix + entry.name + '/') : [prefix + entry.name]);

  it('allowlists every shipped file and permits same-origin model requests', () => {
    const rule = new RegExp(release.match(/const sprintFiles=\/(.+)\/;/)[1]);
    for (const file of walk(root)) expect(rule.test('sprint/' + file), file).toBe(true);
    expect(release).toMatch(/connect-src 'self'; font-src 'self'; frame-ancestors 'self'/);
  });

  it('stays inside the 10 MB first-play budget', () => {
    expect(walk(root).reduce((sum, file) => sum + statSync(root + file).size, 0)).toBeLessThan(10e6);
  });
});
