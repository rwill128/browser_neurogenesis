import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { startFoodHistory, foodDetail } from '../../sim-server/public/observatory/foodHistory.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { gatherWithRotation } from '../../scripts/replay-foraging.mjs';
import { digest } from '../../scripts/replay-world.mjs';

// An independent optical ledger in the disposable branch. Select by object
// identity before the brain runs. Earlier bites also disqualify a particle.
function reverseOne(w, body, tick) {
  const known = new WeakSet(), eyes = [], other = [];
  let first;
  Object.defineProperty(w.state.spatialGrid, 'observeFood', { value: {
    sight(b, eye, p) {
      if (b !== body) return;
      if (w.state.simulationStep === tick) {
        if (!known.has(p)) first ??= p;
        (p === first ? eyes : other).push(eye);
      }
      known.add(p);
    },
    bite(b, mouth, p) { if (b === body) known.add(p); },
  } });
  const gather = Brain.prototype._gatherBrainInputs;
  Object.defineProperty(body.brain, '_gatherBrainInputs', { value(...args) {
    if (w.state.simulationStep !== tick) return gather.apply(this, args);
    return gatherWithRotation(eyes, Math.PI, n => {
      assert.equal(n, eyes.length);
      return gather.apply(this, args);
    });
  } });
  return { eyes, other };
}

// Use the simulator's fresh sample log and the commands actually issued to
// the points, independent of the observer's port lookup and command decoder.
function commands(b, seed, age) {
  const nd = b.brain.brainNode.neuronData, keys = motorKeys(nd.policyLayout.outputs);
  const motors = [], noise = [];
  for (const a of nd.currentFrameActionDetails) {
    const z = motorNoise(seed, b.id, age, keys[a.outputIndex >>> 1]);
    assert.equal(a.sampledAction, z * a.stdDev + a.mean);
    noise.push([a.outputIndex, z]);
    const m = /^(Jet|Swimmer) @P(\d+) Magnitude$/.exec(a.label);
    if (!m) continue;
    const i = Number(m[2]), p = b.massPoints[i], jet = m[1] === 'Jet';
    motors.push({ cell: i + 1, jet, effort: p.currentExertionLevel,
      angle: jet ? p.jetData.currentAngle : p.swimmerActuation.angle });
  }
  return { motors, noise };
}

async function branch({ seed, id, tick }, mode) {
  const w = await createBasin({ seed, scale: 1, gpu: false, rules: 112 });
  const forward = Brain.prototype._propagateBrainOutputs;
  try {
    const b = w.living.get(id);
    if (mode === 'observe') assert.ok(startFoodHistory(w));
    const targets = mode === 'reverse' && reverseOne(w, b, tick);
    while (w.tick < tick - 1) w.step();
    const nd = b.brain.brainNode.neuronData, age = b.absoluteAgeTicks;
    const shadows = [];
    if (mode === 'observe') {
      Brain.prototype._propagateBrainOutputs = function (input) {
        const result = forward.call(this, input);
        const s = this.brainNode.neuronData;
        if (s !== nd && s.weightsIH === nd.weightsIH)
          shadows.push({ input: input.slice(), output: s.rawOutputs.slice() });
        return result;
      };
    }
    w.step();
    assert.equal(b.brain.brainNode.neuronData, nd);
    const result = { ...commands(b, seed, age), input: nd.pendingState.slice(), output: nd.rawOutputs.slice() };
    if (targets) {
      const cell = p => b.massPoints.indexOf(p) + 1;
      return { ...result, eyes: targets.eyes.map(cell), other: targets.other.map(cell),
        direction: targets.eyes[0].nearestTargetDirection };
    }
    if (mode === 'observe' && tick === 1) {
      // Every sight on the first step is new. Include resting motors.
      for (const animal of w.living.values()) {
        const record = foodDetail(w, animal);
        if (!record?.seen) continue;
        const sampled = commands(animal, seed, 0).motors.length;
        assert.equal(record.bearing?.motors ?? 0, sampled, 'fresh motors on #' + animal.id);
      }
    }
    return { ...result, shadows, bearing: foodDetail(w, b)?.bearing, digest: await digest(w) };
  } finally {
    Brain.prototype._propagateBrainOutputs = forward;
    w.dispose();
  }
}

// #32 sees one particle twice and another once. #13 has already learned,
// sees a familiar particle first and samples a grown jet while a swimmer holds.
for (const sample of [
  { seed: 15, id: 32, tick: 1, eyes: [2, 3], other: [6], motors: 2 },
  { seed: 3, id: 13, tick: 16, eyes: [12], other: [3], motors: 1 },
]) test('a real bearing reversal reproduces the preview on #' + sample.id, async () => {
  const clean = await branch(sample, 'clean'), live = await branch(sample, 'observe');
  const alt = await branch(sample, 'reverse');
  assert.equal(live.digest, clean.digest);
  assert.deepEqual(live.output, clean.output);
  assert.deepEqual(live.shadows, [{ input: alt.input, output: alt.output }]);
  assert.notDeepEqual(alt.output, live.output);
  assert.deepEqual(alt.noise, live.noise);
  assert.deepEqual(alt.eyes, sample.eyes);
  assert.deepEqual(alt.other, sample.other);
  const r = live.bearing;
  assert.equal(r.tick, sample.tick);
  assert.equal(r.eye, alt.eyes[0]);
  assert.equal(r.eyes, alt.eyes.length);
  assert.equal(r.direction, alt.direction);
  assert.equal(r.motors, sample.motors);
  assert.equal(r.motors, live.motors.length);
  const shifts = live.motors.map(({ effort, angle }, i) => {
    const other = alt.motors[i];
    return Math.hypot(effort * Math.cos(angle) - other.effort * Math.cos(other.angle),
      effort * Math.sin(angle) - other.effort * Math.sin(other.angle));
  });
  const best = shifts.indexOf(Math.max(...shifts));
  assert.equal(r.shift, shifts[best]);
  assert.ok(r.shift > 0);
  assert.deepEqual({ cell: r.cell, jet: r.jet, effort: r.actual, angle: r.angle }, live.motors[best]);
  assert.deepEqual({ cell: r.cell, jet: r.jet, effort: r.reversed, angle: r.reversedAngle }, alt.motors[best]);
});
