import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { recurrentInputKernel } from '../../sim-server/public/full-sim/js/classes/recurrentInput.mjs';
import { trainRecurrentPolicy } from '../../sim-server/public/full-sim/js/classes/recurrentLearning.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';

test('paired SIMD scores, clipped updates and sparse traces equal scalar training at every boundary', (t) => {
  const kernel = recurrentInputKernel();
  if (!kernel) return t.skip('WebAssembly SIMD unavailable');
  const { scratch, paired, settle } = kernel;
  const { EVOLUTION_RULES, DISCOUNT_FACTOR_GAMMA, LEARNING_RATE } = config;
  t.after(() => {
    Object.assign(kernel, { scratch, paired, settle });
    Object.assign(config, { EVOLUTION_RULES, DISCOUNT_FACTOR_GAMMA, LEARNING_RATE });
  });
  Object.assign(config, { EVOLUTION_RULES: 27, DISCOUNT_FACTOR_GAMMA: 0.93, LEARNING_RATE: 0.01 });
  let pairs = 0,
    settlements = 0;
  kernel.paired = (...args) => {
    pairs++;
    return paired(...args);
  };
  kernel.settle = (...args) => {
    settlements++;
    return settle(...args);
  };
  const rng = mulberry32(731);
  const vector = (n) => Array.from({ length: n }, () => 0.4 * rng() - 0.2);
  const matrix = (m, n) => Array.from({ length: m }, () => vector(n));
  for (const [H, I, O] of [
    [1, 1, 2],
    [4, 7, 4],
    [3, 8, 6],
    [9, 17, 16],
    [12, 187, 22],
    [12, 1850, 8],
    [25, 1350, 8],
  ]) {
    const d = {
      hiddenLayerSize: H,
      inputVectorSize: I,
      outputVectorSize: O,
      biasesH: vector(H),
      biasesO: vector(O),
      hiddenState: vector(H),
      weightsHH: matrix(H, H),
      weightsHO: matrix(O, H),
      weightsIH: matrix(H, I).map((row) => Float64Array.from(row)),
      learningUpdates: 0,
      rewardBaseline: 0,
    };
    d.biasesO[1] = -3.4;
    if (O >= 4) d.biasesO[3] = 1.4;
    const probe = { brainNode: { neuronData: d } };
    const start = pairs, settled = settlements;
    for (const [round, n] of [5, 4, 9, 10, 32, 2].entries()) {
      d.experienceBuffer = [];
      for (let i = 0; i < n; i++) {
        const state = vector(I);
        if (round < 3) for (let j = 1; j < I; j++) if (j % 7) state[j] = -0;
        Brain.prototype._propagateBrainOutputs.call(probe, state);
        const actionDetails = Array.from({ length: O / 2 }, (_, a) => {
          if (round === 1 || i >= n - 1 || (a + i) % 3 === 1) return null;
          const mean = d.rawOutputs[2 * a],
            raw = d.rawOutputs[2 * a + 1];
          const logScale = Math.max(-3, Math.min(1, raw)),
            stdDev = Math.exp(logScale) + 1e-6;
          return {
            mean,
            stdDev,
            sampledAction: mean + (rng() - 0.5) * 7 * stdDev,
            scaleClamped: raw !== logScale,
          };
        });
        d.experienceBuffer.push({
          prior: d.previousHiddenState,
          hidden: d.hiddenState,
          state,
          actionDetails,
          reward: round === 0 ? 0 : rng() - 0.5,
        });
      }
      const expected = structuredClone(d);
      // A zero-sized arena selects both scalar input projection and JS credit.
      kernel.scratch = new Float64Array(0);
      trainRecurrentPolicy(expected);
      kernel.scratch = scratch;
      scratch.fill(NaN);
      trainRecurrentPolicy(d);
      assert.deepEqual(d, expected, 'width ' + I + ', round ' + round);
    }
    // H=25 cannot stage the pair. H=12 at width 1,850 fits both
    // gradients on short histories, but has no space left for the trace.
    if (I === 1350) assert.equal(pairs, start);
    else {
      assert.ok(pairs > start);
      if (I === 1850) assert.equal(settlements, settled);
      else assert.ok(settlements > settled);
    }
  }
});
