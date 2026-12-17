import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import {
  NodeType as N,
  EyeTargetType as Eye,
} from '../../sim-server/public/full-sim/js/classes/constants.js';
import { stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

async function scene(t, food = false) {
  const w = await createBasin({ seed: 17, scale: 1, rules: 5, gpu: false });
  t.after(() => w.dispose());
  const { state, fluid, population } = w;
  const [observer, target] = population;
  population.length = food ? 1 : 2;
  state.particles.length = food ? 2 : 0;
  for (const body of population) {
    body.__newbornStabilityApplied = true;
    body.springs.length = 0;
  }
  const eye = observer.massPoints[0];
  observer.massPoints = [eye];
  eye.nodeType = N.EYE;
  eye.eyeTargetType = food ? Eye.PARTICLE : Eye.FOREIGN_BODY_POINT;
  eye.senescenceScale = 1;
  Object.assign(eye.pos, { x: 60, y: 60 });
  config.globalLightMultiplier = 1;
  state.lightField.fill(1);
  fluid.reefs = null;
  for (const field of [fluid.densityR, fluid.densityG, fluid.densityB]) field.fill(0);
  const cell = p => fluid.IX(Math.floor(p.pos.x / fluid.scaleX), Math.floor(p.pos.y / fluid.scaleY));
  function see(p) {
    observer._updateEyeNodes(fluid, state.lightField);
    assert.equal(eye.seesTarget, !!p);
    assert.equal(eye.eyeDyeIndex, p ? cell(p) : -1);
    assert.equal(eye.eyeTransmission, p ? 1 : 0);
    assert.equal(eye.nearestTargetMagnitude, p ? (p.pos.x - eye.pos.x) / config.EYE_DETECTION_RADIUS : 0);
  }
  function run(check) {
    let checked = false;
    observer.updateSelf = () => {
      assert.ok(state.spatialGrid.contactBounds);
      check();
      checked = true;
    };
    stepWorld(state, DT, {
      config, rng: w.checkpoint.rng, useContactBounds: true, allowReproduction: false,
      maintainCreatureFloor: false, maintainParticleFloor: false, applyEmitters: false,
      applySelectedPointPush: false,
    });
    assert.ok(checked);
    assert.equal(state.spatialGrid.contactBounds, null);
  }
  return { target, state, run, see, cell };
}

test('a moving endpoint can win the short search, then go dark and expose a distant target', async t => {
  const { target, state, run, see, cell } = await scene(t);
  const [near, far] = target.massPoints;
  target.massPoints = [near, far];
  Object.assign(near.pos, { x: 108, y: 60 }); // Original column lies outside the nearest 3x3 cells.
  Object.assign(far.pos, { x: 100, y: 60 });
  target.updateSelf = () => {
    near.pos.x = 65;
    target.massPoints = [far];
  };
  run(() => {
    see(near);
    state.lightField[cell(near)] = 0;
    see(far);
    target.isUnstable = true;
    see(null);
    target.isUnstable = false;
  });
  // Outside the creature pass, near and far still belong to their original
  // buckets, but the live mesh is the only valid source of coordinates.
  far.pos.x = 83;
  see(far);
});

test('a miss at exactly one cell width retries the full body search', async t => {
  const { target, run, see } = await scene(t);
  const point = target.massPoints[0];
  target.massPoints = [point];
  Object.assign(point.pos, { x: 60 + config.GRID_CELL_SIZE, y: 60 });
  target.updateSelf = () => {};
  run(() => see(point));
});

test('food positions are stationary during contact, but consumption takes effect immediately', async t => {
  const { state, run, see } = await scene(t, true);
  const [near, far] = state.particles;
  Object.assign(near.pos, { x: 65, y: 60 });
  Object.assign(far.pos, { x: 100, y: 60 });
  run(() => {
    see(near);
    near.life = 0;
    see(far);
    far.life = 0;
    see(null);
  });
});
