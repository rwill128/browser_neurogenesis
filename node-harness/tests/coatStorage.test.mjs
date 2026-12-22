import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { LOCAL_COAT_RULES as rules } from '../../sim-server/public/full-sim/js/classes/surfaceGenes.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, decodeGamete, encodeBody, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const targets = points => points.map(p => p.coatTarget);
async function world(t, opts = {}) {
  const w = await createBasin({ rules, seed:11, habitat:'archipelago', scale:1, gpu:false, controller:'adaptive', ...opts });
  t.after(() => w.dispose());
  return w;
}
async function resume(t,w) {
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu:false });
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  return copy;
}
async function reject(w) {
  for (const captureReview of [undefined, v => v.tick])
    await assert.rejects(loadFrames(checkpointFrames(w), undefined, { gpu:false, captureReview }), /Invalid/);
}

test('coating targets are versioned, bounded and tied to individual sites with or without a header', async t => {
  const old = await world(t,{rules:rules-1}), prev = old.population[4];
  assert.ok([...prev.massPoints,...prev.blueprintPoints].every(p => !Object.hasOwn(p,'coatTarget')));
  await resume(t,old);
  assert.throws(() => decodeBody(encodeBody(prev),old.state,rules), /Invalid/);
  const w = await world(t), b = w.population[4], p = b.massPoints[2];
  const site = b.blueprintPoints.find(q => q.policyLocus === p.policyOrigin);
  const read = r => decodeBody(encodeBody(b),w.state,r);
  assert.throws(() => read(rules-1), /Invalid/);
  for (const version of [undefined,rules]) {
    for (const n of [0,.25,1]) {
      site.coatTarget = p.coatTarget = n;
      assert.deepEqual(encodeBody(read(version)),encodeBody(b));
    }
    for (const n of [-.01,1.01,NaN,Infinity,'0',false,null,undefined]) {
      site.coatTarget = p.coatTarget = n;
      assert.throws(() => read(version), /Invalid/);
    }
    site.coatTarget = 1;
    p.coatTarget = 0;
    assert.throws(() => read(version), /Invalid/);
    p.coatTarget = 1;
    for (const owner of [p,site]) {
      delete owner.coatTarget;
      assert.throws(() => read(version), /Invalid/);
      owner.coatTarget = 1;
    }
    b.surfaceGenes.coatTarget = .25;
    assert.throws(() => read(version), /Invalid/);
    delete b.surfaceGenes.coatTarget;
  }
});

test('pollen transfers one matching coat target through a dormant seed without transferring shell material', async t => {
  const w = await world(t);
  w.controls.mutation = 0;
  for (const id of [7,3]) {
    const b = w.living.get(id);
    // One shared locus. Pollen carries a full coat target and the seed parent is bare.
    b.massPoints[0].policyOrigin = b.blueprintPoints[0].policyLocus = 'locus/3/0';
    for (const [i,p] of b.massPoints.entries()) p.coatTarget = b.blueprintPoints[i].coatTarget = Number(id === 7);
    Object.assign(b.dispersalGenes,{ affinity:.3, allocation:Number(id === 7), mobilization:1 });
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65 * b.effectiveReproductionCooldown);
  }
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind,'pollen');
  Object.assign(grain,{ ...w.living.get(3).massPoints[1].pos, vx:0, vy:0 });
  const donor = grain.donor, site = donor.genome.blueprintPoints[0];
  delete site.coatTarget;
  for (const r of [rules,undefined]) assert.throws(() => decodeGamete(encodeGamete(donor),r), /Invalid/);
  site.coatTarget = 0;
  await reject(w); // In range but differs from the living donor.
  site.coatTarget = 1;
  const copy = await resume(t,w);
  copy.step();
  const cold = await resume(t,copy), [seed] = copy.dispersal.motes;
  assert.equal(seed.kind,'seed');
  assert.equal(typeof Object.getOwnPropertyDescriptor(cold.dispersal.motes[0],'embryo').get,'function');
  const embryo = seed.embryo;
  const expected = embryo.massPoints.map((_,i) => Number(i === 0));
  assert.deepEqual(targets(embryo.massPoints),expected);
  assert.ok(embryo.massPoints.every(p => !p.shell));
  seed.coatTarget = 1;
  await reject(copy);
  delete seed.coatTarget;
  embryo.massPoints[0].coatTarget = 0;
  await reject(copy);
  embryo.massPoints[0].coatTarget = 1;
  for (const x of [copy,cold]) {
    Object.assign(x.dispersal.motes[0],{x:165,y:315,vx:0,vy:0,readyAt:0,settleAt:0,leaving:null});
    x.state.lightField.fill(1);
    x.state.nutrientField.fill(1);
    x.step();
    const child = x.population.at(-1);
    assert.deepEqual([child.parentBodyId,child.pollenParentId],[3,7]);
    assert.deepEqual(targets(child.blueprintPoints),expected);
    assert.deepEqual(targets(child.massPoints),expected);
  }
  assert.equal(await digest(copy),await digest(cold));
});

test('a severed postnatal bud regrows with its own target and must rebuild its coating after a save', async t => {
  const w = await world(t,{seed:6,habitat:'basin'});
  while (w.tick < 43) w.step();
  const b = w.living.get(19), {point,rods} = b.maturation.active;
  assert.match(point.policyOrigin,/^dev\//);
  point.coatTarget = .75;
  point.shell = .5;
  const s = rods[0].s;
  s.fray = .999;
  s.p2.pos.x += .015 * (s.p2.pos.x - s.p1.pos.x);
  s.p2.pos.y += .015 * (s.p2.pos.y - s.p1.pos.y);
  w.step();
  const {traits} = b.regeneration.jobs[0].bud.recipe;
  assert.equal(traits.pop(),.75);
  for (const r of [undefined,rules]) {
    const read = () => decodeBody(encodeBody(b),w.state,r);
    assert.throws(read,/Invalid/);
    traits.push(1.01);
    assert.throws(read,/Invalid/);
    traits.pop();
  }
  traits.push(.75);
  const copy = await resume(t,w);
  while (w.tick < 180 && b.regeneration) { w.step(); copy.step(); }
  const fresh = copy.living.get(19).maturation.active.point;
  assert.equal(fresh.policyOrigin,point.policyOrigin);
  assert.equal(fresh.coatTarget,.75);
  assert.equal(fresh.shell ?? 0,0);
  assert.equal(await digest(copy),await digest(w));
});
