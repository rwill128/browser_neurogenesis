import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { groundAt } from '../../sim-server/public/full-sim/js/engine/land.mjs';

// Two 4× Tidelands founders without eyes or neural correction. The one
// plankton grain starts to the left, the one prey animal to the right.
// After placement the original actuators and world determine all motion.
async function trial({land=false,reserve=.5,stock=40,shell=.5,hungerBias=.5,mealValue=.5,preyExposure=.5,refill}) {
  const [seed,id,target,x,y] = land ? [22,19,120,2210,510] : [111,83,127,260,100];
  const w = await createBasin({seed,scale:4,controller:'adaptive',habitat:'tidelands',rules:218,gpu:false});
  try {
    const b = w.living.get(id), prey = w.living.get(target);
    function place(body, cx) {
      const c = body.getAveragePosition();
      body.translateBody(cx-c.x,y-c.y);
    }
    function setEnergy(body, energy) {
      body.creatureEnergy = energy;
      for (const p of body.massPoints) p.localReserve = energy/body.massPoints.length;
    }
    w.population.splice(0,w.population.length,b,prey);
    w.living.clear();
    w.living.set(id,b);
    w.living.set(target,prey);
    w.controls.food = 0;
    w.state.particles.length = 1;
    const grain = w.state.particles[0];
    grain.pos.x = x-54;
    grain.pos.y = y;
    grain.vel.x = grain.vel.y = 0;
    grain.planktonEnergy = stock;
    place(b,x);
    place(prey,x+54);
    setEnergy(b,reserve*b.currentMaxEnergy);
    setEnergy(prey,prey.massPoints.length*20);
    for (const p of prey.massPoints) p.shell = shell;

    // Equal approach strengths. Silence other steering and the resting
    // stroke so that either direction must come from a feeding request.
    Object.assign(b.motionGene,{
      foodSense:1,foodApproach:1,foodCross:.5,foodLead:.5,
      preySense:1,preyApproach:1,preyCross:.5,preyLead:.5,
      spacingSense:0,waterSense:0,landSense:0,sunSense:0,
      drive:0,pulse:0,touch:.5,jetOffset:.5,motionGain:.5,
      gradientDrive:.5,depthDrive:.5,trendDrive:.5,
      mealBias:.5,hungerBias,mealValue,preyExposure,
    });
    assert.equal(b.numEyeNodes,0);
    assert.equal(b.modulation.gene.enabled,false);
    assert.equal(land ? b.numJetNodes+b.numSwimmerNodes : b.numFootNodes,0);
    const samples = [];
    w.state.spatialGrid.watchAppetite = (body,s) => {
      if (body===b && s) samples.push({...s});
    };
    function travel(end) {
      const start = b.getAveragePosition().x;
      samples.length = 0;
      while (w.tick<end) {
        w.step();
        assert.ok(b.massPoints.every(p=>groundAt(w.fluid,p.pos.x,p.pos.y)===Number(land)));
      }
      assert.ok(w.living.has(id) && w.living.has(target));
      assert.ok((land ? b.energyCostFromFootNodes : b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes)>0);
      assert.ok(samples.length>=4 && samples.every(s=>s.preyId===target && !s.seed));
      return {first:samples[0], dx:b.getAveragePosition().x-start};
    }
    const before = travel(24);
    if (refill===undefined) return before;
    if (refill) setEnergy(b,.85*b.currentMaxEnergy);
    return {before,after:travel(64)};
  } finally { w.dispose(); }
}

test('replenishing the same walker reverses its choice and its travel while the control keeps approaching prey', async () => {
  const options = {land:true,reserve:.35,hungerBias:1};
  const fed = await trial({...options,refill:true});
  const control = await trial({...options,refill:false});
  assert.deepEqual(fed.before,control.before);
  assert.ok(fed.before.first.preyShare>.6 && fed.before.dx>1);
  assert.ok(control.after.first.preyShare>.6 && control.after.dx>4);
  assert.ok(fed.after.first.preyShare<.3 && fed.after.dx< -6);
  assert.equal(fed.after.first.foodValue,control.after.first.foodValue);
  assert.equal(fed.after.first.preyValue,control.after.first.preyValue);
  assert.equal(fed.after.first.exposure,control.after.first.exposure);

  const reversed = await trial({...options,hungerBias:0});
  assert.equal(reversed.first.hunger,fed.before.first.hunger);
  assert.ok(reversed.first.preyShare<.4 && reversed.dx< -2);
});

test('changing only the stock of the same grain reverses swimming direction', async () => {
  const lean = await trial({stock:1,mealValue:1});
  const rich = await trial({stock:250,mealValue:1});
  assert.equal(lean.first.preyValue,rich.first.preyValue);
  assert.ok(lean.first.foodValue<lean.first.preyValue && rich.first.foodValue>rich.first.preyValue);
  assert.ok(lean.first.preyShare>.5 && lean.dx>1);
  assert.ok(rich.first.preyShare<.5 && rich.dx< -3);
});

test('the same swimmer turns toward unprotected tissue and away from a full shell', async () => {
  const bare = await trial({shell:0,preyExposure:1});
  const coated = await trial({shell:1,preyExposure:1});
  assert.equal(bare.first.exposure,1);
  assert.equal(coated.first.exposure,0);
  assert.equal(bare.first.preyValue,coated.first.preyValue);
  assert.ok(bare.first.preyShare>.8 && bare.dx>5);
  assert.ok(coated.first.preyShare<.2 && coated.dx< -5);
});
