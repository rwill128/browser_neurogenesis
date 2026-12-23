import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { inspectFlexion } from '../../sim-server/public/full-sim/js/engine/flexion.mjs';
import { settleLocal } from '../../sim-server/public/full-sim/js/engine/localEnergy.mjs';
import { rememberCut, validRegeneration } from '../../sim-server/public/full-sim/js/engine/regeneration.mjs';
import { duplicateSegment } from '../../sim-server/public/full-sim/js/engine/segmentMutation.mjs';
import { segmentEdit } from '../../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import { linkPrice } from '../../sim-server/public/full-sim/js/engine/tipSupport.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { donorForCross } from '../../sim-server/public/observatory/dormant-donor.mjs';
import { Founder } from '../../sim-server/public/observatory/founders.mjs';
import { dormantSeeds } from '../../sim-server/public/observatory/seed-state.mjs';
import { segmentPanel } from '../../sim-server/public/observatory/segmentView.mjs';
import { decodeBody, decodeGamete, encodeBody, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { packView, unpackRecording, unpackView, validateReviewGeometry } from '../../sim-server/public/observatory/viewPacket.mjs';
import { bodyCellLimit, createBasin } from '../../sim-server/public/observatory/world.mjs';

const rules = 187;
const limit = 48;

test('new capacity applies to growth and inheritance without discounting tissue in smaller bodies', async t => {
  assert.equal(bodyCellLimit(11), 14);
  assert.equal(bodyCellLimit(12), 24);
  const prices = [];
  for (const [revision, max] of [[186, 24], [187, 48]]) {
    const w = await createBasin({ rules: revision, gpu: false, controller: 'adaptive' });
    t.after(() => w.dispose());
    const settings = w.fluid.config;
    assert.equal(settings.GROWTH_MAX_POINTS_PER_CREATURE, max);
    assert.equal(settings.GROWTH_SIZE_COST_REFERENCE, 14);
    prices.push(Array.from({length: 24}, (_, i) => linkPrice({massPoints: {length:i+1}}, 6, settings)));
  }
  assert.deepEqual(prices[1], prices[0]);
});

test('a shared mutation can carry a live offspring across the old 24-cell boundary', async t => {
  const w = await createBasin({ rules, scale:4, habitat:'tidelands', controller:'adaptive', gpu:false, seed:1332 });
  t.after(() => w.dispose());
  // Give each parent one opportunity at the default mutation rate.
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.creatureEnergy = b.currentMaxEnergy;
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.canReproduce = true;
  }
  w.step();
  const child = w.population.find(b => {
    const parent = w.living.get(b.parentBodyId);
    return parent && parent.blueprintPoints.length <= 24 && b.massPoints.length > 24 &&
      segmentEdit(parent.blueprintPoints, b.blueprintPoints)?.kind === 'tips';
  });
  assert.ok(child);
  const original = w.living.get(child.parentBodyId).blueprintPoints;
  const added = child.blueprintPoints.filter(p => !original.some(q => q.policyLocus === p.policyLocus));
  assert.ok(added.length >= 4);
  for (const p of added) {
    assert.equal(Math.abs(p.segmentSite) & 7, 2);
    assert.equal(added.find(q => q.segmentSite === -p.segmentSite).nodeType, p.nodeType);
  }
  const actual = decodeBody(encodeBody(child), w.state, rules);
  assert.equal(actual.massPoints.length, child.blueprintPoints.length);
  assert.ok(inspectFlexion(actual).length > 0);
});

// Exercise the ceiling without depending on thousands of favorable births.
// Grow one real founder's plan by tandem duplication before it creates its
// first living cell. Admission, physics, birth and checkpointing run normally.
async function atCapacity(t) {
  let expanded = false;
  const method = '_instantiatePhenotypeFromBlueprint';
  const instantiate = Founder.prototype[method];
  const hook = t.mock.method(Founder.prototype, method, function (...args) {
    if (!expanded && this.blueprintPoints[0]?.segmentSite) {
      const plan = { blueprintPoints:this.blueprintPoints, blueprintSprings:this.blueprintSprings };
      const count = () => plan.blueprintPoints.filter(p => p.segmentSite && !(p.segmentSite & 7)).length;
      while (plan.blueprintPoints.length < limit) {
        let inserted = false;
        for (let site = 2; site < count(); site++) if (duplicateSegment(plan, config, site)) {
          inserted = true;
          break;
        }
        if (!inserted) break;
      }
      if (plan.blueprintPoints.length === limit && count() >= 34) {
        Object.assign(this, plan);
        expanded = true;
      }
    }
    return instantiate.call(this, ...args);
  });
  const w = await createBasin({ rules, scale:4, habitat:'tidelands', controller:'adaptive', gpu:false, seed:1321 });
  hook.mock.restore();
  t.after(() => w.dispose());
  const parent = w.population.find(b => b.massPoints.length === limit);
  assert.ok(expanded && parent, 'no founder reached the full cell capacity');
  assert.equal(duplicateSegment(parent, w.fluid.config, 2), false);
  return { w, parent };
}

test('a full body reproduces, flexes beyond joint 32, and survives live, recorded and dormant transfers', async t => {
  const { w, parent } = await atCapacity(t);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  parent.creatureEnergy = parent.currentMaxEnergy;
  parent.ticksSinceBirth = parent.effectiveReproductionCooldown + 1;
  parent.canReproduce = true;
  w.step();
  const child = w.population.find(b => b.parentBodyId === parent.id);
  assert.ok(child);
  assert.equal(child.massPoints.length, limit);
  assert.equal(child.springs.length, parent.springs.length);
  const genes = b => b.blueprintPoints.map(p => [p.segmentSite, p.flexGene]);
  assert.deepEqual(genes(child), genes(parent));

  // Let one full-size donor release pollen, then arrange an encounter.
  for (const b of [parent, child]) {
    b.ticksSinceBirth = Math.ceil(.68*b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = false;
    Object.assign(b.dispersalGenes, { allocation:1, affinity:.3, tolerance:.2 });
  }
  while (!w.dispersal.motes.length && w.tick < 120) w.step();
  const pollen = w.dispersal.motes.find(m => m.kind === 'pollen');
  assert.ok(pollen);
  const donor = donorForCross(pollen.donor);
  assert.deepEqual(genes(donor.genome), genes(parent));
  assert.throws(() => decodeGamete(encodeGamete(donor), rules - 1), /Invalid/);
  const receiver = donor.record.id === parent.id ? child : parent;
  receiver.dispersalGenes.allocation = 0;
  Object.assign(pollen, receiver.massPoints[0].pos, { vx:0, vy:0, threshold:0 });
  w.step();
  assert.ok(inspectFlexion(parent).some(r => r.section > 32 && Math.abs(r.effort) > 0));
  assert.equal(w.state.instabilityTelemetry.totalPhysicsRemoved, 0);
  const { packet } = packView(w, parent.id);
  validateReviewGeometry(packet);
  assert.throws(() => validateReviewGeometry({ ...packet, meta:{ ...packet.meta, rules:186 } }), /Invalid organism/);
  for (const view of [unpackView(packet), unpackRecording(structuredClone(packet))]) {
    const body = view.living.get(parent.id);
    assert.equal(body.massPoints.length, limit);
    assert.equal(body.springs.length, parent.springs.length);
    assert.equal(segmentPanel(view, body), segmentPanel(w, parent));
  }
  const restored = await loadFrames(checkpointFrames(w), undefined, {gpu:false});
  t.after(() => restored.dispose());
  assert.equal(await digest(restored), await digest(w));
  w.step();
  restored.step();
  assert.equal(await digest(restored), await digest(w));
  const seed = restored.dispersal.motes.find(m => dormantSeeds.get(m)?.pollenParentId === donor.record.id);
  assert.ok(seed);
  assert.equal(seed.embryo.massPoints.length, limit);
  assert.deepEqual(genes(seed.embryo), genes(parent));

  const bad = decodeBody(encodeBody(parent), w.state, rules);
  const extra = { ...bad.blueprintPoints[0], policyLocus:'locus/'+bad.id+'/'+limit };
  for (const key of ['segmentSite','segmentGroup','organRepeat','flexGene']) delete extra[key];
  bad.blueprintPoints.push(extra);
  assert.throws(() => decodeBody(encodeBody(bad), w.state, rules), /Invalid/);
});

test('overflow reaches the actual adjacent cell across the 32-bit boundary', () => {
  const cells = Array.from({length:limit}, () => ({localReserve:0}));
  cells[31].localReserve = 145;
  cells[30].localReserve = 85;
  cells[32].localReserve = 40;
  const body = { massPoints:cells, currentMaxEnergy:limit*100, creatureEnergy:270,
    springs: cells.slice(1).map((p2,i) => ({p1:cells[i],p2})) };
  settleLocal(body);
  assert.deepEqual(cells.slice(30,33).map(p => p.localReserve), [94,100,76]);
  assert.equal(cells[0].localReserve, 0);
});

test('a cut can retain more than 72 repair instructions on a braced 48-cell spine', () => {
  const cells = Array.from({length:limit}, (_, i) => ({
    policyOrigin:'locus/1/'+i, maxEffectiveJetVelocity:1, pos:{x:2*i,y:i%2 ? 3 : 0},
  }));
  const rods = [];
  function brace(i,j) {
    rods.push({p1:cells[i], p2:cells[j], restLength:4, isRigid:false, stiffness:180,
      dampingFactor:24, activationIntervalGene:1});
  }
  for (let i = 1; i < limit; i++) {
    brace(i-1,i);
    if (i > 2) brace(i-2,i);
  }
  const b = { id:1, absoluteAgeTicks:20, massPoints:[cells[0]], springs:[],
    _resolveGrowthProfileForAge: () => ({growthCooldownTicks:5}),
    blueprintPoints: cells.map(p => ({policyLocus:p.policyOrigin, relX:p.pos.x, relY:p.pos.y})) };
  rememberCut(b, rods[0], new Set(cells.slice(1)), rods, { EVOLUTION_RULES:rules, GROWTH_ENABLED:true });
  assert.equal(b.regeneration.jobs.length, rods.length);
  assert.ok(validRegeneration(b, rules));
  assert.ok(!validRegeneration(b, rules-1));
});
