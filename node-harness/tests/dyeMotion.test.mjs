import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { NODE_EVALUATED } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { sampleChemistry, chemistryMaintenance } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { activateMuscles, debitMuscleWork } from '../../sim-server/public/full-sim/js/classes/muscles.mjs';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' != ' + b);
async function basin(t) {
  const w = await createBasin({ seed: 1321, gpu: false, scale: 4, habitat: 'archipelago', controller: 'adaptive' });
  t.after(() => w.dispose());
  return w;
}

// Hold the mesh, water and motor activation constant. Give the same body a
// different local load, then measure the physical stroke and its energy bill.
function propel(w, bytes, type, load, fresh, { idle = false, current = 0, other = false, reserve } = {}) {
  const b = decodeBody(bytes, w.state, w.rules);
  w.fluid.clear();
  w.fluid.Vx.fill(current);
  const motor = b.massPoints.find(p => p.nodeType === type);
  const otherType = type === N.JET ? N.SWIMMER : N.JET;
  const neighbor = b.massPoints.find(p => p.nodeType === otherType);
  for (const p of b.massPoints) {
    p.prevPos.copyFrom(p.pos);
    p.force.x = p.force.y = 0;
    p.currentExertionLevel = (p === motor && !idle) || (p === neighbor && other) ? .25 : 0;
    p.__actuationEvaluatedThisTick = fresh ? NODE_EVALUATED : 0;
    if (p.nodeType === N.JET) {
      p.jetData.currentMagnitude = config.MAX_JET_OUTPUT_MAGNITUDE * p.currentExertionLevel;
      p.jetData.currentAngle = .37;
      p.maxEffectiveJetVelocity = 10;
    }
    if (p.nodeType === N.SWIMMER) {
      p.swimmerActuation.magnitude = config.MAX_SWIMMER_OUTPUT_MAGNITUDE * p.currentExertionLevel;
      p.swimmerActuation.angle = .61;
    }
  }
  motor.dyeLoad = load;
  if (reserve !== undefined) supply(b, motor, reserve);
  const command = { ...motor.jetData, ...motor.swimmerActuation, level: motor.currentExertionLevel };
  const key = type === N.JET ? 'energyCostFromJetNodes' : 'energyCostFromSwimmerNodes';
  const cost = b[key];
  const dye = b._updateEnergyBudget(DT, w.fluid, b.nutrientField, b.lightField);
  b._performPhysicalUpdates(DT, w.fluid, dye);
  assert.equal(b.isUnstable, false);
  assert.deepEqual({ ...motor.jetData, ...motor.swimmerActuation, level: motor.currentExertionLevel }, command);
  return {
    wake: motorFlow(motor), other: motorFlow(neighbor), cost: b[key] - cost,
    drift: b.fluidCouplingCarryDisplacement,
    points: b.massPoints.map(p => [p.pos.x, p.pos.y]),
    momentum: ['x', 'y'].map(axis => b.massPoints.reduce((sum, p) =>
      sum + p.mass * (p.pos[axis] - p.prevPos[axis]) / DT, 0)),
  };
}

// Change the distribution alone. Keep total energy and all commands fixed.
function supply(b, cell, ratio) {
  const share = b.creatureEnergy / (b.massPoints.length-1+ratio);
  for (const p of b.massPoints) p.localReserve = p === cell ? share*ratio : share;
  prepareTissuePower(b);
}

test('local motor failure removes recoil and discharge, preserving drift and the other stroke', async t => {
  const w = await basin(t);
  const bytes = encodeBody(w.population.find(b => b.numSwimmerNodes && b.numJetNodes));
  for (const type of [N.SWIMMER, N.JET]) for (const fresh of [false,true]) {
    const sample = options => propel(w, bytes, type, 0, fresh, options);
    const full = sample({ reserve:1 }), half = sample({ reserve:.45 });
    const idle = sample({ idle:true });
    assert.ok(full.cost > 0);
    close(half.cost, full.cost/4);
    close(half.wake.x, full.wake.x/2);
    close(half.wake.y, full.wake.y/2);
    for (let i=0; i<2; i++) close(half.momentum[i]-idle.momentum[i], (full.momentum[i]-idle.momentum[i])/2);
    for (const opts of [{}, { current:.1 }, { other:true }]) {
      assert.deepEqual(sample({ ...opts, reserve:0 }), sample({ ...opts, idle:true }));
    }
  }
});

test('a drained emitter stops adding dye to water and paying for its discharge', async t => {
  const w = await basin(t);
  const bytes = encodeBody(w.population.find(b => b.massPoints.length>1 && b.massPoints.some(p => p.nodeType === N.EMITTER)));
  function discharge(ratio) {
    const b = decodeBody(bytes,w.state,w.rules);
    const gland = b.massPoints.find(p => p.nodeType === N.EMITTER);
    for (const p of b.massPoints) p.currentExertionLevel = p === gland ? .5 : 0;
    supply(b, gland, ratio);
    let dye = 0;
    w.fluid.addDensity = (x,y,r,g,b,n) => { dye += n; };
    const initial = b.energyCostFromEmitterNodes;
    const state = b._updateEnergyBudget(DT, w.fluid, b.nutrientField, b.lightField);
    b._performPhysicalUpdates(DT,w.fluid,state);
    return { dye, cost:b.energyCostFromEmitterNodes-initial };
  }
  const full = discharge(1), half = discharge(.45);
  assert.ok(full.dye>0 && full.cost>0);
  close(half.cost, full.cost/4);
  close(half.dye, full.dye/2);
  assert.deepEqual(discharge(0),{ dye:0,cost:0 });
});

test('violet reduces held and fresh work, water discharge and whole-body recoil without cancelling passive drift', async t => {
  const w = await basin(t);
  const b = w.population.find(b => b.numSwimmerNodes && b.numJetNodes);
  const bytes = encodeBody(b);
  for (const type of [N.SWIMMER, N.JET]) {
    for (const fresh of [false, true]) {
      const sample = (load, options) => propel(w, bytes, type, load, fresh, options);
      const full = sample(0), half = sample(.4), blocked = sample(.8), rest = sample(0, { idle: true });
      assert.ok(full.cost > 0 && Math.hypot(full.wake.x, full.wake.y) > 0);
      close(half.cost, full.cost / 4);
      close(half.wake.x, full.wake.x / 2);
      close(half.wake.y, full.wake.y / 2);
      for (let i = 0; i < 2; i++) {
        const kick = full.momentum[i] - rest.momentum[i];
        assert.ok(Math.abs(kick) > 0);
        close(half.momentum[i] - rest.momentum[i], kick / 2);
      }
      assert.deepEqual(blocked, rest);
      const drift = sample(1, { current: .1 });
      assert.ok(drift.drift > 0);
      assert.deepEqual(drift, sample(0, { current: .1, idle: true }));
      // A blocked motor still has mass and inertia but must not dilute the
      // other motor's gain by contributing to the active motor count.
      const second = sample(1, { other: true });
      assert.ok(Math.hypot(second.other.x, second.other.y) > 0);
      assert.deepEqual(second, sample(0, { other: true, idle: true }));
    }
  }
});

test('red impairs only the affected collector and preserves upkeep on both cells', async t => {
  const w = await basin(t);
  const b = w.population.find(b => b.massPoints.filter(p => p.nodeType === N.PHOTOSYNTHETIC).length === 2);
  const bytes = encodeBody(b);
  w.state.lightField.fill(1);
  w.state.depthField.fill(.3); // Hold both collectors on a sunlit shelf.
  function collect(first, second, reserve) {
    const copy = decodeBody(bytes, w.state, w.rules);
    // Isolate cell upkeep. A collector can also supply a venomous link,
    // whose optional refill slows down when its support is impaired.
    for (const link of copy.springs) link.venom = 0;
    const [a, b] = copy.massPoints.filter(p => p.nodeType === N.PHOTOSYNTHETIC);
    a.dyeLoad = first;
    b.dyeLoad = second;
    if (reserve !== undefined) supply(copy, a, reserve);
    copy._updateEnergyBudget(DT, w.fluid, w.state.nutrientField, w.state.lightField);
    return { gain: copy.energyGainedFromPhotosynthesisThisTick, upkeep: copy.energyCostFromBaseNodes + copy.energyCostFromPhotosyntheticNodes };
  }
  const both = collect(0, 0), left = collect(0, 1), right = collect(1, 0), neither = collect(1, 1);
  assert.ok(left.gain > 0 && right.gain > 0 && neither.upkeep > 0);
  assert.equal(neither.gain, 0);
  close(both.upkeep, neither.upkeep);
  close(both.gain, left.gain + right.gain);
  close(collect(.4, 0).gain, left.gain / 2 + right.gain);
  close(collect(0, 0, 0).gain, right.gain);
  close(collect(0, 0, .45).gain, left.gain / 2 + right.gain);
});

test('red resistance protects photosynthesis but still costs energy in clear water', async t => {
  const w = await basin(t);
  const b = w.population.find(b => b.massPoints.some(p => p.nodeType === N.PHOTOSYNTHETIC));
  const bytes = encodeBody(b);
  w.state.lightField.fill(1);
  w.state.depthField.fill(.3); // Hold both collectors on a sunlit shelf.
  function measure(resistance, bath) {
    const copy = decodeBody(bytes, w.state, w.rules);
    copy.chemistry = { Cyan: 0, Amber: 0, Violet: 0, Red: resistance };
    copy.creatureEnergy = copy.currentMaxEnergy / 2;
    if (bath) {
      w.fluid.densityR.fill(150);
      for (let t = 0; t < 3; t += DT) sampleChemistry(copy, w.fluid, DT);
      // Measure immediately after a rinse to hold optical conditions fixed.
      w.fluid.densityR.fill(0);
    }
    const upkeep = chemistryMaintenance(copy) * DT;
    copy._updateEnergyBudget(DT, w.fluid, w.state.nutrientField, w.state.lightField);
    return { gain: copy.energyGainedFromPhotosynthesisThisTick, energy: copy.creatureEnergy,
      basal: copy.energyCostFromBaseNodes, upkeep };
  }
  const clear = measure(0, false), resistant = measure(1, false);
  assert.ok(clear.gain > 0 && resistant.upkeep > clear.upkeep);
  close(resistant.gain, clear.gain);
  close(resistant.basal - clear.basal, resistant.upkeep - clear.upkeep);
  close(clear.energy - resistant.energy, resistant.upkeep - clear.upkeep);
  assert.equal(measure(0, true).gain, 0);
  assert.deepEqual(measure(1, true), resistant);
});

test('only the midpoint dose inhibits a muscle, preserving its passive spring and held excitation', async t => {
  const w = await basin(t);
  const bytes = encodeBody(w.population[0]);
  function force(load, excitation, violetAt) {
    const body = decodeBody(bytes, w.state, w.rules);
    const [a, b] = body.massPoints;
    for (const p of [a, b]) {
      p.senescenceScale = 1;
      p.radius = 1;
      p.dyeLoad = 1;
      p.force.x = p.force.y = 0;
    }
    a.pos.x = a.pos.y = b.pos.y = 0;
    b.pos.x = 11;
    const edge = new Spring(a, b, 100, 0, 10);
    Object.assign(edge, { excitation, activation: excitation, contractility: .2, dyeLoad: load });
    body.muscles = [edge];
    if (violetAt !== undefined) {
      // Resolve the whole 11-unit spring so the two ends and the middle
      // can each be dosed separately. Keep the same load on its endpoints.
      const violet = new Float32Array(12);
      violet[violetAt] = 150;
      const bath = { scaleX: 1, scaleY: 1, IX: x => x,
        densityR: violet, densityG: new Float32Array(12), densityB: violet };
      const sample = { massPoints: [], chemistry: { Violet: 0 }, muscles: [edge] };
      for (let i = 0; i < 180; i++) sampleChemistry(sample, bath, DT);
    }
    const cost = activateMuscles(body, DT);
    edge.applyForce();
    b.pos.x = 10;
    debitMuscleWork(body);
    assert.equal(edge.activation, excitation);
    return { tension: edge.muscleTension, cost, work: body.energyCostFromMuscleWork, force: a.force.x };
  }
  const healthy = force(0, 1), half = force(.4, 1), blocked = force(1, 1), rest = force(0, 0);
  assert.ok(healthy.tension > 0 && healthy.cost > 0 && healthy.work > 0);
  assert.ok(rest.force > 0);
  assert.deepEqual(blocked, rest);
  assert.deepEqual(force(0, 1, 0), healthy);
  assert.deepEqual(force(0, 1, 11), healthy);
  assert.deepEqual(force(0, 1, 5), rest);
  for (const key of ['tension', 'cost', 'work', 'force'])
    close(half[key], (healthy[key] + rest[key]) / 2);
});
