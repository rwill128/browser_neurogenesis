import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { severSpring } from '../../sim-server/public/full-sim/js/engine/sever.mjs';
import { rememberCut, tryRegeneration } from '../../sim-server/public/full-sim/js/engine/regeneration.mjs';
import { bodyFields, bodyPrefix } from '../../sim-server/public/full-sim/js/classes/bodySlots.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-9, a+' != '+b);
const strand = s => {
  assert.equal(s.isRigid,false);
  s.fray = .999;
  s.p2.pos.x += .015*(s.p2.pos.x-s.p1.pos.x);
  s.p2.pos.y += .015*(s.p2.pos.y-s.p1.pos.y);
};

async function basin(t, controller='adaptive') {
  const w = await createBasin({gpu:false, habitat:'basin', seed:6, scale:1, controller, rules:169});
  t.after(()=>w.dispose());
  return w;
}
async function copy(t,w) {
  const restored = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  assert.equal(await digest(w),await digest(restored));
  return restored;
}

// Direct cut for tests of eligibility and pricing without moving neighbors.
function cut(w,b,s) {
  const cfg = w.fluid.config;
  b.creatureEnergy = b.currentMaxEnergy;
  const loss = severSpring(b,s,w.state,cfg);
  rememberCut(b,s,loss.removed,loss.lostSprings,cfg);
  const space = w.state.spatialGrid.growthSpace = createBirthSpace(cfg);
  const index = buildReproductionIndex(w.population,w.population,cfg);
  space.clearLiveLinks = (...args)=>index.isBudClear(...args);
  const repair = reefs => {
    b.regeneration.ready = 0;
    return withRandomSource(mulberry32(17),()=>tryRegeneration(b,cfg,reefs));
  };
  return {loss,repair,space};
}

test('regrowth needs energy at the exact stump, an open site, a free growth slot and time',async t=>{
  const w = await basin(t);
  const b = w.living.get(0), s = b.springs[1], stub = s.p1;
  const layout = Reflect.ownKeys(b);
  const {loss,repair,space} = cut(w,b,s);
  assert.deepEqual(Reflect.ownKeys(b),layout);
  assert.ok(bodyFields(b).includes('regeneration'));
  const bytes = encodeBody(b);
  const restored = decodeBody(bytes,w.state,169);
  assert.ok(bodyPrefix(bodyFields(restored)) > 0);
  assert.deepEqual(Reflect.ownKeys(restored),layout);
  assert.deepEqual(encodeBody(restored),bytes);
  assert.equal(loss.removed.size,1);
  const stock = b.creatureEnergy, local = stub.localReserve;
  const count = b.massPoints.length, blueprint = structuredClone(b.blueprintPoints);
  assert.ok(b.regeneration.ready > b.absoluteAgeTicks);
  assert.equal(tryRegeneration(b,w.fluid.config),false);
  b.growthCooldownRemaining = 1;
  assert.equal(repair(),false);
  b.growthCooldownRemaining = 0;
  stub.localReserve = 0;
  assert.equal(repair(),false);
  stub.localReserve = local;
  b.creatureEnergy = 1;
  assert.equal(repair(),false);
  b.creatureEnergy = stock;
  const clear = space.clearLiveLinks;
  space.clearLiveLinks = ()=>false;
  assert.equal(repair(),false);
  space.clearLiveLinks = clear;
  assert.equal(repair({visible:()=>[{...s.p2.pos,radius:2}]}),false);
  assert.equal(b.massPoints.length,count);
  assert.equal(b.creatureEnergy,stock);
  assert.equal(stub.localReserve,local);
  assert.equal(b.totalGrowthEnergySpent,0);
  assert.ok(!b.maturation);
  assert.ok(repair());
  const p = b.massPoints.at(-1), price = b.totalGrowthEnergySpent;
  assert.ok(price > 0);
  near(price,stock-b.creatureEnergy);
  near(price,local-stub.localReserve);
  near(price,b.autonomousInvestment);
  near(price/2,p.tissueEnergy);
  assert.equal(p.localReserve,0);
  assert.equal(p.ageTicks,0);
  assert.ok(p.radius < s.p2.radius);
  assert.equal(p.policyOrigin,s.p2.policyOrigin);
  assert.notEqual(p,s.p2);
  assert.equal(b.maturation.active.rods[0].end,s.restLength);
  assert.equal(b.regeneration,undefined);
  assert.deepEqual(Reflect.ownKeys(b),layout);
  assert.ok(!bodyFields(b).includes('regeneration'));
  assert.deepEqual(b.blueprintPoints,blueprint);
  decodeBody(encodeBody(b),w.state,169);
});

test('a redundant strut must fit its old span, clear live meshes and be paid by both endpoints',async t=>{
  const w = await basin(t);
  const b = w.living.get(0), s = b.springs.at(-1);
  const {loss,repair,space} = cut(w,b,s);
  assert.equal(loss.removed.size,0);
  const n = b.massPoints.length, stock = b.creatureEnergy, [a,before] = [s.p1,s.p2].map(p=>p.tissueEnergy??0);
  const x = s.p1.pos.x;
  s.p1.pos.x += 40;
  assert.equal(repair(),false);
  s.p1.pos.x = x;
  const clear = space.clearNewLinks;
  space.clearNewLinks = ()=>false;
  assert.equal(repair(),false);
  space.clearNewLinks = clear;
  s.p2.localReserve = 0;
  assert.equal(repair(),false);
  s.p1.localReserve = s.p2.localReserve = 100;
  assert.equal(b.creatureEnergy,stock);
  assert.ok(repair());
  const price = stock - b.creatureEnergy;
  assert.ok(price > 0);
  near(100-s.p1.localReserve,price/2);
  near(100-s.p2.localReserve,price/2);
  near(s.p1.tissueEnergy-a,price/4);
  near(s.p2.tissueEnergy-before,price/4);
  assert.equal(b.massPoints.length,n);
  assert.ok(!b.maturation && !b.regeneration);
  assert.equal(b.springs.at(-1).restLength,s.restLength);
  assert.equal(b.springs.at(-1).fray,undefined);
  decodeBody(encodeBody(b),w.state,169);
});

test('a lone survivor restores a second site without a phantom axis, bend, receipt or live stock',async t=>{
  const w = await basin(t);
  const b = w.living.get(0);
  const pair = b.springs[1];
  for (const p of b.massPoints) if (p!==pair.p1 && p!==pair.p2) p.maxAgeTicks = 1;
  w.step();
  assert.equal(b.massPoints.length,2);
  const {repair} = cut(w,b,pair);
  assert.equal(b.massPoints.length,1);
  assert.ok(!b.regeneration.jobs[0].bud.axis);
  assert.ok(repair());
  assert.equal(b.massPoints.length,2);
  assert.equal(b.springs.length,1);
  assert.equal(b.maturation.pending.length,0);
  assert.ok(!b.bends);
  const restored = decodeBody(encodeBody(b),w.state,169);
  assert.equal(restored.maturation.active.point,restored.massPoints[1]);
  assert.equal(restored.maturation.active.rods[0].s,restored.springs[0]);
});

test('a two-cell arm returns from the base outwards and a neural save retains the same controller',async t=>{
  const w = await basin(t,'neural');
  const b = w.living.get(0);
  const lost = b.massPoints.slice(5,7), brain = b.brain.brainNode;
  const purchases = [];
  w.state.spatialGrid.observeRegeneration = (body,s,added,price)=>{
    if (body===b) purchases.push({point:s.p2, added, price});
  };
  strand(b.springs[4]);
  b.creatureEnergy = b.currentMaxEnergy;
  w.step();
  assert.deepEqual(b.regeneration.jobs.map(j=>j.b),lost.map(p=>p.policyOrigin));
  assert.ok(lost.every(p=>p.detached && !b.massPoints.includes(p)));
  const resumed = await copy(t,w);
  while (w.tick < 180 && b.regeneration) { w.step(); resumed.step(); }
  assert.equal(purchases.length,2);
  assert.ok(purchases.every(x=>x.added && x.price>0));
  assert.deepEqual(purchases.map(x=>x.point.policyOrigin),lost.map(p=>p.policyOrigin));
  assert.deepEqual(purchases.map(x=>x.point.nodeType),lost.map(p=>p.nodeType));
  assert.equal(b.brain.brainNode,brain);
  assert.equal(await digest(w),await digest(resumed));
});

test('a growing postnatal tip cut under tension regains its own material, mature target and motor address',async t=>{
  const w = await basin(t);
  while (w.tick < 43) w.step();
  const b = w.living.get(19);
  const {point,rods,grownRadius,grownMass} = b.maturation.active;
  assert.equal(rods.length,1);
  assert.match(point.policyOrigin,/^dev\//);
  strand(rods[0].s);
  w.step();
  const job = b.regeneration.jobs[0];
  assert.equal(job.b,point.policyOrigin);
  assert.equal(job.length,rods[0].end);
  assert.equal(job.bud.recipe.radius,grownRadius);
  assert.equal(job.bud.recipe.mass,grownMass);
  const read = (rules=169)=>decodeBody(encodeBody(b),w.state,rules);
  assert.throws(()=>read(168),/Invalid/);
  for (const [target,key,bad] of [[job,'length',-5],[job.bud,'turn',20],
      [job.bud.recipe,'mass',-1],[job,'b',b.massPoints[0].policyOrigin],
      [job.bud.recipe.traits,0,50],[job.bud.recipe,'nodeType',91]]) {
    const old = target[key];
    target[key] = bad;
    assert.throws(()=>read(),/Invalid/);
    target[key] = old;
  }
  const resumed = await copy(t,w);
  while (w.tick < 180 && b.regeneration) { w.step(); resumed.step(); }
  const active = b.maturation.active;
  assert.notEqual(active.point,point);
  assert.equal(active.point.policyOrigin,point.policyOrigin);
  assert.equal(active.point.nodeType,point.nodeType);
  assert.equal(active.point.fangAngle,point.fangAngle);
  assert.equal(active.grownMass,grownMass);
  assert.equal(active.grownRadius,grownRadius);
  assert.equal(active.rods[0].end,rods[0].end);
  assert.equal(await digest(w),await digest(resumed));
});

test('recutting the first bud charges twice, never doubles its dependent branch or resets its clocks for free', async t=>{
  const w = await basin(t);
  const b = w.living.get(0);
  const origins = b.massPoints.slice(5,7).map(p=>p.policyOrigin);
  const {repair} = cut(w,b,b.springs[4]);
  assert.equal(repair(),true);
  const first = b.maturation.active, cost = b.totalGrowthEnergySpent;
  assert.equal(b.regeneration.jobs.length,1);
  assert.equal(first.point.policyOrigin,origins[0]);
  strand(first.rods[0].s);
  w.step();
  assert.equal(first.point.detached,true);
  assert.equal(first.point.tissueEnergy,0);
  assert.deepEqual(b.regeneration.jobs.map(j=>j.b),origins);
  assert.equal(b.regeneration.jobs[0].length,first.rods[0].end);
  const read = ()=>decodeBody(encodeBody(b),w.state,169);
  read();
  b.regeneration.jobs.push(b.regeneration.jobs[0]);
  assert.throws(()=>read(),/Invalid/);
  b.regeneration.jobs.pop();
  const resumed = await copy(t,w);
  while (w.tick < 220 && b.regeneration) {w.step();resumed.step();}
  assert.ok(!b.regeneration);
  assert.ok(b.totalGrowthEnergySpent >= 2*cost);
  for (const origin of origins) assert.equal(b.massPoints.filter(p=>p.policyOrigin===origin).length,1);
  assert.equal(await digest(w),await digest(resumed));
});
