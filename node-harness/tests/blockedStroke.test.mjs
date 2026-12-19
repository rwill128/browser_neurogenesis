import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../js/config.js';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';

// Hold the mesh, surrounding water, other motor and energy budget fixed.
// Reproduce the same local integration with a subthreshold second command.
async function fixture(t) {
  const world = await createBasin({ gpu: false, scale: 1, seed: 7319, rules: 98 });
  const previous = config.EVOLUTION_RULES;
  t.after(() => {
    config.EVOLUTION_RULES = previous;
    world.dispose();
  });
  const bytes = encodeBody(world.living.get(6));
  return (rules, jet, swim, { age = 1, aim = 0.75, locked = false, dye = 1 } = {}) => {
    config.EVOLUTION_RULES = rules;
    const b = decodeBody(bytes, world.state);
    const s = b.massPoints[3],
      j = b.massPoints[5];
    assert.deepEqual([s.nodeType, j.nodeType], [5, 7]);
    world.fluid.clear();
    for (const p of b.massPoints) {
      p.currentExertionLevel = p.jetData.currentMagnitude = 0;
      p.swimmerActuation = { magnitude: 0, angle: 0 };
    }
    j.senescenceScale = age;
    j.currentExertionLevel = jet;
    if (locked) j.maxEffectiveJetVelocity = 0;
    j.jetData.currentMagnitude = jet * config.MAX_JET_OUTPUT_MAGNITUDE;
    j.jetData.currentAngle = aim;
    s.currentExertionLevel = swim;
    s.swimmerActuation.magnitude = swim * config.MAX_SWIMMER_OUTPUT_MAGNITUDE;
    s.swimmerActuation.angle = -0.41;
    b._resolveDyeEffectScale = (state, options) => (options.affinityKey === 'SWIMMER' ? dye : 1);
    b._performPhysicalUpdates(DT, world.fluid);
    assert.ok(!b.isUnstable);
    assert.equal(j.currentExertionLevel, jet);
    assert.equal(s.currentExertionLevel, swim);
    return {
      jet: { ...motorFlow(j) },
      swimmer: { ...motorFlow(s) },
      mesh: b.massPoints.map((p) => [p.pos.x, p.pos.y, p.prevPos.x, p.prevPos.y]),
    };
  };
}

test('a jet too weak to discharge does not silently reduce a swimmer’s impulse', async (t) => {
  const run = await fixture(t);
  const off = run(100, 0, 0.4);
  assert.notEqual(off.swimmer.x, 0);
  for (const rules of [98, 99]) {
    const old = run(rules, 0.0025, 0.4);
    assert.deepEqual(old.jet, { x: 0, y: 0 });
    assert.notEqual(old.swimmer.x, off.swimmer.x);
  }
  for (const aim of [0, 1.5, -2.3]) {
    for (const level of [1e-12, 0.0025, 0.01]) assert.deepEqual(run(100, level, 0.4, { aim }), off);
    assert.deepEqual(run(100, 0.03, 0.4, { age: 0.2, aim }), off);
    assert.deepEqual(run(100, 0.5, 0.4, { locked: true, aim }), off);
  }
  for (const level of [0.01001, 0.8]) {
    const both = run(100, level, 0.4);
    assert.notEqual(both.jet.x, 0);
    assert.deepEqual(both, run(98, level, 0.4));
  }
});

test('swimmer strength and the water cutoff exclude only impossible pushes', async (t) => {
  const run = await fixture(t);
  const off = run(100, 0.5, 0);
  assert.notEqual(off.jet.x, 0);
  // First case is below the motor gate. Second clears it but cannot
  // reach the water cutoff even with the maximum possible shared gain.
  for (const effort of [0.00001, 0.00002]) {
    const old = run(98, 0.5, effort);
    assert.deepEqual(old.swimmer, { x: 0, y: 0 });
    assert.notEqual(old.jet.x, off.jet.x);
    assert.deepEqual(run(100, 0.5, effort), off);
  }
  assert.deepEqual(run(100, 0.5, 0.00004, { dye: 0.35 }), off);
  for (const dye of [0.35, 1, 1.9]) {
    for (const effort of [0.0001, 0.0003, 0.0005, 0.001, 0.01, 0.5]) {
      const old = run(98, 0.5, effort, { dye });
      if (old.swimmer.x) assert.deepEqual(run(100, 0.5, effort, { dye }), old);
    }
  }
});
