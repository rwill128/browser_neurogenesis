import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { grow } from '../fixtures/developmentFamily.mjs';
import { pointFields } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { debitCell } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { checkpointFrames, loadFrames, loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 110) {
  const w = await createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

const restore = (w, captureReview) => loadFrames(checkpointFrames(w), undefined, { gpu: false, captureReview });
async function digest(w) {
  const hash = createHash('sha256');
  for await (const frame of checkpointFrames(w)) hash.update(frame);
  return hash.digest('hex');
}

test('R109 has no reserve slots and rejects a cell carrying a later distribution', async t => {
  const w = await basin(t, 109);
  w.step();
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  for (const world of [w, copy])
    assert.ok(world.population.every(b => b.massPoints.every(p => !Object.hasOwn(p, 'localReserve'))));
  w.population[0].massPoints[0].localReserve = 0;
  await assert.rejects(restore(w), /Invalid/);
});

test('R110 sparse reserve follows the point, retaining full precision and wire order', async t => {
  const w = await basin(t), b = w.living.get(1), p = b.massPoints[0];
  const keys = Object.keys(p);
  assert.equal(keys[keys.indexOf('shellHit') + 1], 'localReserve');
  const read = rules => decodeBody(encodeBody(b), w.state, rules);
  p.localReserve = undefined;
  assert.ok(!pointFields(p).includes('localReserve'));
  const before = encodeBody(b);
  const copy = read(110);
  assert.deepEqual(encodeBody(copy), before);
  // These fields may be first assigned in a different order later in life.
  for (const point of [p, copy.massPoints[0]]) {
    point.shellHit = 0;
    point.localReserve = 1 + Number.EPSILON;
  }
  assert.deepEqual(encodeBody(copy), encodeBody(b));
  // Settlement or an age change can leave values above the current cap.
  for (const value of [0, -0, Number.MIN_VALUE, 1 + Number.EPSILON, b.currentMaxEnergy * 2]) {
    p.localReserve = value;
    for (const rules of [110, undefined]) {
      const restored = read(rules);
      assert.equal(restored.massPoints[0].localReserve, value);
      assert.deepEqual(encodeBody(restored), encodeBody(b));
    }
  }
  for (const value of [-Number.MIN_VALUE, null, '0', NaN, Infinity]) {
    p.localReserve = value;
    assert.throws(() => read(110), /Invalid/);
  }
  p.localReserve = undefined;
  w.step();
  const bud = grow(b, 457);
  assert.equal(bud.localReserve, undefined);
  assert.deepEqual(encodeBody(read(110)), encodeBody(b));
  for (const point of [b.maturation.pending[0].point, b.blueprintPoints[0]]) {
    point.localReserve = 0;
    assert.throws(() => read(110), /Invalid/);
    point.localReserve = undefined;
  }
});

test('a partially drained active body resumes exactly alongside unaffected cells', async t => {
  const w = await basin(t);
  for (let i = 0; i < 30; i++) w.step();
  const b = w.population.find(body => body.massPoints.every(p => p.localReserve === undefined));
  const [a] = b.massPoints, share = b.creatureEnergy / b.massPoints.length;
  debitCell(b, a, share, share);
  b.creatureEnergy -= share;
  assert.equal(a.localReserve, 0);
  const file = await new Response(saveStream(w)).blob();
  const copy = await loadStream(file.stream(), undefined, { gpu: false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  assert.deepEqual(copy.living.get(b.id).massPoints.map(p => p.localReserve), b.massPoints.map(p => p.localReserve));
  for (let i = 0; i < 8; i++) {
    w.step();
    copy.step();
  }
  assert.ok(a.localReserve > 0);
  assert.equal(await digest(copy), await digest(w));
});

test('pollen, dormant tissue and review imports cannot carry a parent’s distribution', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 7);
    b.massPoints[0].localReserve = 0;
  }
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind, 'pollen');
  const donor = grain.donor.genome.blueprintPoints[0];
  assert.equal(donor.localReserve, undefined);
  donor.localReserve = 1;
  await assert.rejects(restore(w), /Invalid/);
  delete donor.localReserve;
  Object.assign(grain, { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  w.step();
  const [seed] = w.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  const { embryo } = copy.dispersal.motes[0];
  assert.ok(embryo.massPoints.every(p => p.localReserve === undefined));
  embryo.massPoints[0].localReserve = 0;
  assert.throws(() => decodeBody(encodeBody(embryo), {}), /Invalid/);
  for (const review of [undefined, v => v.tick]) await assert.rejects(restore(copy, review), /Invalid/);
});
