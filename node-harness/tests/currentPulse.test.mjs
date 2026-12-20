import assert from 'node:assert/strict';
import test from 'node:test';
import { currentPulse } from '../../scripts/current-pulse.mjs';
import { nativeFlowProvider } from '../../scripts/native-flow.mjs';
import { advance, digest } from '../../scripts/replay-world.mjs';
import { currentAt } from '../../sim-server/public/full-sim/js/engine/currentAt.mjs';
import { loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const options = { seed: 9533, scale: 1, rules: 131, habitat: 'archipelago' };

test('the pulse is a zero-mean solenoidal wave, including both seams, in physical current units', async t => {
  const w = await createBasin({ ...options, gpu: false });
  t.after(() => w.dispose());
  const f = w.fluid, { Vx, Vy, size: n } = f;
  Vx.fill(0);
  Vy.fill(0);
  const report = await currentPulse(w);
  assert.equal(report.beforeRms, 0);
  assert.equal(report.afterRms, report.pulseRms);
  assert.ok(Math.abs(report.pulseRms - 10) < 1e-6);
  assert.deepEqual([report.periodX, report.periodY], [600, 440]);
  let sumX = 0, sumY = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = Vx[f.IX(x + 1, y)] - Vx[f.IX(x - 1, y)];
    const v = Vy[f.IX(x, y + 1)] - Vy[f.IX(x, y - 1)];
    assert.equal(u + v, 0);
    sumX += Vx[y * n + x];
    sumY += Vy[y * n + x];
  }
  assert.equal(sumX, 0);
  assert.equal(sumY, 0);
  const pos = { x: .5 * f.scaleX, y: 23.5 * f.scaleY };
  const sample = {};
  currentAt(f, pos, 1, sample);
  assert.ok(Math.abs(sample.x * 100 - 10 * Math.sin(2 * Math.PI * pos.y / 440)) < 1e-6);
  assert.ok(Math.abs(sample.y * 100 - 10 * Math.cos(2 * Math.PI * pos.x / 600)) < 1e-6);
  const x = Vx.slice(), y = Vy.slice();
  Vx.fill(0);
  Vy.fill(0);
  const opposite = await currentPulse(w, { sign: -1, amplitude: .5 });
  assert.equal(opposite.pulseRms, report.pulseRms / 2);
  assert.ok(Vx.every((u, i) => u === -x[i] / 2) && Vy.every((v, i) => v === -y[i] / 2));
});

test('invalid controls and clipping fail before changing any cell in either direction', async t => {
  const w = await createBasin({ ...options, gpu: false });
  t.after(() => w.dispose());
  w.fluid.Vy[w.fluid.Vy.length - 1] = w.fluid.maxVelComponent;
  const before = await digest(w);
  for (const sign of [-1, 1]) await assert.rejects(currentPulse(w, { sign }), /component limit/);
  for (const args of [{ sign: 0 }, { amplitude: NaN }, { amplitude: 0 }, { amplitude: -1 }])
    await assert.rejects(currentPulse(w, args), /positive amplitude/);
  await assert.rejects(currentPulse({ fluid: { periodic: false } }), /periodic/);
  assert.equal(await digest(w), before);
});

for (const native of [false, true]) {
  const skip = native && process.env.BASIN_TEST_NATIVE_GPU !== '1' && 'Set BASIN_TEST_NATIVE_GPU=1 for native Dawn';
  test((native ? 'native' : 'CPU') + ' changes only opening velocity and matches a fresh upload after restart', { skip }, async t => {
    const gpu = native ? await nativeFlowProvider() : false;
    const w = await createBasin({ ...options, gpu });
    t.after(() => w.dispose());
    const f = w.fluid;
    await advance(w, native);
    f.addVelocity(2, 5, .006, .03);
    f.addDensity(2, 5, 47, 211, 34, 12);
    const before = await digest(w), pending = f.pendingInputs();
    if (native) assert.ok(pending.length > 0);
    const x = f.Vx.slice(), y = f.Vy.slice();
    const report = await currentPulse(w);
    assert.ok(Math.abs(report.pulseRms - 10) < 1e-5);
    assert.deepEqual(f.pendingInputs(), pending);
    const blocks = [], pulsed = await digest(w, blocks);
    assert.notEqual(pulsed, before);
    // Swap only the published views back to prove byte identity of all
    // other opening state, then restore the pulsed samples in place.
    const u = f.Vx.slice(), v = f.Vy.slice();
    f.Vx.set(x);
    f.Vy.set(y);
    assert.equal(await digest(w), before);
    f.Vx.set(u);
    f.Vy.set(v);
    await advance(w, native);
    const end = await digest(w);
    const copy = await loadFrames(ReadableStream.from(blocks), undefined, { gpu });
    t.after(() => copy.dispose());
    assert.equal(await digest(copy), pulsed);
    await advance(copy, native);
    assert.equal(await digest(copy), end);
  });
}
