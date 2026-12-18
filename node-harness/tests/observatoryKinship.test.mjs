import test from 'node:test';
import assert from 'node:assert/strict';
import { livingKin, backcrossChild } from '../../sim-server/public/observatory/kinship.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

const resident = (id, parent = null, donor = null, age = 0) => ({
  id,
  parentBodyId: parent,
  pollenParentId: donor,
  absoluteAgeTicks: age,
  observation: { parent, donor, cellMix: 'a' },
});

test('role reversal, shared pollen and two shared parents each describe one sibling', () => {
  const b = resident(7, 0, 1);
  const inhabitants = [
    b,
    resident(0),
    resident(1),
    resident(2, 0),
    resident(3, 8, 0),
    resident(4, 1, 8),
    resident(5, 1, 0),
    resident(6, 0, 1),
    resident(8),
    resident(9, 7, null, 11),
    resident(10, 8, 7, 6),
    resident(11, 7, 8, 12),
  ];
  for (const order of [inhabitants, inhabitants.slice().reverse()]) {
    const kin = livingKin(order, b);
    assert.equal(kin.siblings, 5);
    assert.equal(kin.throughDonorOnly, 1);
    assert.equal(kin.pollenSibling.id, 4);
    assert.equal(kin.children, 3);
    assert.equal(kin.child.id, 10);
    assert.equal(kin.sibling.id, 6);
    assert.equal(kin.sameMix, 11);
    assert.equal(livingKin(order, inhabitants[1]).siblings, 0);
  }
});

test('a living parent can also be a half-sibling, including through a grandparent numbered zero', () => {
  for (const [a, b] of [
    [0, 1],
    [1, 0],
  ]) {
    const child = resident(2, a, b);
    const population = [resident(0), resident(1, 5, 0), child];
    const living = new Map(population.map((v) => [v.id, v]));
    const world = { population, living };
    assert.equal(backcrossChild(child, living), 1);
    assert.equal(livingKin(population, child).sibling.id, 1);
    assert.equal(observeLife(world, 'bothLiving').body, child);
    assert.equal(observeLife(world, 'backcross').body, child);
    population.shift();
    living.delete(0);
    assert.equal(backcrossChild(child, living), 1);
    assert.equal(observeLife(world, 'backcross').count, 0);
    assert.equal(observeLife(world, 'bothLiving').count, 0);
    assert.equal(observeLife(world, 'hybrid').count, 2);
    living.delete(1);
    assert.equal(backcrossChild(child, living), null);
  }
});

test('a selected seed retains pedigree evidence from its gametes after both parents die', async (t) => {
  const w = await createBasin({ seed: 1321, rules: 28, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0],
    a = 5000,
    p = 5001;
  b.parentBodyId = b.observation.parent = a;
  b.pollenParentId = b.observation.donor = p;
  b.seedParents = [
    { id: a, descent: { parents: [51, p] } },
    { id: p, descent: { parents: [77] } },
  ];
  assert.equal(backcrossChild(b, w.living), a);
  const { packet } = packView(w, b.id);
  const view = unpackView(packet);
  const seen = view.living.get(b.id);
  assert.equal(seen.seedParents, undefined);
  assert.equal(backcrossChild(seen, view.living), a);
  assert.equal(observeLife(view, 'backcross').count, 0);
  b.seedParents[0].descent.parents = [51, 77];
  assert.equal(backcrossChild(b, w.living), null, 'shared ancestor alone is insufficient');
  unpackView(packView(w, b.id).packet, view);
  assert.equal(backcrossChild(seen, view.living), null);
  b.seedParents[1].descent.parents = [a];
  unpackView(packView(w, b.id).packet, view);
  assert.equal(backcrossChild(seen, view.living), p);
});
