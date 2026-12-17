import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { createDescent } from '../../sim-server/public/observatory/descent.mjs';
import { profile, distances } from '../../sim-server/public/observatory/formProfile.mjs';
import { checkpointFrames, loadStream } from '../../sim-server/public/observatory/checkpoints.mjs';

// Both graphs have ten points, eleven edges, two hubs of degree three and
// eight points of degree two. The neck has five bridges, the ring has none.
const ring = [...Array.from({ length: 10 }, (_, i) => [i, (i + 1) % 10]), [0, 5]];
const neck = [
  [0, 1],
  [1, 2],
  [0, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [8, 9],
  [7, 9],
];
function body(id = 0, parentBodyId = null, changed = false) {
  const blueprintPoints = Array.from({ length: 10 }, (_, i) => ({
    relX: Math.cos((i * Math.PI) / 5) * (changed ? 14 : 8),
    relY: Math.sin((i * Math.PI) / 5) * 8,
    nodeType: [3, 6][i] ?? 2,
    neuronDataBlueprint: i === 0 ? { hiddenLayerSize: 10 } : null,
    eyeTargetType: 0,
  }));
  return {
    id,
    parentBodyId,
    blueprintPoints,
    growthGenome: { growthPlan: {} },
    blueprintSprings: (changed ? neck : ring).map(([p1Index, p2Index]) => ({ p1Index, p2Index })),
    getAveragePosition: () => ({ x: 0, y: 0 }),
  };
}
const current = (b) => profile(b, 16);
const compare = (a, b) => distances(current(a), current(b));
const mean = (rows) => rows[0].map((_, i) => rows.reduce((sum, row) => sum + row[i], 0) / rows.length);

test('rotating, translating, reflecting, permuting and slightly moving a plan cannot start a form', () => {
  const a = body(),
    b = body();
  b.blueprintPoints.reverse();
  for (const p of b.blueprintPoints) [p.relX, p.relY] = [p.relY + 33, p.relX - 5];
  b.blueprintSprings.reverse();
  for (const e of b.blueprintSprings) [e.p1Index, e.p2Index] = [9 - e.p2Index, 9 - e.p1Index];
  assert.ok(compare(a, b).every((gap) => gap < 1e-10));
  b.blueprintPoints[0].relX += 0.05;
  b.brain = { weights: [999] };
  b.massPoints = [];
  b.springs = [{ activation: 1 }];
  assert.ok(compare(a, b).every((gap) => gap < 0.01));
  const c = body(1, 0, true);
  c.blueprintPoints = a.blueprintPoints;
  assert.ok(compare(a, c)[0] >= 2.5, 'equal-degree connectivity change');
  const d = body();
  for (const p of d.blueprintPoints) p.relX *= 2;
  assert.ok(compare(a, d)[0] >= 1, 'outline changed with no rewiring');
});

test('one mesh cannot vote twice, and organ loss cannot invent a regulatory gap', () => {
  const a = body(),
    b = body(1, 0, true);
  const observer = createDescent({ rules: 16 });
  observer.birth(a, 0);
  const elongated = observer.birth(b, 1);
  assert.deepEqual(compare(a, b).slice(1), [0, 0, 0]);
  assert.equal(elongated.axes, 0);
  assert.equal(elongated.form, 0);
  const c = body();
  c.blueprintPoints[1].eyeTargetType = 1;
  c.blueprintPoints[0].neuronDataBlueprint.hiddenLayerSize = 14;
  for (let i = 0; i < 3; i++) c.blueprintPoints[i].canBeGrabber = true;
  assert.deepEqual(compare(a, c), [0, 0, 0, 2]);
  const missing = body();
  missing.blueprintPoints[0].nodeType = 2;
  assert.equal(compare(c, missing)[3], 0);
  const mixed = mean([current(missing), current(c), current(c)]);
  assert.ok(distances(mixed, current(c))[3] < 1e-10);
  assert.equal(distances(mean([current(missing), current(c)]), current(a))[3], 0);
  const armed = body();
  armed.blueprintSprings[0].contractility = 0.18;
  assert.deepEqual(compare(a, armed), [0, 0, 0, 1.2]);
  armed.blueprintSprings[1].contractility = 0.18;
  assert.equal(compare(a, armed)[3], 1.2, 'inherited capacity, independent of copy count');
  for (const e of armed.blueprintSprings) e.isRigid = true;
  assert.equal(compare(a, armed)[3], 0);
  b.growthGenome.growthPlan = { extension: 1.4, taper: 0.7, bend: 1, continuation: 0.9 };
  const [mesh, tissue, growth, regulation] = compare(a, b);
  assert.ok(mesh >= 1 && growth >= 1 && !tissue && !regulation);
  for (const old of [1, 12, 14, 15]) {
    assert.equal(profile(b, old).length, 40);
    assert.deepEqual(profile(a, old), profile(b, old));
    assert.deepEqual(profile(b, old), current(b).slice(0, 40));
  }
});

test('a measured contrast requires continued independent births and survives both restore formats', async () => {
  const d = createDescent({ rules: 16 }),
    living = new Map();
  function lineage(i, parent, shifted) {
    const b = body(i, parent, shifted);
    if (shifted) b.blueprintSprings[0].contractility = 0.2;
    living.set(i, b);
    return b;
  }
  for (const [i, parent, shifted] of [
    [0, null, false],
    [1, 0, false],
    [2, 0, true],
    [3, 2, true],
    [4, 3, true],
  ]) {
    d.birth(lineage(i, parent, shifted), i);
  }
  const first = d.sample(living.values(), 10);
  assert.deepEqual(first.evidence[0].shifts, ['Mesh', 'Regulation']);
  assert.equal(first.branches, 0);
  assert.equal(d.sample(living.values(), 20).branches, 0);
  const snapshot = JSON.parse(JSON.stringify(d.snapshot()));
  const copy = createDescent({ rules: 16 }),
    split = createDescent({ rules: 16 });
  copy.restore(snapshot);
  const { meta, batches } = d.archive(),
    frames = batches();
  await split.restoreArchive(meta, () => structuredClone(frames.next().value), living);
  assert.throws(() => createDescent({ rules: 15 }).restore(snapshot), /Invalid descent/);
  const child = lineage(5, 4, true),
    cousin = lineage(6, 1, false);
  const results = [d, copy, split].map((observer) => {
    observer.birth(child, 21);
    assert.equal(observer.sample([...living.values()].slice(0, -1), 22).branches, 0);
    observer.birth(cousin, 23);
    return observer.survey(observer.sample(living.values(), 24), 24);
  });
  assert.equal(results[0].contrasts, 1);
  assert.deepEqual(results[0], results[1]);
  assert.deepEqual(results[1], results[2]);
  assert.equal(d.birth(lineage(7, 5, false), 25).axes, 0, 'reversion breaks the chain');
});

test('rules 16 preserve physical trajectories and retain the new profile through a basin save', async () => {
  const fingerprint = (w) =>
    createHash('sha256')
      .update(
        JSON.stringify(
          w.population.map((b) => [b.id, b.parentBodyId, b.creatureEnergy, b.massPoints.map((p) => p.pos)]),
        ),
      )
      .update(w.state.nutrientField)
      .digest('hex');
  const outcomes = [];
  for (const rules of [15, 16]) {
    const w = await createBasin({ seed: 1321, rules, gpu: false });
    for (let i = 0; i < 120; i++) await w.step();
    assert.ok(w.births > 0);
    outcomes.push(fingerprint(w));
    const expected = w.descent.snapshot();
    assert.ok(expected.live.every(([, t]) => t.traits.length === (rules === 16 ? 56 : 40)));
    const data = gzipSync(new Uint8Array(await new Response(checkpointFrames(w)).arrayBuffer()));
    for (let i = 0; i < 12; i++) await w.step();
    const continued = w.descent.snapshot();
    w.dispose();
    const resume = await loadStream(new Blob([data]).stream(), undefined, { gpu: false });
    assert.deepEqual(resume.descent.snapshot(), expected);
    for (let i = 0; i < 12; i++) await resume.step();
    assert.deepEqual(resume.descent.snapshot(), continued);
    resume.dispose();
  }
  assert.equal(outcomes[0], outcomes[1]);
});
