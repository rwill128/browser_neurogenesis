import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { EyeTargetType, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { blendForecast } from '../../sim-server/public/full-sim/js/classes/expectation.mjs';
import { OUTLOOK_RULES } from '../../sim-server/public/full-sim/js/classes/mouthOutlook.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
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

async function fixture(t, rules = 121, ticks = 68) {
  const w = await createBasin({ seed: 1321, scale: 1, rules, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < ticks; ++i) w.step();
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

test('the outlook comparison requires a supported world and a single intervention', async () => {
  await assert.rejects(followCohort({ rules: 135 }, { ticks: 1, outlookOnly: true }), /mouth outlook/);
  await assert.rejects(followCohort({ rules: OUTLOOK_RULES },
    { ticks: 1, outlookOnly: true, fringeOnly: true }), /either/);
  await assert.rejects(followCohort({ rules: 135 }, { ticks: 1, carry: true }), /R136/);
  await assert.rejects(followCohort({ rules: OUTLOOK_RULES }, { ticks: 1, carry: true, bypass: true }), /separate arms/);
  await assert.rejects(followCohort({ rules: OUTLOOK_RULES, population: [] },
    { ticks: 1, carry: true, fringeOnly: true }), /either/);
  const prior = { brain: { brainNode: { neuronData: { expectation: { outlook: { boundary: { advance: 1 } } } } } } };
  await assert.rejects(followCohort({ rules: OUTLOOK_RULES, population: [prior] },
    { ticks: 1, carry: true }), /unmodified/);
});

test('separate immediate and delayed bypasses change credit but preserve sampled inputs and both fits', async t => {
  // Both animals have a nonzero outlook on a fresh action. Only #42 qualifies.
  const w = await fixture(t, OUTLOOK_RULES, 103);
  const id = 42, brain = (world, subject = id) => world.living.get(subject).brain.brainNode.neuronData;
  const before = brain(w), credit = before.expectation.outlook.pending.credit;
  assert.notEqual(credit, 0);
  assert.ok(before.currentFrameActionDetails.length && enroll(w).some(b => b.id === id));
  assert.ok(!enroll(w).some(b => b.id === 38) && brain(w, 38).currentFrameActionDetails.length);
  const source = await new Response(saveStream(w)).blob();
  w.step();
  const reference = brain(w), e = reference.expectation, normal = reference.experienceBuffer.at(-1);
  const history = blendForecast(normal.forecast, e.fringe.before, w.living.get(id).temporalGene.anticipation);
  assert.equal(normal.outlookCredit, credit);
  assert.notEqual(history, normal.immediateForecast);
  const excluded = brain(w, 38).experienceBuffer.at(-1);
  assert.notEqual(excluded.outlookCredit, 0);
  let outlookEnd;
  for (const options of [{ outlookOnly: true }, { fringeOnly: true }, {}]) {
    const copy = await loadStream(source.stream(), undefined, { gpu: false });
    try {
      const { arm } = await followCohort(copy, { ticks: 1, bypass: true, ...options });
      const nd = brain(copy), row = nd.experienceBuffer.at(-1);
      assert.equal(arm.rows.find(r => r.id === id).correctedFresh, 1);
      if (options.outlookOnly) {
        assert.equal(arm.totals.correctedFresh, 1);
        outlookEnd = arm.end;
      }
      assert.deepEqual(brain(copy, 38).experienceBuffer.at(-1), excluded);
      assert.deepEqual(nd.pendingState, reference.pendingState);
      assert.equal(row.reward, normal.reward);
      assert.equal(row.outlookCredit, options.fringeOnly ? credit : 0);
      assert.equal(row.immediateForecast, options.outlookOnly ? normal.immediateForecast :
        options.fringeOnly ? history : normal.forecast);
      // Only the receipt of the applied blend changes within the fit records.
      const expected = structuredClone(e);
      expected.fringe.recent.weighted = row.immediateForecast;
      assert.deepEqual(nd.expectation, expected);
    } finally { copy.dispose(); }
  }
  const dir = await mkdtemp(join(tmpdir(), 'outlook-cohort-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'before.ngz'), expect = await digest(w);
  await writeFile(file, new Uint8Array(await source.arrayBuffer()));
  const script = fileURLToPath(new URL('../../scripts/expectation-cohort.mjs', import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, [script, '--resume', file, '--ticks', '1',
    '--outlook-only', '--expect', expect], { encoding: 'utf8' }));
  assert.equal(result.outlookOnly, true);
  assert.equal(result.arms.organic.end, expect);
  assert.equal(result.arms.organic.totals.correctedFresh, 1);
  assert.equal(result.arms.bypass.end, outlookEnd);
  assert.notEqual(outlookEnd, expect);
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

test('the carry trial restores both R136 controls and pairs all outcomes across a training boundary', async t => {
  const w = await fixture(t, OUTLOOK_RULES, 100);
  const dir = await mkdtemp(join(tmpdir(), 'carry-cohort-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz'), ticks = 32;
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const initial = await digest(w);
  for (let i = 0; i < ticks; i++) w.step();
  const expect = await digest(w);
  const control = await expectationCohort({ source, ticks, expect, outlookOnly: true });
  const script = fileURLToPath(new URL('../../scripts/expectation-cohort.mjs', import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, [script, '--resume', source, '--ticks', String(ticks),
    '--carry', '--expect', expect, '--expect-bypass', control.arms.bypass.end], { encoding: 'utf8' }));
  assert.equal(result.carry, true);
  assert.equal(result.outlookOnly, true);
  assert.equal(result.initial, initial);
  assert.deepEqual(result.opening, control.opening);
  assert.deepEqual(result.arms.organic, control.arms.organic);
  assert.deepEqual(result.arms.bypass, control.arms.bypass);
  assert.deepEqual(result.paired, control.paired);
  const { carry } = result.arms;
  assert.notEqual(carry.end, expect);
  assert.notEqual(carry.end, control.arms.bypass.end);
  assert.deepEqual(carry.rows.map(r => r.id), result.opening.map(r => r.id));
  assert.ok(carry.totals.updates > 0 && carry.totals.correctedFresh > 0);
  assert.ok(carry.totals.advanced > 0);
  assert.equal(carry.totals.advanced, carry.rows.reduce((n, r) => n + r.advanced, 0));
  assert.ok(carry.rows.every(r => r.advanced <= r.updates));
  for (const [other, pairs] of [['organic', result.carryVsOrganic], ['bypass', result.carryVsBypass]]) {
    const rows = result.arms[other].rows;
    for (const pair of Object.values(pairs))
      assert.equal(pair.carryHigher + pair[other + 'Higher'] + pair.equal, rows.length);
    assert.equal(pairs.path.carryHigher, carry.rows.filter((r, i) => r.path > rows[i].path).length);
  }
});

test('carry routes only opening animals and removes all hooks on interruption', async t => {
  const w = await fixture(t, OUTLOOK_RULES, 103);
  const grid = w.state.spatialGrid, step = w.step;
  const selected = new Set(enroll(w).map(b => b.id));
  let enrolled = 0, outside = 0;
  w.step = () => {
    const credit = grid.useExpectation;
    Object.defineProperty(grid, 'useExpectation', { configurable: true, value(b) {
      const applied = credit(b);
      if (selected.has(b.id)) {
        assert.equal(applied, 'carry');
        enrolled++;
      } else {
        assert.equal(applied, undefined);
        outside++;
      }
      return applied;
    } });
    step();
    throw new Error('Interrupted replay');
  };
  try {
    await assert.rejects(followCohort(w, { ticks: 1, carry: true }), /Interrupted replay/);
  } finally { w.step = step; }
  assert.ok(enrolled && outside);
  for (const key of ['useExpectation', 'observeFood', 'observeExchange'])
    assert.ok(!(key in grid));
});
