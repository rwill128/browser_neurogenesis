import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';
import { carryTrace, TRACE_RULES } from '../../sim-server/public/observatory/traceTransport.mjs';
import { carryNutrients, TRANSPORT_INTERVAL } from '../../sim-server/public/observatory/solute.mjs';
import { nativeFlowProvider } from '../../scripts/native-flow.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const plane = n => new Float32Array(n * n);
const sum = values => values.reduce((a, b) => a + b, 0);
const near = (actual, expected, error = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= error, actual + ' vs ' + expected);
const water = n => ({size:n, Vx:plane(n), Vy:plane(n), scaleX:600/96, scaleY:440/96});
const settings = rules => ({...config, EVOLUTION_RULES:rules, FLUID_GRID_SIZE_CONTROL:96,
  FLUID_REFERENCE_SIZE:96, WORLD_WIDTH:600, WORLD_HEIGHT:440});

test('a still plume straddles both seams and spreads equally in world units, halving in 40 ticks', () => {
  const n = 31, f = water(n), a = plane(n), scratch = {};
  a[0] = 1;
  for (let tick = 0; tick < 40; tick += TRANSPORT_INTERVAL) carryTrace(a, f, scratch);
  assert.ok(a[1] > 0 && a[n] > 0);
  near(a[1], a[n-1]);
  near(a[n], a[n*(n-1)]);
  const total = sum(a);
  near(total, .5);
  let xx = 0, yy = 0;
  for (let i = 0; i < a.length; i++) {
    const x = i % n, y = Math.floor(i / n);
    xx += a[i] * Math.min(x, n-x) ** 2;
    yy += a[i] * Math.min(y, n-y) ** 2;
  }
  near(Math.sqrt((xx + yy) / total), 2);
  near(xx * f.scaleX ** 2, yy * f.scaleY ** 2, 1e-5);
});

test('unbound trace follows both signs of each current across seams while saturated faces retain excess', () => {
  const n = 7, f = water(n), a = plane(n);
  for (const k of [1, n]) for (const direction of [-1, 1]) {
    f.Vx.fill(0); f.Vy.fill(0);
    const origin = direction > 0 ? (n-1)*k : 0, next = (n-1)*k - origin;
    a.fill(0); a[origin] = 1;
    (k === 1 ? f.Vx : f.Vy)[origin] = direction;
    carryTrace(a, f);
    near(a[next], .25 * 2 ** (-TRANSPORT_INTERVAL / 40));
    near(sum(a), 2 ** (-TRANSPORT_INTERVAL / 40));
  }
  const draw = mulberry32(413);
  a.set(a.map(() => draw() < .5 ? 0 : 1));
  const initial = sum(a);
  for (let step = 1; step <= 50; step++) {
    for (const v of [f.Vx, f.Vy]) for (let i = 0; i < v.length; i++) v[i] = 3*draw() - 1.5;
    carryTrace(a, f);
    assert.ok(a.every(v => v >= 0 && v <= 1));
    near(sum(a), initial * 2 ** (-step * TRANSPORT_INTERVAL / 40), 1e-5);
  }
});

test('R130 transport ignores trace and R131 can carry nutrients alone without disturbing either field', async t => {
  for (const rules of [130, TRACE_RULES]) {
    const f = await createFlow(settings(rules), {gpu:false});
    t.after(() => f.dispose());
    const stock = plane(f.size), trace = plane(f.size);
    stock[0] = 1.8; trace[2] = 1;
    f.Vx.fill(.025);
    const control = stock.slice(), original = trace.slice();
    carryNutrients(control, f);
    f.carry(stock, rules === 130 ? trace : undefined);
    assert.deepEqual(stock, control);
    assert.deepEqual(trace, original);
    const {next, north} = f.soluteScratch;
    f.carry(stock, trace);
    carryNutrients(control, f);
    assert.deepEqual(stock, control);
    assert.equal(f.soluteScratch.next, next);
    assert.equal(f.soluteScratch.north, north);
    if (rules === 130) assert.deepEqual(trace, original);
    else {
      carryTrace(original, f);
      assert.deepEqual(trace, original);
      assert.throws(() => f.carry(stock, stock), /trace plane/);
      assert.throws(() => f.carry(stock, plane(1)), /trace plane/);
    }
  }
});

const hardware = {skip:process.env.BASIN_TEST_NATIVE_GPU !== '1' && 'Requires native WebGPU'};
test('saving with a transport in flight preserves the native trace and all subsequent decisions', hardware, async t => {
  const gpu = await nativeFlowProvider();
  const w = await createBasin({seed:1321, scale:1, habitat:'archipelago', rules:TRACE_RULES, gpu});
  t.after(() => w.dispose());
  const blocks = [];
  while (w.tick < 8) {
    w.step();
    if (w.tick < 8) await w.fluid.settled();
  }
  assert.ok(w.fluid.transportPending);
  await digest(w, blocks);
  assert.ok(w.fluid.foodTrace.some(value => value > 0));
  const copy = await loadFrames(ReadableStream.from(blocks), undefined, {gpu});
  t.after(() => copy.dispose());
  assert.deepEqual(copy.fluid.foodTrace, w.fluid.foodTrace);
  for (const world of [w, copy]) while (world.tick < 16) {
    world.step();
    await world.fluid.settled();
  }
  assert.equal(await digest(copy), await digest(w));
});

test('a single GPU submission carries both fields with the newly projected velocity, or nutrients only', hardware, async t => {
  const gpu = await nativeFlowProvider();
  const f = await createFlow(settings(TRACE_RULES), {gpu});
  t.after(() => f.dispose());
  const draw = mulberry32(573);
  const a = plane(f.size).map(() => draw()), stock = plane(f.size).map(() => 2*draw());
  const s = f.solver;
  let submissions = 0;
  const submit = s.device.queue.submit.bind(s.device.queue);
  s.device.queue.submit = work => { submissions++; submit(work); };
  for (const mode of ['combined', 'absent', 'split']) {
    // Exercise large native plane staging with a small device buffer.
    if (mode === 'split') {
      const {COPY_DST, MAP_READ} = gpu.globals.GPUBufferUsage;
      s.traceReadback = s.device.createBuffer({size:a.byteLength, usage:COPY_DST | MAP_READ});
      s.staging = [f.Vx0];
    } else {
      for (let i = 0; i < 512; i++)
        f.addVelocity(Math.floor(draw()*f.size), Math.floor(draw()*f.size), draw()-.5, draw()-.5);
      f.step(1);
    }
    const before = submissions, expected = a.slice(), nutrients = stock.slice();
    f.carry(stock, mode === 'absent' ? undefined : a);
    assert.equal(submissions - before, 1);
    await f.settled();
    assert.ok(f.Vx.some(v => Math.abs(v) > .001));
    if (mode !== 'absent') carryTrace(expected, f);
    carryNutrients(nutrients, f);
    for (let i = 0; i < a.length; i++) {
      near(a[i], expected[i], 3e-7);
      near(stock[i], nutrients[i], 3e-7);
    }
  }
});

test('failed trace readback publishes neither field for strict runs and retries both once in browser mode', hardware, async t => {
  const gpu = await nativeFlowProvider();
  for (const strict of [true, false]) {
    const f = await createFlow(settings(TRACE_RULES), {gpu:{...gpu, strict}});
    t.after(() => f.dispose());
    f.addVelocity(0, 0, .5, .3);
    f.step(1);
    await f.settled();
    const a = plane(f.size), stock = plane(f.size);
    a[0] = stock[0] = 1;
    const expected = a.slice(), nutrients = stock.slice();
    f.solver.soluteReadback.mapAsync = async () => { throw new Error('test trace failure'); };
    f.carry(stock, a);
    if (strict) await assert.rejects(f.settled(), /test trace failure/);
    else {
      await f.settled();
      carryTrace(expected, f);
      carryNutrients(nutrients, f);
    }
    assert.equal(f.solver, null);
    assert.deepEqual(stock, nutrients);
    assert.deepEqual(a, expected);
  }
});
