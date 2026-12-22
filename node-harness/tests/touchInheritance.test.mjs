import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { TOUCH_RULES as rules, expressedTouch, mutateTouchBias } from '../../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import { compactOrigin } from '../../sim-server/public/full-sim/js/engine/materialIdentity.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const biases = rows => rows.map(p => p.touchBias);
const paint = (b, value) => {
  for (const p of b.massPoints) {
    const site = b.blueprintPoints.find(q => q.policyLocus === p.policyOrigin);
    site.touchBias = p.touchBias = value;
  }
};
async function basin(t, options = {}) {
  const w = await createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago',
    controller: 'adaptive', gpu: false, ...options });
  t.after(() => w.dispose());
  return w;
}
function prepareBirth(b) {
  b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
  b.creatureEnergy = b.currentMaxEnergy;
  b.canReproduce = true;
}
function preparePollen(w, donor, parent) {
  for (const id of [donor,parent]) {
    const b = w.living.get(id);
    Object.assign(b.dispersalGenes, {affinity:.3, allocation:Number(id===donor), mobilization:1});
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = Math.floor(.65*b.effectiveReproductionCooldown);
  }
}
async function copy(t, w) {
  const restored = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), await digest(w));
  return restored;
}
async function invalid(w) {
  for (const captureReview of [undefined, v => v.tick])
    await assert.rejects(loadFrames(checkpointFrames(w), undefined, {gpu: false, captureReview}), /Invalid/);
}

test('touch changes are additive inside the limits and mutation cannot consume another birth stream', () => {
  assert.equal(expressedTouch(-0, 0), -0);
  for (const base of [-1, -.375, 0, .375, 1]) {
    assert.equal(expressedTouch(base), base);
    assert.equal(expressedTouch(base, 1), 1);
    assert.equal(expressedTouch(base, -1), -1);
    if (Math.abs(base) < 1) {
      assert.equal(expressedTouch(base, .125), base + .25);
      assert.equal(expressedTouch(base, -.125), base - .25);
    }
  }
  const body = { blueprintPoints: [0, .9, -.9, .5].map(touchBias => ({touchBias})) };
  body.massPoints = structuredClone(body.blueprintPoints);
  mutateTouchBias(body, 0, () => assert.fail('mutation disabled'));
  const seq = [.04, .75, .1, 0, .75, .099, 0, .25, 0, .5];
  mutateTouchBias(body, 1.5, () => { assert.ok(seq.length); return seq.shift(); });
  assert.deepEqual(biases(body.massPoints), [.12, 1, -1, .5]);
  assert.deepEqual(body.massPoints, body.blueprintPoints);
  assert.equal(seq.length, 0);
  const channels = organismDraws(131);
  const rest = draw => [draw(), ...Object.keys(draw).filter(k => k !== 'touchBias').map(k => draw[k]())];
  const first = new Set();
  for (const channel of [channels.reproduce, channels.fertilize]) {
    const draw = channel(57, 102), start = draw.touchBias();
    first.add(start);
    mutateTouchBias(body, 3, draw.touchBias);
    const next = rest(draw);
    const again = channel(57, 102);
    assert.equal(again.touchBias(), start);
    assert.deepEqual(rest(again), next);
  }
  assert.equal(first.size, 2);
});

test('R167 and R168 can resume together, with neutral founders and independent sibling mutations', async t => {
  const old = await basin(t, {seed:14, rules:rules-1}), w = await basin(t, {seed:14});
  assert.equal(old.checkpoint.rng.getState(), w.checkpoint.rng.getState());
  for (const b of w.population) {
    const before = old.living.get(b.id);
    assert.deepEqual(b.blueprintPoints.map(({touchBias,...p})=>{
      assert.equal(touchBias, 0);
      return p;
    }), before.blueprintPoints);
    assert.ok(before.massPoints.every(p => !Object.hasOwn(p, 'touchBias')));
    assert.ok(b.massPoints.every(p => p.touchBias === 0));
    prepareBirth(before);
    prepareBirth(b);
  }
  assert.throws(() => decodeBody(encodeBody(w.population[1]), w.state, rules-1), /Invalid/);
  assert.throws(() => decodeBody(encodeBody(old.population[1]), old.state, rules), /Invalid/);
  old.step();
  w.step();
  const births = w.population.filter(b => b.generation === 1 && b.pollenParentId == null);
  const draws = new Map();
  let changed = 0;
  for (const b of births) {
    const id = b.parentBodyId;
    if (!draws.has(id)) draws.set(id, organismDraws(w.seed).reproduce(id, w.tick).touchBias);
    const draw = draws.get(id);
    const expected = b.blueprintPoints.map(() => draw() < .08/3 ? (2*draw()-1)*(draw()<.1 ? 1 : .24) : 0);
    changed += expected.filter(x=>x!==0).length;
    assert.deepEqual(biases(b.blueprintPoints), expected);
    assert.deepEqual(biases(b.massPoints), expected);
    assert.deepEqual(b.blueprintPoints.map(({touchBias,...p})=>p), old.living.get(b.id).blueprintPoints);
    assert.ok(w.living.get(id).blueprintPoints.every(p => p.touchBias === 0));
  }
  assert.ok(changed > 0 && draws.size < births.length);
  const older = await copy(t, old), newer = await copy(t, w);
  for (const x of [old,w,older,newer]) x.step();
  assert.equal(await digest(older), await digest(old));
  assert.equal(await digest(newer), await digest(w));
});

test('direct births keep different biases on neighboring sites under each controller', async t => {
  for (const controller of ['adaptive', 'genetic', 'neural']) {
    const w = await basin(t, {seed:14, controller});
    w.controls.mutation = 0;
    for (const b of w.population) {
      prepareBirth(b);
      for (const [i, p] of b.massPoints.entries())
        p.touchBias = b.blueprintPoints[i].touchBias = ((i % 3) - 1) * .8;
    }
    w.step();
    const resumed = await copy(t, w);
    const births = resumed.population.filter(b => b.generation === 1 && b.pollenParentId == null);
    assert.ok(births.length);
    for (const b of births) {
      const plan = resumed.living.get(b.parentBodyId).blueprintPoints;
      assert.deepEqual(biases(b.blueprintPoints), biases(plan));
      assert.deepEqual(biases(b.massPoints), biases(plan));
    }
  }
});

test('a shared locus carries the pollen allele through cold donor, embryo and germination', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const id of [7,3]) {
    const b = w.living.get(id);
    paint(b, id === 7 ? .7 : -.3);
    // Give this pair one homologous organ. The rest of the frame is unrelated.
    b.massPoints[0].policyOrigin = b.blueprintPoints[0].policyLocus = 'locus/3/0';
  }
  preparePollen(w,7,3);
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind, 'pollen');
  Object.assign(grain, {...w.living.get(3).massPoints[1].pos, vx:0, vy:0});
  const donor = grain.donor, locus = donor.genome.blueprintPoints[0];
  const read = version => decodeGamete(encodeGamete(donor), version);
  assert.throws(() => read(rules-1), /Invalid/);
  locus.touchBias = -.7; // Valid allele, wrong live donor.
  assert.doesNotThrow(() => read(rules));
  assert.equal(w.living.get(7).blueprintPoints[0].touchBias, .7);
  await invalid(w);
  delete locus.touchBias;
  for (const r of [undefined,rules]) assert.throws(() => read(r), /Invalid/);
  locus.touchBias = .7;
  grain.touchBias = 0;
  await invalid(w);
  delete grain.touchBias;
  const resumed = await copy(t, w);
  w.step();
  resumed.step();
  assert.equal(await digest(resumed), await digest(w));
  const cold = await copy(t, resumed), [seed] = resumed.dispersal.motes;
  assert.equal(seed.kind, 'seed');
  const embryo = seed.embryo, p = embryo.massPoints[0];
  const expected = embryo.massPoints.map((_,i) => i ? -.3 : .7);
  assert.equal(embryo.alleleSource.frame, 3);
  assert.deepEqual(embryo.alleleSource.loci, ['locus/3/0']);
  assert.deepEqual(biases(embryo.massPoints), expected);
  seed.touchBias = 0;
  await invalid(resumed);
  delete seed.touchBias;
  p.touchBias = -.3;
  await invalid(resumed);
  p.touchBias = .7;
  for (const x of [resumed, cold]) {
    Object.assign(x.dispersal.motes[0], {x:165,y:315,vx:0,vy:0,readyAt:0,settleAt:0,leaving:null});
    x.state.lightField.fill(1);
    x.state.nutrientField.fill(1);
    x.step();
    const child = x.population.at(-1);
    assert.deepEqual([child.parentBodyId,child.pollenParentId],[3,7]);
    assert.deepEqual(biases(child.massPoints), expected);
    assert.deepEqual(biases(child.blueprintPoints), expected);
  }
  assert.equal(await digest(cold), await digest(resumed));
});

test('delayed fertilization uses the release address and fixes the mutation before germination', async t => {
  const w = await basin(t, {seed:722});
  preparePollen(w,6,3);
  w.step();
  const [grain] = w.dispersal.motes;
  assert.equal(grain.kind,'pollen');
  Object.assign(grain,{x:72,y:38,vx:0,vy:0});
  w.step();
  w.step();
  const resumed = await copy(t,w);
  for (const x of [w,resumed]) {
    Object.assign(x.dispersal.motes[0],{...x.living.get(3).massPoints[1].pos,vx:0,vy:0});
    x.step();
    const [seed] = x.dispersal.motes;
    assert.equal(seed.kind,'seed');
    const embryo = seed.embryo;
    assert.deepEqual([embryo.pollenParentId,seed.journey[0],seed.journey[3]],[6,1,4]);
    const draws = organismDraws(x.seed);
    const expected = tick => {
      const draw = draws.fertilize(6,tick).touchBias;
      return embryo.blueprintPoints.map(() => draw() < .08/3 ? (2*draw()-1)*(draw()<.1 ? 1 : .24) : 0);
    };
    const result = expected(1);
    assert.ok(result.some(v=>v!==0));
    assert.notDeepEqual(result,expected(4));
    assert.deepEqual(biases(embryo.blueprintPoints),result);
    assert.deepEqual(biases(embryo.massPoints),result);
  }
  assert.equal(await digest(w),await digest(resumed));
  const restored = await copy(t,w);
  assert.deepEqual(biases(restored.dispersal.motes[0].embryo.massPoints),
    biases(w.dispersal.motes[0].embryo.massPoints));
});

test('headerless and versioned decoders reject misplaced, partial and inconsistent touch alleles', async t => {
  const w = await basin(t), b = w.population[4], p = b.massPoints[2];
  const site = b.blueprintPoints.find(s=>s.policyLocus===p.policyOrigin);
  const read = version => decodeBody(encodeBody(b), w.state, version);
  const reject = () => { for (const r of [rules,undefined]) assert.throws(() => read(r), /Invalid/); };
  for (const n of [-1,.25,1]) {
    p.touchBias = site.touchBias = n;
    assert.deepEqual(encodeBody(read(rules)), encodeBody(b));
  }
  for (const n of [null,undefined,'0',true,1.001,-1.001,NaN,Infinity]) {
    p.touchBias = site.touchBias = n;
    reject();
  }
  p.touchBias = 1;
  site.touchBias = -1;
  reject();
  site.touchBias = 1;
  for (const owner of [p,site]) {
    delete owner.touchBias;
    reject();
    owner.touchBias = 1;
  }
  for (const owner of [b,b.dispersalGenes,b.motionGene,b.observation,b.springs[0]]) {
    owner.touchBias = 0;
    reject();
    delete owner.touchBias;
  }
  assert.doesNotThrow(read);
});

test('a fake growth label cannot exempt a founder cell from its inherited touch allele', async t => {
  const w = await basin(t), b = w.population[4], p = b.massPoints[2];
  p.touchBias = .5;
  for (const origin of ['dev/', 'grown/', 'grown/0/1']) {
    p.policyOrigin = origin;
    for (const r of [rules, undefined])
      assert.throws(() => decodeBody(encodeBody(b), w.state, r), /Invalid/);
    await invalid(w);
  }
  // The R167 loader keeps its original acceptance rules.
  const prior = await basin(t, {rules:rules-1}), old = prior.population[4];
  old.massPoints[2].policyOrigin = 'grown/';
  for (const r of [rules-1, undefined])
    assert.doesNotThrow(() => decodeBody(encodeBody(old), prior.state, r));
});

test('buds copy local bias and keep valid paid, compact or local growth addresses', async t => {
  const w = await basin(t), b = w.population[1], g = b.growthGenome;
  paint(b,-.42);
  Object.assign(g, {growthStages:[],growthProgram:[g.growthProgram.find(o=>o.op==='GROW')],growthChancePerTick:1,
    growthPlan:{symmetryMode:'bilateral',symmetryCoupling:1,appendageBias:1,
      branchDepthCap:3,bend:0,extension:1,taper:.94,continuation:1},
    nodesPerGrowthWeights:[{count:3,weight:1}],
    distanceRangeWeights:[{min:6,max:9,key:'near',weight:1}],edgeTypeWeights:[{weight:1,type:'soft'}]});
  b.creatureEnergy = b.currentMaxEnergy;
  b.growthCooldownRemaining = 0;
  for (const s of b.springs) { s.isRigid=false; s.contractility=.16; }
  assert.ok(withRandomSource(mulberry32(14),()=>b._attemptGrowthStep(DT)));
  const read = () => decodeBody(encodeBody(b),w.state,rules);
  const {active,pending} = read().maturation;
  assert.ok(pending.length && [active,...pending].every(q=>q.point.touchBias===-.42));
  const p = b.maturation.active.point, origin = p.policyOrigin;
  assert.match(origin, /^dev\/site-1-0\/0\//);
  for (const id of ['grown/', 'grown/0/1/', 'grown/1/1', 'grown/0/999', 'grown/0/-1', 'dev/',
    origin.slice(0, -1), origin.replace('site-1-0/0/', 'site-1-0/1/'), origin.replace('/tip/', '/bad/')]) {
    p.policyOrigin = id;
    assert.throws(read, /Invalid/);
  }
  p.policyOrigin = 'grown/0/' + b.massPoints.indexOf(p);
  assert.doesNotThrow(read);
  p.policyOrigin = compactOrigin(p, b.massPoints[4], b.massPoints[6], origin);
  assert.match(p.policyOrigin, /\/~1-/);
  assert.doesNotThrow(read);
  delete p.materialProof;
  assert.throws(read, /Invalid/);
  p.policyOrigin = origin;
  assert.doesNotThrow(read);
  delete b.maturation.pending[0].point.touchBias;
  assert.throws(read,/Invalid/);
});
