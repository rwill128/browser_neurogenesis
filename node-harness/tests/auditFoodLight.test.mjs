import test from 'node:test';
import assert from 'node:assert/strict';
import { foodLightAudit } from '../../scripts/audit-food-light.mjs';
import { EPOCH_RULES, epochAt } from '../../sim-server/public/observatory/epochs.mjs';

const animal = (id, x, tick) => ({
  id, observation: { tick, path: { x, y: 40 } },
  energyGainedFromPhotosynthesis: 0, energyGainedFromEating: 0, energyGainedFromPredation: 0,
});

function scene() {
  const b = animal(1, 150, 0);
  return {
    tick: 0, births: 0, deaths: 0, width: 200, height: 200, controls: { light: 100 },
    fluid: { size: 2, scaleX: 100, scaleY: 100, IX: (x, y) => x + 2 * y,
      reefs: { light: { transmission: x => x < 100 ? .25 : 1 } } },
    state: {
      depthField: [.45, .2, .9, .9], lightField: [1, 1, 1, 1],
      globalEnergyGains: { photosynthesis: 0, eating: 0, predation: 0 },
      particles: [
        { pos: { x: 30, y: 10 }, life: .4, foodFraction: .12 },
        { pos: { x: 130, y: 10 }, life: .8, detritusEnergy: 9 },
        { pos: { x: 130, y: 20 }, life: 0 },
        { pos: { x: 30, y: 140 }, life: 1 },
      ],
    },
    living: new Map([[b.id, b]]), population: [b],
    dispersal: { stats: { germinated: 0, seedIntake: 0 } },
  };
}

test('incident light includes shade and particle density excludes detritus and deep water', () => {
  const w = scene(), audit = foodLightAudit(w, { foodCut: 1, boxes: true });
  const row = audit.report();
  assert.equal(row.particles, 3);
  assert.equal(row.plankton, 2);
  assert.deepEqual(row.boxes.map(b => [b.light, b.plankton, b.visible, b.group]),
    [[.25, 1, 1, 'dimRich'], [1, 0, 1, 'brightPoor']]);
  assert.equal(row.shelf.plankton.rWithLight, -1);
  assert.equal(row.shelf.visible.rWithLight, null);
  assert.equal(row.total.direct, 0);
});

test('a sun trough changes shelf exposure independently of observed food counts', () => {
  const w = scene();
  w.rules = EPOCH_RULES;
  w.seed = 1321;
  w.controls.light = 80;
  const phase = epochAt(w.seed, 0);
  w.tick = phase.trough;
  const sun = .8 * epochAt(w.seed, w.tick).light;
  const read = () => foodLightAudit(w, { foodCut: 1, boxes: true }).report().boxes.map(b => [b.light, b.plankton, b.group]);
  assert.deepEqual(read(), [[.25 * sun, 1, 'dimRich'], [sun, 0, 'dimPoor']]);
  w.tick = epochAt(w.seed, phase.end).trough;
  assert.deepEqual(read(), [[.2, 1, 'dimRich'], [.8, 0, 'brightPoor']]);
});

test('attribute gains before movement, retaining final income on death and separating germination', () => {
  const w = scene(), b = w.population[0];
  b.energyGainedFromPhotosynthesis = 87;
  const audit = foodLightAudit(w, { foodCut: 1 });
  w.tick++;
  b.energyGainedFromPhotosynthesis += 2;
  b.observation.path.x = 20;
  audit.observe();
  w.tick++;
  b.energyGainedFromEating += 5;
  b.observation.seedIntake = w.dispersal.stats.seedIntake = 3;
  w.state.globalEnergyGains = { photosynthesis: 89, eating: 5, predation: 0 };
  w.births = 2;
  w.deaths = w.dispersal.stats.germinated = 1;
  w.population = [animal(2, 30, 2), { ...animal(3, 140, 2), pollenParentId: 0 }];
  w.living = new Map(w.population.map(c => [c.id, c]));
  audit.observe();
  const { byHabitat: { dimRich, brightPoor }, total } = audit.report();
  assert.equal(brightPoor.photosynthesis, 2);
  assert.equal(brightPoor.germinated, 1);
  assert.equal(dimRich.eating, 5);
  assert.equal(dimRich.seedsWithinEating, 3);
  assert.equal(dimRich.deaths, 1);
  assert.equal(dimRich.direct, 1);
  assert.equal(total.bodyTicks, 2);
  assert.equal(total.residents, 2);
  w.tick++;
  audit.observe();
  assert.equal(audit.report().total.eating, 0);
});

test('weight a short final sample by duration and fail on missed observations', () => {
  const w = scene(), audit = foodLightAudit(w, { sample: 2, boxes: true });
  for (let i = 1; i <= 3; i++) {
    w.tick = i;
    if (i === 3) w.state.particles.length = 0;
    audit.observe();
  }
  const row = audit.report();
  assert.equal(row.samples, 2);
  assert.equal(row.boxes[0].plankton, 2 / 3);
  assert.equal(row.particles, 0);
  w.tick += 2;
  assert.throws(() => audit.observe(), /every completed tick/);
});
