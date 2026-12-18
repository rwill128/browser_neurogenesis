import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

// At tick 8 of this actual 4× basin, #686 has a ready fang followed by
// another active channel. #592 is about 2,490 world units away and emits dye.
// Also exercise the feed brush, which advances the world RNG independently
// of any controller. Each arm gets its own complete seeded world.
async function decision(rules, change) {
  const w = await createBasin({ seed: 1321, rules, scale: 4, habitat: 'basin', gpu: false });
  try {
    while (w.tick < 8) w.step();
    const a = w.living.get(686),
      b = w.living.get(592);
    const p = a.getAveragePosition(),
      q = b.getAveragePosition();
    assert(Math.hypot(p.x - q.x, p.y - q.y) > 2000);
    assert(Math.hypot(1158.5 - q.x, 894.5 - q.y) > 1200);
    if (change === 'hold') a.massPoints[2].actuationCooldownByChannel.node = 1;
    if (change === 'feed') w.brush('feed', 1158.5, 894.5);
    w.step();
    const donor = a.brain.brainNode.neuronData;
    const nd = b.brain.brainNode.neuronData;
    const first = nd.currentFrameActionDetails[0];
    assert(nd.pendingState?.length > 0);
    assert.equal(nd.policyLayout.outputs[first.outputIndex], 'locus/592/2/4/EMITTER/0');
    return {
      keys: donor.currentFrameActionDetails.map((x) => donor.policyLayout.outputs[x.outputIndex]),
      input: nd.pendingState,
      policy: [nd.policyLayout.outputs[first.outputIndex], first.mean, first.stdDev],
      sample: first.sampledAction,
    };
  } finally {
    w.dispose();
  }
}

for (const rules of [34, 35]) {
  test('distant events and a matched emitter decision under rules ' + rules, async () => {
    const normal = await decision(rules);
    const held = await decision(rules, 'hold');
    assert.equal(normal.keys[0], 'locus/686/2/0/PREDATOR/0');
    assert.deepEqual(held.keys, normal.keys.slice(1));
    for (const other of [held, await decision(rules, 'feed')]) {
      assert.deepEqual(other.input, normal.input);
      assert.deepEqual(other.policy, normal.policy);
      if (rules === 34) assert.notEqual(other.sample, normal.sample);
      else assert.equal(other.sample, normal.sample);
    }
  });
}
