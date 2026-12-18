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
    queue: { writeBuffer() {} },
    pushErrorScope() {},
    popErrorScope() {},
    createBuffer: item => item,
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
    globals: { GPUBufferUsage: {}, GPUShaderStage: {} },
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
