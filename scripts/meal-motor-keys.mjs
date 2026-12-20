// Offline only. Call before() from observeFood.decision, then validate the
// returned key with issued(brain, key) in its synchronous completion callback.
// If forwarding another observer's completion, use after(brain, complete) so
// comparisons recompute the same draws. Call clear() on teardown or abort.
import assert from 'node:assert/strict';
import config from '../sim-server/public/full-sim/js/config.js';

const actuator = '_applyBrainActionsToPoints';

// Brain.sampleAction reads this value only while issuing fresh commands.
// No key is left installed across a yield, another brain or a physics pass.
function scoped(key, fn) {
  const original = config.EXPLORATION_SEED;
  try {
    config.EXPLORATION_SEED = key;
    return fn();
  } finally { config.EXPLORATION_SEED = original; }
}

export function mealMotorKeys(w, { id, from, key = w.seed >>> 0 }) {
  const body = w.living.get(id), ordinary = w.seed >>> 0;
  assert.ok(w.rules >= 35, 'This world predates addressed motor draws');
  assert.ok(Number.isSafeInteger(id) && id >= 0 && body, 'Choose a living animal');
  assert.ok(Number.isSafeInteger(from) && from > 0 && from >= w.tick, 'Choose an upcoming decision tick');
  assert.ok(Number.isInteger(key) && key >= 0 && key <= 0xffffffff, 'Use a uint32 motor key');
  let pending, last, tick;
  const selected = brain => brain.softBody === body && w.tick >= from && key !== ordinary;

  function clear() {
    if (pending) delete pending[actuator];
    pending = last = undefined;
  }
  function before(brain) {
    if (!selected(brain)) return ordinary;
    assert.ok(brain === body.brain && brain.brainNode.neuronData.policyLayout?.outputs,
      'Expected a living controller with addressed outputs');
    assert.ok(!pending && !Object.hasOwn(brain, actuator), 'Motor sampler already overridden');
    const apply = brain[actuator], at = w.tick;
    Object.defineProperty(brain, actuator, { configurable: true, value(dt) {
      clear(); // A decision may include zero fresh draws. Never retry it later.
      assert.ok(this === brain && w.tick === at && config.EXPLORATION_SEED === ordinary,
        'Motor sampler escaped its decision');
      scoped(key, () => apply.call(brain, dt));
      last = brain;
      tick = at;
    } });
    pending = brain;
    return key;
  }
  function after(brain, complete) {
    if (!selected(brain)) return complete?.();
    assert.ok(last === brain && tick === w.tick && !pending, 'Expected matching motor sample');
    last = undefined;
    if (complete) return scoped(key, complete);
  }
  return { before, after, clear };
}
