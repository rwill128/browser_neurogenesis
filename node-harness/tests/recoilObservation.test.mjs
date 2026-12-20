import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { MovementType, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { Propulsion } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' vs ' + b);
const start = () => createBasin({ rules: 113, seed: 7319, scale: 1, habitat: 'basin', gpu: false });

test('stroke observations sum to the linear and angular impulses actually distributed across the mesh', () => {
  const settings = {
    EVOLUTION_RULES: 113, SWIMMER_NODE_ENERGY_COST: 3, JET_NODE_ENERGY_COST: 2,
    MAX_SWIMMER_OUTPUT_MAGNITUDE: 6, MAX_JET_OUTPUT_MAGNITUDE: 0.18,
  };
  for (const cap of [0, 2, 5]) {
    const points = [[2, 10, 2], [1, 6, 12], [3, 4, 8], [9, 70, 5], [7, -8, 90]].map(([mass, x, y]) =>
      ({ mass, invMass: 1 / mass, pos: { x, y }, force: { x: 0, y: 0 } }));
    const [jet, swimmer, , fixed, immobile] = points;
    fixed.isFixed = true;
    immobile.invMass = 0;
    Object.assign(jet, { nodeType: N.JET, jetData: { currentMagnitude: 0.15, currentAngle: 0.4 },
      currentExertionLevel: 1, maxEffectiveJetVelocity: 1 });
    Object.assign(swimmer, { nodeType: N.SWIMMER, swimmerActuation: { magnitude: 4, angle: -1 } });
    const events = [];
    const body = { massPoints: points, motorImpulseMagnitudeCap: cap, _getNodeSenescenceScale: () => 1,
      spatialGrid: { observeRecoil: (...args) => events.push(args) } };
    const stroke = new Propulsion(body, 6.25, 4.5, 0.018, settings);
    stroke.prepare(jet, 0.15, 0.4, true);
    stroke.recoil(jet, { x: stroke.wx, y: stroke.wy }, DT);
    stroke.prepare(swimmer, 4, -1, false);
    const wake = { x: stroke.wx, y: stroke.wy };
    for (const p of [fixed, swimmer, immobile]) stroke.recoil(p, wake, DT);
    stroke.apply(DT);
    assert.equal(events.length, 2);
    let px = 0, py = 0, spin = 0;
    const cx = 38 / 6, cy = 40 / 6;
    for (const [i, [owner, p, x, y, angular, mx, my]] of events.entries()) {
      assert.equal(owner, body);
      assert.equal(p, points[i]);
      close(mx, cx);
      close(my, cy);
      close(angular, (p.pos.x - cx) * y - (p.pos.y - cy) * x);
      px += x;
      py += y;
      spin += angular;
    }
    assert.ok(Math.abs(spin) > 1);
    for (const { pos, force } of points) {
      px -= force.x * DT;
      py -= force.y * DT;
      spin -= ((pos.x - cx) * force.y - (pos.y - cy) * force.x) * DT;
    }
    close(px, 0);
    close(py, 0);
    close(spin, 0);
  }
});

test('real discharges report the clipped water reaction and exclude idle, fixed and blocked motors', async t => {
  const w = await start();
  t.after(() => w.dispose());
  const b = w.population.find(b => b.numJetNodes && b.numSwimmerNodes);
  const jet = b.massPoints.find(p => p.nodeType === N.JET);
  const swimmer = b.massPoints.find(p => p.nodeType === N.SWIMMER);
  const before = config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP;
  t.after(() => { config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP = before; });
  config.JET_TO_FLUID_IMPULSE_COMPONENT_CAP = 0.05;
  const events = new Map();
  w.state.spatialGrid.observeRecoil = (owner, p, x, y) => {
    assert.equal(owner, b);
    assert.ok(!events.has(p));
    events.set(p, { x, y });
  };
  for (const p of b.massPoints) {
    p.currentExertionLevel = 0;
    if (p.swimmerActuation) p.swimmerActuation.magnitude = 0;
  }
  jet.currentExertionLevel = swimmer.currentExertionLevel = 1;
  jet.maxEffectiveJetVelocity = 1;
  jet.jetData.currentMagnitude = 0.18;
  jet.jetData.currentAngle = 0;
  swimmer.swimmerActuation = { magnitude: 6, angle: Math.PI / 2 };
  const step = () => {
    w.fluid.clear();
    events.clear();
    b._performPhysicalUpdates(DT, w.fluid);
  };
  step();
  assert.equal(events.size, 2);
  const { scaleX, scaleY } = w.fluid;
  const scale = Math.sqrt(scaleX * scaleY);
  const jetScale = config.MAX_SWIMMER_OUTPUT_MAGNITUDE / config.MAX_JET_OUTPUT_MAGNITUDE *
    Math.sqrt(config.JET_NODE_ENERGY_COST / config.SWIMMER_NODE_ENERGY_COST);
  close(motorFlow(jet).x, 0.05);
  close(events.get(jet).x, -0.05 * scaleX * jetScale / scale);
  close(events.get(swimmer).y, -motorFlow(swimmer).y * scaleY / (scale * config.SWIMMER_TO_FLUID_FEEDBACK));
  assert.ok(events.get(swimmer).y > 0);
  swimmer.swimmerActuation.magnitude = 0;
  jet.maxEffectiveJetVelocity = 0;
  step();
  assert.equal(events.size, 0);
  jet.maxEffectiveJetVelocity = 1;
  jet.movementType = MovementType.FIXED;
  step();
  assert.ok(motorFlow(jet).x > 0);
  assert.equal(events.size, 0);
});

test('observing strokes does not alter a CPU continuation, RNG or checkpoint bytes', async () => {
  async function trial(observe) {
    const w = await start();
    try {
      const kinds = new Set();
      if (observe) w.state.spatialGrid.observeRecoil = (b, p) => {
        assert.equal(w.living.get(b.id), b);
        assert.ok(b.massPoints.includes(p));
        kinds.add(p.nodeType);
      };
      for (let i = 0; i < 4; i++) await w.step();
      if (observe) assert.deepEqual(kinds, new Set([N.SWIMMER, N.JET]));
      return [w.checkpoint.rng.getState(), await digest(w)];
    } finally {
      w.dispose();
    }
  }
  assert.deepEqual(await trial(true), await trial(false));
});
