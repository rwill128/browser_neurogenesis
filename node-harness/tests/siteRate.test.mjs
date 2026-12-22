import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import config from '../../sim-server/public/full-sim/js/config.js';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mutateSites, markSites } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import {
  duplicateGrow, shiftedSiteRate, validGrowthTiming,
} from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const grow = (n, chanceScale = 1) => ({
  op: 'GROW', chanceScale, attempts: 31, site: { id: 'site-7-' + n, seed: 31, fidelity: 0.5 },
});
const basin = rules => createBasin({rules, seed:1321, scale:1, habitat:'archipelago', controller:'adaptive', gpu:false});
const rate = b => b.growthGenome.growthProgram[0].chanceScale;
function rules(t, n) {
  const prior = config.EVOLUTION_RULES;
  t.after(() => { if (prior === undefined) delete config.EVOLUTION_RULES; else config.EVOLUTION_RULES = prior; });
  config.EVOLUTION_RULES = n;
}
async function digest(w) {
  const h = createHash('sha256');
  for await (const f of checkpointFrames(w)) h.update(f);
  return h.digest('hex');
}

test('reciprocal steps at one, bounded near the extremes and no change at zero', () => {
  for (const amount of [0, 0.2, 1, 2])
    for (let i = 0; i <= 100; i++) {
      const up = shiftedSiteRate(1, amount, i / 100), down = shiftedSiteRate(1, amount, -i / 100);
      assert(Math.abs(Math.log(up) + Math.log(down)) < 1e-15);
    }
  assert.equal(shiftedSiteRate(0.1, 0.2, -0.8), 0.1);
  assert.equal(shiftedSiteRate(4, 0.2, 0.8), 4);
  assert.equal(shiftedSiteRate(1.34, 0, 1), 1.34);
  assert.equal(shiftedSiteRate(1.34, 0.3, 0), 1.34);
});

test('only existing named sites mutate, including before expression and after a halt', t => {
  rules(t, 163);
  const a = grow(0), b = grow(1), c = grow(2, 0.53), copy = duplicateGrow([c], () => 0);
  const program = [a, {op:'HALT'}, b, copy, {op:'GROW'}, c];
  const original = structuredClone(program);
  const draws = [0, 0.75, 0.25, 0, 0.25, 0.75, 0.9];
  const rng = Object.assign(() => 0.95, {growthRate: () => draws.shift()});
  assert(mutateSites(program, 0.1, 0.5, rng));
  assert.equal(draws.length, 0);
  original[0].chanceScale = 4 ** 0.25;
  original[2].chanceScale = 4 ** -0.25;
  assert.deepEqual(program, original);
  markSites({id:51, growthGenome:{growthProgram:program}}, rng);
  assert.equal(copy.chanceScale, c.chanceScale);
  assert.equal(copy.site.id, 'site-51-3');
});

test('legacy, zero, clipped, unchanged and non-birth edits add no mutation', t => {
  rules(t, 162);
  const program = [grow(0, 4)];
  const rng = Object.assign(() => 0.95, {growthRate: () => assert.fail('unexpected rate draw')});
  assert(!mutateSites(program, 0.1, 0.2, rng));
  config.EVOLUTION_RULES = 163;
  assert(!mutateSites(program, 0, 0.2, rng));
  assert(!mutateSites(program, 0.1, 0, rng));
  assert(!mutateSites(program, 0.1, 0.2, () => 0.95));
  for (const values of [[0, 0.75, 0.25], [0, 0.25, 0.25]]) {
    rng.growthRate = () => values.shift();
    assert(!mutateSites(program, 0.1, 0.2, rng));
  }
  assert.deepEqual(program, [grow(0, 4)]);
});

test('the new channel resets by event and leaves every other draw aligned', t => {
  rules(t, 163);
  const streams = organismDraws(721);
  for (const method of ['reproduce','fertilize']) {
    const at = streams[method], draw = at(2 ** 44 + 11, 41);
    const old = organismDraws(721)[method](2 ** 44 + 11, 41);
    const a = [grow(0), grow(1)], b = structuredClone(a);
    config.EVOLUTION_RULES = 162;
    mutateSites(a, 1, 0.2, old);
    config.EVOLUTION_RULES = 163;
    mutateSites(b, 1, 0.2, draw);
    assert.notEqual(b[0].chanceScale, b[1].chanceScale);
    assert.deepEqual(b.map(op => ({...op, chanceScale:1})), a);
    const samples = d => Array.from({length:7}, () => d());
    assert.deepEqual(samples(draw), samples(old));
    for (const key of Object.keys(draw)) if (key !== 'growthRate')
      assert.deepEqual(samples(draw[key]), samples(old[key]), key);
    const first = samples(at(11, 41).growthRate);
    assert.notDeepEqual(first, samples(at(11, 42).growthRate));
    assert.deepEqual(first, samples(at(11, 41).growthRate));
  }
  assert.notEqual(streams.fertilize(11, 41).growthRate(), streams.reproduce(11, 41).growthRate());
  assert.equal(streams.update(11, 41).growthRate, undefined);
});

test('R163 checks optional instruction rates and leaves old save acceptance alone', () => {
  const valid = (op, version=163) => validGrowthTiming({growthGenome:{growthProgram:[op]}}, version);
  for (const n of [0.1, 1, 4]) assert(valid(grow(0, n)));
  assert(valid({op:'GROW'}));
  assert(!valid({op:'WAIT', chanceScale:1}));
  for (const n of [0, 0.09, 4.01, NaN, Infinity, '1', null]) {
    assert(!valid(grow(0, n)));
    assert(valid(grow(0, n), 162));
  }
});

test('direct siblings inherit separate rates and a cold restart preserves them', async t => {
  const w = await basin(163);
  t.after(() => w.dispose());
  for (const b of w.population) {
    assert.equal(rate(b), 1);
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const siblings = w.population.filter(b => b.observation.parent === 3);
  assert.deepEqual(siblings.map(b => b.growthGenome.growthProgram[0].site.id), ['site-3-0','site-3-0']);
  assert.equal(rate(w.living.get(3)), 1);
  assert.notEqual(rate(siblings[0]), 1);
  assert.equal(rate(siblings[1]), 1);
  const resumed = await loadFrames(checkpointFrames(w), undefined, {gpu:false});
  t.after(() => resumed.dispose());
  assert.equal(await digest(resumed), await digest(w));
  for (const v of [w, resumed]) { v.step(); v.step(); }
  assert.equal(await digest(resumed), await digest(w));
});

test('turning mutation off keeps direct offspring on their own parent rates', async t => {
  const w = await basin(163);
  t.after(() => w.dispose());
  w.controls.mutation = 0;
  for (const b of w.population) {
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
    b.growthGenome.growthProgram[0].chanceScale = 0.5 + b.id / 5;
  }
  w.step();
  assert(w.births > 0);
  for (const b of w.population)
    if (b.observation.parent != null) assert.equal(rate(b), rate(w.living.get(b.observation.parent)));
});

test('the seed receives the rate from the program parent, changed once at fertilization', async () => {
  for (const [id, release, programId] of [[0,14,1],[9,346,9]]) {
    const w = await basin(163);
    try {
      const donor = w.living.get(id), bearer = w.living.get(1);
      for (const b of [donor, bearer]) {
        b.creatureEnergy = b.currentMaxEnergy;
        b.ticksSinceBirth = 0.6 * b.effectiveReproductionCooldown;
        Object.assign(b.dispersalGenes, {allocation:b === donor ? 1 : 0, affinity:0.4, tolerance:0.25});
        b.growthGenome.growthProgram[0].chanceScale = b === donor ? 2 : 0.5;
      }
      // Isolate fertilization on known release ticks with a fixed contact.
      w.state.simulationStep = release;
      w.dispersal.step(DT, 1);
      const [grain] = w.dispersal.motes;
      assert.equal(grain.kind, 'pollen');
      donor.ticksSinceBirth = 0;
      Object.assign(grain, bearer.massPoints[0].pos, {vx:0, vy:0});
      w.state.simulationStep++;
      w.dispersal.step(DT, 1);
      const [seed] = w.dispersal.motes;
      assert.equal(seed.kind, 'seed');
      assert.equal(seed.journey[0], release);
      assert.notEqual(seed.embryo.alleleSource.frame, programId);
      assert.equal(seed.embryo.growthGenome.growthProgram[0].site.id, 'site-' + programId + '-0');
      const rng = organismDraws(w.seed).fertilize(id, release).growthRate;
      assert(rng() < 0.096);
      assert.equal(rate(seed.embryo), shiftedSiteRate(rate(w.living.get(programId)), 0.2, rng() - rng()));
      assert.deepEqual([rate(donor), rate(bearer)], [2, 0.5]);
    } finally { w.dispose(); }
  }
});
