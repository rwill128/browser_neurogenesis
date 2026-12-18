import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { censusStream } from '../ecosystemCensus.mjs';
import { compactOrigin } from '../../sim-server/public/full-sim/js/engine/materialIdentity.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { policyTable, snapshotPolicy, unpackPolicy } from '../../sim-server/public/observatory/pollen-policy.mjs';

// A controlled waiting sensor and motor pair. The donor really releases a
// grain on tick 3. Its dormant channels and allele values are the fixture.
const w0 = { seed: 1321, rules: 58, scale: 1, gpu: false };
function addWaiting(nd) {
  const p = {}, a = { policyOrigin: 'locus/35/1' }, b = { policyOrigin: 'locus/35/2' };
  const id = compactOrigin(p, a, b, 'dev/site-35-0/0/0/0/tip/1/locus/35/1/4/locus/35/2/2');
  nd.pendingProofs = [id + '=' + p.materialProof];
  const width = nd.biasesH.length;
  const row = (n, v) => Array.from({ length: 2 * n }, (_, j) => j % 2 ? -1 : v + j / 128);
  const sensor = row(width, 0);
  sensor[0] = -0;
  sensor[2] = Number.MIN_VALUE;
  nd.pendingGrowth = {
    canRelay: true, width,
    inputs: new Map([['organ/' + id + '/5/Forward flow', sensor]]),
    outputs: new Map([0, 1].map(i => [id + '/5/SWIMMER/' + i, row(width + 1, i + 1)])),
  };
  return sensor;
}

async function save(w) {
  return Buffer.from(await new Response(checkpointFrames(w)).arrayBuffer());
}
function load(bytes, captureReview) {
  return loadFrames(new Blob([bytes]).stream(), undefined, { gpu: false, captureReview });
}
function frame(bytes, index) {
  let start = 0;
  while (index-- > 0) start += 4 + bytes.readUInt32LE(start);
  const end = start + 4 + bytes.readUInt32LE(start);
  return {
    data: bytes.subarray(start + 4, end),
    replace(value) {
      const data = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
      const prefix = Buffer.alloc(4);
      prefix.writeUInt32LE(data.length);
      return Buffer.concat([bytes.subarray(0, start), prefix, data, bytes.subarray(end)]);
    },
  };
}

// CPU planes plus the pending fluid inputs precede the particle chunks.
const firstTemplate = h => 1 + 16 + Math.ceil(h.particles / 2048) + h.bodies + h.donors;

test('only ordinary pending innate values leave with pollen and template sharing follows exact alleles', async t => {
  const w = await createBasin(w0);
  t.after(() => w.dispose());
  const nd = w.living.get(35).brain.brainNode.neuronData;
  const sensor = addWaiting(nd);
  const first = snapshotPolicy(nd), packet = first.template.dormant;
  assert.equal(packet.origin, 'locus/35/4');
  assert.deepEqual(packet.proofs, nd.pendingProofs);
  assert.deepEqual(packet.values, Float64Array.from(
    [...nd.pendingGrowth.inputs.values(), ...nd.pendingGrowth.outputs.values()].flatMap(r => r.filter((_, i) => !(i % 2))),
  ));
  assert.equal(unpackPolicy(first).dormantExport, packet);
  sensor[1] = 0.25;
  assert.equal(snapshotPolicy(nd).template, first.template);
  sensor[0] = 0;
  const next = snapshotPolicy(nd);
  assert.notEqual(next.template, first.template);
  assert.equal(packet.values[0], -0);
  assert.equal(next.template.dormant.values[0], 0);
  const grain = policy => ({ policy, donor: { record: { id: 35 } } });
  const table = policyTable([first, structuredClone(first), next].map(grain));
  assert.equal(table.rows.length, 2);
  // Turn the waiting rows into a once-relayed copy. They can be used by
  // this body, but cannot become the next release's dormant payload.
  const innate = map => new Map(Array.from(map, ([key, row]) => [key, row.filter((_, i) => !(i % 2))]));
  const { width, inputs, outputs } = nd.pendingGrowth;
  nd.dormantCore = { origin: packet.origin, width, inputs: innate(inputs), outputs: innate(outputs), proofs: packet.proofs };
  delete nd.pendingGrowth;
  delete nd.pendingProofs;
  const bare = snapshotPolicy(nd);
  assert.equal(unpackPolicy(bare).controllerOrigin, packet.origin);
  assert.ok(!Object.hasOwn(unpackPolicy(bare), 'dormantExport'));
  nd.controllerOrigin = 'locus/1/2';
  assert.notEqual(snapshotPolicy(nd).template, bare.template);
  nd.controllerOrigin = 'locus/1/02';
  assert.throws(() => snapshotPolicy(nd), /origin/);
});

test('real release, compact material proofs and raw dormant rows survive review and exact continuation', async t => {
  const w = await createBasin(w0);
  t.after(() => w.dispose());
  w.step();
  w.step();
  const nd = w.living.get(35).brain.brainNode.neuronData;
  assert.equal(JSON.parse(frame(await save(w), 0).data).dormantTemplates, 0);
  addWaiting(nd);
  w.step();
  const grain = world => world.dispersal.motes.find(m => m.policy?.template.dormant)?.policy;
  const original = grain(w);
  assert.ok(original);
  const bytes = await save(w);
  const h = JSON.parse(frame(bytes, 0).data);
  assert.equal(h.dormantTemplates, 1);
  const census = await censusStream(Readable.from([gzipSync(bytes)]));
  assert.equal(census.neuralTransfer.inFlight, w.dispersal.motes.filter(m => m.policy).length);
  assert.equal(await load(bytes, world => world.tick), 3);
  const resumed = await load(bytes);
  t.after(() => resumed.dispose());
  assert.deepEqual(unpackPolicy(grain(resumed)).dormantExport, original.template.dormant);
  assert.ok(bytes.equals(await save(resumed)));
  const again = snapshotPolicy(resumed.living.get(35).brain.brainNode.neuronData);
  assert.deepEqual(again.template.dormant, original.template.dormant);
  w.step();
  resumed.step();
  assert.ok((await save(w)).equals(await save(resumed)));
});

test('both resume and review reject malformed layouts and extra, short or nonfinite dormant frames', async t => {
  const w = await createBasin(w0);
  t.after(() => w.dispose());
  w.step();
  w.step();
  addWaiting(w.living.get(35).brain.brainNode.neuronData);
  w.step();
  const bytes = await save(w);
  const header = frame(bytes, 0), h = JSON.parse(header.data);
  const first = firstTemplate(h);
  const layout = frame(bytes, first), meta = JSON.parse(layout.data);
  const raw = frame(bytes, first + 2), bad = Buffer.from(raw.data);
  bad.writeDoubleLE(NaN);
  assert.equal(meta.dormant.origin, meta.controllerOrigin);
  assert.ok(!Object.hasOwn(meta.dormant, 'values'));
  const change = edits => layout.replace({ ...meta, dormant: { ...meta.dormant, ...edits } });
  w.living.get(35).brain.brainNode.neuronData.controllerOrigin = 'locus/2/1';
  const mismatchedBody = await save(w);
  for (const capture of [undefined, () => true]) {
    for (const corrupt of [
      () => mismatchedBody,
      () => header.replace({ ...h, dormantTemplates: 0 }),
      () => header.replace({ ...h, dormantTemplates: h.policyTemplates + 1 }),
      () => change({ origin: 'locus/2/1' }),
      () => change({ width: meta.hidden + 1 }),
      () => change({ proofs: undefined }),
      () => change({ values: [] }),
      () => layout.replace({ ...meta, inputs: [meta.dormant.inputs[0], ...meta.inputs.slice(1)] }),
      () => raw.replace(raw.data.subarray(8)),
      () => raw.replace(Buffer.concat([raw.data, Buffer.alloc(8)])),
      () => raw.replace(bad),
    ]) await assert.rejects(load(corrupt(), capture), /checkpoint|dormant/i);
  }
});

test('legacy worlds never gain controller addresses, relay flags, new frames or dormant counters', async t => {
  const w = await createBasin({ ...w0, rules: 57 });
  t.after(() => w.dispose());
  for (let i = 0; i < 3; i++) w.step();
  const bytes = await save(w), header = frame(bytes, 0), h = JSON.parse(header.data);
  assert.ok(!Object.hasOwn(h, 'dormantTemplates'));
  const restored = await load(bytes);
  t.after(() => restored.dispose());
  assert.ok(bytes.equals(await save(restored)));
  await assert.rejects(load(header.replace({ ...h, dormantTemplates: 0 })), /checkpoint/);
  const layout = frame(bytes, firstTemplate(h)), data = JSON.parse(layout.data);
  assert.ok(!Object.hasOwn(data, 'controllerOrigin'));
  await assert.rejects(load(layout.replace({ ...data, controllerOrigin: 'locus/35/4' })), /checkpoint/);
  const nd = w.population[0].brain.brainNode.neuronData;
  for (const [key, value] of Object.entries({
    controllerOrigin: 'locus/1/1', dormantCore: {}, dormantTransfers: 1, pendingGrowth: { canRelay: true },
  })) {
    nd[key] = value;
    await assert.rejects(load(await save(w)), /checkpoint/);
    delete nd[key];
  }
});
