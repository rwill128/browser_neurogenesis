import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recurrentInputKernel,
  accumulateInputs,
} from '../../sim-server/public/full-sim/js/classes/recurrentInput.mjs';

test('input gradients preserve the exact newest-first sum across vector widths and scalar tails', (t) => {
  const kernel = recurrentInputKernel();
  if (!kernel) return t.skip('WebAssembly SIMD unavailable');
  assert.equal(recurrentInputKernel(), kernel);
  const g = kernel.scratch;
  const value = (i) => {
    const pattern = [0, -0, 0.01, 0.03, 1 / 3, -0.1, Math.PI, -(2 ** 42), 2 ** 42, -0.25, Number.MIN_VALUE];
    return pattern[i % pattern.length];
  };
  for (const width of [1, 2, 7, 8, 9, 15, 16, 19, 127, 361]) {
    for (const hidden of [1, 3, 12, 29]) {
      for (const active of [1, 4, 5, 9, 10, 31]) {
        const target = 7;
        const history = target + width * hidden + 3;
        const start = history + hidden * (active + 1);
        const end = start + active * width;
        const rows = Array.from({length:active+1}, (_, j) => ({
          state: Array.from({length:width}, (_, i) => value(i + j * 7)),
        }));
        g.fill(12345, 0, end + 1);
        for (let i = history; i < start; i++) g[i] = value(i);
        const before = g.slice(history, start);
        assert.ok(accumulateInputs(kernel, rows, active - 1, start, history, target, width, hidden));
        for (let h = 0; h < hidden; h++) {
          for (let i = 0; i < width; i++) {
            let sum = 0;
            for (let j = active - 1; j >= 0; j--) sum += before[j * hidden + h] * rows[j].state[i];
            assert.equal(g[target + h * width + i], sum);
          }
        }
        assert.deepEqual(g.slice(history, start), before);
        assert.equal(g[target - 1], 12345);
        assert.equal(g[target + width * hidden], 12345);
        assert.equal(g[end], 12345);
      }
    }
  }
});

test('the optional kernel tolerates a host that cannot compile Wasm', async () => {
  const previous = globalThis.WebAssembly;
  try {
    globalThis.WebAssembly = undefined;
    const { recurrentInputKernel: unsupported } =
      await import('../../sim-server/public/full-sim/js/classes/recurrentInput.mjs?unsupported');
    assert.equal(unsupported(), null);
    assert.equal(unsupported(), null);
  } finally {
    globalThis.WebAssembly = previous;
  }
});
