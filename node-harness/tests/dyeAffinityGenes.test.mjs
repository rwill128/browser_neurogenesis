import assert from 'node:assert/strict';
import test from 'node:test';
import { AFFINITY_RULES as rules, AFFINITY_COLORS, affinityAt, affinityUpkeep, setAffinity,
  validAffinity, mutateAffinities, seedAffinities } from '../../sim-server/public/full-sim/js/classes/dyeAffinity.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { seedFrame } from '../../sim-server/public/observatory/dormant-seed.mjs';

const values = points => points.map(p => p.dyeAffinity);
const sequence = (...values) => () => values.shift();

async function basin(t, revision = rules, scale = 1) {
  const world = await createBasin({ rules:revision, gpu:false, controller:'adaptive', seed:1321,
    scale, habitat:scale === 1 ? 'basin' : 'tidelands' });
  t.after(() => world.dispose());
  return world;
}

test('each dye can be independently attracted, repelled or left alone', () => {
  const xs = [-1, 1, .5, -.5, -1/127, 1/127];
  let code = xs.reduce((v,x,i) => setAffinity(v,i,x), 0);
  assert.ok(validAffinity(code));
  assert.deepEqual(AFFINITY_COLORS.map((_,i) => affinityAt(code,i)), [-1,1,64/127,-64/127,-1/127,1/127]);
  for (let i = 5; i >= 0; i--) code = setAffinity(code,i,0);
  assert.equal(code,0);
  assert.ok(validAffinity(2**48-1));
  for (const invalid of [-1,.5,NaN,undefined,128,128*2**40,2**48]) assert.ok(!validAffinity(invalid));
});

test('upkeep preserves the signed response and rounding of all six dye bands', () => {
  for (let start = 0; start < 256; start++) {
    let code = 0;
    for (let k = 0; k < 6; k++) {
      const byte = (start + 59 * k) & 255;
      if (byte !== 128) code += byte * 256 ** k;
    }
    let cost = 0;
    for (let k = 0; k < 6; k++) cost += affinityAt(code, k) ** 2;
    assert.equal(affinityUpkeep(code), .12 * cost);
  }
});

test('the same mutation can repeat along arms or affect just one organ. A pollen tract can replace that organ', () => {
  const points = [17,-33,49].map((frameSite,i) => ({
    frameSite, organRepeat:true, dyeAffinity:0, policyLocus:'locus/0/'+i,
  }));
  const body = {id:11, blueprintPoints:points, massPoints:structuredClone(points)};
  mutateAffinities(body,1,sequence(0,.02,.8,.5,.6));
  const shared = points[0].dyeAffinity;
  assert.ok(affinityAt(shared,0)>0);
  assert.deepEqual(values(points),[shared,shared,shared]);
  const donor = structuredClone(body);
  mutateAffinities(body,1,sequence(0,.4,.9,.2,.5,.1,.6));
  const local = points[1].dyeAffinity;
  assert.equal(affinityAt(local,0),affinityAt(shared,0));
  assert.ok(affinityAt(local,2)<0);
  seedAffinities(body,922);
  assert.deepEqual(values(points),[shared,local,shared]);
  assert.deepEqual(values(body.massPoints),values(points));
  const child = copyTract(donor,body,sequence(.6,.5));
  assert.deepEqual(values(child.blueprintPoints),values(points));
  assert.equal(donor.blueprintPoints[1].dyeAffinity,shared);
  const channels = organismDraws(773);
  for (const make of [channels.reproduce,channels.fertilize]) {
    const a = make(19,72);
    const first = a.dyeAffinity();
    mutateAffinities(body,3,a.dyeAffinity);
    const other = [a(),a.chemistry(),a.coatTarget()];
    const b = make(19,72);
    assert.equal(b.dyeAffinity(),first);
    assert.deepEqual([b(),b.chemistry(),b.coatTarget()],other);
  }
});

test('4× Tidelands founders vary by site without changing anatomy. Births and restored bodies keep the plan', async t => {
  const prior = await basin(t,rules-1,4);
  const old = encodeBody(prior.population[0]);
  assert.throws(() => decodeBody(old,prior.state,rules),/Invalid/);
  assert.deepEqual(encodeBody(decodeBody(old,prior.state,rules-1)),old);
  const w = await basin(t,rules,4);
  assert.equal(w.checkpoint.rng.getState(),prior.checkpoint.rng.getState());
  const codes = w.population.flatMap(b => values(b.massPoints));
  assert.ok(codes.every(validAffinity));
  assert.ok(codes.filter(Boolean).length > codes.length*.1 && codes.filter(Boolean).length < codes.length*.2);
  for (let i=0; i<6; i++) {
    assert.ok(codes.some(v => affinityAt(v,i)<0));
    assert.ok(codes.some(v => affinityAt(v,i)>0));
  }
  for (const b of w.population) {
    assert.deepEqual(b.blueprintPoints.map(({dyeAffinity,...p}) => p),prior.living.get(b.id).blueprintPoints);
    assert.deepEqual(values(b.blueprintPoints),values(b.massPoints));
    b.ticksSinceBirth = b.effectiveReproductionCooldown+1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.step();
  const restored = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => restored.dispose());
  const children = w.population.filter(b => b.generation && b.pollenParentId == null);
  assert.ok(children.some(b => values(b.massPoints).some(Boolean)));
  for (const child of children) {
    const inherited = values(w.living.get(child.parentBodyId).blueprintPoints);
    assert.deepEqual(values(child.blueprintPoints),inherited);
    assert.deepEqual(values(restored.living.get(child.id).massPoints),inherited);
  }
  const b = children[0], point = b.massPoints[0];
  assert.throws(() => decodeBody(encodeBody(b),w.state,rules-1),/Invalid/);
  point.dyeAffinity = point.dyeAffinity ? 0 : 1;
  assert.throws(() => decodeBody(encodeBody(b),w.state),/Invalid/);
  point.dyeAffinity = b.blueprintPoints[0].dyeAffinity = 128;
  assert.throws(() => decodeBody(encodeBody(b),w.state),/Invalid/);
});

test('pollen and cold seeds retain the high bands across a save and load', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  // Force contact in a compatible pair. This tests transfer, not encounter frequency.
  const violet = setAffinity(0,5,-1);
  for (const b of w.population) {
    b.ticksSinceBirth = Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = false;
    Object.assign(b.dispersalGenes,{allocation:1,affinity:.3,tolerance:.2});
    b.blueprintPoints.forEach((p,i) => p.dyeAffinity = b.massPoints[i].dyeAffinity = violet+i);
  }
  while (!w.dispersal.motes.length && w.tick < 10) w.step();
  const grain = w.dispersal.motes[0];
  const donor = decodeGamete(encodeGamete(grain.donor),rules);
  assert.deepEqual(values(donor.genome.blueprintPoints),values(w.living.get(donor.record.id).blueprintPoints));
  const receiver = w.population.find(b => b.id !== donor.record.id);
  receiver.dispersalGenes.allocation = 0;
  Object.assign(grain,{...receiver.massPoints[0].pos,vx:0,vy:0,threshold:0});
  w.step();
  const restored = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(() => restored.dispose());
  const seed = restored.dispersal.motes.find(m => m.kind === 'seed');
  const child = decodeBody(seedFrame(seed,encodeBody),restored.state,rules);
  assert.deepEqual(values(child.massPoints),child.massPoints.map((_,i) => violet+i));
  assert.deepEqual(values(child.blueprintPoints),values(child.massPoints));
});

test('a new branch inherits its anchor response and regrows it after being cut during growth', async t => {
  const w = await basin(t);
  const b = w.living.get(12);
  const violet = setAffinity(0,5,1);
  b.blueprintPoints.forEach((p,i) => p.dyeAffinity = b.massPoints[i].dyeAffinity = violet+i);
  while (w.tick < 30 && !b.maturation?.active) w.step();
  const {point,rods} = b.maturation.active;
  assert.match(point.policyOrigin,/^dev\//);
  const s = rods[0].s, anchor = s.p1 === point ? s.p2 : s.p1;
  assert.ok(point.dyeAffinity >= violet);
  assert.equal(point.dyeAffinity,anchor.dyeAffinity);
  s.fray = .999;
  s.p2.pos.x += .015*(s.p2.pos.x-s.p1.pos.x);
  s.p2.pos.y += .015*(s.p2.pos.y-s.p1.pos.y);
  w.step();
  const traits = b.regeneration.jobs[0].bud.recipe.traits;
  assert.equal(traits.at(-1),point.dyeAffinity);
  const read = () => decodeBody(encodeBody(b),w.state,rules);
  assert.deepEqual(read().regeneration,b.regeneration);
  traits[traits.length-1] = 128;
  assert.throws(read,/Invalid/);
  traits[traits.length-1] = point.dyeAffinity;
  while (w.tick < 200 && b.regeneration) w.step();
  const replacement = b.maturation.active.point;
  assert.notEqual(replacement,point);
  assert.equal(replacement.policyOrigin,point.policyOrigin);
  assert.equal(replacement.dyeAffinity,point.dyeAffinity);
});
