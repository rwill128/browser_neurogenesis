import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointBlocks,
  checkpointFrames,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { donorState, dormantDonors } from '../../sim-server/public/observatory/donor-state.mjs';
import { donorFrame, donorForCross, restDonor } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { createHash } from 'node:crypto';

function example() {
  const values = [0, -0, Number.MIN_VALUE, 0.125];
  const sign = { nodeType: 4, weight: 1 };
  return {
    genome: { blueprintPoints: [sign], growthGenome: { anchors: [sign], weights: values } },
    record: { id: 11, generation: 2, descent: { origin: values.slice() } },
    genes: { affinity: 0.125, tolerance: 0.1 },
  };
}

test('stored donor preserves identity and every byte across internal reads and crosses', () => {
  const source = example();
  const bytes = encodeGamete(source);
  const donor = restDonor(source);
  assert.ok(dormantDonors.has(donor));
  assert.deepEqual(Object.keys(donor), Object.keys(source));
  assert.equal(donorState(donor).record, source.record);
  assert.equal(donorState(donor).genes, source.genes);
  const frame = donorFrame(donor, encodeGamete);
  assert.deepEqual(frame, bytes);
  frame.fill(0);
  for (let i = 0; i < 3; i++) {
    const pollen = donorForCross(donor);
    assert.equal(pollen.record, source.record);
    assert.equal(pollen.genome.blueprintPoints[0], pollen.genome.growthGenome.anchors[0]);
    assert.deepEqual(encodeGamete(pollen), bytes);
    assert.deepEqual(donorFrame(donor, encodeGamete), bytes);
    assert.ok(dormantDonors.has(donor));
  }
});

test('public access exposes one writable donor to all its grains and saves subsequent edits', () => {
  for (const name of ['record', 'genes', 'genome']) {
    const donor = restDonor(example());
    const grain = { donor };
    const value = grain.donor[name];
    assert.equal(donor[name], value);
    assert.ok(!dormantDonors.has(donor));
    donor.genome.blueprintPoints[0].nodeType = 7;
    donor.genes.affinity = 1;
    donor.record.id = 8;
    assert.equal(grain.donor.genome.growthGenome.anchors[0].nodeType, 7);
    assert.deepEqual(donorFrame(donor, encodeGamete), encodeGamete(donor));
    const replacement = restDonor(example());
    replacement[name] = value;
    assert.equal(replacement[name], value);
  }
  const extension = { ...example(), custom: 1 };
  assert.equal(restDonor(extension), extension);
});

async function hash(it) {
  const h = createHash('sha256');
  for await (const b of it) h.update(b);
  return h.digest('hex');
}

test('pinned census and concurrent saves keep a posthumous donor asleep and replay the next generation', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 27, gpu: false });
  t.after(() => w.dispose());
  while (w.tick < 120) w.step();
  w.pinAncestry();
  while (w.tick < 536) w.step();
  const find = (world) =>
    world.dispersal.motes.find((m) => m.kind === 'pollen' && donorState(m.donor).record.id === 0);
  assert.ok(!w.living.has(0));
  const donor = find(w).donor;
  assert.ok(dormantDonors.has(donor));
  const [a, b, file] = await Promise.all([
    hash(checkpointBlocks(w)),
    hash(checkpointFrames(w)),
    new Response(saveStream(w)).blob(),
  ]);
  assert.equal(a, b);
  assert.ok(dormantDonors.has(donor));
  w.step();
  const expected = await hash(checkpointBlocks(w));
  const next = await loadStream(file.stream());
  t.after(() => next.dispose());
  const restored = find(next).donor;
  assert.ok(dormantDonors.has(restored));
  assert.equal(await hash(checkpointBlocks(next)), a);
  assert.ok(dormantDonors.has(restored));
  next.step();
  assert.equal(await hash(checkpointBlocks(next)), expected);
  assert.ok(next.population.some((body) => body.parentBodyId === 17 && body.pollenParentId === 0));
});

test('a released donor detaches from the live growth program before its first public read', async (t) => {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 49, gpu: false });
  t.after(() => w.dispose());
  let grain;
  while (!grain && w.tick < 120) {
    w.step();
    grain = w.dispersal.motes.find((m) => m.kind === 'pollen' && w.living.has(donorState(m.donor).record.id));
  }
  assert.ok(grain);
  const donor = grain.donor;
  assert.ok(dormantDonors.has(donor));
  const { record, genes } = donorState(donor);
  const parent = w.living.get(record.id);
  const genome = structuredClone(parent.exportBlueprint());
  genome.shapeType = parent.shapeType;
  const expected = encodeGamete({ genome, record, genes });
  assert.deepEqual(donorFrame(donor, encodeGamete), expected);

  parent.blueprintPoints[0].radius += 3;
  parent.growthGenome.anchorEdgeNodePairWeights[0].weight += 1;
  assert.ok(dormantDonors.has(donor));
  assert.deepEqual(donor.genome, genome);
  assert.equal(Object.hasOwn(donor.genome.growthGenome, '__growthGenomeSanitized'), false);
  assert.deepEqual(encodeGamete(donor), expected);
});
