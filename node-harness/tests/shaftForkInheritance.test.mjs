import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { SHAFT_FORK_RULES as rules, forkStats } from '../../sim-server/public/full-sim/js/engine/shaftForks.mjs';
import { createBasin, CURRENT_RULES } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorForCross, donorFrame } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { restSeed } from '../../sim-server/public/observatory/dormant-seed.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function basin(t, revision) {
  const w = await createBasin({
    seed: 1321, rules: revision, controller: 'adaptive', habitat: 'tidelands', gpu: false,
  });
  t.after(() => w.dispose());
  return w;
}

function conceive(w, parent, seed, x = 80) {
  const child = withRandomSource(mulberry32(seed), () => new SoftBody(-1, x, 320, parent));
  w.dispersal.inherit(child, parent);
  return child;
}

// Use a fixed conception draw, then let the world assign a fresh ID, loci
// and a birth record exactly as it does for an opening seed.
function admit(w, child) {
  child.setNutrientField(w.state.nutrientField);
  child.setLightField(w.state.lightField);
  child.setParticles(w.state.particles);
  child.setSpatialGrid(w.state.spatialGrid);
  const step = w.dispersal.step;
  try {
    w.dispersal.step = () => [child];
    w.step();
  } finally {
    w.dispersal.step = step;
  }
  assert.equal(w.living.get(child.id), child);
}

test('fresh worlds enable branching while restored worlds retain their earlier conception draws', async t => {
  const old = await basin(t, rules - 1);
  const blocks = [];
  await digest(old, blocks);
  const fresh = await basin(t);
  assert.equal(fresh.rules, CURRENT_RULES);
  assert.ok(fresh.rules >= rules);
  const restored = await loadFrames(new Blob(blocks).stream(), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.equal(restored.rules, rules - 1);
  const legacy = conceive(restored, restored.living.get(2), 1);
  assert.deepEqual(legacy.planChange, { ray: { from: 4, to: 5, source: 1, cells: 3 } });
  assert.equal(forkStats(legacy).forks, 0);
});

test('a shared fork survives conception, pollen, checkpoint replay and inherited cells', async t => {
  const w = await basin(t, rules);
  const parent = w.living.get(2);
  const child = conceive(w, parent, 18);
  const note = child.planChange.shaftFork;
  assert.equal(note.copies, 4);
  const base = parent.blueprintPoints.length;
  const added = note.copies * (1 + note.sides);
  assert.equal(child.blueprintPoints.length, base + added);
  assert.equal(child.blueprintSprings.length, parent.blueprintSprings.length + added);
  assert.equal(note.sides, 2);
  const embryo = encodeBody(child);
  const decoded = decodeBody(embryo, {}, rules);
  assert.deepEqual(encodeBody(decoded), embryo);
  const sleeping = restSeed({}, decoded, rules);
  assert.ok(Object.getOwnPropertyDescriptor(sleeping, 'embryo').get);
  assert.deepEqual(sleeping.embryo.planChange, child.planChange);
  assert.throws(() => decodeBody(embryo, {}, rules - 1));
  decoded.planChange.shaftFork.copies--;
  assert.throws(() => decodeBody(encodeBody(decoded), {}, rules));

  admit(w, child);
  const loci = child.blueprintPoints.slice(base).map(p => p.policyLocus);
  assert.equal(new Set(loci).size, added);
  assert.ok(loci.every(id => id.startsWith('locus/' + child.id + '/')));
  assert.equal(forkStats(child).forks, note.copies);

  // Open a pollen release window for this donor while it is still alive.
  child.ticksSinceBirth = Math.ceil(.56 * child.effectiveReproductionCooldown);
  child.creatureEnergy = child.currentMaxEnergy;
  child.canReproduce = false;
  child.dispersalGenes.allocation = 1;
  while (!w.dispersal.motes.length && w.tick < 100) w.step();
  assert.equal(w.dispersal.motes[0]?.kind, 'pollen');
  const donor = w.dispersal.motes[0].donor;
  assert.ok(Object.getOwnPropertyDescriptor(donor, 'genome').get);
  const thawed = donorForCross(donor);
  assert.equal(thawed.record.id, child.id);
  assert.equal(forkStats(thawed.genome).forks, note.copies);
  const pollen = donorFrame(donor, encodeGamete);
  const inherited = decodeGamete(pollen, rules).genome;
  assert.equal(inherited.planChange, undefined);
  assert.equal(forkStats(inherited).forks, note.copies);
  assert.throws(() => decodeGamete(pollen, rules - 1));

  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  const restored = copy.living.get(child.id);
  assert.deepEqual(restored.planChange, child.planChange);
  assert.deepEqual(forkStats(restored, true), forkStats(child, true));
  for (let i = 0; i < 30; i++) w.step();
  for (let i = 0; i < 30; i++) copy.step();
  assert.equal(await digest(copy), await digest(w));
  assert.ok(copy.living.has(child.id));
  const grandchild = conceive(copy, restored, 0);
  assert.equal(grandchild.planChange?.shaftFork, undefined);
  assert.equal(forkStats(grandchild).forks, note.copies);
  assert.deepEqual(grandchild.blueprintPoints.slice(base, base + added).map(p => p.policyLocus), loci);
  assert.equal(forkStats(decodeBody(encodeBody(grandchild), {}, rules)).forks, note.copies);

  // A valid fork group in isolation can still disagree with the living donor.
  for (const p of donor.genome.blueprintPoints) if (p.fork) p.fork.group++;
  assert.equal(forkStats(decodeGamete(encodeGamete(donor), rules).genome).forks, note.copies);
  await assert.rejects(loadFrames(checkpointFrames(w), undefined, { gpu: false }), /incompatible Neurogenesis checkpoint/);
});

test('a second conception splits each of four inherited lateral branches', async t => {
  const w = await basin(t, rules);
  const first = conceive(w, w.living.get(2), 41);
  admit(w, first);
  assert.equal(forkStats(first).live, 4);
  const second = conceive(w, first, 73, 560);
  assert.deepEqual(second.planChange.shaftFork, { group: 2, copies: 4, sides: 1, depth: 2 });
  admit(w, second);
  assert.deepEqual(forkStats(second), { forks: 8, depth: 2, live: 8, liveDepth: 2 });
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  const restored = copy.living.get(second.id);
  assert.deepEqual(forkStats(restored, true), forkStats(second, true));
  for (let i = 0; i < 30; i++) copy.step();
  assert.equal(copy.living.get(second.id), restored);
  assert.equal(forkStats(restored).liveDepth, 2);
});
