import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pinAncestralRegions,
  restoreAncestralRegions,
  ancestralRegionFrameCount,
  LOCAL,
  EXTERNAL,
  INCOMPLETE,
  BASELINE,
  PRIMARY,
  PRIMARY_EXTERNAL,
  localRun,
} from '../../sim-server/public/observatory/ancestralRegions.mjs';

const body = (id, regionId, parents = [], tick = parents.length ? 8 : 2) => ({
  id,
  observation: { tick, regionId, descent: { parents } },
});
const world = (population, motes = [], tick = 7, n = 241) => ({
  tick,
  population,
  dispersal: { motes },
  regions: { areas: Array(n) },
  state: { nextSoftBodyId: Number.MAX_SAFE_INTEGER },
});
const pollen = (id) => ({ kind: 'pollen', donor: { record: { id } } });
const seed = (a, d) => ({ kind: 'seed', embryo: { id: -1, seedParents: [{ id: a }, { id: d }] } });
function save(observer, w) {
  const { meta, batches } = observer.archive(w);
  return JSON.parse(JSON.stringify({ meta, frames: [...batches()] }));
}
function restore(w, { meta, frames }) {
  let i = 0;
  return restoreAncestralRegions(w, meta, async () => frames[i++]);
}

test('a surviving resident stays distinct after movement, and repinning uses the new census', () => {
  const a = body(0, 31);
  const q = pinAncestralRegions(world([a]));
  a.observation.regionId = 240;
  assert.equal(q.status(a), BASELINE);
  const c = body(1, 31, [0]);
  Object.freeze(c.observation.descent.parents);
  Object.freeze(c.observation);
  q.admit(Object.freeze(c));
  assert.equal(q.status(c), LOCAL | PRIMARY);
  const info = q.detail(1);
  info.sources.push(99);
  assert.deepEqual(q.detail(1), { tick: 7, sources: [31], primary: 31, original: false, incomplete: false });
  const next = pinAncestralRegions(world([a, c], [], 8));
  assert.equal(next.status(c), BASELINE);
  assert.deepEqual(next.detail(0).sources, [240]);
  assert.deepEqual(q.detail(0).sources, [31]);
  assert.throws(() => q.admit(c));
});

test('crossed seeds preserve both paths across word boundaries and keep primary evidence separate', async () => {
  const sources = [0, 31, 32, 63, 64, 240];
  const parents = sources.map((r, i) => body(i, r));
  const q = pinAncestralRegions(world(parents));
  let c = parents[0];
  for (let i = 1; i < parents.length; i++) {
    c = body(i + 10, sources[i], [c.id, i]);
    c.policyParentId = i;
    q.admit(c);
  }
  const w = world([c], [], 9);
  const copy = await restore(w, save(q, w));
  assert.deepEqual(copy.detail(c.id).sources, sources);
  assert.equal(copy.status(c) & 63, LOCAL | EXTERNAL | PRIMARY | PRIMARY_EXTERNAL);
  c.observation.regionId = 0;
  assert.equal(copy.status(c), LOCAL | EXTERNAL | PRIMARY);
});

test('pre-pin losses remain unknown even when a different parent proves an outside link', () => {
  const q = pinAncestralRegions(world([body(1, 1)], [seed(0, 1), pollen(2)]));
  const a = body(3, 1, [1, 2]),
    d = body(4, 2, [0, 1]),
    f = body(5, 1, [9]),
    g = body(6, 1, [3]);
  for (const b of [a, d, f, g]) q.admit(b);
  assert.equal(q.status(a), LOCAL | PRIMARY | INCOMPLETE);
  assert.equal(q.status(d) & 63, EXTERNAL | INCOMPLETE);
  assert.equal(q.status(f), INCOMPLETE);
  assert.equal(q.status(g), LOCAL | PRIMARY | INCOMPLETE);
  assert.equal(q.detail(d.id).primary, -1);
});

test('local establishment requires consecutive births on the same externally linked path', () => {
  const q = pinAncestralRegions(world([body(0, 0), body(1, 1)]));
  function birth(id, r, parents) {
    const b = body(id, r, parents);
    q.admit(b);
    return b;
  }
  birth(2, 0, [0]);
  birth(3, 0, [2]);
  assert.equal(localRun(q.status(birth(4, 0, [3]))), 0);
  const descendants = [birth(5, 0, [4, 1]), birth(6, 0, [0, 5]), birth(7, 0, [6]), birth(8, 0, [7])];
  assert.deepEqual(
    descendants.map((b) => localRun(q.status(b))),
    [1, 2, 3, 3],
  );
  const last = descendants.at(-1);
  last.observation.regionId = 1;
  assert.equal(localRun(q.status(last)), 0);
  assert.equal(localRun(q.status(birth(9, 1, [8]))), 1);
});

test('shared pollen and rehydrated seeds retain dead parents across many sweeps and a save', async () => {
  const mother = body(0, 1),
    donor = body(1, 32),
    grain = pollen(1);
  const q = pinAncestralRegions(world([mother, donor]));
  // Only the in-flight grain remembers the donor. Later the seed is the sole
  // representation of both parents. The third pending ID was gone at pin.
  let last = body(2, 1, [0]);
  q.admit(last);
  const grains = [grain, grain],
    seeds = [seed(0, 1), seed(0, 99_000)];
  for (let id = 3; id < 20_000; id++) {
    last = body(id, 1, [last.id]);
    q.admit(last);
    if (id < 10_000) q.settle([mother, last], grains);
    else q.settle([last], seeds);
    assert.ok(q.size <= 260);
  }
  const w = world([last], seeds, 30_000);
  const saved = save(q, w);
  assert.equal(saved.meta.rows, 4);
  const copy = await restore(structuredClone(w), saved);
  assert.deepEqual(save(copy, w), saved);
  saved.frames[0].fill(0);
  const c = body(20_000, 1, [0, 1]),
    unknown = body(20_001, 1, [0, 99_000]);
  for (const track of [q, copy]) {
    track.admit(c);
    track.admit(unknown);
    assert.deepEqual(track.detail(c.id).sources, [1, 32]);
    assert.equal(track.status(c) & 63, LOCAL | EXTERNAL | PRIMARY);
    assert.equal(track.status(unknown), LOCAL | INCOMPLETE | PRIMARY);
  }
  for (let id = 20_002; id < 21_000; id++) {
    last = body(id, 1, [last.id]);
    copy.admit(last);
    copy.settle([last], []);
  }
  assert.deepEqual(copy.detail(1).sources, []);
  assert.equal(copy.status(last), LOCAL | PRIMARY);
});

test('large IDs survive segmented batches, with bounded reclamation after a contraction', async () => {
  const residents = Array.from({ length: 4100 }, (_, i) => body(2 ** 40 + i, i % 32));
  const w = world(residents, [], 7, 32),
    q = pinAncestralRegions(w);
  const saved = save(q, w);
  assert.equal(ancestralRegionFrameCount(saved.meta, residents.length, 0), 3);
  const copy = await restore(w, saved);
  assert.deepEqual(save(copy, w), saved);
  assert.deepEqual(copy.detail(2 ** 40 + 4095).sources, [31]);
  copy.settle([residents[0]], []);
  assert.equal(copy.size, 1);
  copy.settle([], []);
  const empty = world([], [], 9, 32);
  const record = save(copy, empty);
  assert.equal(record.meta.frames, 0);
  assert.equal((await restore(empty, record)).size, 0);
});

test('optional comparison rejects malformed metadata, missing records and impossible regional masks', async () => {
  const w = world([body(0, 0), body(1, 1)], [], 7, 3);
  const saved = save(pinAncestralRegions(w), w);
  assert.equal(ancestralRegionFrameCount(undefined, 2, 0), 0);
  assert.equal(await restoreAncestralRegions(w, undefined, () => assert.fail()), undefined);
  for (const change of [
    { version: 0 },
    { regions: 1 },
    { tick: 8 },
    { at: 9 },
    { rows: 1 },
    { rows: 3 },
    { frames: 2 },
  ])
    await assert.rejects(restore(w, { ...saved, meta: { ...saved.meta, ...change } }), /ancestral region/);
  for (const corrupt of [
    (a) => a.pop(),
    (a) => (a[3] = 0),
    (a) => (a[0] = -1),
    (a) => (a[2] = 8),
    (a) => (a[2] = 2),
    (a) => (a[2] = 3),
    (a) => (a[1] = 2),
    (a) => (a[1] += 1 << 29),
    (a) => (a[1] = 2 ** 32),
    (a) => (a[2] = 0.5),
    (a) => (a[2] = null),
  ]) {
    const copy = structuredClone(saved);
    corrupt(copy.frames[0]);
    await assert.rejects(restore(w, copy), /ancestral region/);
  }
  await assert.rejects(restore(w, { ...saved, frames: [] }), /ancestral region/);
});

test('a small real basin can be observed and archived without modifying any checkpoint byte', async (t) => {
  const { createBasin } = await import('../../sim-server/public/observatory/world.mjs');
  const { checkpointFrames } = await import('../../sim-server/public/observatory/checkpoints.mjs');
  const w = await createBasin({ seed: 23, gpu: false, scale: 1, rules: 14 });
  t.after(() => w.dispose());
  const q = pinAncestralRegions(w);
  for (let i = 0; i < 160; i++) {
    w.step();
    for (const b of w.population) if (b.observation.tick === w.tick) q.admit(b);
    q.settle(w.population, w.dispersal.motes);
    if (w.births && w.dispersal.motes.some((m) => m.kind === 'seed')) break;
  }
  assert.ok(w.births && w.dispersal.motes.some((m) => m.kind === 'seed'));
  const bytes = () => new Response(checkpointFrames(w)).arrayBuffer();
  const before = await bytes(),
    copy = await restore(w, save(q, w));
  for (const b of w.population) assert.equal(copy.status(b), b.observation.tick ? LOCAL | PRIMARY : BASELINE);
  assert.deepEqual(await bytes(), before);
});
