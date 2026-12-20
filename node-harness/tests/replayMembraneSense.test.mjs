import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MEMBRANE_SLOT } from '../../sim-server/public/full-sim/js/classes/membraneSense.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { enrollMembrane, membraneSample, replayMembraneSense } from '../../scripts/replay-membrane-sense.mjs';
import { digest } from '../../scripts/replay-world.mjs';

// Ordinary resident with two eyes, three swimmers and a recent meal.
async function fixture(t) {
  const w = await createBasin({ seed: 11, scale: 1, habitat: 'archipelago', rules: 128, gpu: false });
  t.after(() => w.dispose());
  assert.equal(enrollMembrane(w).eligible, 0);
  for (let i = 0; i < 38; i++) w.step();
  return w;
}

test('enrollment uses only the opening pose, gross diet, propulsion and membrane opportunity', async t => {
  const w = await fixture(t), hash = await digest(w);
  const row = enrollMembrane(w);
  assert.deepEqual(row.selected.map(s => s.id), [9]);
  assert.equal(row.eligible, 1);
  assert.equal(row.offshore, 0);
  assert.equal(row.selected[0].band, 'slope');
  assert.equal(row.selected[0].sites, 14);
  assert.ok(row.selected[0].span > .4);
  assert.equal(await digest(w), hash);
  const b = w.living.get(9);
  b.energyGainedFromPhotosynthesis = b.energyGainedFromEating + b.energyGainedFromPredation;
  assert.equal(enrollMembrane(w).eligible, 0);
  b.energyGainedFromPhotosynthesis = 0;
  w.state.nutrientField.fill(0);
  assert.equal(enrollMembrane(w).eligible, 0);
  assert.throws(() => enrollMembrane(w, 0), /limit/);
  assert.throws(() => enrollMembrane({ rules: 127 }), /membrane sensing/);
});

test('only non-eye membrane samples change, preserving the mean and the original brain input', async t => {
  const w = await fixture(t), b = w.living.get(9);
  let seen = false;
  const grid = w.state.spatialGrid;
  grid.observeFood = { sight() {}, bite() {}, decision(brain,input) {
    if (brain.softBody !== b) return;
    const original = input.slice(), prior = brain.brainNode.neuronData.pendingState.slice();
    const raw = membraneSample(w,b,input,false);
    assert.deepEqual(input, original);
    assert.deepEqual(membraneSample(w,b,input,true), raw);
    const expected = original.slice();
    const start = input.length - b.massPoints.length * ORGAN_INPUTS;
    let sum = 0;
    for (const [i,p] of b.massPoints.entries()) {
      const index = start + i * ORGAN_INPUTS + MEMBRANE_SLOT;
      if (p.nodeType === N.EYE) continue;
      sum += original[index];
      expected[index] = raw.mean;
    }
    assert.ok(raw.span > 0);
    assert.equal(raw.mean, sum/raw.sites);
    assert.equal(input[8], original[8]);
    assert.deepEqual(input, expected);
    assert.deepEqual(brain.brainNode.neuronData.pendingState, prior);
    seen = true;
  }};
  try { w.step(); } finally { delete grid.observeFood; }
  assert.ok(seen);
});

test('full forks match untreated physics, share draws and follow actual billing and motor behavior', async t => {
  const w = await fixture(t);
  const dir = await mkdtemp(join(tmpdir(), 'membrane-sense-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir,'start.ngz'), ticks = 40;
  const initial = await digest(w);
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  for (let i=0; i<ticks; i++) w.step();
  const expect = await digest(w);
  const report = await replayMembraneSense({ source, ticks, expect });
  assert.equal(report.initial, initial);
  assert.equal(report.observed, expect);
  assert.equal(report.reference, expect);
  assert.equal(report.subjects.length, 1);
  const { id, ordinary, equalized, paired, end } = report.subjects[0];
  assert.equal(id, 9);
  assert.notEqual(end, expect);
  assert.equal(ordinary.endReserve, w.living.get(id).creatureEnergy);
  assert.equal(paired.firstContrast, 39);
  assert.ok(paired.draws > 0 && paired.thrust > 0);
  assert.ok(paired.changed > 0 && paired.peak > 0);
  assert.equal(paired.unmatchedDraws, 0);
  assert.equal(paired.through[0].billed, ticks);
  assert.ok(paired.through[0].ordinaryN > 0 && paired.through[0].equalizedN > 0);
  for (const r of [ordinary,equalized]) {
    assert.equal(r.followed,ticks);
    assert.equal(r.activity.decisions,ticks);
    assert.ok(r.fresh >= r.delivered && r.delivered > 0);
    assert.ok(r.basal > 0 && r.motion > 0);
  }
});
