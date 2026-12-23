import assert from 'node:assert/strict';
import test from 'node:test';
import { LINK_FIELDS, LINK_RULES, copyLinkGenes, copyLinkTract, linkCost, linksCost, seedLinks,
  toggleRim, validLinkGenes, varyLinks } from '../../sim-server/public/full-sim/js/engine/linkGenes.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { matchedRows, validFrame } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { divideRay } from '../../sim-server/public/full-sim/js/engine/frameRay.mjs';
import { clearGeometry } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { createBirthSpace } from '../../sim-server/public/full-sim/js/engine/birthSpace.mjs';
import { buildReproductionIndex } from '../../sim-server/public/full-sim/js/engine/reproductionIndex.mjs';
import { severSpring } from '../../sim-server/public/full-sim/js/engine/sever.mjs';
import { rememberCut, tryRegeneration } from '../../sim-server/public/full-sim/js/engine/regeneration.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody, encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';

const config = { EVOLUTION_RULES: LINK_RULES, NEW_SPRING_REST_LENGTH_MAX: 14,
  GROWTH_MAX_POINTS_PER_CREATURE: 24, GLOBAL_MUTATION_RATE_MODIFIER: 1, EXPLORATION_SEED: 1321 };
const genes = s => LINK_FIELDS.map(k => s[k]);
const row = (body, r) => body.blueprintSprings.filter(s => {
  const a = body.blueprintPoints[s.p1Index].frameSite, b = body.blueprintPoints[s.p2Index].frameSite;
  return (Math.abs(a) & 15) === r && (Math.abs(b) & 15) === r;
});

function radial() {
  const points = [], edges = [];
  function add(frameSite, x, y, anchor) {
    const index = points.length;
    points.push({ frameSite, relX:x, relY:y, mass:.7, radius:1.25, policyLocus:'locus/0/'+index });
    if (anchor !== undefined) edges.push({ p1Index:anchor, p2Index:index, restLength:5, isRigid:false,
      stiffness:210, damping:22, activationIntervalGene:1 });
  }
  add(0,0,0);
  for (let i = 0; i < 6; i++) {
    const theta = i * Math.PI / 3, x = 5*Math.cos(theta), y = 5*Math.sin(theta);
    add(16*(i+1)+1,x,y,0);
    add(16*(i+1)+2,2*x,2*y,2*i+1);
  }
  const body = { id:2, blueprintPoints:points, blueprintSprings:edges };
  seedLinks(body, config);
  return body;
}

test('a rim can close, leave a gap, open, and follow a new ray without crossing a cell', () => {
  const body = radial(), rng = mulberry32(7);
  const original = structuredClone(body);
  assert.equal(toggleRim(body,2,{ ...config, NEW_SPRING_REST_LENGTH_MAX:9 },rng), false);
  assert.deepEqual(body, original);
  const blocked = structuredClone(body);
  blocked.blueprintPoints.push({ mass:.35, radius:1, relX:7.5, relY:4.33 });
  assert.equal(toggleRim(blocked,2,config,rng), false);
  assert.ok(toggleRim(body,2,config,rng));
  const full = structuredClone(body);
  assert.equal(row(body,2).length, 6);
  assert.ok(toggleRim(body,2,config,rng,true));
  assert.equal(row(body,2).length, 5);
  assert.ok(toggleRim(body,2,config,rng));
  assert.equal(row(body,2).length, 6);
  assert.ok(toggleRim(body,2,config,rng));
  assert.deepEqual(body, original);
  const sites = matchedRows(full.blueprintPoints,full.blueprintSprings).get(2);
  assert.ok(divideRay(full,config,sites,.02));
  assert.ok(clearGeometry(full.blueprintPoints,full.blueprintSprings));
  assert.ok(validFrame(full,LINK_RULES));
  assert.ok(!validFrame(full,LINK_RULES-1));
  const chords = row(full,2);
  assert.equal(chords.length, 7);
  for (const s of chords) assert.deepEqual(genes(s), genes(chords[0]));
  const cut = chords.find(s => Math.max(s.p1Index,s.p2Index) === 14);
  full.blueprintSprings.splice(full.blueprintSprings.indexOf(cut),1);
  assert.ok(!validFrame(full,LINK_RULES));
});

test('pre-183 rays keep the shoulder-only split, with or without a save header', () => {
  const legacy = radial();
  for (const s of legacy.blueprintSprings) for (const k of LINK_FIELDS) delete s[k];
  for (let i = 0; i < 6; i++) legacy.blueprintSprings.push({
    p1Index:1+2*i, p2Index:1+2*((i+1)%6), restLength:5, stiffness:210, damping:22,
  });
  const sites = matchedRows(legacy.blueprintPoints, legacy.blueprintSprings).get(2);
  assert.ok(divideRay(legacy, { ...config, EVOLUTION_RULES:182 }, sites, .02));
  assert.equal(row(legacy,1).length,7);
  assert.equal(row(legacy,2).length,0);
  assert.ok(legacy.blueprintSprings.every(s => s.girth === undefined));
  assert.ok(validFrame(legacy,182));
  assert.ok(validFrame(legacy));
});

test('repeated mutations, individual exceptions and pollen transfer can each change tissue', () => {
  const b = radial(), rng = mulberry32(7);
  let shared = 0, exception = 0, added = 0;
  for (let i = 0; i < 500; i++) {
    const child = structuredClone(b);
    varyLinks(child,config,rng);
    assert.ok(child.blueprintSprings.every(validLinkGenes));
    const edits = child.blueprintSprings.slice(0,12).filter((s,j) =>
      j%2 && LINK_FIELDS.some(k => s[k] !== b.blueprintSprings[j][k]));
    if (edits.length === 6) shared++;
    if (edits.length === 1) exception++;
    if (row(child,2).length === 6) added++;
  }
  assert.ok(shared && exception && added, JSON.stringify({shared,exception,added}));
  const donor = structuredClone(b);
  donor.blueprintSprings[1].armor = 1;
  const loci = b.blueprintPoints.slice(1,3).map(p => p.policyLocus);
  const partial = copyLinkTract(b,donor,loci.slice(0,1)), whole = copyLinkTract(b,donor,loci);
  assert.equal(partial[1].armor, b.blueprintSprings[1].armor);
  assert.equal(whole[1].armor,1);
  assert.ok(linkCost(whole[1]) > linkCost(partial[1]));
  assert.equal(whole[0],b.blueprintSprings[0]);
  assert.notEqual(whole[1],donor.blueprintSprings[1]);
  assert.notEqual(b.blueprintSprings[1].armor,1);
});

async function start(t,rules=LINK_RULES,scale=4) {
  const w = await createBasin({ rules, scale, seed:1321, controller:'adaptive',
    habitat:scale === 1 ? 'basin' : 'tidelands', gpu:false });
  t.after(() => w.dispose());
  return w;
}

test('real 4× Tidelands births transmit material and account for construction before admission', async t => {
  const w = await start(t);
  let rings = 0;
  for (const b of w.population) {
    if (row(b,2).length) rings++;
    assert.deepEqual(b.springs.map(genes), b.blueprintSprings.map(genes));
    assert.ok(b.springs.every(validLinkGenes));
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  assert.ok(rings > 0 && rings < w.population.length);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  w.step();
  const restored = await loadFrames(checkpointFrames(w), undefined, {gpu:false});
  t.after(() => restored.dispose());
  let births = 0;
  for (const child of w.population) {
    if (!child.generation || child.pollenParentId != null) continue;
    const parent = w.living.get(child.parentBodyId);
    const expected = parent.blueprintSprings.map(genes);
    assert.deepEqual(child.blueprintSprings.map(genes), expected);
    assert.deepEqual(restored.living.get(child.id).springs.map(genes), expected);
    const price = linksCost(child.springs);
    assert.ok(price > 0 && parent.autonomousInvestment >= price);
    assert.ok(child.massPoints.reduce((sum,p) => sum + p.tissueEnergy,0) >= .5 * price);
    births++;
  }
  assert.ok(births > 0);
});

test('cutting a strand preserves a clean repair template and charges for real regrowth', async t => {
  const w = await start(t), cfg = w.fluid.config;
  const space = w.state.spatialGrid.growthSpace = createBirthSpace(cfg);
  const index = buildReproductionIndex(w.population,w.population,cfg);
  space.clearLiveLinks = (...args) => index.isBudClear(...args);
  for (const b of w.population) {
    const s = b.springs.find(e => !e.isRigid && !b.springs.some(p => p !== e && (p.p1 === e.p2 || p.p2 === e.p2)));
    if (!s) continue;
    b.creatureEnergy = b.currentMaxEnergy;
    Object.assign(s,{ fray:1, frayAt:.3, cutAt:.3, cutTick:0, coat:0, venomStock:0 });
    const loss = severSpring(b,s,w.state,cfg);
    rememberCut(b,s,loss.removed,loss.lostSprings,cfg);
    const job = b.regeneration.jobs[0];
    assert.deepEqual(genes(job),genes(s));
    assert.deepEqual(genes(copyLinkGenes({},s)),genes(job));
    assert.deepEqual(decodeBody(encodeBody(b),w.state,LINK_RULES).regeneration,b.regeneration);
    b.regeneration.ready = b.growthCooldownRemaining = 0;
    const before = b.creatureEnergy;
    if (!withRandomSource(mulberry32(17),() => tryRegeneration(b,cfg))) continue;
    const restored = b.springs.at(-1);
    assert.deepEqual(genes(restored), genes(s));
    for (const field of ['coat','fray','frayAt','cutAt','cutTick','venomStock'])
      assert.ok(!(field in job) && !(field in restored));
    assert.ok(before - b.creatureEnergy >= linkCost(s));
    return;
  }
  assert.fail('No clear, funded repair site');
});

test('invalid materials, live damage in pollen, and mixed rule sets are rejected on restore', async t => {
  const legacy = await start(t, LINK_RULES - 1, 1);
  const old = legacy.population[0];
  assert.ok(old.springs.every(s => s.girth === undefined));
  assert.deepEqual(encodeBody(decodeBody(encodeBody(old),legacy.state,LINK_RULES-1)),encodeBody(old));
  assert.throws(() => decodeBody(encodeBody(old),legacy.state,LINK_RULES), /Invalid/);
  const w = await start(t,LINK_RULES,1);
  const b = w.population[0], edge = b.springs[0];
  Object.assign(edge,{ coat:0, fray:.1, frayAt:.5, cutAt:.6, cutTick:0, stingAt:.2, stingTick:0, venomStock:0 });
  const bytes = encodeBody(b);
  assert.deepEqual(encodeBody(decodeBody(bytes,w.state,LINK_RULES)),bytes);
  assert.throws(() => decodeBody(bytes,w.state,LINK_RULES-1), /Invalid/);
  for (const [key,value] of [['girth',-1],['flex',NaN],['photo',2],['coat',edge.armor+.01],
    ['venomStock',edge.venom+.01],['cutAt',1.01],['stingTick',-.5],['frayAt',-1]]) {
    const original = edge[key];
    edge[key] = value;
    assert.throws(() => decodeBody(encodeBody(b),w.state), /Invalid/);
    edge[key] = original;
  }
  delete b.blueprintSprings[0].girth;
  assert.throws(() => decodeBody(encodeBody(b),w.state), /Invalid/);
  copyLinkGenes(b.blueprintSprings[0],edge);
  while (w.tick < 350 && !w.dispersal.motes.some(m => m.kind === 'pollen')) w.step();
  const gamete = w.dispersal.motes.find(m => m.kind === 'pollen').donor;
  const clean = encodeGamete(gamete);
  assert.deepEqual(encodeGamete(decodeGamete(clean,LINK_RULES)),clean);
  gamete.genome.blueprintSprings[0].venomStock = 0;
  assert.throws(() => decodeGamete(encodeGamete(gamete)), /Invalid/);
});
