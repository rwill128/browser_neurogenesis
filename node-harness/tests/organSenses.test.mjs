import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Vec2 } from '../../sim-server/public/full-sim/js/utils.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { EyeTargetType, NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import {
  ORGAN_INPUTS, ORGAN_LABELS, bodyHeading, rayTransmittance, sampleOrganSenses,
} from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

const field = (sx = 5, sy = 5) => new FluidField(24, 0, 0, 1 / 60, sx, sy);
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);
function setUp(t) {
  const settings = {
    SENSORY_CONTROL: true, GRID_COLS: 1, GRID_ROWS: 1, GRID_CELL_SIZE: 100,
    EYE_DETECTION_RADIUS: 50, globalLightMultiplier: 0.8,
  };
  const prev = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => Object.assign(config, prev));
  const eye = { pos: new Vec2(12, 12), nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE };
  const body = Object.assign(Object.create(SoftBody.prototype), {
    massPoints: [eye], spatialGrid: [[]], creatureEnergy: 52, currentMaxEnergy: 200,
    brain: { brainNode: { neuronData: { previousEnergyForReward: 50 } } },
  });
  return { body, eye, cells: body.spatialGrid[0], fluid: field() };
}

test('optical depth uses physical segment lengths, including diagonal corners and fractional end cells', () => {
  const f = field(6, 8);
  f.densityR[f.IX(1, 1)] = 255;
  f.densityB[f.IX(2, 2)] = 127.5;
  f.densityG[f.IX(1, 2)] = 255; // touches the ray at a single corner
  const a = new Vec2(9, 12), b = new Vec2(18, 24);
  const expected = Math.exp(-0.135 * (5 + 10 * 0.5));
  close(rayTransmittance(f, a, b), expected);
  close(rayTransmittance(f, b, a), expected);
  close(rayTransmittance(f, b, b), 1);
  close(rayTransmittance(f, new Vec2(7, 0), new Vec2(7, 16)), Math.exp(-0.135 * 8));
  close(rayTransmittance(f, new Vec2(18, 13), new Vec2(0, 13)), Math.exp(-0.135 * 6));
  close(rayTransmittance(f, new Vec2(10, 2), new Vec2(12, 2)), 1);
});

test('only rocks intersecting the segment block the eye, including tangent contact', () => {
  const a = new Vec2(1, 1), b = new Vec2(11, 1);
  const cast = (x, y) => rayTransmittance(null, a, b, [{ x, y, radius: 2 }]);
  assert.equal(cast(6, 3), 0);
  assert.equal(cast(6, 3.001), 1);
  assert.equal(cast(14, 1), 1);
  assert.equal(cast(-2, 1), 1);
  assert.equal(cast(12, 1), 0);
});

for (const type of [EyeTargetType.PARTICLE, EyeTargetType.FOREIGN_BODY_POINT]) {
  test(`eye type ${type} finds a farther visible target and resets when the path goes dark`, t => {
    const { eye, cells, body, fluid } = setUp(t);
    eye.eyeTargetType = type;
    const item = pos => type === EyeTargetType.PARTICLE
      ? { type: 'particle', particleRef: { life: 1, pos } }
      : { type: 'softbody_point', pointRef: { pos }, bodyRef: {} };
    cells.push(item(new Vec2(12, 52)), item(new Vec2(32, 12)));
    const rocks = [{ x: 22, y: 12, radius: 4 }];
    let queries = 0;
    fluid.reefs = { visible(...bounds) {
      assert.deepEqual(bounds, [-38, -38, 62, 62]);
      queries++;
      return rocks;
    } };
    fluid.densityG[fluid.IX(2, 10)] = 127.5;
    body._updateEyeNodes(fluid);
    assert.equal(queries, 1);
    assert.equal(eye.seesTarget, true);
    close(eye.nearestTargetDirection, Math.PI / 2);
    close(eye.nearestTargetMagnitude, 0.8);
    close(eye.eyeTransmission, Math.exp(-0.135));
    close(sampleOrganSenses(body, eye, fluid)[4], eye.eyeTransmission / 2);

    fluid.densityB.fill(255);
    body._updateEyeNodes(fluid);
    assert.equal(eye.seesTarget, false);
    assert.equal(eye.eyeTransmission, 0);
    assert.equal(eye.eyeDyeIndex, -1);
    const senses = sampleOrganSenses(body, eye, fluid);
    for (const i of [3, 4, 5, 11, 12, 13, 15]) close(senses[i], 0);

    config.SENSORY_CONTROL = false;
    body._updateEyeNodes(fluid);
    assert.equal(queries, 2);
    assert.equal(eye.seesTarget, true);
    close(eye.nearestTargetDirection, 0);
    close(eye.nearestTargetMagnitude, 0.4);
  });
}

test('the 16 organ slots use a shared body frame, mixed RGB, measured contact, light and completed energy change', t => {
  const { body, eye, fluid } = setUp(t);
  body.massPoints = [{ pos: new Vec2(12, 8) }, eye, { pos: new Vec2(12, 4) }];
  close(bodyHeading(body), Math.PI / 2);
  const local = fluid.IX(2, 2), target = fluid.IX(5, 5);
  Object.assign(eye, {
    seesTarget: true, nearestTargetMagnitude: 0.3, nearestTargetDirection: Math.PI,
    eyeTransmission: 0.6, eyeDyeIndex: target, reefContact: { pressure: 0.75 },
  });
  fluid.densityR[local] = 51;
  fluid.densityG[local] = 102;
  fluid.densityB[local] = 153;
  fluid.densityR[target] = 255;
  fluid.densityG[target] = 204;
  fluid.densityB[target] = 51;
  fluid.Vx[local] = 0.25;
  fluid.Vy[local] = -1;
  const light = new Float32Array(fluid.size ** 2);
  light[local] = 0.5;
  assert.equal(ORGAN_INPUTS, 16);
  assert.equal(new Set(ORGAN_LABELS).size, ORGAN_INPUTS);
  const out = new Float64Array(ORGAN_INPUTS + 2).fill(-100);
  const readings = sampleOrganSenses(body, eye, fluid, light, out, 1);
  const expected = [-100, 0.2, 0.4, 0.6, 0.6, 0.48, 0.12, 1, Math.tanh(-1), Math.tanh(-0.25),
    0.75, 0.4, 0, 0.6, 0.6, Math.tanh(1), 0.42, -100];
  assert.equal(out, readings);
  expected.forEach((value, i) => close(out[i], value));
  body.creatureEnergy = 48;
  close(sampleOrganSenses(body, eye, null)[14], Math.tanh(-1));
  const empty = sampleOrganSenses(body, body.massPoints[0], null);
  assert.equal(empty.length, ORGAN_INPUTS);
  assert.ok(empty.every(Number.isFinite));
  assert.equal(empty[6], 0);
  assert.equal(empty[9], 0);
});
