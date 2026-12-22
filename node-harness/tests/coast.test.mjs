import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { wrapDelta } from '../../sim-server/public/full-sim/js/engine/topology.mjs';
import { coastalCurrents, coastalSites, reefDrag } from '../../sim-server/public/observatory/coast.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { TERRAIN_INTERVAL } from '../../sim-server/public/observatory/terrainEpoch.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, options = {}) {
  const w = await createBasin({
    habitat: 'archipelago', scale: 2, seed: 17, controller: 'adaptive', rules: 177, gpu: false, ...options,
  });
  t.after(() => w.dispose());
  return w;
}

test('coasts only rearrange existing fixed rocks, keeping founders, stock and random draws intact', async t => {
  const a = await basin(t, { rules: 176 }), b = await basin(t), replay = await basin(t);
  assert.equal(a.fluid.reefDrag, undefined);
  assert.equal((await basin(t, { habitat: 'basin' })).fluid.reefDrag, undefined);
  assert.ok(b.fluid.reefDrag.some(v => v > 0));
  assert.deepEqual(b.rocks, replay.rocks);
  assert.deepEqual(b.regions.currents, replay.regions.currents);
  assert.deepEqual(b.fluid.reefDrag, replay.fluid.reefDrag);
  assert.equal(a.checkpoint.rng.getState(), b.checkpoint.rng.getState());
  assert.deepEqual(a.state.depthField, b.state.depthField);
  const particles = w => w.state.particles.map(p => [p.pos.x, p.pos.y, p.life, p.walkKey, p.planktonEnergy]);
  assert.deepEqual(particles(a), particles(b));
  const founders = w => w.population.map(o => [o.id, o.massPoints.map(p => [p.pos.x, p.pos.y, p.radius])]);
  assert.deepEqual(founders(a), founders(b));
  assert.equal(a.rocks.length, b.rocks.length);
  const moved = [];
  for (const [i, r] of b.rocks.entries()) {
    const old = a.rocks[i];
    assert.deepEqual(r, r.fixed ? { ...old, x: r.x, y: r.y } : old);
    if (r.x !== old.x || r.y !== old.y) moved.push(r);
  }
  assert.ok(moved.length && moved.length < b.rocks.filter(r => r.fixed).length);
  for (const r of moved) {
    const gap = p => Math.hypot(wrapDelta(r.x - p.x, b.width), wrapDelta(r.y - p.y, b.height)) - r.radius;
    for (const q of b.rocks) if (q !== r) assert.ok(gap(q) >= q.radius);
    for (const o of b.population) for (const p of o.massPoints) assert.ok(gap(p.pos) >= p.radius);
  }
  assert.ok(b.regions.currents.some((c, i) => c.strength < a.regions.currents[i].strength));
  assert.ok(b.regions.currents.some((c, i) => c.strength === a.regions.currents[i].strength));
});

const size = 64;
const IX = (x, y) => (x + size) % size + size * ((y + size) % size);
const grid = { size, scaleX: 5, scaleY: 4, IX };

test('reef drag tapers across both seams and ignores drifting rocks', () => {
  const fixed = { x: 0, y: 0, radius: 10, fixed: true };
  const drag = reefDrag(grid, [fixed, { ...fixed, x: 160, y: 128, fixed: false }]);
  const at = (x, y) => drag[IX(x, y)];
  assert.ok(at(0, 0) < 1 && at(0, 0) > at(2, 0) && at(2, 0) > at(3, 0) && at(3, 0) > 0);
  assert.equal(at(0, 0), at(-1, -1));
  assert.equal(at(2, 0), at(-3, 0));
  assert.equal(at(0, 3), at(0, -4));
  assert.equal(at(4, 0), 0);
  assert.equal(at(32, 32), 0);
});

test('opposite spins reverse a divergence-free curl and obey the current slider and source clock', () => {
  function sample(spin, speed, time = 0) {
    const u = new Float64Array(size ** 2), v = new Float64Array(size ** 2);
    const fluid = { ...grid, addVelocity(x, y, dx, dy) { u[IX(x, y)] += dx; v[IX(x, y)] += dy; } };
    const near = { gx: size - 1, gy: 0, strength: 1, phase: 0, rate: 1 };
    const far = { ...near, gx: 32 };
    const drive = coastalCurrents(fluid, [near, far], [{ x: 1, y: 2, radius: 36, spin }]);
    assert.ok(near.strength > 0 && near.strength < 1);
    assert.equal(far.strength, 1);
    drive(time, speed);
    return { u, v, diverted: 1 - near.strength };
  }
  const { u, v, diverted } = sample(1, 100);
  const reverse = sample(-1, 100), half = sample(1, 50), off = sample(1, 0), later = sample(1, 100, Math.PI);
  let sumX = 0, sumY = 0, total = 0, laterTotal = 0, divergence = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = IX(x, y);
    assert.ok(u[k] === -reverse.u[k] && v[k] === -reverse.v[k]);
    assert.ok(u[k] === 2 * half.u[k] && v[k] === 2 * half.v[k]);
    assert.ok(!off.u[k] && !off.v[k]);
    sumX += u[k];
    sumY += v[k];
    total += Math.hypot(u[k], v[k]);
    laterTotal += Math.hypot(later.u[k], later.v[k]);
    const d = u[IX(x+1, y)] - u[IX(x-1, y)] + v[IX(x, y+1)] - v[IX(x, y-1)];
    divergence = Math.max(divergence, Math.abs(d));
  }
  assert.ok(Math.abs(total - diverted * 100 * 0.002) < 1e-7);
  assert.ok(laterTotal > 0 && laterTotal < total);
  assert.ok(Math.hypot(sumX, sumY) < 1e-8 && divergence < 1e-8);
  const passive = coastalCurrents({ ...grid, addVelocity: () => assert.fail('No nearby source') },
    [{ gx: 32, gy: 32, strength: 1, phase: 0, rate: 1 }], [{ x: 1, y: 2, radius: 36, spin: 1 }]);
  passive(0, 100);
});

async function digest(w) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(w)) hash.update(frame);
  return hash.digest('hex');
}

test('a changing seabed preserves coastal forcing, drag and exact continuation across restore', async t => {
  const w = await basin(t, { seed: 13 });
  const initial = coastalSites(w.fluid, w.state.depthField, w.seed);
  assert.ok(initial.length);
  while (w.tick < TERRAIN_INTERVAL) w.step();
  assert.notDeepEqual(coastalSites(w.fluid, w.state.depthField, w.seed), initial);
  const restored = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.deepEqual(restored.state.depthField, w.state.depthField);
  assert.deepEqual(restored.regions.currents, w.regions.currents);
  assert.deepEqual(restored.fluid.reefDrag, w.fluid.reefDrag);
  assert.equal(await digest(restored), await digest(w));
  w.step();
  restored.step();
  assert.equal(await digest(restored), await digest(w));
});
