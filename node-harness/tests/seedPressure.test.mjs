import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ruptures, sinkReserve } from '../../sim-server/public/observatory/seedPressure.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { dormantSeeds, seedState } from '../../sim-server/public/observatory/seed-state.mjs';
import { seedStock } from '../../sim-server/public/observatory/journeyView.mjs';
import { feedingTotals } from '../../sim-server/public/observatory/seedDietView.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';

test('descent depends on depth and retained water, including the exact safe threshold', () => {
  assert.equal(ruptures(1, 0), false);
  assert.equal(ruptures(0.8, 600), false);
  assert.equal(ruptures(0.80001, 600), true);
  assert.equal(ruptures(0.979, 99.73), false);
  assert.equal(ruptures(0.979, 300), true);
  assert.equal(ruptures(0.9, 300), false);
});

test('rupture scatters the remaining meal only, without reviving an embryo or spending ambient draws', () => {
  const run = (cap, release = 10) => {
    const stats = { ruptured: 0, rupturedAfterBite: 0, ruptureEnergy: 0, buriedEnergy: 0 };
    const state = { particles: [], fluidField: {} };
    const m = { x: 8, y: 9, bitten: { provision: 180 }, journey: [release] };
    const child = { creatureEnergy: 143, pollenParentId: 92 };
    dormantSeeds.set(m, child);
    sinkReserve(m, stats, state, {
      ENERGY_PER_PARTICLE: 62,
      PARTICLE_POPULATION_CEILING: cap,
      EXPLORATION_SEED: 5,
    });
    assert.equal(m.embryo, undefined);
    assert.equal(child.creatureEnergy, 0);
    assert.equal(stats.ruptured, 1);
    assert.equal(stats.rupturedAfterBite, 1);
    assert.equal(stats.ruptureEnergy, 143);
    assert.equal(state.particles.length, Math.min(3, cap));
    assert.equal(stats.buriedEnergy + state.particles.reduce((x, p) => x + p.detritusEnergy, 0), 143);
    for (const p of state.particles) assert.ok(p.detritusEnergy > 0 && p.detritusEnergy <= 62);
    return state.particles;
  };
  assert.deepEqual(run(3), run(20));
  assert.deepEqual(run(1), run(3).slice(0, 1));
  assert.notDeepEqual(run(3, 11), run(3));
  run(0);
});

async function digest(w) {
  const h = createHash('sha256');
  for await (const frame of checkpointFrames(w)) h.update(frame);
  return h.digest('hex');
}
test('a cold seed can rupture at its settling time and the next tick and counters replay exactly', async (t) => {
  const w = await createBasin({ rules: 95, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  while (w.tick < 307) w.step();
  const m = w.dispersal.motes.find((m) => m.kind === 'seed');
  assert.ok(dormantSeeds.has(m));
  const reserve = seedState(m).creatureEnergy;
  const { size, scaleX, scaleY } = w.fluid;
  const i = w.state.depthField.findIndex((z) => z > 0.96);
  assert.ok(i >= 0);
  // Put the real seed just before an ordinary buoyancy deadline, away from a reef.
  Object.assign(m, {
    x: ((i % size) + 0.5) * scaleX,
    y: (Math.floor(i / size) + 0.5) * scaleY,
    vx: 0,
    vy: 0,
    exposure: 550,
    settleAt: m.age + 0.001,
  });
  const open = () => loadFrames(checkpointFrames(w), undefined, { gpu: false });
  const resumed = await open();
  t.after(() => resumed.dispose());
  for (const world of [w, resumed]) {
    world.step();
    const s = world.dispersal.stats;
    assert.equal(s.ruptured, 1);
    assert.equal(s.waterlogged, 0);
    assert.equal(s.eatenSeeds, 0);
    assert.equal(s.seedIntake, 0);
    assert.equal(s.ruptureEnergy, reserve);
    assert.equal(s.buriedEnergy, 0);
    assert.equal(world.dispersal.motes.filter((m) => m.kind === 'seed').length, 0);
    const view = unpackDisplay(packView(world).packet);
    assert.match(seedStock(view.dispersal), /Ruptured on descent/);
    for (let n = 0; n < 10; n++) world.step();
    assert.equal(s.ruptured, 1);
  }
  assert.equal(await digest(w), await digest(resumed));
  const after = await open();
  t.after(() => after.dispose());
  assert.equal(await digest(w), await digest(after));
  const stats = w.dispersal.stats;
  for (const [key, wrong] of [
    ['ruptured', 0],
    ['rupturedAfterBite', 1],
    ['buriedEnergy', reserve + 1],
    ['ruptureEnergy', -1],
  ]) {
    const valid = stats[key];
    stats[key] = wrong;
    await assert.rejects(open(), /Invalid or incompatible/);
    stats[key] = valid;
  }
});
test('a partially eaten seed has one current fate, including after a rupture', () => {
  const stats = {
    pollinated: 11,
    germinated: 3,
    bittenSeeds: 8,
    eatenSeeds: 2,
    eatenAfloat: 1,
    sproutedAfterBite: 2,
    waterlogged: 6,
    ruptured: 4,
    rupturedAfterBite: 3,
  };
  const stock = { afloat: 1, resting: 1, oldest: 9 };
  assert.match(seedStock({ stats, stock }), /Ruptured on descent[\s\S]*36.4%/);
  assert.match(feedingTotals(stats), /Ruptured after a bite<\/span><b>3<\/b>/);
  assert.match(feedingTotals(stats), /Still dormant after a bite<\/span><b>1<\/b>/);
  delete stats.rupturedAfterBite;
  delete stats.ruptured;
  stats.pollinated -= 4;
  assert.doesNotMatch(seedStock({ stats, stock }) + feedingTotals(stats), /Ruptured/);
});
