import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { EyeTargetType, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { enroll, expectationCohort, followCohort, recordAdmission } from '../../scripts/expectation-cohort.mjs';

test('opening enrollment uses living anatomy, accumulated experience and current reserve room', () => {
  const body = id => ({
    id, absoluteAgeTicks: 70, currentMaxEnergy: 100, creatureEnergy: 90,
    brain: { brainNode: { neuronData: { expectation: { count: 60, room: 0 } } } },
    massPoints: [{ nodeType: N.JET }, { nodeType: N.EATER },
      { nodeType: N.EYE, eyeTargetType: EyeTargetType.PARTICLE }],
  });
  const population = Array.from({ length: 7 }, (_, i) => body(i));
  population[1].massPoints[0].nodeType = N.SWIMMER;
  population[2].brain.brainNode.neuronData.expectation.count = 59;
  population[3].creatureEnergy += 0.001;
  population[3].brain.brainNode.neuronData.expectation.room = 100;
  population[4].massPoints[0].detached = true;
  population[5].massPoints[1].nodeType = N.PREDATOR;
  population[6].massPoints[2].eyeTargetType = EyeTargetType.FOREIGN_BODY_POINT;
  assert.deepEqual(enroll({ rules: 121, population: population.reverse() }).map(b => b.id), [0, 1]);
  assert.throws(() => enroll({ rules: 120, population }), /learned energy forecast/);
});

test('an admitted seed preserves both parental links and different commitment times after death', () => {
  const recipient = { death: null, children: [] }, donor = { death: 62, children: [] };
  const records = new Map([[0, donor], [4, recipient]]);
  recordAdmission(records, { id: 12, parentBodyId: 4, pollenParentId: 0,
    observation: { journey: [50, 1, 2, 70] } }, 60, 100);
  recordAdmission(records, { id: 13, parentBodyId: 4, observation: {} }, 60, 101);
  assert.deepEqual(donor.children, [{ id: 12, admitted: 100, role: 'donor',
    committed: 50, afterStart: false, posthumous: true }]);
  assert.deepEqual(recipient.children, [
    { id: 12, admitted: 100, role: 'recipient', committed: 70, afterStart: true, posthumous: false },
    { id: 13, admitted: 101, role: 'direct', committed: 101, afterStart: true, posthumous: false },
  ]);
});

async function fixture(t) {
  const w = await createBasin({ seed: 1321, scale: 1, rules: 121, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 68; ++i) w.step();
  return w;
}

test('only opening members bypass the correction and all still forecast', async t => {
  const w = await fixture(t);
  const { opening, arm } = await followCohort(w, { ticks: 1, bypass: true });
  const selected = new Set(opening.map(b => b.id));
  let included = 0, excluded = 0;
  for (const b of w.population) {
    const nd = b.brain?.brainNode?.neuronData, row = nd?.experienceBuffer?.at(-1);
    if (!row || nd.expectation?.last === row.forecast) continue;
    if (selected.has(b.id)) {
      included++;
      assert.equal(row.immediateForecast, row.forecast);
    } else {
      excluded++;
      assert.equal(row.immediateForecast, nd.expectation.last);
    }
  }
  assert.ok(included && excluded);
  assert.equal(arm.totals.settlements, selected.size);
  for (const key of ['useExpectation', 'observeFood', 'observeExchange'])
    assert.ok(!(key in w.state.spatialGrid));
});

test('whole-world reference, paired cohort, unique sources and reconciled intake', async t => {
  const w = await fixture(t);
  const dir = await mkdtemp(join(tmpdir(), 'expectation-cohort-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz');
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const opening = enroll(w), initial = await digest(w);
  const ticks = 30;
  for (let i = 0; i < ticks; ++i) w.step();
  const expect = await digest(w);
  const result = await expectationCohort({ source, ticks, expect });
  assert.deepEqual(result.opening, opening);
  assert.ok(opening.length > 1);
  assert.equal(result.initial, initial);
  assert.equal(result.arms.organic.end, expect);
  assert.notEqual(result.arms.bypass.end, expect);
  for (const { totals, rows } of Object.values(result.arms)) {
    assert.deepEqual(rows.map(r => r.id), opening.map(r => r.id));
    assert.equal(totals.subjects, opening.length);
    assert.ok(totals.correctedFresh > 0 && totals.updates > 0);
    assert.ok(totals.fresh <= totals.settlements);
    assert.ok(totals.jetCost > 0 && totals.swimmerCost > 0);
    assert.ok(totals.uniqueParticles > 0 && totals.uniqueParticles <= totals.distinctPaid);
    assert.ok(totals.distinctPaid <= totals.bites);
    assert.ok(Math.abs(totals.loose - totals.plankton - totals.detritus) < 1e-9);
    for (const r of rows) assert.equal(r.followed, (r.death ?? result.until) - result.start);
  }
  for (const pair of Object.values(result.paired))
    assert.equal(pair.organicHigher + pair.bypassHigher + pair.equal, opening.length);
});
