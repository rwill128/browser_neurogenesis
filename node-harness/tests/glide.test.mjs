import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { saveStream, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import {
  inspectMotion,
  motionPanel,
  dischargeBearing,
  dischargeArrow,
} from '../../sim-server/public/observatory/motorView.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import {
  MIN_COUPLING,
  validCoupling,
  varyCoupling,
  Propulsion,
} from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { SoftBody } from '../../js/classes/SoftBody.js';
import config from '../../js/config.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import { NodeType as N } from '../../js/classes/constants.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);

test('coupling varies across otherwise identical founding bodies, and can mutate independently of a motor', async (t) => {
  const world = async (rules) => {
    const w = await createBasin({ seed: 7319, rules, gpu: false });
    t.after(() => w.dispose());
    return w;
  };
  const prior = await world(61);
  const w = await world(62);
  const values = w.population.map((b) => b.waterCoupling);
  assert.ok(values.every(validCoupling));
  assert.ok(Math.min(...values) < 0.05 && Math.max(...values) > 0.8);
  for (const [i, b] of w.population.entries()) {
    const a = prior.population[i];
    assert.equal(a.waterCoupling, undefined);
    assert.equal(b.motorImpulseMagnitudeCap, a.motorImpulseMagnitudeCap);
    assert.deepEqual(b.blueprintPoints, a.blueprintPoints);
    assert.deepEqual(b.brain.brainNode.neuronData.rawOutputs, a.brain.brainNode.neuronData.rawOutputs);
    assert.deepEqual(
      b.massPoints.map((p) => p.pos),
      a.massPoints.map((p) => p.pos),
    );
  }
  const parent = w.population[0];
  parent.waterCoupling = 0.125;
  const child = (rate) => {
    config.GLOBAL_MUTATION_RATE_MODIFIER = rate;
    return withRandomSource(mulberry32(912), () => new SoftBody(-1, 150, 176, parent));
  };
  const previous = config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(() => {
    config.GLOBAL_MUTATION_RATE_MODIFIER = previous;
  });
  assert.equal(child(0).waterCoupling, parent.waterCoupling);
  const changed = child(0.8);
  assert.ok(validCoupling(changed.waterCoupling));
  assert.notEqual(changed.waterCoupling, parent.waterCoupling);
  assert.equal(parent.waterCoupling, 0.125);
  assert.equal(
    varyCoupling(MIN_COUPLING, 0.1, () => 0),
    MIN_COUPLING,
  );
  assert.equal(
    varyCoupling(1, 0.1, () => 1),
    1,
  );
});

test('only translation and rotation are retained when the mesh stretches', () => {
  const points = [
    [-3, 4, 1],
    [-1, 0, 2],
    [4, 2, 1],
    [1, -2, 1],
  ].map(([x, y, mass]) => ({
    pos: { x, y },
    mass,
    invMass: 1 / mass,
    prevPos: { x: x - 0.5 + 0.025 * (y - 0.8) - 0.075 * x, y: y + 0.2 - 0.025 * x - 0.075 * (y - 0.8) },
  }));
  const s = new Propulsion({ massPoints: points }, 6.25, 4.58, 0.018, config);
  near(s.cx, 0);
  near(s.cy, 0.8);
  near(s.turn, 0.025);
  for (const p of points) {
    const v = { x: 0, y: 0 };
    s.coast(p, v, 1);
    near(v.x, 0.5 - 0.025 * (p.pos.y - 0.8));
    near(v.y, -0.2 + 0.025 * p.pos.x);
  }
});

test('one real stroke coasts farther under lower coupling while the same current carries it less', async (t) => {
  const w = await createBasin({ rules: 62, gpu: false, seed: 7319 });
  t.after(() => w.dispose());
  const animal = w.population.find((b) => b.numSwimmerNodes && b.massPoints.every((p) => !p.isFixed));
  const bytes = encodeBody(animal);
  const angle = 0.72;
  const project = (x, y) => x * Math.cos(angle) + y * Math.sin(angle);
  function run(coupling, pulse, current) {
    const f = w.fluid,
      b = decodeBody(bytes, w.state);
    b.translateBody(300 - b.getAveragePosition().x, 220 - b.getAveragePosition().y);
    b.waterCoupling = coupling;
    f.clear();
    for (const p of b.massPoints) {
      p.prevPos.copyFrom(p.pos);
      p.force.x = p.force.y = p.currentExertionLevel = 0;
      if (p.jetData) p.jetData.currentMagnitude = 0;
      if (p.swimmerActuation) p.swimmerActuation.magnitude = 0;
    }
    const p = b.massPoints.find((q) => q.nodeType === N.SWIMMER);
    let travel = 0;
    for (let i = 0; i < 60; i++) {
      f.Vx.fill(current);
      f.Vy.fill(0);
      p.swimmerActuation = { magnitude: i === 0 ? pulse : 0, angle };
      b._performPhysicalUpdates(DT, f);
      if (i === 0 && pulse) {
        near(Math.cos(dischargeBearing(motorFlow(p), 62)), -Math.cos(angle));
        const arrow = dischargeArrow(p, 3, 62);
        near(arrow.uy, -Math.sin(angle));
      }
      const { vx, vy } = inspectMotion(b);
      travel += DT * project(vx, vy);
    }
    assert.ok(!b.isUnstable);
    return travel;
  }
  const coast = (c) => run(c, 3, 0) - run(c, 0, 0);
  const drift = (c) => run(c, 0, 0.05) - run(c, 0, 0);
  assert.ok(coast(0.05) > 5 * coast(1));
  assert.ok(drift(0.05) < 0.6 * drift(1));
});

test('movement readout and the next physical step survive a save, with invalid coupling rejected', async (t) => {
  const w = await createBasin({ rules: 62, gpu: false, seed: 1321 });
  t.after(() => w.dispose());
  for (let i = 0; i < 5; i++) await w.step();
  const b = w.population[0],
    snapshot = inspectMotion(b);
  assert.deepEqual(unpackView(packView(w, b.id).packet).development.motion, snapshot);
  assert.match(motionPanel(snapshot), /Water coupling/);
  const save = () => new Response(saveStream(w)).blob();
  const read = async (file) => loadStream(file.stream(), undefined, { gpu: false });
  const prior = await save();
  b.waterCoupling = 0;
  await assert.rejects(read(await save()));
  b.waterCoupling = snapshot.coupling;
  await w.step();
  const expected = encodeBody(b);
  const other = await read(prior);
  t.after(() => other.dispose());
  assert.deepEqual(inspectMotion(other.living.get(b.id)), snapshot);
  await other.step();
  assert.deepEqual(encodeBody(other.living.get(b.id)), expected);
});
