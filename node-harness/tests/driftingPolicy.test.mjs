import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTemporal } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import {
  compactRelease,
  releaseLength,
  releaseValues,
} from '../../sim-server/public/observatory/drifting-policy.mjs';
import { snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';

const cold = (p) => typeof Object.getOwnPropertyDescriptor(p, 'live').get === 'function';

test('drifting snapshots retain exact coefficients and an independent writable public vector', () => {
  for (const n of [193, 511, 512, 513, 877]) {
    const template = { innate: Float64Array.from({ length: n }, (_, i) => Math.sin(i)) };
    const live = template.innate.slice();
    live[0] = -0;
    live[63] = Number.MIN_VALUE;
    live[64] = Number.MAX_VALUE;
    live[n - 1] = -Number.MIN_VALUE;
    for (let i = 3; i < n - 1; i += 4) if (i !== 63) live[i] = 0;
    const expected = live.slice();
    const a = compactRelease({ template, live }),
      b = compactRelease({ template, live });
    assert.ok(cold(a));
    assert.equal(a.template, template);
    assert.deepEqual(Object.keys(a), ['template', 'live']);
    assert.equal(releaseLength(a), n);
    live.fill(0);
    const frame = releaseValues(a);
    assert.deepEqual(new Uint8Array(frame.buffer), new Uint8Array(expected.buffer));
    frame.fill(1);
    assert.ok(cold(a));
    assert.deepEqual(a.live, expected);
    assert.equal(a.live, a.live);
    a.live[0] = 8;
    assert.equal(releaseValues(a)[0], 8);
    assert.equal(template.innate[0], 0);
    assert.deepEqual(structuredClone(b), { template, live: expected });
    assert.notEqual(a.live.buffer, b.live.buffer);
    const replacement = compactRelease({ template, live: expected });
    replacement.live = live;
    assert.equal(releaseValues(replacement), live);
  }
});

test('insufficient savings leave the original vector alone', () => {
  for (const n of [5, 125, 1025]) {
    const template = { innate: new Float64Array(n) };
    const p = { template, live: Float64Array.from(template.innate, (_, i) => (i < 112 ? 0 : i)) };
    assert.equal(compactRelease(p), p);
    assert.equal(releaseValues(p), p.live);
    assert.equal(releaseLength(p), n);
  }
});

test('saving and consuming preserve local rows and each canonical temporal suffix', () => {
  const inputs = Array.from({ length: 195 }, (_, i) => 'organ/' + i + '/Forward flow');
  const policyLayout = { inputs, outputs: ['mean', 'scale'] };
  const core = {
    weightsIH: [inputs.map(() => 1), inputs.map(() => 2)],
    biasesH: [3, 4],
    weightsHH: [
      [5, 6],
      [7, 8],
    ],
    weightsHO: [
      [9, 10],
      [11, 12],
    ],
    biasesO: [13, 14],
  };
  const d = {
    ...core,
    innatePolicy: structuredClone(core),
    hiddenLayerSize: 2,
    policyLayout,
    localMemory: {
      rows: [
        {
          origin: 'locus/1/0/unit/0',
          innate: new Float64Array(15),
          theta: new Float64Array(15).fill(-0),
        },
      ],
    },
    temporal: createTemporal(policyLayout, { mask: 8, halfLife: 3, rate: 0.18 }),
  };
  const silent = snapshotPolicy(d);
  d.temporal.weights[1] = -0;
  d.temporal.weights[4] = Number.MIN_VALUE;
  const sparse = snapshotPolicy(d);
  d.temporal.weights.fill(0.7);
  const dense = snapshotPolicy(d);
  const scratch = {};
  for (const raw of [silent, dense, sparse, silent]) {
    const held = compactRelease(raw);
    assert.equal(releaseLength(held), raw.live.length);
    const frame = releaseValues(held);
    assert.deepEqual(releaseValues(held, scratch), raw.live);
    assert.deepEqual(frame, raw.live);
    assert.notEqual(frame.buffer, scratch.live.buffer);
    assert.ok(cold(held));
    assert.deepEqual(unpackPolicy(held), unpackPolicy(raw));
    assert.ok(!cold(held));
  }
});
