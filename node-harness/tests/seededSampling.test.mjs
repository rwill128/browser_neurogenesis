import test from 'node:test';
import assert from 'node:assert/strict';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import { captureRngSnapshot, applyRngSnapshot } from '../../js/engine/rngState.mjs';
import { sampleGaussian } from '../../js/utils.js';

// Use the same function as the brain to exercise both source scoping and sampling.
const draw = rng => withRandomSource(rng, () => sampleGaussian(0, 1));

test('interleaved seeded worlds never borrow each other’s Gaussian samples', () => {
  const a = mulberry32(23);
  const b = mulberry32(23);
  for (let i = 0; i < 17; i++) {
    assert.equal(draw(a), draw(b));
    assert.equal(a.getState(), b.getState());
  }
});

test('a JSON checkpoint restores the pending draw and clears stale values on older saves', () => {
  const source = mulberry32(11);
  const restored = mulberry32(99);
  draw(source);
  draw(restored);
  const snapshot = JSON.parse(JSON.stringify(captureRngSnapshot(source)));
  assert.ok(Number.isFinite(snapshot.gaussianSpare));
  assert.ok(applyRngSnapshot(restored, snapshot));
  assert.equal(draw(source), draw(restored));
  assert.equal(source(), restored());

  draw(restored);
  delete snapshot.gaussianSpare;
  const fresh = mulberry32(snapshot.state);
  assert.ok(applyRngSnapshot(restored, snapshot));
  assert.equal(draw(fresh), draw(restored));
});

test('a zero RNG draw is finite and the second Box–Muller sample can be zero', () => {
  let calls = 0;
  const zero = () => { calls++; return 0; };
  assert.ok(Number.isFinite(draw(zero)));
  assert.equal(draw(zero), 0);
  assert.equal(calls, 2);
});

test('long runs preserve the exact 32-bit Mulberry counter and resume sequence', () => {
  const rng = mulberry32(23);
  const draws = 5_000_000;
  for (let i = 0; i < draws; i++) rng();
  const expectedState = Number(BigInt.asUintN(32, 23n + BigInt(draws) * 0x6D2B79F5n));
  assert.equal(rng.getState(), expectedState);
  const resumed = mulberry32(expectedState);
  for (let i = 0; i < 8; i++) assert.equal(rng(), resumed());
});
