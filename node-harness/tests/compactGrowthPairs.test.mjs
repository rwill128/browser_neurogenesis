import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { donorState } from '../../sim-server/public/observatory/donor-state.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';

const field = 'anchorEdgeNodePairWeights';
const cold = (p) => typeof Object.getOwnPropertyDescriptor(p, field)?.get === 'function';
const profiles = (b) => [b.growthGenome, ...b.growthGenome.growthStages.map((s) => s.profile)];
async function basin(t, rules = 55) {
  const w = await createBasin({ seed: 1321, scale: 1, rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('a new body, its active growth stages and an older save keep the ordinary pair tables compact', async (t) => {
  const w = await basin(t, 27);
  const parent = w.population[0];
  assert.ok(profiles(parent).length > 1);
  assert.ok(profiles(parent).every(cold));
  const bytes = encodeBody(parent);
  const old = decodeBody(bytes, w.state);
  const plain = structuredClone(old.growthGenome);
  assert.ok(!profiles(old).some(cold));
  assert.deepEqual(encodeBody(old), bytes);
  const restored = decodeBody(encodeBody(old), w.state);
  const p = restored.growthGenome;
  assert.deepEqual(Object.keys(p), Object.keys(plain));
  assert.equal(p.__growthGenomeSanitized, true);
  assert.ok(!Object.keys(p).includes('__growthGenomeSanitized'));
  for (const q of profiles(restored)) {
    const patched = restored._applyGrowthInstructionPatch(q, { nodeType: 2 });
    assert.equal(patched[field].length, 55);
    assert.ok(cold(q));
  }
  assert.deepEqual(encodeBody(restored), bytes);
  assert.ok(profiles(restored).every(cold));
  assert.deepEqual(structuredClone(p), plain);
});

test('mutating an offspring draws and encodes identically from compact and ordinary parents', async (t) => {
  const w = await basin(t);
  const frame = encodeBody(w.population[1]);
  const parent = decodeBody(frame, w.state),
    other = decodeBody(frame, w.state);
  structuredClone(other.growthGenome);
  const birth = (p) => {
    const rng = mulberry32(3021);
    const child = withRandomSource(rng, () => new SoftBody(345, 230, 180, p));
    return [child, rng()];
  };
  const [a, nextA] = birth(parent),
    [b, nextB] = birth(other);
  assert.equal(nextA, nextB);
  assert.deepEqual(encodeBody(a), encodeBody(b));
  assert.ok([parent, a, b].every((p) => profiles(p).every(cold)));
  a.growthGenome[field][12].weight = 8;
  assert.notEqual(b.growthGenome[field][12].weight, 8);
  assert.deepEqual(encodeBody(parent), frame);
  assert.ok(profiles(parent).every(cold));
});

test('releasing pollen and saving it leave the donor compact and detach its program', async (t) => {
  const w = await basin(t, 49);
  let grain;
  while (!grain && w.tick < 120) {
    w.step();
    grain = w.dispersal.motes.find((m) => m.kind === 'pollen' && w.living.has(donorState(m.donor).record.id));
  }
  assert.ok(grain);
  const parent = w.living.get(donorState(grain.donor).record.id);
  assert.ok(profiles(parent).every(cold));
  const before = parent.growthGenome[field][2].weight;
  parent.growthGenome[field][2].weight = before + 1;
  assert.equal(grain.donor.genome.growthGenome[field][2].weight, before);
});

test('public reads, writes, replacement, deletion and shallow freezing preserve mutable list semantics', async (t) => {
  const w = await basin(t);
  const bytes = encodeBody(w.population[0]);
  const b = decodeBody(bytes, w.state);
  const [p, stage, next, last] = profiles(b);
  const a = p[field];
  assert.equal(a, p[field]);
  assert.ok(Array.isArray(a));
  assert.ok(cold(stage));
  a[0].weight = -0;
  a[54].weight = Number.MIN_VALUE;
  const replacement = [{ nodeTypeA: 8, nodeTypeB: 2, weight: 9 }];
  stage[field] = replacement;
  assert.equal(stage[field], replacement);
  delete next[field];
  Object.freeze(last);
  const held = last[field];
  held[0].weight = 3;
  assert.equal(held, last[field]);
  const edited = encodeBody(b);
  const copy = decodeBody(edited, w.state);
  assert.deepEqual(encodeBody(copy), edited);
  const [q, r, s, u] = profiles(copy);
  assert.ok(cold(q));
  assert.ok(Object.is(q[field][0].weight, -0));
  assert.equal(q[field][54].weight, Number.MIN_VALUE);
  assert.deepEqual(r[field], replacement);
  assert.ok(!Object.hasOwn(s, field));
  assert.equal(u[field][0].weight, 3);
});

test('unusual archived rows, extensions, aliases and absent normalization flags retain the original graph', async (t) => {
  const w = await basin(t);
  const source = encodeBody(w.population[0]);
  for (const edit of [
    (a) => a.pop(),
    (a) => a.reverse(),
    (a) => {
      a[2] = { ...a[1] };
    },
    (a) => {
      a[3] = undefined;
    },
    (a) => {
      a[0].nodeTypeA = -0;
    },
    (a) => {
      a[4].weight = Infinity;
    },
    (a) => {
      a[4].extra = 2;
    },
    (a) => {
      a[4] = { weight: 3, nodeTypeA: 0, nodeTypeB: 4 };
    },
    (a) => {
      Object.setPrototypeOf(a[4], null);
    },
    (a, p) => {
      delete p.__growthGenomeSanitized;
    },
    (a, p) => {
      p.again = p;
    },
    (a, p) => {
      p.again = a;
    },
    (a, p) => {
      p.again = a[5];
    },
  ]) {
    const b = decodeBody(source, w.state);
    edit(b.growthGenome[field], b.growthGenome);
    const frame = encodeBody(b);
    const copy = decodeBody(frame, w.state);
    assert.ok(!cold(copy.growthGenome), edit.toString());
    assert.deepEqual(encodeBody(copy), frame);
  }
  const b = decodeBody(source, w.state);
  const [p, stage] = profiles(b);
  p[field] = stage[field];
  const clone = decodeBody(encodeBody(b), w.state);
  assert.equal(clone.growthGenome[field], profiles(clone)[1][field]);
});

test('direct writing preserves integer and double tags and reference numbers beyond every packed row', async (t) => {
  const w = await basin(t, 56);
  const b = w.population[0];
  const unusual = [0, -0, 1, 239, 240, Number.MIN_VALUE, 1 / 13, -1, Number.MAX_VALUE];
  for (const p of profiles(b)) {
    const rows = p[field];
    for (let i = 0; i < rows.length; i++) rows[i].weight = unusual[i % unusual.length];
  }
  const suffix = { after: 'growth', table: [1, 2, 3, 4] };
  b.observation.extra = [suffix, suffix.table, suffix, b.massPoints[0]];
  const plain = encodeBody(b);
  const copy = decodeBody(plain, w.state);
  assert.ok(profiles(copy).every(cold));
  assert.deepEqual(encodeBody(copy), plain);
  assert.ok(profiles(copy).every(cold));
  const [object, items, alias, point] = copy.observation.extra;
  assert.equal(object, alias);
  assert.equal(object.table, items);
  assert.equal(point, copy.massPoints[0]);
  structuredClone(copy.growthGenome);
  assert.deepEqual(encodeBody(copy), plain);
});
