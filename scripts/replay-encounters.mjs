// From the repository root, run node scripts/replay-encounters.mjs [1061|2026].
// No fixtures or source edits. Only the focal instance in each one-step fork
// is intercepted. Discard it before its next action can settle or train.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream } from '../sim-server/public/observatory/checkpoints.mjs';
import { captureRngSnapshot } from '../sim-server/public/full-sim/js/engine/rngState.mjs';
const cases = [
  { seed: 1061, id: 892, fang: 5, row: 14, prey: 54, dist: 5.386248163975893, on: 2.22326427466367, off: 0 },
  {
    seed: 2026,
    id: 664,
    fang: 6,
    row: 10,
    prey: 535,
    dist: 8.958995888093707,
    on: 0,
    off: 0.6426080784208352,
  },
];
function near(a, b) {
  assert(Math.abs(a - b) < 1e-9, a + ' differs from ' + b);
}
async function snapshot(seed) {
  const w = await createBasin({ seed, habitat: 'basin', rules: 34, scale: 4, gpu: false });
  try {
    for (let i = 0; i < 480; i++) w.step();
    assert.equal(w.rules, 34);
    return await new Response(saveStream(w)).bytes();
  } finally {
    w.dispose();
  }
}
// Read the same endpoint position that the contact loop sees. A previously
// processed body can have moved since the spatial grid was first built.
function endpoint(grid, point) {
  for (let cell = 0; cell < grid.length; cell++) {
    for (let j = 0; j < grid.pointCounts[cell]; j++) {
      const entry = grid[cell][j];
      if (entry.pointRef === point) return grid.contactBounds ? entry : point.pos;
    }
  }
  assert.fail('Prey point is missing from the contact grid');
}
async function step(bytes, c, mode) {
  const w = await loadStream(new Response(bytes).body, undefined, { gpu: false });
  try {
    assert.equal(w.tick, 480);
    assert.equal(w.rules, 34);
    const b = w.living.get(c.id),
      prey = w.living.get(c.prey),
      brain = b.brain;
    const start = b.creatureEnergy;
    const out = { mode, center: b.getAveragePosition() };
    const forward = brain._propagateBrainOutputs;
    brain._propagateBrainOutputs = function (x) {
      forward.call(this, x);
      const nd = this.brainNode.neuronData;
      const { slots, weights, senses } = nd.temporal;
      const n = slots.length;
      assert(nd.weightsHH && n > 0);
      out.cursor = captureRngSnapshot(Math.random);
      assert(out.cursor);
      // Recompute each recurrent mean in engine order. Leave scales, raw
      // inputs, prior learning, receptor dynamics and sampled noise intact.
      for (let i = 0; i < nd.rawOutputs.length; i += 2) {
        let base = 0,
          shift = 0;
        for (let k = 0; k < nd.hiddenState.length; k++) base += nd.weightsHO[i][k] * nd.hiddenState[k];
        base += nd.biasesO[i];
        for (let j = 0; j < n; j++) shift += weights[(i / 2) * n + j] * senses[2 * n + j];
        near(base + shift, nd.rawOutputs[i]);
        if (i === c.row) out.shift = shift;
        if (mode === 'muted' || (mode === 'block' && i === c.row) || (mode === 'rescue' && i !== c.row))
          nd.rawOutputs[i] = base;
      }
    };
    const contact = b._finalizeUpdateAndCheckStability;
    b._finalizeUpdateAndCheckStability = function (...args) {
      const act = brain.brainNode.neuronData.currentFrameActionDetails.find((a) => a.outputIndex === c.row);
      assert.equal(act.label, 'Predator @P' + c.fang + ' Exertion');
      const p = this.massPoints[c.fang],
        q = endpoint(this.spatialGrid, prey.massPoints[1]);
      const before = prey.creatureEnergy,
        gained = this.energyGainedFromPredation;
      out.mean = act.mean;
      out.sd = act.stdDev;
      out.noise = act.sampledAction - act.mean;
      out.reach = this._computePredatorRadius(p);
      out.distance = Math.hypot(p.pos.x - q.x, p.pos.y - q.y);
      const result = contact.apply(this, args);
      out.extracted = this.energyGainedFromPredation - gained;
      near(out.extracted, before - prey.creatureEnergy);
      near(out.distance, c.dist);
      near(out.extracted, mode === 'ordinary' || mode === 'rescue' ? c.on : c.off);
      assert.deepEqual([...this.preyPredatedThisTick], out.extracted ? [c.fang + ':' + c.prey] : []);
      assert.equal(out.reach > out.distance, out.extracted > 0);
      return result;
    };
    w.step();
    assert.equal(w.tick, 481);
    assert(Number.isFinite(out.extracted));
    out.net = b.creatureEnergy - start;
    return out;
  } finally {
    w.dispose();
  }
}
const selected = cases.filter((c) => !process.argv[2] || c.seed === Number(process.argv[2]));
assert(selected.length && process.argv.length <= 3, 'Expected optional seed 1061 or 2026');
for (const c of selected) {
  const bytes = await snapshot(c.seed),
    arms = [];
  for (const mode of ['ordinary', 'muted', 'block', 'rescue']) arms.push(await step(bytes, c, mode));
  const [on, off, block, rescue] = arms;
  near(on.mean - off.mean, on.shift);
  for (const a of arms) {
    assert.deepEqual(a.cursor, on.cursor);
    assert.deepEqual(a.center, on.center);
    near(a.sd, on.sd);
    near(a.noise, on.noise);
    near(a.reach, a === on || a === rescue ? on.reach : off.reach);
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  console.log(
    JSON.stringify({ rules: 34, scale: 4, tick: 480, seed: c.seed, id: c.id, prey: c.prey, sha256, arms }),
  );
}
