import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { runtimeState } from '../../js/engine/runtimeState.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';

test('growth instructions run before suppression, placement weights wait for the scaled chance roll', t => {
  const settings = {
    EVOLUTION_RULES: 6, GROWTH_ENABLED: true, DYE_ECOLOGY_ENABLED: false,
    CREATURE_POPULATION_FLOOR: 10, CREATURE_POPULATION_CEILING: 100,
    GROWTH_PLACEMENT_ATTEMPTS_PER_NODE: 0, // Stop immediately after the node-count draw.
  };
  const saved = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  const population = runtimeState.softBodyPopulation;
  t.after(() => {
    Object.assign(config, saved);
    runtimeState.softBodyPopulation = population;
  });
  Object.assign(config, settings);
  const body = withRandomSource(mulberry32(17), () => new SoftBody(1, 100, 100));
  runtimeState.softBodyPopulation = [body];
  const genome = body.growthGenome;
  const stage = { ...genome, growthChancePerTick: 0.125, minEnergyRatioToGrow: 0.5 };
  genome.growthStages = [{ startAgeTicks: 50, endAgeTicks: 60, profile: stage }];
  genome.growthProgram = [{ op: 'GROW', chanceScale: 2, edgeType: 'rigid', cooldownScale: 2 }];
  body.absoluteAgeTicks = 60;
  body.growthCooldownRemaining = 0;
  body.currentMaxEnergy = 10;
  const patches = [];
  const apply = body._applyGrowthInstructionPatch;
  body._applyGrowthInstructionPatch = function (profile, patch) {
    const out = apply.call(this, profile, patch);
    patches.push(out);
    return out;
  };
  let draws = 0;
  const run = roll => withRandomSource(() => { draws++; return roll; }, () => body._attemptGrowthStep(1 / 60));
  body.creatureEnergy = 4;
  run(0);
  assert.equal(body.growthSuppressedByEnergy, 1);
  body.creatureEnergy = 5;
  runtimeState.softBodyPopulation.length = 100;
  run(0);
  assert.equal(body.growthSuppressedByPopulation, 1);
  assert.equal(draws, 0);
  runtimeState.softBodyPopulation.length = 1;
  run(0.25); // At the strict threshold, do not place.
  assert.equal(body.growthSuppressedByChanceRoll, 1);
  assert.equal(draws, 1);
  assert.equal(patches.length, 0);
  run(0.25 - Number.EPSILON);
  assert.equal(draws, 3);
  assert.equal(patches.length, 1);
  assert.equal(body.growthProgramState.opCounts.GROW, 4);
  assert.equal(body.growthSuppressedByPlacement, 1);
  assert.equal(patches[0].growthChancePerTick, 0.25);
  assert.equal(patches[0].growthCooldownTicks, stage.growthCooldownTicks * 2);
  assert.deepEqual(patches[0].edgeTypeWeights, stage.edgeTypeWeights.map(e => ({
    ...e, weight: e.weight * (e.type === 'rigid' ? 4 : 0.25),
  })));
});

test('growth registers normalize saved values and detach on writes across waits and jumps', () => {
  const body = Object.create(SoftBody.prototype);
  body.growthProgramState = { regs: ['3.9', -0, -Infinity, 100001, 7] };
  const genome = { growthProgram: [
    { op: 'WAIT', ticks: 1 }, { op: 'INC', reg: 0 }, { op: 'DEC', reg: 2 },
    { op: 'IF_REG_GOTO', reg: 0, gte: 4, line: 5 }, { op: 'GROW' }, { op: 'HALT' },
  ] };
  const next = () => body._executeGrowthProgramStep(genome, 1).reason;
  assert.equal(next(), 'wait_set');
  const before = body.growthProgramState.regs;
  assert.deepEqual(before, [3, 0, -100000, 100000]);
  assert.equal(next(), 'wait');
  assert.equal(next(), 'inc');
  assert.deepEqual(before, [3, 0, -100000, 100000]);
  assert.equal(next(), 'dec');
  assert.equal(next(), 'if_reg_goto_taken');
  assert.equal(next(), 'halt');
  assert.deepEqual(body.growthProgramState.regs, [4, 0, -100000, 100000]);
  assert.equal(body.growthProgramState.executed, 5);
  body.growthProgramState.regs = [1.9];
  assert.deepEqual(body._ensureGrowthProgramState(6).regs, [1, 0, 0, 0]);
});
