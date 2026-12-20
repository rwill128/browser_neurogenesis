import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { FluidField } from '../../sim-server/public/full-sim/js/classes/FluidField.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType as N, EyeTargetType, RLRewardStrategy } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { restHeading } from '../../sim-server/public/full-sim/js/classes/materialAxis.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { wrap } from '../../sim-server/public/full-sim/js/engine/topology.mjs';
import { reversedInput } from '../../sim-server/public/observatory/foodBearing.mjs';
import { gatherWithRotation } from '../../scripts/replay-foraging.mjs';

beforeEach(t => {
  const settings = {
    EVOLUTION_RULES: 113, TRANSMIT_LEARNING: true, RECURRENT_LEARNING: true, SENSORY_CONTROL: true,
    NUMERIC_POLICY_INPUTS: true, GRID_COLS: 25, GRID_ROWS: 19, GRID_CELL_SIZE: 24,
    WORLD_WIDTH: 600, WORLD_HEIGHT: 440, globalLightMultiplier: 1, EYE_DETECTION_RADIUS: 52,
  };
  const old = Object.fromEntries(Object.keys(settings).filter(k => Object.hasOwn(config, k)).map(k => [k, config[k]]));
  Object.assign(config, settings);
  t.after(() => {
    for (const k of Object.keys(settings)) if (!Object.hasOwn(old, k)) delete config[k];
    Object.assign(config, old);
  });
});

// The same four spokes in uniform still water. Moving the two side cells
// to opposite ends preserves all strains and the direction of the body axis.
function specimen({ flip = 1, angle = 0, arm = 8, origin = [300, 220], target = [3.5, 0], light = 1,
  kind = EyeTargetType.PARTICLE } = {}) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const place = (x, y) => ({ x: origin[0] + x * c - y * s, y: origin[1] + x * s + y * c });
  const sites = [
    [N.JET, arm, 0], [N.NEURON, -8, 0], [N.EYE, 0, 0],
    [N.EATER, 0, 7 * flip], [N.PHOTOSYNTHETIC, 0, -7 * flip],
  ];
  const plan = sites.map(([, relX, relY], i) => ({ policyLocus: 'locus/1/' + i, relX, relY, radius: 1.5 }));
  const points = plan.map(({ policyLocus, relX, relY, radius }, i) => {
    const pos = place(relX, relY);
    return { nodeType: sites[i][0], policyOrigin: policyLocus, radius, pos, prevPos: { ...pos },
      mass: 1, ageTicks: 1, sensedFluidVelocity: { x: 0, y: 0 } };
  });
  const eye = points[2], pos = place(...target);
  pos.x = wrap(pos.x, config.WORLD_WIDTH);
  pos.y = wrap(pos.y, config.WORLD_HEIGHT);
  eye.eyeTargetType = kind;
  const body = Object.assign(Object.create(SoftBody.prototype), {
    id: 1, massPoints: points, blueprintPoints: plan, restAxis: restHeading(plan),
    springs: points.filter(p => p !== eye).map(p => ({ p1: eye, p2: p,
      restLength: Math.hypot(eye.pos.x - p.pos.x, eye.pos.y - p.pos.y) })),
    rewardStrategy: RLRewardStrategy.ENERGY_CHANGE, surfaceGenes: { sensitivity: 0 },
    spatialGrid: [], creatureEnergy: 100, currentMaxEnergy: 200,
    numJetNodes: 1, numEyeNodes: 1, numSwimmerNodes: 0, numEaterNodes: 1, numEmitterNodes: 0,
    numPredatorNodes: 0, numPotentialGrabberNodes: 0, numAttractorNodes: 0, numRepulsorNodes: 0,
  });
  const field = new FluidField(96, 0, 0, 1 / 60, 600 / 96, 440 / 96);
  const illumination = new Float32Array(96 ** 2).fill(light);
  const item = kind === EyeTargetType.PARTICLE
    ? { type: 'particle', particleRef: { pos, life: 1, radius: 1 } }
    : { type: 'softbody_point', pointRef: { pos }, bodyRef: {} };
  body.spatialGrid[Math.floor(pos.x / 24) + 25 * Math.floor(pos.y / 24)] = [item];
  const brain = body.brain = withRandomSource(mulberry32(17), () => new Brain(body));
  const nd = brain.brainNode.neuronData;
  body._updateEyeNodes(field, illumination);
  const gather = () => brain._gatherBrainInputs(field, illumination, illumination);
  const input = gather(), keys = nd.policyLayout.inputs;
  assert.equal(input.length, keys.length);
  assert.ok(input.every(Number.isFinite));
  return { brain, eye, gather, input, keys, start: nd.motionStart, points };
}

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-12, `${x} vs ${y}`);
function checkPair({ keys, input }, prefix, x, y, gain = 1) {
  const j = keys.indexOf(prefix + '/forward');
  assert.ok(j >= 0, prefix);
  assert.equal(keys[j + 1], prefix + '/lateral');
  const norm = Math.hypot(52, x, y);
  close(input[j], gain * x / norm);
  close(input[j + 1], gain * y / norm);
}

test('two mirrored mouths are indistinguishable in R112 and separable by position in R113', () => {
  config.EVOLUTION_RULES = 112;
  const a = specimen(), b = specimen({ flip: -1 });
  assert.ok(a.eye.seesTarget && b.eye.seesTarget);
  assert.equal(a.points[3].pos.y - b.points[3].pos.y, 14);
  assert.equal(a.input.length, 104);
  assert.deepEqual(a.keys, b.keys);
  assert.deepEqual(a.input, b.input);
  config.EVOLUTION_RULES = 113;
  const x = specimen(), y = specimen({ flip: -1 });
  assert.deepEqual(x.keys, y.keys);
  const withoutMap = rows => [...rows.slice(0, a.start), ...rows.slice(x.start)];
  assert.deepEqual(withoutMap(x.keys), a.keys);
  assert.deepEqual(withoutMap(x.input), a.input);
  assert.deepEqual(x.keys.filter((key, i) => x.input[i] !== y.input[i]), [
    'pose/locus/1/3/1/lateral', 'pose/locus/1/4/2/lateral',
  ]);
  checkPair(x, 'pose/locus/1/3/1', 0, 7);
  checkPair(y, 'pose/locus/1/3/1', 0, -7);
});

test('every organ and both eye types share a body frame, including an off-center dim ray', () => {
  for (const kind of [EyeTargetType.PARTICLE, EyeTargetType.FOREIGN_BODY_POINT]) {
    for (const angle of [0, 1.2, -2.9]) {
      // The longer front arm puts the center one unit ahead of the eye.
      const r = specimen({ angle, arm: 13, target: [17, -12], kind, light: .25 });
      assert.equal(r.eye.eyeTransmission, .25);
      const columns = [];
      for (const [i, [x, y]] of [[12, 0], [-9, 0], [-1, 0], [-1, 7], [-1, -7]].entries()) {
        const p = r.points[i], key = p.policyOrigin + '/' + p.nodeType;
        const pose = 'pose/' + key;
        columns.push(pose + '/forward', pose + '/lateral');
        checkPair(r, pose, x, y);
        if (p === r.eye) {
          const image = 'image/' + key + '/' + kind;
          columns.push(image + '/forward', image + '/lateral');
          checkPair(r, image, 16, -12, .25);
        }
      }
      assert.deepEqual(r.keys.slice(r.start - columns.length, r.start), columns);
      assert.equal(r.keys[r.start], 'motion/forward');
    }
  }
});

test('a blank eye exposes neither the hidden target nor a projection at its own offset', () => {
  const a = specimen({ arm: 13, light: 0 }), b = specimen({ arm: 13, light: 0, target: [-15, 4] });
  assert.equal(a.eye.seesTarget, false);
  assert.deepEqual(a.input, b.input);
  checkPair(a, 'image/locus/1/2/6/0', 0, 0);
  checkPair(a, 'pose/locus/1/2/6', -1, 0);
  const lit = specimen({ arm: 13 });
  lit.eye.seesTarget = false; // The previous range, bearing and transmission are still in memory.
  checkPair({ keys: lit.keys, input: lit.gather() }, 'image/locus/1/2/6/0', 0, 0);
});

test('live tissue and the nearest periodic image stay in one frame across both joins', () => {
  const r = specimen({ origin: [597, 4], target: [17, -12] });
  assert.ok(r.eye.seesTarget);
  checkPair(r, 'image/locus/1/2/6/0', 17, -12);
  checkPair(r, 'pose/locus/1/0/7', 8, 0);
  r.points[3].pos.y += 2;
  r.points[4].pos.y -= 2;
  const stretched = { keys: r.keys, input: r.gather() };
  checkPair(stretched, 'pose/locus/1/3/1', 0, 9);
  checkPair(stretched, 'pose/locus/1/4/2', 0, -9);
  checkPair(stretched, 'image/locus/1/2/6/0', 17, -12);
});

test('the preview reverses a real optical ray about its eye, preserving body pose and all other inputs', () => {
  const r = specimen({ angle: -2.9, arm: 13, target: [17, -12], light: .25 });
  const preview = reversedInput(r.brain, r.input, [r.eye]);
  // Constant energy and a static body give the same derivative on repeated gathers.
  const real = gatherWithRotation([r.eye], Math.PI, n => {
    assert.equal(n, 1);
    return r.gather();
  });
  assert.deepEqual(preview, real);
  assert.deepEqual(r.gather(), r.input);
  checkPair({ keys: r.keys, input: preview }, 'image/locus/1/2/6/0', -18, 12, .25);
  assert.equal(r.keys.filter((_, i) => preview[i] !== r.input[i]).length, 5);
});
