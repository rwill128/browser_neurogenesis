import test from 'node:test';
import assert from 'node:assert/strict';
import { PREY_SENSE_RULES, seedMotion, inheritMotion, validMotion } from '../../sim-server/public/full-sim/js/classes/motionGene.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';

const mid = () => .5;
const keys = ['preySense','preyApproach','preyCross','preyLead'];
function withoutPrey({preySense, preyApproach, preyCross, preyLead, ...rest}) {
  return rest;
}

test('prey steering can segregate from food steering and carry silent responses', () => {
  const food = mulberry32(17), prey = mulberry32(18);
  const switches = [0,0,0,0], silent = [];
  let directed = 0;
  for (let i = 0; i < 2000; i++) {
    const g = seedMotion(mid,mid,mid,mid,food,prey);
    assert.ok(validMotion(g,null,210));
    switches[2*g.foodSense+g.preySense]++;
    if (!g.preySense) silent.push(g);
    if (g.preyApproach >= .85 && Math.abs(g.preyCross-.5) <= .08 &&
        g.preyLead >= .6 && g.preyLead <= .8) directed++;
  }
  assert.ok(switches.every(n => n > 0));
  assert.ok(silent.length > 300 && silent.length < 500);
  assert.ok(directed > 1500 && directed < 1700);
  for (const key of keys.slice(1)) {
    assert.ok(silent.some(g => g[key] < .5));
    assert.ok(silent.some(g => g[key] > .5));
  }
});

test('pollen can supply a single prey locus, mutations flip the switch and bound the other weights', () => {
  const a = {...seedMotion(mid,mid,mid,mid,mid,mid), preySense:0, preyApproach:0, preyCross:.5, preyLead:1};
  const b = {...a, preySense:1, preyApproach:1, preyCross:0, preyLead:0, foodSense:0};
  for (const [i,key] of keys.entries()) {
    let j=0;
    const child = inheritMotion(a,b,0,mid,mid,() => j++ === i ? 0 : .9);
    assert.deepEqual(child,{...a,[key]:b[key]});
  }
  const draws = [0, 0, 0,.75, 0,.75,.25, 0,.75,0];
  const changed = inheritMotion(a,null,1,mid,mid,() => draws.shift());
  assert.deepEqual(keys.map(k => changed[k]),[1,0,.59,1]);
  assert.equal(inheritMotion(changed,null,1,mid,mid,mid).preySense,0);
});

test('R210 requires all four prey loci for a body and matching pollen, R209 rejects them', () => {
  assert.equal(PREY_SENSE_RULES,210);
  const g = seedMotion(mid,mid,mid,mid,mid,mid);
  assert.ok(validMotion(g,{...g},210) && validMotion(g));
  assert.ok(!validMotion(g,null,209) && !validMotion(withoutPrey(g),null,210));
  for (const key of keys) {
    const partial = {...g};
    delete partial[key];
    assert.ok(!validMotion(partial,null,210) && !validMotion(partial));
    assert.ok(!validMotion(g,{...g,[key]:0},210));
    for (const value of [-.001,1.001,NaN,Infinity,true])
      assert.ok(!validMotion({...g,[key]:value},null,210));
  }
  assert.ok(!validMotion({...g,preySense:.5},null,210));
});

for (const controller of ['adaptive','genetic'])
test(controller+' prey genes survive saves without shifting body, food or other birth draws', async t => {
  const options = {gpu:false, seed:1321, controller};
  const old = await createBasin({...options, rules:209});
  t.after(() => old.dispose());
  const next = await createBasin({...options, rules:210});
  t.after(() => next.dispose());
  assert.equal(old.population.length,next.population.length);
  for (const b of next.population) {
    const prior = old.living.get(b.id);
    assert.deepEqual(withoutPrey(b.motionGene),prior.motionGene);
    assert.deepEqual(b.blueprintPoints,prior.blueprintPoints);
  }
  const {reproduce,fertilize} = organismDraws(17);
  for (const channel of [reproduce,fertilize]) {
    function birth(w) {
      const [a,b] = w.population, child = {};
      const draw = channel(a.id,123);
      w.dispersal.inherit(child,a,channel === fertilize ? b : null,draw);
      return {gene:child.motionGene, next:[draw.motion(),draw.motion.food(),draw(),draw.recycling()]};
    }
    const current = birth(next);
    assert.deepEqual(current,birth(next));
    assert.deepEqual({...current,gene:withoutPrey(current.gene)},birth(old));
  }
  const copy = await loadFrames(checkpointFrames(next),undefined,{gpu:false});
  t.after(() => copy.dispose());
  assert.deepEqual(copy.population.map(b => b.motionGene),next.population.map(b => b.motionGene));
  copy.population[0].motionGene.preySense = .5;
  await assert.rejects(loadFrames(checkpointFrames(copy),undefined,{gpu:false}),/Invalid/);
});
