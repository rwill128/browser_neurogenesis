import test from 'node:test';
import assert from 'node:assert/strict';
import { auditOffshoreLimits, birthOutcomes, offshoreBudget, offshoreLedger } from '../../scripts/audit-offshore-limits.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { MATERIAL_RATE, RENEWAL_RULES } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('age-specific denominators separate late enrollment, departure, return and death', () => {
  const visit = (start, end, outcome) => ({ first: { tick: start }, end, outcome });
  const birth = (tick, visits, death = null, children = []) => ({ entry: 'birth', born: tick, visits, death, children });
  const records = [
    birth(10, [visit(10, 610, 'window')], null, [{ tick: 610, direct: true, local: true }]),
    birth(10, [visit(10, 15, 'left'), visit(610, 610, 'window')]),
    birth(10, [visit(10, 610, 'left')]),
    birth(10, [visit(10, 610, 'died')], 610),
    birth(9, [visit(9, 50, 'left')], 120),
    birth(11, [visit(11, 17, 'died')], 17),
    { entry: 'initial' }, { entry: 'arrival' },
  ];
  assert.deepEqual(birthOutcomes(records, 610, 600), { eligible: 5, censored: 1, stayed: 1,
    returned: 1, elsewhere: 1, diedOffshoreWithoutLeaving: 1, diedAfterExit: 1, directParents: 1, localParents: 1 });
});

const make = () => createBasin({ seed: 4093, rules: 126, habitat: 'archipelago', scale: 1, gpu: false });

test('reserve carried on a return is a new inflow, separate from admission and energy earned offshore', () => {
  const v = (tick, reserve, change, end, outcome) => ({
    first: { tick, reserve }, energy: { reserveChange: change, gross: 4, maintenance: 5 },
    lost: 0, detritus: 0, plankton: 4, material: { demand: 1 }, end, outcome,
  });
  const b = offshoreBudget([
    { entry: 'birth', visits: [v(10, 120, -20, 345, 'left'), v(500, 130, -80, 1100, 'window')] },
    { entry: 'initial', visits: [v(0, 11, -11, 50, 'died')] },
  ]);
  assert.deepEqual(b.reserve, { initial: 11, admitted: 120, entering: 130, leaving: 100, atDeath: 0, remaining: 50, netIn: 30 });
  assert.deepEqual([b.longVisits, b.coveredMaintenance, b.energy.plankton, b.material.demand], [1, 0, 12, 3]);
});

test('a local chain requires observed admission and uninterrupted residence, including a fresh first generation', async t => {
  const world = await make();
  t.after(() => world.dispose());
  const [mother, child, grandson, late] = world.population;
  const w = { tick: 10, population: [], living: new Map(), fluid: world.fluid, state: world.state };
  w.state.depthField.fill(.9);
  const l = offshoreLedger(w);
  function add(b, parent) {
    w.tick++;
    b.observation.tick = w.tick;
    b.parentBodyId = parent;
    b.pollenParentId = null;
    w.living.set(b.id, b);
    w.population.push(b);
    l.observe();
  }
  add(mother, 1000);
  add(child, mother.id);
  add(grandson, child.id);
  for (const d of [.6,.9]) {
    w.state.depthField.fill(d);
    w.tick++;
    l.observe();
  }
  add(late, child.id);
  const r = l.finish();
  assert.deepEqual(r.localLinks.map(x => [x.parent, x.child]), [[mother.id, child.id], [child.id, grandson.id]]);
  assert.equal(r.individuals[1].children.length, 2);
  assert.equal(r.individuals[1].visits[0].outcome, 'left');
});

test('billing and contact observation leave the full archive unchanged, including across a digest check', async () => {
  const prepare = async () => {
    const w = await make();
    w.state.depthField.fill(.92);
    w.state.nutrientField.fill(.01);
    return w;
  };
  const control = await prepare();
  let midway, end;
  try {
    control.step();
    midway = await digest(control);
    control.step();
    end = await digest(control);
  } finally { control.dispose(); }
  const w = await prepare();
  try {
    const r = await auditOffshoreLimits(w, { ticks: 2, checkTick: 1, expect: midway });
    assert.equal(r.digest, end);
    assert.equal(r.individuals.length, r.before.rows.offshore.residents);
    const m = r.individuals[0].visits[0].material;
    assert.ok(!('renewalWork' in m) && !('renewalMaterial' in m));
    assert.ok(m.quotes > 0 && m.quotes === m.deep && m.quotes === m.belowFloor);
    assert.ok(m.basal > m.atUnitN && m.basal >= m.fitted);
    assert.ok(Math.abs(m.demand - m.reused - m.unmet - m.delivered) < 1e-10);
    await assert.rejects(auditOffshoreLimits(w, { ticks: 1, expect: 'incorrect' }), /digest differs/);
    const grid = w.state.spatialGrid;
    for (const key of ['observeFood', 'observeExchange', 'quoteMaintenance', 'observeRecycling'])
      assert.ok(!(key in grid));
  } finally { w.dispose(); }
});

test('offshore quotes compare the same basal work when a cell pays for renewal', async t => {
  const w = await createBasin({ seed: 11, rules: RENEWAL_RULES, habitat: 'archipelago', scale: 1, gpu: false });
  t.after(() => w.dispose());
  const b = w.population[0], p = b.massPoints[0];
  Object.assign(b.surfaceGenes, { coat: 0, recycling: 1, renewal: 1, optimum: 1 });
  p.maxAgeTicks = 10;
  while (w.tick < 7) w.step();
  // Make the observed exposure identical to both alternate quotes.
  w.state.depthField.fill(1);
  w.state.nutrientField.fill(1);
  b.tunedDepth = 1;
  assert.equal(b.energyCostFromRenewal, undefined);
  const r = await auditOffshoreLimits(w, { ticks: 1 });
  const { material: m, energy } = r.individuals.find(row => row.id === b.id).visits[0];
  assert.ok(m.renewalWork > 0 && m.renewalMaterial > 0);
  assert.equal(m.renewalWork, b.energyCostFromRenewal);
  assert.equal(r.budget.material.renewalWork, m.renewalWork);
  assert.ok(Math.abs(m.renewalMaterial - MATERIAL_RATE * DT * p.renewalStep) < 1e-12);
  assert.ok(Math.abs(m.basal - m.fitted) < 1e-12);
  assert.ok(Math.abs(m.basal - m.atUnitN) < 1e-12);
  assert.ok(Math.abs(energy.base - m.basal - m.renewalWork) < 1e-12);
});
