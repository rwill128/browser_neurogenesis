import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import {
  NodeType as N,
  EyeTargetType as Eye,
} from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const reading = (p) => [
  p.seesTarget,
  p.nearestTargetMagnitude,
  p.nearestTargetDirection,
  p.eyeTransmission,
  p.eyeDyeIndex,
  p.eyeSeedCoat,
  p.eyeIrradiance,
  p.pigmentReady,
];

// Run both searches against the same live references and original cell
// membership. Disable only the new rejection test for the second search.
function compareEyes(body, scan, fluid) {
  const grid = body.spatialGrid,
    bounds = grid.contactBounds;
  assert.ok(bounds instanceof Float64Array);
  const eyes = body.massPoints.filter((p) => p.nodeType === N.EYE);
  // Both searches get the same distance hint and one tick of exposure.
  const prior = eyes.map(({ pigmentReady, nearestTargetMagnitude }) => ({ pigmentReady, nearestTargetMagnitude }));
  scan.call(body, fluid);
  const result = eyes.map(reading);
  grid.contactBounds = null;
  try {
    eyes.forEach((eye, i) => Object.assign(eye, prior[i]));
    scan.call(body, fluid);
    assert.deepEqual(eyes.map(reading), result);
  } finally {
    grid.contactBounds = bounds;
  }
  return result;
}

// Use the real grid builder and its reverse integration order. The target
// moves before the observer. Its tick-start bucket membership must survive.
async function scene(t, positions, deform, examine) {
  const w = await createBasin({ seed: 17, gpu: false, scale: 1, spawnEyes: true });
  t.after(() => w.dispose());
  w.population.length = 2;
  w.state.particles.length = 0;
  const [observer, target] = w.population;
  for (const b of w.population) {
    b.__newbornStabilityApplied = true;
    b.springs.length = 0;
  }
  const eye = observer.massPoints[0];
  observer.massPoints = [eye];
  Object.assign(eye.pos, { x: 60, y: 60 });
  eye.nodeType = N.EYE;
  eye.eyeTargetType = Eye.FOREIGN_BODY_POINT;
  const originals = positions.map(([x, y], i) => {
    const p = target.massPoints[i];
    Object.assign(p.pos, { x, y });
    return p;
  });
  const growing = target.massPoints[positions.length];
  target.massPoints = originals.slice();
  target.updateSelf = () => deform?.(target, originals, growing);
  let observed = false;
  observer.updateSelf = () => {
    examine(observer, originals, eye);
    observed = true;
  };
  stepWorld(w.state, 1 / 60, {
    config,
    rng: w.checkpoint.rng,
    allowReproduction: false,
    useContactBounds: true,
    maintainCreatureFloor: false,
    maintainParticleFloor: false,
    applyEmitters: false,
    applySelectedPointPush: false,
  });
  assert.ok(observed);
  assert.equal(w.state.spatialGrid.contactBounds, null);
}

test('deformed and shed endpoints remain visible in the original bucket, new growth waits one tick', async (t) => {
  await scene(
    t,
    [
      [60, 43],
      [108, 82],
      [130, 60],
    ],
    (target, [far, shed, outside], growing) => {
      // One candidate in an earlier row sets a distance of 17. Both the old
      // column and row of the shed endpoint lie beyond that distance.
      Object.assign(shed.pos, { x: 63, y: 64 });
      Object.assign(outside.pos, { x: 59, y: 60 }); // Its original cell is outside the eye stencil.
      Object.assign(growing.pos, { x: 60, y: 61 });
      target.massPoints = [far, outside, growing];
    },
    (observer, points, eye) => {
      compareEyes(observer, observer._updateEyeNodes, null);
      assert.equal(eye.nearestTargetMagnitude, 5 / config.EYE_DETECTION_RADIUS);
      assert.equal(eye.nearestTargetDirection, Math.atan2(4, 3));
    },
  );
});

test('a short sighting includes a closer endpoint that moved from outside its hinted columns', async (t) => {
  await scene(
    t,
    [[66, 60], [73, 60]],
    (target, [, near]) => { near.pos.x = 63; },
    (observer, points, eye) => {
      // The first target is close enough to prevent a retry. The winner
      // crossed x=72 after indexing and must be considered in the first pass.
      eye.nearestTargetMagnitude = 5 / config.EYE_DETECTION_RADIUS;
      assert.ok(observer.spatialGrid.contactExtent >= 10);
      compareEyes(observer, observer._updateEyeNodes, null);
      assert.equal(eye.nearestTargetMagnitude, 3 / config.EYE_DETECTION_RADIUS);
    },
  );
});

test('a blocked nearest body reopens the full radius and preserves first-in-order distance ties', async (t) => {
  await scene(
    t,
    [
      [76, 60],
      [60, 54],
      [44, 60],
    ],
    null,
    (observer, [right], eye) => {
      const fluid = { reefs: { visible: () => [{ x: 60, y: 57, radius: 1 }] } };
      const pos = right.pos;
      let reads = 0;
      Object.defineProperty(right, 'pos', {
        configurable: true,
        get() {
          reads++;
          return pos;
        },
      });
      observer._updateEyeNodes(fluid);
      // The right-hand cell ties the earlier left-hand target, even on retry.
      assert.equal(reads, 0);
      compareEyes(observer, observer._updateEyeNodes, fluid);
      assert.ok(reads > 0);
      assert.equal(eye.nearestTargetDirection, Math.PI);
      assert.equal(eye.nearestTargetMagnitude, 16 / config.EYE_DETECTION_RADIUS);
      // The ray is clear. A fully lit target uses all remaining pigment.
      assert.equal(eye.eyeIrradiance, 1);
      assert.equal(eye.eyeTransmission, eye.pigmentReady);
    },
  );
});

test('a one-ULP improvement in a later cell can still replace a visible target', async (t) => {
  const x = 76 - 2 ** -46;
  await scene(
    t,
    [
      [44, 60],
      [x, 60],
    ],
    null,
    (observer, points, eye) => {
      compareEyes(observer, observer._updateEyeNodes, null);
      assert.equal(eye.nearestTargetDirection, 0);
      assert.equal(eye.nearestTargetMagnitude, (x - 60) / config.EYE_DETECTION_RADIUS);
    },
  );
});

test('live optical readings match the unbounded search throughout real spring integration', async (t) => {
  const w = await createBasin({ seed: 1321, gpu: false, scale: 2, spawnEyes: true });
  const scan = SoftBody.prototype._updateEyeNodes;
  t.after(() => {
    SoftBody.prototype._updateEyeNodes = scan;
    w.dispose();
  });
  let checked = 0;
  SoftBody.prototype._updateEyeNodes = function (fluid) {
    if (!this.massPoints.some((p) => p.nodeType === N.EYE && p.eyeTargetType === Eye.FOREIGN_BODY_POINT))
      return scan.call(this, fluid);
    checked += compareEyes(this, scan, fluid).length;
  };
  // Rhythmic controllers sample once every three ticks under R181.
  // Compare at least the same number of real optical searches.
  for (let i = 0; i < 36; i++) w.step();
  assert.ok(checked > 1000);
});
