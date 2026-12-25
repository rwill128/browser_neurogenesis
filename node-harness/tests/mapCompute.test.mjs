import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packLiveView, packView } from '../../sim-server/public/observatory/viewPacket.mjs';

test('live display without a water helper uses the original packet format', async t => {
  const w = await createBasin({ seed: 17, rules: 180, scale: 1, habitat: 'tidelands', gpu: false });
  t.after(() => w.dispose());
  w.step();
  const selected = w.population[0].id;
  const reference = packView(w, selected);
  const live = await packLiveView(w, selected);
  assert.deepEqual(live.transfer, reference.transfer);
  assert.deepEqual(live.packet.counts, reference.packet.counts);
});

test('a dye-free frame overwrites recycled maps even if the water helper loses its buffer', async t => {
  const w = await createBasin({seed:1467904446,scale:1,habitat:'archipelago',gpu:false,
    controller:'genetic',dyes:false,planKinds:['segmented','radial','bilateral']});
  t.after(() => w.dispose());
  w.step();
  const selected = w.population[0].id;
  const reference = packView(w, selected);
  const spare = reference.transfer.map(buf => new ArrayBuffer(buf.byteLength));
  new Uint8Array(spare[0]).fill(255);
  const live = await packLiveView(w, selected, spare);
  assert.equal(live.transfer[0], spare[0]);
  assert.deepEqual(live.transfer, reference.transfer);
  let dispatches = 0;
  w.fluid.solver = {
    cells:w.fluid.size ** 2, pending:new Set(), serial:1, published:1,
    async mapFields({output}) {
      dispatches++;
      structuredClone(output, {transfer:[output.buffer]});
      return false;
    },
  };
  try {
    const fallback = await packLiveView(w, selected, live.transfer);
    assert.equal(dispatches,1);
    assert.equal(spare[0].byteLength,0);
    assert.deepEqual(fallback.transfer,reference.transfer);
    assert.equal(fallback.packet.nutrientSites,reference.packet.nutrientSites);
    assert.deepEqual(fallback.packet.detail,reference.packet.detail);
    assert.deepEqual(fallback.packet.planFloor,reference.packet.planFloor);
  } finally {
    w.fluid.solver = null;
  }
});

// Runs in isolated hardware Chrome. Require real dispatches so that silent
// fallback to a second copy of the reference encoder cannot pass the test.
async function compare(w) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { packLiveView, packView } = await import('./observatory/viewPacket.mjs');
  const { checkpointFrames } = await import('./observatory/checkpoints.mjs');
  const save = async () => new Uint8Array(await new Response(checkpointFrames(w)).arrayBuffer());
  const equal = (a,b,label) => {
    if (a.length !== b.length) throw Error(label + ' length');
    for (let i=0; i<a.length; i++) if (a[i] !== b[i])
      throw Error(label + ' at tick ' + w.tick + ', byte ' + i + ': ' + a[i] + ' vs ' + b[i]);
  };
  if (!await enableParallelFlow(w)) throw Error('Missing water worker');
  const f = w.fluid, solver = f.solver;
  const dispatch = solver.mapFields.bind(solver);
  let passes = 0, overflow = 0, relief = 0, spare;
  solver.mapFields = async data => {
    const output = await dispatch(data);
    if (!output) throw Error('GPU maps unavailable');
    if (data.terrain) relief++;
    if (output[2*solver.cells] > output.length - 2*solver.cells - 1) overflow++;
    else passes++;
    return output;
  };
  async function check() {
    const a = packView(w);
    const b = await packLiveView(w, null, spare);
    equal(new Uint8Array(a.transfer[0]),new Uint8Array(b.transfer[0]),'Map');
    if (!a.packet.nutrientSites || a.packet.nutrientSites !== b.packet.nutrientSites)
      throw Error('Nutrient or current readings differ at tick ' + w.tick);
    spare = b.transfer;
    new Uint8Array(spare[0]).fill(123);
  }
  const step = async () => { w.step(); await f.settled(); };
  await check();
  w.brush('stir', 200, 180, 2, -3);
  w.brush('shade', 240, 0, 1, 0);
  await check();
  for (let i=0; i<12; i++) {
    await step();
    await check();
  }
  const before = await save();
  await check();
  equal(before, await save(), 'World after rendering');

  // Exercise the two neighbours of every byte boundary and ties of both
  // parities. Include dye, velocity and trace, then change sky and terrain.
  const bits = new Uint32Array(w.state.nutrientField.buffer, w.state.nutrientField.byteOffset);
  for (let i=0; i<255; i++) {
    for (let j=0; j<3; j++) {
      w.state.nutrientField[3*i+j] = (i+.5)/155;
      bits[3*i+j] += j-1;
    }
    f.densityR[i] = i+.5;
    f.densityG[i] = i+.499;
    f.densityB[i] = i+.501;
    f.Vx[i] = (i+.5)/430;
    f.Vy[i] = 0;
    f.foodTrace[i] = ((i+.5)/255)**4;
  }
  solver.upload();
  await check();
  for (const tick of [20000, 32769, 240]) {
    w.tick = tick;
    w.state.depthField[10] = tick / 50000;
    w.controls.light = 160;
    await check();
  }
  // An older save can still have a synchronous sky until regional fronts start.
  w.regionalStart = 12000;
  w.tick = 7000;
  await check();
  delete w.regionalStart;
  w.tick = 0;
  // A deliberately ambiguous plane must fall back to exact CPU bytes.
  w.controls.light = 100;
  w.state.lightField.fill(.5);
  await check();
  if (passes !== 20 || overflow !== 1 || relief !== 6)
    throw Error(JSON.stringify({ passes, overflow, relief }));
  // Losing the loaned packet must still allow a complete display and the
  // following water tick. Failed passes are disabled for this solver.
  solver.mapFields = async ({ output }) => {
    structuredClone(output, { transfer: [output.buffer] });
    return false;
  };
  await check();
  solver.mapFields = async () => { throw Error('Retried unavailable map encoder'); };
  await check();
  await step();
  if (solver.closed || w.fluid.solver !== solver) throw Error('Display failure affected water');
  return passes;
}

test('WebGPU maps reproduce CPU bytes through tides, edits, advection, ties and recycled buffers', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async t => {
  const host = await startChrome({ seed:1321, rules:180, scale:4, habitat:'tidelands', controller:'adaptive' },
    { intervene:compare });
  t.after(() => host.dispose());
  assert.equal(await host.intervene(), 20);
});
