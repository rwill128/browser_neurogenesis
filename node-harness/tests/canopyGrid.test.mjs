import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { CANOPY_RULES, createCanopy, updateCanopy } from '../../sim-server/public/full-sim/js/engine/canopy.mjs';
import { rebuildSpatialGrid, stepWorld } from '../../sim-server/public/full-sim/js/engine/stepWorld.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const leaf = (x, y, radius = 3) => ({ nodeType: NodeType.PHOTOSYNTHETIC, pos: { x, y }, radius });
const body = (id, ...massPoints) => ({ id, massPoints, __newbornStabilityApplied: true });

// Include offsets in the penumbra as well as the centre. Capture coordinates
// before any movement, keeping the original receiver identity for exclusion.
function probes(p, width, height) {
  const shift = Math.SQRT2 * p.radius;
  const x = p.pos.x + shift - width, y = p.pos.y + shift + height;
  return [[x, y], [x, y, p], [x + p.radius, y, undefined, .7], [x, y - p.radius, p]];
}

for (const mode of ['contact bounds', 'plain grid', 'partial grid', 'no grid']) {
  test(`canopy census preserves unwrapped input, order and frozen shadows with ${mode}`, () => {
    const config = { EVOLUTION_RULES: CANOPY_RULES, WORLD_WIDTH: 97, WORLD_HEIGHT: 71,
      GRID_CELL_SIZE: 24, GRID_COLS: 5, GRID_ROWS: 3, BODY_REPULSION_RADIUS_FACTOR: 1.65 };
    const a = leaf(96.5, 69), b = leaf(-.5, -2), c = leaf(98, 72, 4), d = leaf(33, 51);
    const population = [body(6, a, { ...d, detached: true }, b),
      { ...body(7, leaf(51, 22)), isUnstable: true }, body(2, c, { ...d, nodeType: NodeType.EYE }, d)];
    const canopy = createCanopy(97, 71);
    const state = { fluidField: { canopy }, softBodyPopulation: population, particles: [] };
    // Even a leaf with no matching collision bucket still casts a shadow.
    if (mode !== 'no grid') state.spatialGrid = Array.from({ length: mode === 'partial grid' ? 1 : 15 }, () => []);

    // The canopy is order-independent, so compare the source stream too.
    const calls = [], { add, reset } = canopy;
    canopy.add = (...args) => { calls.push(args); add(...args); };
    canopy.reset = () => { calls.push('reset'); reset(); };
    // Stop the synthetic fixtures at the first fluid step, before integration.
    const stop = new Error('census complete');
    state.fluidField.step = () => { throw stop; };
    function census() {
      calls.length = 0;
      assert.throws(() => stepWorld(state, DT, {
        config, useContactBounds: mode === 'contact bounds', rng: () => assert.fail('unexpected draw'),
        allowReproduction: false, applyEmitters: false, applySelectedPointPush: false
      }), err => err === stop);
    }
    const samples = [a, b, c, d].flatMap(p => probes(p, 97, 71));
    function check(expected) {
      census();
      assert.equal(!!state.spatialGrid?.contactBounds, mode === 'contact bounds');
      assert.equal(state.fluidField.canopy, canopy);
      assert.equal(calls[0], 'reset');
      assert.equal(calls.length, expected.length + 1);
      for (const [i, p] of expected.entries()) {
        const [source, ...pose] = calls[i + 1];
        assert.equal(source, p);
        assert.deepEqual(pose, [p.pos.x, p.pos.y, p.radius]);
      }
      const reference = {};
      updateCanopy(reference, population, config);
      for (const args of samples) assert.equal(canopy.transmission(...args), reference.canopy.transmission(...args));
    }

    check([a, b, c, d]);
    const frozen = samples.map(args => canopy.transmission(...args));
    assert.ok(frozen[0] < frozen[1] && frozen[1] < 1); // overlapping leaves across both seams
    a.pos = { x: 62, y: 22 };
    a.radius = 5;
    b.detached = true;
    population.reverse();
    population[0].massPoints.reverse();
    rebuildSpatialGrid(state, config); // bulk occupancy refresh must not move shadows
    assert.deepEqual(samples.map(args => canopy.transmission(...args)), frozen);
    samples.push(...probes(a, 97, 71));
    check([d, c, a]);
    population.length = 0;
    check([]);
    assert.ok(samples.every(args => canopy.transmission(...args) === (args[3] ?? 1)));
    population.push(body(9, c));
    check([c]);
    config.EVOLUTION_RULES = CANOPY_RULES - 1;
    census();
    assert.equal(state.fluidField.canopy, undefined);
    assert.deepEqual(calls, []);
  });
}

test('first complete steps after loading use the opening collectors and restored point identities', async t => {
  const w = await createBasin({ seed: 1321, habitat: 'archipelago', scale: 1, gpu: false });
  t.after(() => w.dispose());
  w.step();
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  const config = { WORLD_WIDTH: copy.width, WORLD_HEIGHT: copy.height, EVOLUTION_RULES: copy.rules };
  for (let i = 0; i < 2; ++i) {
    const reference = {};
    updateCanopy(reference, copy.population, config);
    const samples = copy.population.flatMap(b => b.massPoints)
      .filter(p => p.nodeType === NodeType.PHOTOSYNTHETIC && !p.detached)
      .flatMap(p => probes(p, copy.width, copy.height));
    assert.ok(samples.length > 0);
    copy.step();
    for (const args of samples) {
      assert.equal(copy.fluid.canopy.transmission(...args), reference.canopy.transmission(...args));
    }
  }
});
