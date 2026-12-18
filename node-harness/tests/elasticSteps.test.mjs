import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import config from '../../js/config.js';
import { Spring } from '../../js/classes/Spring.js';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { Vec2 } from '../../sim-server/public/full-sim/js/utils.js';
import { elasticSteps, ELASTIC_RULES } from '../../sim-server/public/full-sim/js/engine/elasticSteps.mjs';

// Organism 45126 in a 4× Archipelago, seed 1321. Five successive starts
// from tick 58484, after water and actuation but before spring loads.
// The legacy end positions are after integration, before external contacts.
const sample = JSON.parse(readFileSync(new URL('./fixtures/jet-brace.json', import.meta.url)));
const { dt } = sample;
beforeEach(() =>
  Object.assign(config, {
    EVOLUTION_RULES: ELASTIC_RULES,
    WORLD_WIDTH: 2400,
    WORLD_HEIGHT: 1760,
    INTRA_BODY_REPULSION_ENABLED: true,
    INTRA_BODY_REPULSION_SKIP_CONNECTED: false,
    INTRA_BODY_REPULSION_RADIUS_FACTOR: 0.95,
    INTRA_BODY_REPULSION_STRENGTH: 450,
    CONTRACTILE_SPRINGS: true,
    FORCE_ALL_SPRINGS_RIGID: false,
    IS_WORLD_WRAPPING: false,
    KILL_ON_OUT_OF_BOUNDS: false,
    PHYSICS_MOTION_GUARD_ENABLED: true,
    PHYSICS_MAX_ACCELERATION_MAGNITUDE: 120000,
    PHYSICS_MAX_IMPLICIT_VELOCITY_PER_STEP: 240,
    RIGID_CONSTRAINT_PROJECTION_ITERATIONS: 3,
  }),
);
const near = (x, y, tol = 1e-10) => assert.ok(Math.abs(x - y) < tol, x + ' vs ' + y);
function pulse(b, s) {
  const tip = b.massPoints[5];
  [tip.mass, tip.radius, b.springs[5].restLength, b.springs[6].restLength] = s.tip;
  tip.invMass = 1 / tip.mass;
  b.massPoints.forEach((p, i) => {
    [p.force.x, p.force.y] = s.loads[i];
  });
}
function creature(index = 0) {
  const s = sample.steps[index];
  const massPoints = sample.points.map(([nodeType, mass, radius], i) => {
    const [x, y, px, py] = s.pose[i];
    const p = new MassPoint(x, y, mass, radius);
    Object.assign(p, { nodeType, prevPos: new Vec2(px, py) });
    return p;
  });
  const springs = sample.edges.map(([i, j, k, d, l]) => new Spring(massPoints[i], massPoints[j], k, d, l));
  const b = Object.assign(Object.create(SoftBody.prototype), {
    massPoints,
    springs,
    _tempVec1: new Vec2(),
    motionGuardMaxAccelerationBefore: 0,
    motionGuardMaxVelocityBefore: 0,
    motionGuardAccelerationClampEvents: 0,
    motionGuardVelocityClampEvents: 0,
    rigidConstraintProjectionCorrections: 0,
    rigidConstraintProjectionMaxRelativeError: 0,
    _markUnstable(reason) {
      assert.fail(reason);
    },
  });
  pulse(b, s);
  return b;
}
const integrate = (b) => b._performPhysicalUpdates(dt, null, null);
const distance = (s) => Math.hypot(s.p1.pos.x - s.p2.pos.x, s.p1.pos.y - s.p2.pos.y);
function momentum(b, axis) {
  return b.massPoints.reduce(
    (x, p) => x + p.mass * (p.pos[axis] - p.prevPos[axis]) + p.force[axis] * dt * dt,
    0,
  );
}

test('the earlier rules reproduce every archived pre-contact coordinate of the jet incident', () => {
  config.EVOLUTION_RULES = ELASTIC_RULES - 1;
  sample.steps.forEach((s, i) => {
    const b = creature(i);
    integrate(b);
    assert.deepEqual(
      b.massPoints.map((p) => [p.pos.x, p.pos.y]),
      s.after,
    );
  });
});

test('a stiff new brace survives one and four real pulses with conserved impulse and no emergency clipping', () => {
  for (const count of [1, 4]) {
    const b = creature();
    let peak = 0,
      strain = 0;
    for (let i = 0; i < 120; i++) {
      if (i < count) pulse(b, sample.steps[i]);
      const x = momentum(b, 'x'),
        y = momentum(b, 'y');
      assert.equal(elasticSteps(b, dt), 2);
      integrate(b);
      near(momentum(b, 'x'), x);
      near(momentum(b, 'y'), y);
      for (const p of b.massPoints) {
        assert.equal(p.force.x, 0);
        assert.equal(p.force.y, 0);
        peak = Math.max(peak, Math.hypot(p.pos.x - p.prevPos.x, p.pos.y - p.prevPos.y));
      }
      for (const edge of b.springs) strain = Math.max(strain, Math.abs(distance(edge) / edge.restLength - 1));
    }
    assert.ok(peak > 0.1 && peak < 0.65, peak);
    assert.ok(strain < (count === 1 ? 0.05 : 0.16), strain);
    assert.equal(b.motionGuardAccelerationClampEvents, 0);
    assert.equal(b.motionGuardVelocityClampEvents, 0);
  }
});

test('a changing mesh rechecks shared and removed supports and displacement damping', () => {
  const b = creature();
  const tip = b.massPoints[5];
  const edge = b.springs[5];
  const keys = Object.keys(tip);
  b.springs = b.springs.slice(0, 5);
  assert.equal(elasticSteps(b, dt), 1);
  b.springs.push(edge);
  assert.equal(elasticSteps(b, dt), 2);
  tip.invMass = 1;
  edge.p1.invMass = 1;
  assert.equal(elasticSteps(b, dt), 1);
  edge.dampingFactor = 6000;
  assert.ok(elasticSteps(b, dt) > 2);
  assert.deepEqual(Object.keys(tip), keys);
  b.springs = [];
  assert.equal(elasticSteps(b, dt), 1);
});

test('subdividing retains muscle work from the initial length and resolves contact during the step', () => {
  const b = creature(3);
  const a = b.springs[5],
    before = distance(a);
  a.muscleTension = 3;
  integrate(b);
  near(a.lengthAtActivation, before);
  const result = b.massPoints.map((p) => [p.pos.x, p.pos.y]);
  const free = creature(3);
  free.springs[5].muscleTension = 3;
  config.INTRA_BODY_REPULSION_ENABLED = false;
  integrate(free);
  assert.notDeepEqual(
    free.massPoints.map((p) => [p.pos.x, p.pos.y]),
    result,
  );
});

test('a freely translating stiff mesh retains its velocity and accumulates a whole force impulse once', () => {
  const b = creature();
  for (const p of b.massPoints) {
    p.prevPos.x = p.pos.x - 0.3;
    p.prevPos.y = p.pos.y + 0.1;
    p.force.x = p.mass * 36;
    p.force.y = p.mass * -72;
  }
  for (const s of b.springs) s.restLength = distance(s);
  integrate(b);
  for (const p of b.massPoints) {
    near(p.pos.x - p.prevPos.x, 0.31);
    near(p.pos.y - p.prevPos.y, -0.12);
  }
});

test('a swimmer and jet push the same water once even when their mesh is subdivided', async (t) => {
  async function compare(stiff) {
    const w = await createBasin({ gpu: false, seed: 1321, rules: ELASTIC_RULES });
    t.after(() => w.dispose());
    const b = w.population.find((b) => b.numJetNodes && b.massPoints.some((p) => p.nodeType === 5));
    const jet = b.massPoints.find((p) => p.nodeType === 7),
      paddle = b.massPoints.find((p) => p.nodeType === 5);
    jet.currentExertionLevel = 0.95;
    jet.jetData.currentMagnitude = 0.17;
    jet.jetData.currentAngle = 0.2;
    jet.maxEffectiveJetVelocity = 10;
    paddle.swimmerActuation = { magnitude: 1, angle: -Math.PI / 2 };
    paddle.movementType = 2;
    const pushes = [];
    w.fluid.addVelocity = (...args) => pushes.push(args);
    for (const e of b.springs) e.stiffness = stiff ? 4500 : 100;
    const count = elasticSteps(b, dt),
      advance = b._advanceMesh;
    let calls = 0;
    b._advanceMesh = function (...args) {
      calls++;
      return advance.apply(this, args);
    };
    b._performPhysicalUpdates(dt, w.fluid);
    assert.equal(calls, count);
    assert.ok(stiff ? count > 1 : count === 1);
    assert.ok(pushes.length >= 2);
    return pushes;
  }
  assert.deepEqual(await compare(true), await compare(false));
});

test('a stiff live mesh and its next step survive a save without carrying solver scratch', async (t) => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: ELASTIC_RULES });
  t.after(() => w.dispose());
  const b = w.population.find((b) => b.springs.length > 4);
  for (const edge of b.springs) edge.stiffness = 3500;
  assert.ok(elasticSteps(b, dt) > 1);
  w.step();
  const r = await loadStream(saveStream(w), undefined, { gpu: false });
  t.after(() => r.dispose());
  assert.ok(elasticSteps(r.living.get(b.id), dt) > 1);
  const bytes = async (source) => {
    const a = [];
    for await (const block of checkpointFrames(source)) a.push(Buffer.from(block));
    return Buffer.concat(a);
  };
  assert.ok((await bytes(w)).equals(await bytes(r)));
  for (let i = 0; i < 20; i++) {
    w.step();
    r.step();
  }
  assert.ok((await bytes(w)).equals(await bytes(r)));
});

test('the cheap fluid bound agrees with the full solve when link counts, masses and ties change', () => {
  const b = creature();
  let split = 0,
    ordinary = 0;
  for (let round = 1; round <= 320; round++) {
    const edges = b.springs.slice(0, 1 + (round % 7));
    const mesh = { massPoints: b.massPoints, springs: edges };
    const degrees = new Map(b.massPoints.map((p) => [p, 0]));
    let highest = 0;
    for (const [i, e] of edges.entries()) {
      e.stiffness = 80 + (((i + 19) * round * 47) % (round % 2 ? 180 : 3200));
      e.dampingFactor = 4 + ((round * (i + 1)) % 80);
      highest = Math.max(highest, e.stiffness + 2 * e.dampingFactor);
      for (const p of [e.p1, e.p2]) degrees.set(p, degrees.get(p) + 1);
    }
    b.massPoints[1].movementType = round % 3 ? 2 : 0;
    b.massPoints[5].invMass = 1 + (round % 10);
    const degree = Math.max(...b.massPoints.map((p) => degrees.get(p) * p.invMass));
    const exact = elasticSteps(mesh, dt);
    assert.equal(elasticSteps(mesh, dt, highest, degree), exact);
    if (exact > 1) split++;
    else ordinary++;
  }
  assert.ok(ordinary > 50 && split > 50);
});
