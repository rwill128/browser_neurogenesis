import assert from 'node:assert/strict';
import test from 'node:test';
import { auditOffshoreFamily, watchOffshoreFamily } from '../../scripts/audit-offshore-family.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

function scene() {
  const w = {
    rules: 120, habitat: 'archipelago', tick: 100, births: 0, population: [], living: new Map(),
    fluid: { scaleX: 1, scaleY: 1, IX: x => x }, controls: { light: 50 },
    state: { depthField: [.82, .12], lightField: [.01, .7], nutrientField: [.2, 1] },
    regions: { areas: [{ name: 'North' }, { name: 'South' }] },
  };
  function admit(id, parent = null, donor = null, born = w.tick) {
    const b = {
      id, parentBodyId: parent, pollenParentId: donor, lineageRootId: 0,
      observation: { tick: born, regionId: 0, ancestors: [], path: { x: 0, y: 0, length: 0 } },
      massPoints: [{ pos: { x: 0, y: 0 } }], creatureEnergy: 60, energyGainedFromEating: 0,
      energyGainedFromPredation: 0, energyGainedFromPhotosynthesis: 0, energyCostFromBaseNodes: 0,
    };
    w.population.push(b);
    w.living.set(id, b);
    w.births++;
    return b;
  }
  return { w, admit };
}

test('opening evidence bridges deceased intermediates and follows both seed parents once', () => {
  const { w, admit } = scene();
  const root = admit(0);
  root.energyGainedFromEating = 12;
  root.observation.seedIntake = 2;
  admit(1); // Unrelated, despite the shared lineage label and region.
  admit(3, 2).observation.ancestors = [{ id: 0 }, { id: 2 }];
  admit(4, 1, 0);
  admit(6, 1, 5).seedParents = [{ id: 1 }, { id: 5, descent: { parents: [1, 0] } }];
  w.population.reverse();
  const watch = watchOffshoreFamily(w, 0);
  w.tick++;
  root.energyGainedFromEating = 27;
  root.observation.seedIntake = 5;
  w.population.pop();
  w.living.delete(0);
  admit(7, 3, 4);
  watch.observe();
  w.tick++;
  admit(8, 1, 0);
  const [event] = watch.observe();
  assert.deepEqual(event.posthumous, [0]);
  const r = watch.finish();
  assert.deepEqual([r.opening, r.deaths, r.sprouts, r.alive, r.localDirect], [4, 1, 2, 5, 0]);
  assert.deepEqual(r.members.map(b => b.id), [6, 4, 3, 0, 7, 8]);
  assert.deepEqual(r.pedigree.filter(([, child]) => child === 7), [[3, 7], [4, 7]]);
  const dead = r.members.find(b => b.id === 0);
  assert.deepEqual([dead.death, dead.last.tick, dead.visits[0].end], [101, 100, 'died']);
  assert.deepEqual([dead.openingIntake.food, dead.window.food, dead.window.seeds], [10, 12, 3]);
  assert.equal(dead.visits[0].eating, 0); // Final earnings have no second live position.
});

test('local descent distinguishes a censored start, straddling tissue, excursions and other regions', () => {
  const { w, admit } = scene();
  const root = admit(0, null, null, 10);
  root.massPoints.push({ pos: { x: 1, y: 0 } });
  const watch = watchOffshoreFamily(w, 0);
  w.tick++;
  admit(1, 0);
  watch.observe();
  w.tick++;
  const child = admit(2, 1);
  watch.observe();
  w.tick++;
  child.observation.path.x = 1;
  assert.equal(watch.observe()[0].type, 'leave');
  w.tick++;
  child.observation.path.x = 0;
  admit(3, 2);
  admit(4, 1).observation.regionId = 1;
  assert.equal(watch.observe()[0].type, 'enter');
  const r = watch.finish();
  assert.deepEqual([r.direct, r.bornOffshore, r.localDirect], [4, 4, 2]);
  assert.deepEqual(r.longestLocal, [0, 1, 2]);
  assert.deepEqual(r.longestFromBirth, [1, 2]);
  assert.deepEqual(r.members[2].visits.map(v => v.start), ['born', 'entered']);
  const e = r.members[0].exposure;
  assert.deepEqual([e.offshore, e.offshoreCells, e.cellReadings, e.allCellsOffshore], [5, 5, 10, 0]);
  assert.deepEqual([e.maxCellLight, e.maxCellNutrient], [.35, 1]);
});

test('missing ancestry, steps and admissions are never silently interpolated', () => {
  const { w, admit } = scene();
  admit(0);
  assert.throws(() => watchOffshoreFamily(w, 1), /No demonstrable/);
  const watch = watchOffshoreFamily(w, 0);
  w.tick += 2;
  assert.throws(() => watch.observe(), /each completed tick/);
  assert.throws(() => watch.finish(), /Missing final/);
  const next = watchOffshoreFamily(w, 0);
  w.tick++;
  w.births++;
  assert.throws(() => next.observe(), /Missing an admission/);
});

test('a real seed sprout reaches the donor callback without changing CPU continuation bytes', async t => {
  const w = await createBasin({ rules: 120, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  for (const id of [7, 3]) {
    const b = w.living.get(id);
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
    b.dispersalGenes.affinity = .3;
    b.dispersalGenes.allocation = Number(id === 7);
  }
  w.step();
  Object.assign(w.dispersal.motes[0], { ...w.living.get(3).massPoints[1].pos, vx: 0, vy: 0 });
  w.step();
  Object.assign(w.dispersal.motes[0], { x: 165, y: 315, vx: 0, vy: 0, readyAt: 0, settleAt: 0, leaving: null });
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  for (let i = 0; i < 4; i++) w.step();
  const expect = await digest(w);
  const saved = [];
  const report = await auditOffshoreFamily(copy, { id: 7, ticks: 4, expect, async onEvent(e, world) {
    if (e.type !== 'birth') return;
    assert.equal(world.tick, e.tick);
    saved.push([e.tick, e.route, e.parent, e.donor, e.id, await digest(world)]);
    e.familyParents.length = 0; // The callback receives a detached record.
  } });
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].slice(0, 4), [3, 'seed', 3, 7]);
  assert.deepEqual(report.events.find(e => e.type === 'birth').familyParents, [7]);
  assert.equal(report.digest, expect);
  const mother = watchOffshoreFamily(copy, 3).finish();
  assert.ok(mother.members.some(b => b.id === saved[0][4] && b.opening));
  await assert.rejects(auditOffshoreFamily(copy, { id: 7, ticks: 0, expect: 'wrong' }), /Unexpected final digest/);
  assert.equal(await digest(copy), expect);
});
