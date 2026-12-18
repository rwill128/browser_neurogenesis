import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { philox4x32 } from '../../sim-server/public/full-sim/js/engine/counterRandom.mjs';
import { motorKeys, motorNoise } from '../../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  saveStream,
  loadStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';
import {
  captureRngSnapshot,
  sampleStandardNormal,
} from '../../sim-server/public/full-sim/js/engine/rngState.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';

test('Philox4x32-10 matches the published Random123 vectors and independent full-width integer products', () => {
  // https://github.com/DEShawResearch/random123/blob/main/tests/kat_vectors
  const vectors = [
    [Array(6).fill(0), [0x6627e8d5, 0xe169c58d, 0xbc57ac4c, 0x9b00dbd8]],
    [Array(6).fill(0xffffffff), [0x408f276d, 0x41c83b0e, 0xa20bc7c6, 0x6d5451fd]],
    [
      [0x243f6a88, 0x85a308d3, 0x13198a2e, 0x03707344, 0xa4093822, 0x299f31d0],
      [0xd16cfe09, 0x94fdcceb, 0x5001e420, 0x24126ea1],
    ],
  ];
  const rng = mulberry32(394);
  const words = new Uint32Array(4);
  for (let i = 0; i < 2000; i++) {
    const input = Array.from({ length: 6 }, () => Math.floor(rng() * 2 ** 32));
    let [a, b, c, d, k, l] = input.map(BigInt);
    const mask = 0xffffffffn;
    for (let j = 0; j < 10; j++) {
      const x = a * 0xd2511f53n,
        y = c * 0xcd9e8d57n;
      [a, b, c, d] = [(y >> 32n) ^ b ^ k, y & mask, (x >> 32n) ^ d ^ l, x & mask];
      k = (k + 0x9e3779b9n) & mask;
      l = (l + 0xbb67ae85n) & mask;
    }
    vectors.push([input, [a, b, c, d].map(Number)]);
  }
  for (const [args, expected] of vectors) {
    philox4x32(...args, words);
    assert.deepEqual([...words], expected);
  }
});

test('physical addresses survive row movement, separate channels and keep high ID and age bits', () => {
  const ports = (names) => names.flatMap((n) => [n + '/mean', n + '/scale']);
  const layout = ports(['jet/a', 'jet/b', 'muscle/a:b']);
  const keys = motorKeys(layout);
  assert.equal(motorKeys(layout), keys);
  assert.deepEqual([...motorKeys(ports(['muscle/a:b', 'jet/a']))], [keys[2], keys[0]]);
  assert.equal(new Set(motorKeys(ports(['joint', 'joint', 'joint']))).size, 3);
  // These two physical names have the same 32-bit FNV-1a hash.
  const a = 'locus/1051686218/2/0/PREDATOR/0',
    b = 'locus/392254755/2/0/PREDATOR/0';
  const collision = motorKeys([a, 'sigma', b, 'sigma']);
  assert.notEqual(collision[0], collision[1]);
  assert.deepEqual([...motorKeys([b, 'sigma', a, 'sigma'])], [collision[1], collision[0]]);
  const key = keys[0],
    base = motorNoise(7, 25, 114, key);
  for (const r of [
    motorNoise(7, 25 + 2 ** 32, 114, key),
    motorNoise(7, 25, 114 + 2 ** 32, key),
    motorNoise(8, 25, 114, key),
    motorNoise(7, 25, 114, keys[1]),
  ])
    assert.notEqual(r, base);
  let sum = 0,
    squares = 0,
    cross = 0;
  const n = 65536;
  for (let t = 0; t < n; t++) {
    const x = motorNoise(139, 740, t, key);
    sum += x;
    squares += x * x;
    cross += x * motorNoise(139, 740, t, keys[1]);
  }
  assert.ok(Math.abs(sum / n) < 0.02 && Math.abs(squares / n - 1) < 0.025 && Math.abs(cross / n) < 0.02);
});

test('motor choices consume no shared draws or pending normal, including a complete resumed world', async (t) => {
  const w = await createBasin({ gpu: false, rules: 35, seed: 5311 });
  t.after(() => w.dispose());
  for (let i = 0; i < 14; i++) w.step();
  const rng = w.checkpoint.rng;
  sampleStandardNormal(rng);
  const before = captureRngSnapshot(rng);
  assert.ok(Number.isFinite(before.gaussianSpare));
  let samples = 0;
  withRandomSource(rng, () => {
    for (const b of w.population) {
      const nd = b.brain.brainNode?.neuronData;
      if (!nd?.rawOutputs?.length) continue;
      b.brain._applyBrainActionsToPoints(1 / 60);
      for (const a of nd.currentFrameActionDetails) {
        const key = motorKeys(nd.policyLayout.outputs)[a.outputIndex / 2];
        assert.equal(a.sampledAction, motorNoise(5311, b.id, b.absoluteAgeTicks, key) * a.stdDev + a.mean);
        samples++;
      }
    }
  });
  assert.ok(samples > 30);
  assert.deepEqual(captureRngSnapshot(rng), before);
  const saved = await new Response(saveStream(w)).blob();
  async function next(world) {
    for (let i = 0; i < 40; i++) world.step();
    const h = createHash('sha256');
    for await (const frame of checkpointFrames(world)) h.update(frame);
    return h.digest('hex');
  }
  const expected = await next(w);
  const restored = await loadStream(saved.stream());
  t.after(() => restored.dispose());
  assert.deepEqual(captureRngSnapshot(restored.checkpoint.rng), before);
  assert.equal(await next(restored), expected);
});
