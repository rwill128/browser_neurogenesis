import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { filterGroups, observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const keys = ['mouthOnly', 'fangOnly', 'mouthAndFang'];
const counts = w => keys.map(key => observeLife(w, key).count);

test('feeding searches follow attached organs, independent of past meals and the inherited plan', () => {
  const feeding = new Map(new Map(filterGroups).get('Feeding'));
  assert.deepEqual(keys.map(k => feeding.get(k)),
    ['Mouth without a fang', 'Fang without a mouth', 'Mouth and fang together']);
  const b = {
    id: 0, generation: 1, observation: { seedIntake: 2, lastMeal: 10, regionId: 4 },
    energyGainedFromEating: 5, energyGainedFromPredation: 12,
    blueprintPoints: [{ nodeType: N.EATER }, { nodeType: N.PREDATOR }],
    massPoints: [{ nodeType: N.PHOTOSYNTHETIC }],
  };
  const w = { tick: 11, population: [b] };
  assert.deepEqual(counts(w), [0, 0, 0]);
  const fang = { nodeType: N.PREDATOR };
  b.massPoints.push(fang);
  assert.deepEqual(counts(w), [0, 1, 0]);
  assert.equal(observeLife(w, 'seedMeal', 4, null, false, 'fangOnly').body, b);
  b.massPoints.push({ nodeType: N.EATER }, { nodeType: N.EATER });
  assert.deepEqual(counts(w), [0, 0, 1]);
  fang.detached = true;
  assert.deepEqual(counts(w), [1, 0, 0]);
  assert.equal(observeLife(w, 'mouthOnly', null, null, false, 'fangOnly').count, 0);
});

test('current and older bodies match after live proxy reuse and in lazy recordings', async t => {
  let display;
  for (const rules of [19, 137]) {
    const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'basin', gpu: false });
    t.after(() => w.dispose());
    const { packet, transfer } = packView(w);
    const received = structuredClone(packet, { transfer });
    display = unpackDisplay(received, display);
    const film = unpackRecording(received);
    const expected = keys.map(() => []);
    for (const b of w.population) {
      const roles = new Set(b.massPoints.map(p => p.nodeType));
      const mask = Number(roles.has(N.EATER)) + 2 * Number(roles.has(N.PREDATOR));
      if (mask) expected[mask - 1].push(b.id);
    }
    for (const [i, key] of keys.entries()) {
      const ids = expected[i].sort((a, b) => a - b);
      assert.ok(ids.length > 1);
      for (const view of [w, display, film]) {
        assert.equal(observeLife(view, key).count, ids.length);
        for (const [n, id] of ids.entries()) {
          assert.equal(observeLife(view, key, null, id, true).body.id, ids[(n + 1) % ids.length]);
        }
      }
    }
    assert.ok(film.population.every(b => b.shape === null));
  }
});
