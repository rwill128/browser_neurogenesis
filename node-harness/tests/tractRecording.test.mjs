import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { feedingFinder, findFeeding } from '../../sim-server/public/observatory/feedingFinder.mjs';
import { traceRecordedDescent, retainedRoles } from '../../sim-server/public/observatory/recordedDescent.mjs';
import { attachTissue, extractTissue, createTissueTrace } from '../../sim-server/public/observatory/recordedTissue.mjs';

const rules = 51;
const mouth = 1 << 1, neuron = 1 << 3, swimmer = 1 << 5, eye = 1 << 6;

function body(id, parent, feeding, extra = false, donor = -1) {
  const roles = [feeding, 3, 6];
  if (extra) roles.push(5);
  const blueprintPoints = roles.map((nodeType, i) => ({
    policyLocus: 'locus/' + (i === 3 ? 2 : 1) + '/' + i,
    nodeType, radius: 1, relX: i, relY: 0,
  }));
  const massPoints = blueprintPoints.map(({ policyLocus, nodeType, radius }, i) => ({
    policyOrigin: policyLocus, nodeType, radius, pos: { x: 10 + id + i, y: 10 }, currentExertionLevel: 0,
  }));
  if (id === 5 && extra) massPoints.pop(); // lost frame-exclusive organ remains in the plan
  return {
    id, parentBodyId: parent < 0 ? null : parent, pollenParentId: donor < 0 ? undefined : donor,
    massPoints, blueprintPoints, springs: [], blueprintSprings: [], bends: [], muscles: [], brain: null,
    absoluteAgeTicks: 1, growthEventsCompleted: 0, energyGainedFromEating: 0, energyGainedFromPredation: 0,
    energyGainedFromPhotosynthesis: 0,
  };
}

// #2 can supply every inherited position. #4 cannot supply #2's private
// swimmer, but contributes the mouth and eye at shared positions. #4's
// own parent had a fang, so this mouth was retained for only one birth.
function family(imports = [0, 2]) {
  const all = [
    body(1, -1, 1), body(2, 1, 1, true), body(3, 1, 0), body(4, 3, 1),
    body(5, 2, 1, true, 4), body(6, 3, 0), body(7, 6, 0),
  ];
  const child = all[4];
  child.alleleSource = { frame: 2, loci: imports.map((i) => child.blueprintPoints[i].policyLocus) };
  return all;
}

function rows(bodies) {
  const pedigree = bodies.map((b) => ({ id: b.id, parent: b.parentBodyId ?? -1, donor: b.pollenParentId ?? -1 }));
  return attachTissue(pedigree, extractTissue(bodies, rules), rules);
}

function proof(values, origin) {
  let result;
  createTissueTrace(origin).sample(100, values, ({ id }, data) => {
    if (id === 5) result = data;
  });
  return result;
}

// Two controlled observations using the ordinary recording writer, disk
// format, packed geometry and reader. These meals are synthetic fixtures.
async function recording(t, imports, remote) {
  const w = await createBasin({ scale: 1, gpu: false, rules, seed: 1321 });
  t.after(() => w.dispose());
  const all = family(imports).map((b) => {
    const fields = Object.entries(b).map(([k, value]) => [k, { value, writable: true }]);
    return Object.create(w.living.get(b.id), Object.fromEntries(fields));
  });
  const sample = Object.create(w, {
    population: { value: all.toReversed(), writable: true },
    living: { value: new Map(all.map((b) => [b.id, b])) },
    tick: { value: 100, writable: true },
  });
  const dir = await mkdtemp(join(tmpdir(), 'ng-tract-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'test.ngv');
  const writer = await openReviewWriter(file);
  try {
    const capture = () => writer.capture(remote ? remote(sample) : sample);
    await capture();
    sample.tick = 110;
    sample.population = sample.population.filter((b) => b.id === 5 || b.id === 7);
    for (const b of sample.population) {
      b.absoluteAgeTicks += 10;
      if (b.id === 5) b.energyGainedFromEating = 3;
      else b.energyGainedFromPredation = 4;
    }
    await capture();
    await writer.finish();
    return openReview(new Blob([await readFile(file)]));
  } finally {
    await writer.abort();
  }
}

test('a tract follows the supplying parent independently of the inherited frame and the order of the rows', async (t) => {
  const r = await recording(t, [0, 2]);
  const first = await r.parents(0, undefined, true);
  assert.deepEqual(first.find((b) => b.id === 5).alleles, { frame: 2, imports: [0, 2] });
  const { view } = await r.frame(0);
  assert.equal(view.living.get(5).parentBodyId, 2);
  assert.equal(view.living.get(5).pollenParentId, 4);
  const from2 = await traceRecordedDescent(r, 2);
  const from4 = await traceRecordedDescent(r, 4);
  assert.equal(from2.paths.get(5).plan, neuron | swimmer);
  assert.equal(retainedRoles(from2.paths.get(5), 1), neuron);
  assert.equal(retainedRoles(from4.paths.get(5), 1), mouth | eye);
  const f = await findFeeding(r, { minBirths: 1 });
  assert.equal(f.found, 1);
  assert.equal(f.examples[0].ancestor, 1);
  assert.deepEqual(f.examples[0].shared, [1, 1]); // neuron is continuous on the frame path
  assert.equal(f.examples[0].eater.roleBirths, 1);
  assert.equal((await findFeeding(r, { minBirths: 2 })).found, 0);
});

test('imported markers cannot certify a continuous frame path, even with identical final roles', async (t) => {
  const all = await recording(t, [0, 1, 2]);
  assert.equal((await findFeeding(all, { minBirths: 0 })).found, 0);
  const trace = await traceRecordedDescent(all, 2);
  assert.equal(trace.paths.get(5).plan, swimmer);
  assert.equal(retainedRoles(trace.paths.get(5), 1), 0);
  const none = await recording(t, []);
  const f = await findFeeding(none, { minBirths: 2 });
  assert.equal(f.found, 1);
  assert.equal(f.examples[0].eater.roleBirths, 2);
});

test('missing tissue permits pedigree playback, but V1 cannot substitute for a new-rule receipt', async (t) => {
  const runner = (old) => (sample) => ({
    tick: sample.tick,
    snapshot() {
      const { packet } = packView(sample, null, undefined, { exactGeometry: true });
      if (old) packet.tissueV1 = 'AAAA';
      return packet;
    },
    inspectGroup: (i, j) => sample.population.slice(i, j).map(({ id }) => ({ id })),
  });
  const absent = await recording(t, [], runner(false));
  assert.equal((await traceRecordedDescent(absent, 2)).inheritance, null);
  await assert.rejects(findFeeding(absent, {}), /lacks tissue/);
  const bad = await recording(t, [], runner(true));
  await assert.rejects(bad.parents(0));
  assert.equal((await bad.frame(0)).view.tick, 100);
});

test('missing parents, changes of role and newly named positions cannot fill a gap', () => {
  const a = rows(family());
  assert.equal(proof(a.filter((p) => p.id !== 2), 4).body, mouth | eye);
  assert.equal(proof(a.filter((p) => p.id !== 4), 2).body, neuron);
  assert.equal(proof(a.filter((p) => p.id !== 4), 4), undefined);
  const b = family(), child = b[4];
  child.blueprintPoints[0].nodeType = child.massPoints[0].nodeType = 0;
  child.blueprintPoints.push({ nodeType: 1, policyLocus: 'locus/5/4' });
  child.massPoints.push({ nodeType: 1, policyOrigin: 'locus/5/4' });
  assert.equal(proof(rows(b), 4).body, eye);
  assert.equal(proof(rows(b), 2).body, neuron);
  // The same two homologous plans can exchange frame and role suppliers.
  const c = family([0]);
  c[4].blueprintPoints.pop();
  c[4].alleleSource.frame = 4;
  assert.equal(proof(rows(c), 2).body, mouth);
  assert.equal(proof(rows(c), 4).body, neuron | eye);
});

test('a missing donor can still supply a delayed seed but cannot reappear as a living parent', () => {
  const a = rows(family());
  const trace = createTissueTrace(4);
  trace.sample(1, a.slice(0, 4));
  trace.sample(2, []);
  assert.equal(trace.sample(2000, [a[4]]).present, 1);
  assert.throws(() => trace.sample(2001, [a[3], a[4]]));
  const expired = createTissueTrace(4);
  expired.sample(1, a.slice(0, 4));
  expired.sample(2, []);
  expired.sample(2300, []);
  assert.equal(expired.sample(2400, [a[4]]).present, 0);
});

test('reject missing, inconsistent and changing receipts and imported child-owned sites', () => {
  const missing = family();
  delete missing[4].alleleSource;
  assert.throws(() => rows(missing));
  assert.throws(() => extractTissue(family(), 50));
  const direct = family();
  direct[2].alleleSource = { frame: 1, loci: [] };
  assert.throws(() => rows(direct));
  const own = family();
  own[4].alleleSource.loci = ['locus/5/0'];
  own[4].blueprintPoints[0].policyLocus = 'locus/5/0';
  assert.throws(() => rows(own));
  const impossible = family();
  impossible[4].alleleSource.frame = 4;
  const noDonorMatch = family();
  noDonorMatch[3].blueprintPoints[0].policyLocus = 'locus/4/0';
  for (const bad of [impossible, noDonorMatch]) {
    assert.throws(() => proof(rows(bad), 1));
    assert.throws(() => feedingFinder().sample(100, rows(bad)));
  }
  for (const tool of [createTissueTrace(2), feedingFinder()]) {
    tool.sample(100, rows(family()));
    assert.throws(() => tool.sample(110, rows(family([0]))));
  }
  for (const bytes of [[7, 1, 3], [4, 1, 3], [5, 5, 131, 128, 1], [5, 1, 132, 128, 2], [5, 1, 3, 2]])
    assert.throws(() => attachTissue([{ id: 5, parent: 2, donor: 4 }], Uint8Array.from(bytes), rules));
});

test('pollen frame and imported high slots retain independent 53-bit origin IDs', () => {
  const n = Number.MAX_SAFE_INTEGER;
  const b = body(n, n - 2, 1, false, n - 1);
  const keys = [511, 510, 509].map((i) => 'locus/' + (n - 3) + '/' + i);
  b.alleleSource = { frame: n - 1, loci: keys };
  for (let i = 0; i < 3; ++i) {
    b.blueprintPoints[i].policyLocus = keys[i];
    b.massPoints[i].policyOrigin = keys[i];
  }
  const [row] = rows([b]);
  assert.deepEqual(row.alleles, { frame: n - 1, imports: [0, 1, 2] });
  assert.deepEqual(row.cells, [n - 3, 511 * 32 + 3, n - 3, 510 * 32 + 7, n - 3, 509 * 32 + 13]);
});
