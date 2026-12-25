import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { createFlow, FlowInputs } from '../../sim-server/public/observatory/flow.mjs';
import { enableParallelFlow } from '../../sim-server/public/observatory/parallelFlow.mjs';

test('water helper leaves unsupported CPU and unisolated worlds intact', async () => {
  const source = { provider: {} };
  assert.equal(await enableParallelFlow({ fluid: { solver: null } }), false);
  const fluid = { solver: source };
  assert.equal(await enableParallelFlow({ fluid }), false);
  assert.equal(fluid.solver, source);
});

test('startup rejection preserves the original solver and worker loss stops both pending operations', async t => {
  for (const key of ['Worker', 'crossOriginIsolated']) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  let accept = false, terminated = 0;
  globalThis.crossOriginIsolated = true;
  globalThis.Worker = class {
    postMessage({ op }) {
      if (op === 'maps') throw Error('Transfer refused');
      if (op === 'open') queueMicrotask(() => this.onmessage({ data: accept ? { op } : { error: 'no GPU' } }));
    }
    terminate() { terminated++; }
  };
  const fluid = await createFlow({
    EVOLUTION_RULES: 147, FLUID_GRID_SIZE_CONTROL: 16, WORLD_WIDTH: 100, WORLD_HEIGHT: 100,
  }, { gpu: false });
  let released = 0;
  const source = fluid.solver = {
    cells: 256, inputs: new FlowInputs(256), serial: 2, published: 2,
    provider: {}, device: { adapterInfo: {} }, pending: new Set(), close() { released++; },
  };
  source.inputs.push(50, .2, .5);
  const pending = fluid.pendingInputs();
  assert.equal(await enableParallelFlow({ fluid }), false);
  assert.equal(fluid.solver, source);
  assert.equal(terminated, 1);
  assert.equal(released, 0);
  assert.deepEqual(fluid.pendingInputs(), pending);
  accept = true;
  assert.equal(await enableParallelFlow({ fluid }), true);
  assert.equal(released, 1);
  assert.deepEqual(fluid.pendingInputs(), pending);
  const worker = fluid.solver.worker, first = fluid.Vx;
  assert.equal(await fluid.solver.mapFields({ output: new Uint32Array(256) }), false);
  assert.equal(fluid.solver.worker, worker);
  assert.equal(fluid.solver.requests.size, 0);
  fluid.step(3);
  fluid.carry(new Float32Array(256), new Float32Array(256));
  const waiting = fluid.settled();
  worker.onmessage({ data: { error: 'lost GPU' } });
  await assert.rejects(waiting, /lost GPU/);
  await assert.rejects(fluid.settled(), /lost GPU/);
  assert.throws(() => fluid.step(4), /lost GPU/);
  assert.equal(fluid.Vx, first);
  assert.equal(fluid.transportPending, null);
  assert.equal(terminated, 2);
  assert.equal(fluid.solver, null);
});

// This runs in Chrome. Compare the complete archive, including delayed
// deposits, biology and the nutrient and trace planes, across a reload.
async function compare(reference, withoutDye) {
  if (withoutDye) {
    const { createBasin } = await import('./observatory/world.mjs');
    reference = await createBasin({ seed:17, habitat:'tidelands', controller:'genetic', dyes:false });
    const { cells, planes, state, free, temp } = reference.fluid.solver;
    if (planes.length !== 2 || state.size !== 8*cells || free[0].size !== 8*cells || temp.size !== 16*cells)
      throw Error('Unnecessary RGB allocation or incomplete velocity/trace scratch.');
  }
  const { checkpointFrames, saveStream, loadStream } = await import('./observatory/checkpoints.mjs');
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const step = async w => { w.step(); await w.fluid.settled(); };
  const bytes = async w => new Uint8Array(await new Response(checkpointFrames(w)).arrayBuffer());
  const checked = [];
  for (let i = 0; i < 3; i++) await step(reference);
  reference.brush('stir', 200, 180, 2, -3);
  let copy = await loadStream(saveStream(reference));
  const verify = async () => {
    const a = await bytes(reference), b = await bytes(copy);
    if (a.length !== b.length || !a.every((v, i) => v === b[i]))
      throw Error('Checkpoint differs at tick ' + copy.tick);
    checked.push(copy.tick);
  };
  try {
    if (!copy.fluid.pendingInputs().length) throw Error('Expected pending flow deposits.');
    if (!await enableParallelFlow(copy)) throw Error('Expected an isolated hardware worker.');
    const f = copy.fluid, front = f.Vx;
    if (f.dyes !== !withoutDye || f.solver.inputs.stride !== (withoutDye ? 3 : 8))
      throw Error('Dye setting lost on resume or handoff.');
    if (new Set(f.solver.banks.flat().map(p => p.buffer)).size !== (withoutDye ? 4 : 10) ||
        !f.solver.banks.flat().every(p => p.buffer instanceof SharedArrayBuffer))
      throw Error('Missing independent shared water planes.');
    await verify();
    for (let i = 0; i < 9; i++) {
      if (i === 2) {
        // Grow the sparse deposit batch above its initial GPU allocation.
        for (const w of [reference, copy])
          for (let j = 0; j < 2300; j++)
            w.fluid.addVelocity(j % w.fluid.size, Math.floor(j / w.fluid.size), .01, -.01);
      }
      await step(reference);
      const before = f.Vx;
      copy.step();
      if (f.Vx !== before) throw Error('Water changed during the synchronous body pass.');
      await f.settled();
      if ((f.Vx === front) !== (i % 2 === 1) || f.solver.published !== i + 1)
        throw Error('Incorrect water publication.');
      if (i === 0 || i === 3 || i === 8) await verify();
    }
    if (withoutDye) {
      if (f.solver.dye || f.densityR.some(Boolean) || f.densityG.some(Boolean) || f.densityB.some(Boolean))
        throw Error('Unexpected dye state.');
      const { packLiveView, packView } = await import('./observatory/viewPacket.mjs');
      const expected = new Uint8Array(packView(copy).transfer[0]);
      let dispatched = false;
      const maps = f.solver.mapFields.bind(f.solver);
      f.solver.mapFields = async data => {
        const output = await maps(data);
        dispatched = !!output;
        return output;
      };
      const actual = new Uint8Array((await packLiveView(copy)).transfer[0]);
      if (!dispatched || expected.length !== actual.length || !expected.every((v,i) => v === actual[i]))
        throw Error('Dye-free GPU map does not match CPU.');
    }
    const resumed = await loadStream(saveStream(copy));
    copy.dispose();
    copy = resumed;
    await step(reference);
    await step(copy);
    await verify();
    return checked;
  } finally {
    copy.dispose();
    if (withoutDye) reference.dispose();
  }
}

test('parallel water preserves every checkpoint byte across dispatch, scalar transport and restore', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const w = await startChrome({ seed: 17, scale: 1, habitat: 'archipelago' }, { intervene: compare });
  t.after(() => w.dispose());
  assert.deepEqual(await w.intervene(false), [3, 4, 7, 12, 13]);
  assert.deepEqual(await w.intervene(true), [3, 4, 7, 12, 13]);
});
