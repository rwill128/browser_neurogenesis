import test from 'node:test';
import assert from 'node:assert/strict';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import {
  inheritTravel,
  inspectSeed,
  entrainSeed,
  validSeedGenes,
  moveSeed,
  SEED_RADIUS,
} from '../../sim-server/public/observatory/seedTravel.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { dormantSeeds, seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { seedStock, seedTraits } from '../../sim-server/public/observatory/journeyView.mjs';
import { createHash } from 'node:crypto';

test('response adjusts velocity toward the water on both axes and at any map extent', () => {
  for (const scale of [1, 4, 24]) {
    const n = scale * 96;
    const fluid = {
      size: n,
      scaleX: 600 / 96,
      scaleY: 440 / 96,
      referenceSize: 96,
      IX: (x, y) => x + n * y,
      Vx: new Float32Array(n * n),
      Vy: new Float32Array(n * n),
    };
    const m = { x: 5 * fluid.scaleX, y: 6 * fluid.scaleY, vx: 0, vy: 0, response: 0.7 };
    // Halfway between four cell centres. Only one cell carries a signal.
    const i = fluid.IX(4, 6);
    fluid.Vx[i] = 1;
    fluid.Vy[i] = -1;
    entrainSeed(m, fluid, m.response * Math.LN2);
    assert.equal(m.vx * 100, 75);
    assert.ok(Math.abs(m.vy * 100 + 55) < 1e-10);
    fluid.Vx[i] = -1;
    entrainSeed(m, fluid, m.response * Math.LN2);
    assert.ok(m.vx < 0);
  }
});

test('the travel loci vary independently without advancing unrelated sibling draws', () => {
  const genes = { buoyancy: 0.4, inertia: 0.6, dormancy: 0.2 };
  assert.equal(inspectSeed({ dormancy: 0.2 }), undefined);
  for (const value of [NaN, Infinity, 1.01, -1, '0.5'])
    assert.equal(validSeedGenes({ ...genes, buoyancy: value }), false);
  const rng = organismDraws(17);
  const mutate = (stream) => {
    const result = {};
    inheritTravel(result, genes, genes, 1, stream.seedTravel);
    assert.notEqual(result.buoyancy, genes.buoyancy);
    assert.notEqual(result.inertia, genes.inertia);
    assert.ok(validSeedGenes({ ...genes, ...result }));
    return result;
  };
  const actual = rng.reproduce(120, 900),
    reference = organismDraws(17).reproduce(120, 900);
  const first = mutate(actual);
  assert.notDeepEqual(mutate(actual), first);
  assert.equal(actual(), reference());
  assert.equal(actual.growthStroke(), reference.growthStroke());
  assert.deepEqual(mutate(rng.reproduce(120, 900)), first);
  assert.notDeepEqual(mutate(rng.fertilize(120, 900)), first);
  assert.notDeepEqual(mutate(rng.reproduce(120 + 2 ** 32, 900)), first);
  assert.notDeepEqual(mutate(rng.reproduce(120, 900 + 2 ** 32)), first);
  const short = inspectSeed(genes),
    long = inspectSeed({ ...genes, buoyancy: 1 });
  assert.equal(short.ready, long.ready);
  assert.equal(short.light, long.light);
  assert.equal(short.response, long.response);
  assert.ok(short.buoyant < long.buoyant);
});

async function digest(w) {
  const hash = createHash('sha256');
  for await (const chunk of checkpointFrames(w)) hash.update(chunk);
  return hash.digest('hex');
}

test('dormant seeds stay cold during observation, save, resume and exact continuation', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false, rules: 83 });
  t.after(() => w.dispose());
  while (!w.dispersal.stats.pollinated && w.tick < 900) w.step();
  const m = w.dispersal.motes.find((m) => m.kind === 'seed');
  assert.ok(m && dormantSeeds.has(m));
  const energy = seedState(m).creatureEnergy;
  assert.ok(energy > 0 && m.response > 0);
  const selected = w.population[0];
  const v = unpackDisplay(packView(w, selected.id).packet);
  assert.equal(v.dispersal.stock.afloat, 1);
  assert.equal(v.dispersal.stock.resting, 0);
  assert.equal(v.dispersal.motes.find((m) => m.kind === 'seed').life, 1);
  assert.match(seedStock(v.dispersal), /Oldest dormant seed/);
  assert.match(seedTraits(v.development.seed), /Halfway to current speed/);
  assert.deepEqual(v.development.seed, inspectSeed(selected.dispersalGenes));
  assert.ok(dormantSeeds.has(m));
  const saved = await digest(w);
  const resumed = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => resumed.dispose());
  const copy = resumed.dispersal.motes.find((m) => m.kind === 'seed');
  assert.ok(dormantSeeds.has(m) && dormantSeeds.has(copy));
  assert.equal(seedState(copy).creatureEnergy, energy);
  assert.equal(await digest(resumed), saved);
  for (let i = 0; i < 150; i++) w.step();
  for (let i = 0; i < 150; i++) resumed.step();
  assert.equal(await digest(resumed), await digest(w));
});

test('an impact sheds normal momentum and inward flow can lift a floating seed away from a wall', () => {
  const n = 96;
  const fluid = {
    size: n,
    scaleX: 600 / 96,
    scaleY: 440 / 96,
    referenceSize: 96,
    IX: (x, y) => Math.min(n - 1, Math.max(0, x)) + n * Math.min(n - 1, Math.max(0, y)),
    Vx: new Float32Array(n * n),
    Vy: new Float32Array(n * n),
  };
  for (let i = 0; i < n; i++) {
    fluid.Vx[fluid.IX(1, i)] = fluid.Vy[fluid.IX(i, 1)] = 0.2;
    fluid.Vx[fluid.IX(n - 2, i)] = fluid.Vy[fluid.IX(i, n - 2)] = -0.2;
  }
  for (const side of [1, -1]) {
    const m = { x: side === 1 ? 3 : 597, y: 215, vx: -side, vy: 0.1, response: 0.1 };
    moveSeed(m, 600, 440, 1 / 60);
    assert.equal(m.x, side === 1 ? SEED_RADIUS : 600 - SEED_RADIUS);
    assert.ok(m.vx * side > 0 && Math.abs(m.vx) < 1);
    assert.equal(m.vy, 0.1);
    Object.assign(m, { vx: 0, vy: 0, y: side === 1 ? SEED_RADIUS : 440 - SEED_RADIUS });
    entrainSeed(m, fluid, 1 / 60);
    assert.ok(side * m.vx > 0 && side * m.vy > 0);
    // A moving rock already pushed the centre inside one radius of the wall.
    // Restoring the nominal radius would push the seed back into that rock.
    m.x = side === 1 ? 0.7 : 599.3;
    const before = m.x;
    m.vx = -side;
    moveSeed(m, 600, 440, 1 / 60);
    assert.equal(m.x, before);
  }
});
