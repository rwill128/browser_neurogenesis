import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { compareThrust } from '../../sim-server/public/observatory/foodBearing.mjs';
import { mealMotorKeys } from '../../scripts/meal-motor-keys.mjs';
import { issued } from '../../scripts/replay-bearing.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const basin = () => createBasin({ seed: 4093, scale: 1, habitat: 'basin', rules: 134, gpu: false });
const id = 25, from = 2, actuator = '_applyBrainActionsToPoints';

async function run(key) {
  const w = await basin(), log = [], hashes = [];
  const keys = key === null ? null : mealMotorKeys(w, { id, from, key });
  const grid = w.state.spatialGrid;
  let otherDraws = 0;
  try {
    if (keys) Object.defineProperty(grid, 'observeFood', { configurable: true, value: {
      sight() {}, bite() {},
      decision(brain, input) {
        const focal = brain.softBody.id === id;
        const seed = keys.before(brain);
        assert.equal(seed, focal && w.tick >= from ? key : w.seed);
        assert.equal(config.EXPLORATION_SEED, w.seed);
        let preview;
        const done = focal && compareThrust(brain, input, r => { preview = r; });
        return () => {
          assert.equal(Object.hasOwn(brain, actuator), false);
          assert.equal(config.EXPLORATION_SEED, w.seed);
          keys.after(brain, done || undefined);
          assert.equal(config.EXPLORATION_SEED, w.seed);
          const { motors, noise } = issued(brain, seed);
          if (!focal) { otherDraws += noise.length; return; }
          if (motors.length) {
            assert.ok(preview, 'Rechecking the sampled action needs the same exploration key');
            assert.equal(preview.shift, 0);
            assert.equal(preview.actual, motors.find(m => m.cell === preview.cell).effort);
          }
          log.push({ tick: w.tick, motors, noise });
        };
      },
    } });
    for (let i = 0; i < 4; i++) {
      w.step();
      hashes.push(await digest(w));
    }
    return { log, hashes, otherDraws };
  } finally { keys?.clear(); delete grid.observeFood; w.dispose(); }
}

test('keyed motor draws leave other animals on their own streams and never force a held command', async () => {
  const control = await run(null), same = await run(4093), alternate = await run(0);
  assert.deepEqual(control.hashes, same.hashes);
  assert.deepEqual(alternate, await run(0));
  assert.ok(alternate.otherDraws > 0);
  assert.deepEqual(alternate.log[0], same.log[0]);
  assert.equal(alternate.log[1].tick, from);
  assert.deepEqual(alternate.log[1].noise, []); // all of this animal's channels were held
  assert.deepEqual(alternate.hashes.slice(0, 2), same.hashes.slice(0, 2));
  assert.notDeepEqual(alternate.log[2].noise, same.log[2].noise);
  assert.notDeepEqual(alternate.log[2].motors, same.log[2].motors);
  assert.notEqual(alternate.hashes[2], same.hashes[2]);
});

test('invalid controls and competing hooks fail closed, even if a sampler or observer throws', async t => {
  const w = await basin();
  t.after(() => w.dispose());
  const body = w.living.get(id), brain = body.brain;
  const options = { id, from: 1, key: 0xffffffff };
  const create = edits => mealMotorKeys(w, { ...options, ...edits });
  for (const key of [-1, 0x100000000, 1.1, NaN]) assert.throws(() => create({ key }), /uint32/);
  assert.throws(() => create({ id: 100000 }), /living/);
  assert.throws(() => create({ from: 0 }), /tick/);
  assert.throws(() => mealMotorKeys({ rules: 34, living: w.living }, options), /addressed/);
  const keys = create();
  assert.equal(keys.before(brain), w.seed);
  w.step();
  keys.before(brain);
  assert.throws(() => create().before(brain), /overridden/);
  keys.clear();
  assert.equal(Object.hasOwn(brain, actuator), false);
  assert.throws(() => keys.after(brain), /matching/);

  // Exercise exception cleanup without altering the real prototype.
  const bad = Object.create(brain);
  Object.setPrototypeOf(bad, { __proto__: brain, [actuator]() {
    assert.equal(config.EXPLORATION_SEED, options.key);
    throw new Error('sampler failed');
  } });
  body.brain = bad;
  try {
    keys.before(bad);
    assert.throws(() => bad[actuator](), /sampler failed/);
    assert.equal(config.EXPLORATION_SEED, w.seed);
    assert.equal(Object.hasOwn(bad, actuator), false);
  } finally { body.brain = brain; keys.clear(); }
  Object.defineProperty(w.state.spatialGrid, 'observeFood', { value: {
    sight() {}, bite() {},
    decision(current) {
      if (current !== brain) return;
      keys.before(brain);
      return () => {
        assert.throws(() => keys.after(brain, () => {
          assert.equal(config.EXPLORATION_SEED, options.key);
          throw new Error('preview failed');
        }), /preview failed/);
        assert.equal(config.EXPLORATION_SEED, w.seed);
      };
    },
  } });
  w.step();
  assert.equal(keys.before(brain), options.key);
  keys.clear();
});
