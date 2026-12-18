import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { createReefs } from '../../sim-server/public/observatory/reefs.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { MassPoint } from '../../js/classes/MassPoint.js';
import { NodeType } from '../../js/classes/constants.js';
import config from '../../js/config.js';

const dt = 1 / 60;

test('separate activation and upkeep costs follow each point through a shared energy pass', async t => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321 });
  t.after(() => w.dispose());
  const b = w.population.find(b => b.massPoints.length >= 3);
  b.muscles = null;
  let upkeep = b.energyCostFromActuationUpkeep, events = b.energyCostFromActuationEvents;
  for (let i = 0; i < b.massPoints.length; ++i) {
    const p = b.massPoints[i];
    p.nodeType = NodeType.EATER;
    p.__actuationEvaluatedThisTick = i % 2 === 0;
    p.currentExertionLevel = 1 / (1 + i);
    p.isGrabbing = true;
    const exertion = p.currentExertionLevel * b._getNodeSenescenceScale(p);
    for (const cost of [config.EATER_NODE_ENERGY_COST * (exertion * exertion), config.GRABBING_NODE_ENERGY_COST]) {
      upkeep += cost * config.ACTUATION_UPKEEP_COST_FRACTION * dt;
      if (p.__actuationEvaluatedThisTick) events += cost * config.ACTUATION_ACTIVATION_COST_MULTIPLIER * dt;
    }
  }
  b._updateEnergyBudget(dt, null);
  assert.equal(b.energyCostFromActuationUpkeep, upkeep);
  assert.equal(b.energyCostFromActuationEvents, events);
});

test('direct velocity cells and world samplers agree with nonfinite and signed zero components', async t => {
  const w = await createBasin({ gpu: false, scale: 1, seed: 1321 });
  t.after(() => w.dispose());
  const saved = encodeBody(w.population[0]);
  const integrate = input => {
    const b = decodeBody(saved, w.state);
    const impulses = [];
    b._performPhysicalUpdates(dt, {
      scaleX: 5, scaleY: 4, maxVelComponent: 1.5, ...input,
      addDensity() {}, addVelocity(...args) { impulses.push(args); },
    });
    return [encodeBody(b), impulses];
  };
  for (const [vx, vy] of [[0.35, -0.7], [-0, -0], [Infinity, -0.5], [NaN, -Infinity]]) {
    const cell = integrate({ IX: () => 0, Vx: [vx], Vy: [vy] });
    assert.deepEqual(integrate({ getVelocityAtWorld: () => ({ vx, vy }) }), cell);
    assert.deepEqual(integrate({ IX: () => 7, Vx: [], Vy: [], getVelocityAtWorld: () => ({ vx, vy }) }), cell);
  }
});

test('two contacts use full initial momentum once and carry the first impulse into the second', () => {
  const points = [new MassPoint(240, 100, 2, 2), new MassPoint(89, 100, 1, 2), new MassPoint(111, 100, 3, 2)];
  const old = [236, 88, 111];
  points.forEach((p, i) => p.prevPos.x = old[i]);
  const b = { massPoints: points };
  const state = { softBodyPopulation: [b], particles: [] };
  const rock = { id: 1, x: 100, y: 100, radius: 10, fixed: true, mass: 2, vx: 0, vy: 0, grips: 0 };
  const reef = createReefs({ state, config: { WORLD_WIDTH: 600, WORLD_HEIGHT: 440 }, snapshot: [rock] });
  reef.step(dt);
  const vx = (2 * 4 + 1) / (6 * dt);
  const first = -1.12 * vx, second = -1.12 * (vx + first);
  assert.equal(b.reefContacts, 2);
  assert.equal(points[0].reefContact, null);
  assert.deepEqual(points.map(p => p.pos.x), [241, 90, 112]);
  assert.deepEqual(points.map(p => p.prevPos.x), old.map(x => x + (-1 - first * dt) + (2 - second * dt)));
});
