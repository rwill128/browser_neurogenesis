import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import config from '../../sim-server/public/full-sim/js/config.js';
import { createFlow } from '../../sim-server/public/observatory/flow.mjs';

// A native event source can outlive device.destroy(). Exercise listener
// ownership deterministically without GPU hardware or a GC timing assertion.
async function open() {
  const device = new EventTarget();
  const { promise, resolve } = Promise.withResolvers();
  const releases = [];
  Object.assign(device, {
    lost: promise,
    queue: { writeBuffer() {}, submit() {} },
    createCommandEncoder: () => ({
      beginComputePass: () => ({ setBindGroup() {}, setPipeline() {}, dispatchWorkgroups() {}, end() {} }),
      copyBufferToBuffer() {}, finish() {},
    }),
    pushErrorScope() {},
    popErrorScope() {},
    createBuffer: item => ({
      ...item,
      mapAsync: async () => {},
      getMappedRange: () => new ArrayBuffer(item.size),
      unmap() {},
    }),
    createBindGroupLayout() {},
    createBindGroup() {},
    createPipelineLayout() {},
    createShaderModule() {},
    createComputePipelineAsync() {},
    destroy() {
      releases.push(getEventListeners(device, 'uncapturederror').length);
      resolve({ message: 'destroyed' });
    },
  });
  const gpu = {
    strict: true,
    globals: { GPUBufferUsage: {}, GPUShaderStage: {}, GPUMapMode: {} },
    api: { requestAdapter: () => ({ requestDevice: () => device }) },
  };
  const field = await createFlow({ ...config, FLUID_GRID_SIZE_CONTROL: 16 }, { gpu });
  assert.equal(getEventListeners(device, 'uncapturederror').length, 1);
  return { field, device, releases, lose: resolve };
}

test('flow disposal removes the solver listener before destroying the device, exactly once', async () => {
  const { field, device, releases } = await open();
  const other = () => {};
  device.addEventListener('uncapturederror', other);
  field.dispose();
  field.dispose();
  await device.lost;
  assert.deepEqual(releases, [1]);
  assert.deepEqual(getEventListeners(device, 'uncapturederror'), [other]);
  assert.equal(field.solver, null);
  assert.equal(field.failure, undefined);
});

for (const cause of ['uncapturederror', 'lost']) {
  test('native ' + cause + ' still stops flow and releases the solver listener', async () => {
    const { field, device, releases, lose } = await open();
    if (cause === 'lost') lose({ message: 'test failure' });
    else device.dispatchEvent(Object.assign(new Event(cause), { error: new Error('test failure') }));
    await device.lost;
    assert.equal(field.solver, null);
    assert.match(field.failure.message, /test failure/);
    assert.deepEqual(releases, [0]);
    assert.deepEqual(getEventListeners(device, 'uncapturederror'), []);
  });
}

test('serial ticks reuse one readback and overlapping ticks remain bounded by two', async (t) => {
  const { field } = await open();
  t.after(() => field.dispose());
  const solver = field.solver;
  assert.equal(solver.free.length, 1);
  const first = solver.free[0];
  for (let i = 0; i < 3; i++) {
    field.step(i);
    await field.settled();
    assert.equal(solver.free.length, 1);
    assert.equal(solver.free[0], first);
    assert.equal(solver.published, i + 1);
  }
  field.step(3);
  field.step(4);
  field.step(5);
  assert.equal(solver.serial, 5);
  assert.equal(solver.free.length, 0);
  await field.settled();
  assert.equal(solver.published, 6);
  assert.equal(solver.free.length, 2);
  const slots = new Set(solver.free);
  assert.equal(slots.size, 2);
  assert.ok(slots.has(first));
  field.step(6);
  field.step(7);
  await field.settled();
  assert.equal(solver.published, 8);
  assert.equal(solver.free.length, 2);
  assert.ok(solver.free.every(slot => slots.has(slot)));
});

test('failure to allocate an overlapping readback stops a strict native solver', async (t) => {
  const { field, device } = await open();
  t.after(() => field.dispose());
  device.createBuffer = () => { throw new Error('slot limit'); };
  field.step(0);
  field.step(1);
  await assert.rejects(field.settled(), /slot limit/);
  assert.equal(field.solver, null);
  assert.throws(() => field.step(2), /slot limit/);
});
