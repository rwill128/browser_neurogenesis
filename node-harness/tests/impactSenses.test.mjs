import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import {
  packView,
  unpackView,
  unpackRecording,
  validateReviewGeometry,
} from '../../sim-server/public/observatory/viewPacket.mjs';
import {
  impactLabel,
  readImpact,
  showImpacts,
  validCellFlags,
} from '../../sim-server/public/observatory/impactView.mjs';
import { sampleOrganSenses, ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

async function basin(t, rules = 70) {
  const w = await createBasin({ seed: 7319, scale: 1, rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('a collision is available on the next real forward pass once, with independent reef and meal feedback', async (t) => {
  const w = await basin(t);
  const b = w.population.find((b) => b.brain.brainNode && b.massPoints.some((p) => p.nodeType > 1));
  const i = b.massPoints.findIndex((p) => p.nodeType > 1);
  const p = b.massPoints[i];
  p.impactLoad = 0;
  const sense = () => sampleOrganSenses(b, p);
  assert.equal(sense()[6], 1);
  assert.equal(sense()[9], 0);
  p.impactLoad = 0.375;
  p.reefContact = { pressure: 0.36 };
  assert.equal(sense()[9], Math.tanh(0.75));
  p.reefContact.pressure = 0.95;
  assert.equal(sense()[9], 0.95);
  p.reefContact = null;
  const forward = b.brain._propagateBrainOutputs;
  const seen = [];
  b.brain._propagateBrainOutputs = function (input) {
    const k = input.length - ORGAN_INPUTS * (b.massPoints.length - b.massPoints.indexOf(p));
    seen.push([input[k + 6], input[k + 9]]);
    return forward.call(this, input);
  };
  w.step();
  assert.equal(p.impactLoad, undefined);
  w.step();
  assert.deepEqual(seen, [
    [1, Math.tanh(0.75)],
    [0, 0],
  ]);
  p.feedingContact = true;
  assert.equal(sense()[6], 1);
  assert.equal(sense()[9], 0);
});

test('display flags retain resting contact, all pressure levels and every original flag exactly', () => {
  for (let flags = 0; flags < 32; flags++) {
    for (let i = -1; i <= 255; i++) {
      const packet = Math.fround(flags + (1 + i) / 512);
      assert.equal(packet | 0, flags);
      assert.equal(validCellFlags(packet, 8, 70), true);
      assert.equal(validCellFlags(packet, 8, 69), i === -1);
      assert.equal(readImpact(packet), i === -1 ? undefined : i / 255);
    }
  }
  for (const value of [-0.5, 1 / 1024, 0.5001, 32, NaN, Infinity])
    assert.equal(validCellFlags(value, 8, 70), false);
});

test('live, lazy and recycled displays agree on contact, including zero load and a stronger second cell', async (t) => {
  const w = await basin(t);
  const b = w.population[0],
    [p, q] = b.massPoints;
  const base = packView(w).packet;
  p.impactLoad = 0;
  q.impactLoad = 0.5;
  const packet = packView(w).packet;
  assert.deepEqual(packet.counts, base.counts);
  validateReviewGeometry(packet);
  assert.throws(() => validateReviewGeometry({ ...packet, meta: { rules: 69 } }), /Invalid cell/);
  const review = unpackRecording(packet),
    live = unpackView(packet);
  for (const world of [w, review, live]) {
    const { count, body } = observeLife(world, 'impact');
    assert.equal(count, 1);
    assert.equal(body.id, b.id);
    if (world === review) assert.equal(body.shape, null);
    assert.equal(impactLabel(body), 'Cell 2 · 76%');
    const marked = [];
    showImpacts(body, 6, (pos, r, alpha) => marked.push([pos, alpha]));
    assert.deepEqual(
      marked.map((row) => row[0]),
      body.massPoints.slice(0, 2).map((p) => p.pos),
    );
    assert.ok(marked[0][1] < marked[1][1]);
  }
  const reused = unpackView(base, live);
  assert.equal(observeLife(reused, 'impact').count, 0);
  assert.equal(impactLabel(reused.population[0]), 'None');
  assert.equal(impactLabel(review.population[0]), 'Cell 2 · 76%');
});

test('a saved touch reaches the resumed controller with full precision and obeys rule boundaries', async (t) => {
  const w = await basin(t);
  const newborn = w.population[0];
  newborn.massPoints[0].impactLoad = 0;
  assert.throws(() => decodeBody(encodeBody(newborn), {}, 70), /specimen/);
  newborn.massPoints[0].impactLoad = undefined;
  w.step();
  const b = w.population[0],
    p = b.massPoints[0];
  p.impactLoad = 0.1234567890123;
  const bytes = encodeBody(b);
  assert.throws(() => decodeBody(bytes, {}, 69), /specimen/);
  assert.equal(decodeBody(bytes, {}, 70).massPoints[0].impactLoad, p.impactLoad);
  const save = (w) => new Response(checkpointFrames(w));
  const copy = await loadFrames(save(w).body, undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(copy.living.get(b.id).massPoints[0].impactLoad, p.impactLoad);
  for (let i = 0; i < 4; i++) {
    w.step();
    copy.step();
  }
  assert.deepEqual(
    new Uint8Array(await save(w).arrayBuffer()),
    new Uint8Array(await save(copy).arrayBuffer()),
  );
  for (const value of [-1, Infinity, NaN, '1']) {
    p.impactLoad = value;
    assert.throws(() => decodeBody(encodeBody(b), {}, 70), /specimen/);
  }
});
