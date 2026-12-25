import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOD_SENSE_RULES, seedMotion, inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createDispersal } from '../../sim-server/public/observatory/dispersal.mjs';

const mid = () => .5;
const make = food => seedMotion(mid, mid, mid, mid, food);
const keys = ['foodSense', 'foodApproach', 'foodCross', 'foodLead'];
const traits = gene => keys.map(k => gene[k]);

test('founders vary their food response even when the circuit starts disabled', () => {
  const food = mulberry32(1321);
  let enabled = 0, directed = 0;
  const silent = [];
  for (let i = 0; i < 2000; i++) {
    const g = make(food);
    assert.ok(validMotion(g, null, FOOD_SENSE_RULES));
    enabled += g.foodSense;
    if (!g.foodSense) silent.push(g);
    if (g.foodApproach >= .85 && Math.abs(g.foodCross - .5) <= .08 &&
        g.foodLead >= .6 && g.foodLead <= .8) directed++;
  }
  assert.ok(enabled > 1500 && enabled < 1700);
  assert.ok(directed > 1500 && directed < 1700);
  for (const key of keys.slice(1)) {
    assert.ok(silent.some(g => g[key] < .5));
    assert.ok(silent.some(g => g[key] > .5));
  }
});

test('the switch flips, continuous loci clamp, and pollen can supply each one separately', () => {
  const a = {...make(mid), foodSense:0, foodApproach:0, foodCross:.5, foodLead:1};
  const b = {...a, foodSense:1, foodApproach:1, foodCross:0, foodLead:0};
  const copy = inheritMotion(a, null, 0, mid, () => assert.fail('unnecessary mutation draw'));
  assert.deepEqual(copy, a);
  assert.notEqual(copy, a);
  for (let i = 0; i < keys.length; i++) {
    let j = 0;
    const child = inheritMotion(a, b, 0, mid, () => j++ === i ? 0 : .9);
    assert.deepEqual(child, {...a, [keys[i]]:b[keys[i]]});
  }
  const draws = [0, 0, 0, .75, 0, .75, .25, 0, .75, 0];
  const changed = inheritMotion(a, null, 1, mid, () => draws.shift());
  assert.deepEqual(traits(changed), [1, 0, .59, 1]);
  assert.equal(inheritMotion(changed, null, 1, mid, mid).foodSense, 0);
});

test('R207 requires all four food loci in bodies and matching pollen, R206 keeps the old shape', () => {
  const old = make(), gene = make(mid);
  assert.equal(FOOD_SENSE_RULES, 207);
  assert.ok(validMotion(old, null, 206) && validMotion(old));
  assert.ok(validMotion(gene, {...gene}, 207) && validMotion(gene));
  assert.ok(!validMotion(old, null, 207) && !validMotion(gene, null, 206));
  for (const key of keys) {
    const partial = {...gene};
    delete partial[key];
    assert.ok(!validMotion(partial, null, 207) && !validMotion(partial));
    assert.ok(!validMotion(gene, {...gene, [key]:0}, 207));
    for (const value of [-.001, 1.001, NaN, Infinity, true])
      assert.ok(!validMotion({...gene, [key]:value}, null, 207));
  }
  assert.ok(!validMotion({...gene, foodSense:.5}, null, 207));
});

// Exercise the founder and inheritance paths without stepping a world.
function stock(rules, adaptive) {
  const bodies = [0,1,2].map(id => ({id, massPoints:[], brain:{initialize(){}}}));
  const state = {softBodyPopulation:bodies, simulationStep:1, fluidField:{}};
  const config = {EVOLUTION_RULES:rules, EXPLORATION_SEED:17, MUTATION_RATE_PERCENT:.1,
    GLOBAL_MUTATION_RATE_MODIFIER:1, GRID_COLS:1, GRID_ROWS:1, GRID_CELL_SIZE:64,
    WORLD_WIDTH:64, WORLD_HEIGHT:64, CREATURE_POPULATION_CEILING:10};
  const rng = mulberry32(37);
  const system = createDispersal({state, config, rng, genetic:!adaptive, adaptive});
  return {bodies, system, rng};
}

test('food genetics preserve unrelated founder and birth draws across rules, including fertilization', () => {
  for (const adaptive of [false,true]) {
    const old = stock(206, adaptive), current = stock(207, adaptive);
    assert.equal(old.rng(), current.rng());
    for (const b of current.bodies) {
      const {foodSense, foodApproach, foodCross, foodLead, ...rest} = b.motionGene;
      assert.ok(validMotion(b.motionGene, null, 207));
      assert.deepEqual(rest, old.bodies[b.id].motionGene);
      assert.deepEqual(b.surfaceGenes, old.bodies[b.id].surfaceGenes);
      assert.deepEqual(b.dispersalGenes, old.bodies[b.id].dispersalGenes);
    }
    const {reproduce, fertilize} = organismDraws(17);
    for (const channel of [reproduce, fertilize]) {
      const [a,b] = current.bodies, donor = channel === fertilize ? b : null;
      const draw = channel(a.id, 123);
      const child = {};
      current.system.inherit(child, a, donor, draw);
      const after = [draw.motion(), draw.motion.food(), draw(), draw.recycling()];
      const replay = channel(a.id, 123);
      assert.deepEqual(child.motionGene, inheritMotion(a.motionGene, donor?.motionGene, .1, replay.motion));
      assert.deepEqual(after.slice(0,2), [replay.motion(),replay.motion.food()]);
      const baseline = channel(a.id, 123);
      old.system.inherit({}, old.bodies[0], donor && old.bodies[1], baseline);
      assert.deepEqual([after[0],after[2],after[3]], [baseline.motion(), baseline(), baseline.recycling()]);
    }
  }
});
