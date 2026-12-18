import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { SoftBody } from '../../js/classes/SoftBody.js';
import config from '../../js/config.js';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { mulberry32 } from '../../js/engine/random.mjs';
import {
  canAttach,
  clearGeometry,
  reshapeJoint,
  redistributeTissue,
  varyGeometry,
} from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { clearGrowthSite } from '../../sim-server/public/full-sim/js/engine/growthSites.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { bodyComparison } from '../../sim-server/public/observatory/development.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import {
  checkpointFrames,
  loadStream,
  saveStream,
} from '../../sim-server/public/observatory/checkpoints.mjs';

function mesh(vertices, links) {
  const blueprintPoints = vertices.map(([relX, relY, radius = 1], i) => ({
    relX,
    relY,
    radius,
    mass: 0.5,
    policyLocus: 'site/' + i,
  }));
  const blueprintSprings = links.map(([i, j]) => ({
    p1Index: i,
    p2Index: j,
    restLength: Math.hypot(vertices[i][0] - vertices[j][0], vertices[i][1] - vertices[j][1]),
    contractility: 0.15,
  }));
  return { blueprintPoints, blueprintSprings };
}
const branch = () =>
  mesh(
    [
      [-5, 0],
      [0, 0],
      [5, 0],
      [5, 5],
      [0, 5],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  );
const delta = (b, i, j) => ['relX', 'relY'].map((k) => b.blueprintPoints[j][k] - b.blueprintPoints[i][k]);
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-10, x + ' vs ' + y);
const clear = (b) => clearGeometry(b.blueprintPoints, b.blueprintSprings);
const draws =
  (...v) =>
  () => {
    assert.ok(v.length);
    return v.shift();
  };

test('a joint moves the entire distal chain, even a tip folded back over the hinge', () => {
  const b = branch();
  b.blueprintSprings[1].restLength = 4.5;
  assert.ok(reshapeJoint(b, 1, 2, 1.25, 0.2, 14));
  near(delta(b, 1, 2)[0], 6.25 * Math.cos(0.2));
  near(delta(b, 1, 2)[1], 6.25 * Math.sin(0.2));
  for (const [i, j] of [
    [0, 1],
    [2, 3],
    [3, 4],
  ])
    delta(b, i, j).forEach((v, k) => near(v, delta(branch(), i, j)[k]));
  near(b.blueprintSprings[1].restLength, 4.5 * 1.25);
  assert.deepEqual(
    b.blueprintSprings.map((s) => s.contractility),
    [0.15, 0.15, 0.15, 0.15],
  );
  assert.deepEqual(
    b.blueprintPoints.map((p) => p.policyLocus),
    branch().blueprintPoints.map((p) => p.policyLocus),
  );
  for (const k of ['relX', 'relY'])
    near(
      b.blueprintPoints.reduce((s, p) => s + p[k], 0),
      0,
    );
  assert.ok(clear(b));
});

test('a braced triangle shares deformation between sides and respects rotation of the body', () => {
  const a = mesh(
    [
      [0, 0],
      [6, 0],
      [3, 5],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 0],
    ],
  );
  const b = mesh(
    [
      [0, 0],
      [0, 6],
      [-5, 3],
    ],
    [
      [0, 1],
      [1, 2],
      [2, 0],
    ],
  );
  for (const x of [a, b]) assert.ok(reshapeJoint(x, 0, 1, 1.3, 0, 14));
  near(delta(a, 0, 2)[0], 3.9);
  for (const [i, p] of a.blueprintPoints.entries()) {
    near(b.blueprintPoints[i].relX, -p.relY);
    near(b.blueprintPoints[i].relY, p.relX);
    near(a.blueprintSprings[i].restLength, b.blueprintSprings[i].restLength);
  }
});

test('reallocation conserves mass, projected area and existing spring lengths', () => {
  const b = branch();
  assert.ok(redistributeTissue(b, 1, 2, 0.2));
  near(b.blueprintPoints[1].mass, 0.4);
  near(b.blueprintPoints[2].radius, Math.sqrt(1.2));
  near(
    b.blueprintPoints.reduce((s, p) => s + p.radius ** 2, 0),
    5,
  );
  near(
    b.blueprintPoints.reduce((s, p) => s + p.mass, 0),
    2.5,
  );
  assert.deepEqual(b.blueprintSprings, branch().blueprintSprings);
});

test('a failed deformation or transfer writes nothing, including to rest lengths', () => {
  const b = branch(),
    before = structuredClone(b);
  for (const [scale, angle] of [
    [0.25, 0],
    [1, Math.PI],
    [4, 0],
    [1, NaN],
  ]) {
    assert.equal(reshapeJoint(b, 1, 2, scale, angle, 14), false);
    assert.deepEqual(b, before);
  }
  assert.equal(redistributeTissue(b, 1, 2, 0.99), false);
  assert.deepEqual(b, before);
  const x = mesh(
    [
      [-5, 0],
      [5, 0],
      [0, 1.02],
      [0, 6],
    ],
    [
      [0, 1],
      [2, 3],
      [3, 0],
    ],
  );
  const initial = structuredClone(x);
  assert.ok(clear(x));
  assert.equal(redistributeTissue(x, 3, 2, 0.25), false);
  assert.deepEqual(x, initial);
});

test('reject a disk across an old link, a new link through an old disk and nonincident crossings', () => {
  const b = mesh(
    [
      [10, 10],
      [20, 10],
      [15, 16],
    ],
    [
      [0, 1],
      [1, 2],
    ],
  );
  const addition = (x, y, i) =>
    canAttach(b.blueprintPoints, b.blueprintSprings, { relX: x, relY: y, radius: 1 }, [i]);
  assert.equal(addition(15, 10.4, 2), false);
  assert.equal(addition(25, 10, 0), false);
  assert.equal(addition(14, 6, 2), false);
  assert.equal(addition(15, 14, 2), true);
  assert.equal(addition(10.5, 10, 0), false);
  assert.equal(
    clear(
      mesh(
        [
          [0, 0],
          [5, 5],
          [0, 5],
          [5, 0],
        ],
        [
          [0, 1],
          [2, 3],
        ],
      ),
    ),
    false,
  );
  const massPoints = b.blueprintPoints.map((p) => ({ pos: { x: p.relX, y: p.relY }, radius: p.radius }));
  const life = {
    massPoints,
    springs: b.blueprintSprings.map((e) => ({ p1: massPoints[e.p1Index], p2: massPoints[e.p2Index] })),
  };
  const allowed = (rules) =>
    clearGrowthSite(life, [massPoints[2]], 15, 10.4, 1, {
      WORLD_WIDTH: 100,
      WORLD_HEIGHT: 100,
      EVOLUTION_RULES: rules,
    });
  assert.equal(allowed(27), true);
  assert.equal(allowed(28), false);
});

test('whole-frame changes are written into the plan and zero variation does not sample a mutation', () => {
  const b = branch(),
    stats = [];
  b._bumpMutationStat = (k) => stats.push(k);
  const controls = {
    GLOBAL_MUTATION_RATE_MODIFIER: 1,
    NEW_SPRING_REST_LENGTH_MAX: 14,
    BODY_SCALE_MUTATION_CHANCE: 0.03,
    BODY_SCALE_MUTATION_MAGNITUDE: 0.1,
  };
  varyGeometry(b, controls, draws(0.01, 0.75, 0.9, 0.9));
  assert.deepEqual(stats, ['bodyScale']);
  for (const s of b.blueprintSprings) near(s.restLength, 5.25);
  for (const p of b.blueprintPoints) near(p.radius, 1);
  varyGeometry(b, { ...controls, GLOBAL_MUTATION_RATE_MODIFIER: 0 }, () => assert.fail('variation disabled'));
});

async function digest(w) {
  const hash = createHash('sha256');
  for await (const b of checkpointFrames(w)) hash.update(b);
  return hash.digest('hex');
}

test('a changed effector keeps its learned channel through two births without transmitting the birth note', async (t) => {
  const w = await createBasin({ gpu: false, rules: 28, seed: 1321 });
  t.after(() => w.dispose());
  config.GLOBAL_MUTATION_RATE_MODIFIER = 0;
  const parent = w.population.find((b) => b.brain?.brainNode?.neuronData?.policyLayout.outputs.length);
  const nd = parent.brain.brainNode.neuronData;
  const index = parent.blueprintPoints.findIndex((p) =>
    nd.policyLayout.outputs.some((o) => o.startsWith(p.policyLocus + '/')),
  );
  assert.ok(index >= 0);
  const key = nd.policyLayout.outputs.find((o) =>
    o.startsWith(parent.blueprintPoints[index].policyLocus + '/'),
  );
  const row = nd.policyLayout.outputs.indexOf(key);
  nd.innatePolicy.biasesO[row] = 0.25;
  nd.biasesO[row] = 2.25;
  const frame = Object.assign(
    Object.create(parent),
    structuredClone({ blueprintPoints: parent.blueprintPoints, blueprintSprings: parent.blueprintSprings }),
  );
  const e = frame.blueprintSprings.find((e) => e.p1Index === index || e.p2Index === index);
  const old = e.restLength;
  assert.ok(reshapeJoint(frame, e.p1Index, e.p2Index, 1.05, 0.05, 14));
  frame.planChange = { joint: { a: e.p1Index, b: e.p2Index, before: old, after: e.restLength, bend: 0.05 } };
  let previous = frame;
  for (const [generation, expected] of [
    [1, 0.75],
    [2, 0.375],
  ]) {
    const c = withRandomSource(
      mulberry32(generation + 84),
      () => new SoftBody(700 + generation, 100, 100, previous),
    );
    const brain = c.brain.brainNode.neuronData;
    const output = brain.policyLayout.outputs.indexOf(key);
    assert.ok(output >= 0);
    near(brain.biasesO[output], expected);
    near(c.blueprintSprings[frame.blueprintSprings.indexOf(e)].restLength, old * 1.05);
    near(c.springs[frame.blueprintSprings.indexOf(e)].restLength, old * 1.05);
    assert.equal(c.planChange, null);
    assert.equal(brain.learningUpdates, 0);
    assert.equal(brain.eligibility, undefined);
    previous = c;
  }
});

test('founders, born offspring and embryos use valid mesh geometry and survive a mid-run checkpoint', async (t) => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: 28 });
  t.after(() => w.dispose());
  const check = (b) => {
    assert.ok(clear(b), 'plan of #' + b.id);
    if (b.planChange?.joint) {
      const { a, b: j, after } = b.planChange.joint;
      const e = b.blueprintSprings.find(
        (e) => (e.p1Index === a && e.p2Index === j) || (e.p1Index === j && e.p2Index === a),
      );
      near(e.restLength, after);
    }
  };
  for (const b of w.population) check(b);
  for (let i = 0; i < 570; i++) {
    w.step();
    for (const b of w.population) if (b.observation.tick === w.tick) check(b);
  }
  for (const m of w.dispersal.motes) if (m.kind === 'seed') check(m.embryo);
  assert.ok(w.population.some((b) => b.planChange?.joint));
  assert.ok(w.population.some((b) => b.planChange?.tissue));
  const archive = await new Response(saveStream(w)).blob();
  for (let i = 0; i < 38; i++) w.step();
  const expected = await digest(w);
  const v = await loadStream(archive.stream());
  t.after(() => v.dispose());
  for (let i = 0; i < 38; i++) v.step();
  assert.equal(await digest(v), expected);
});

test('the finder sends one bit per resident alongside ancestry, with precise measurements only on selection', async (t) => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: 28 });
  t.after(() => w.dispose());
  const b = w.population.at(-1),
    n = w.population.length;
  b.planChange = {
    joint: { a: 0, b: 1, before: 4.75, after: 5.1, bend: 0.1 },
    tissue: { from: 0, to: 1, fraction: 0.2 },
  };
  w.pinAncestry();
  const { packet } = packView(w, b.id);
  assert.equal(packet.counts.activities, n + Math.ceil(n / 8));
  const v = unpackView(packet);
  assert.equal(observeLife(v, 'reshaped').body.id, b.id);
  assert.equal(observeLife(v, 'reshapedLearned').count, 0);
  const seen = v.living.get(b.id);
  assert.equal(seen.planChange, undefined);
  assert.equal(seen.ancestryStatus, w.ancestralRegions.status(b));
  const html = bodyComparison(seen, v.development, nodeNames, true);
  assert.match(html, /Gold link · 4.75 → 5.10/);
  assert.match(html, /Gold ring/);
  assert.match(html, /20%/);
  assert.ok(!html.split('<figcaption>Inherited')[1].split('<figcaption>Living')[0].includes('#ffe39a'));
  b.planChange = null;
  unpackView(packView(w, null, v.buffers).packet, v);
  assert.equal(observeLife(v, 'reshaped').count, 0);
  assert.equal(v.development, null);
});

test('natural conceptions can change a joint, germinate from a seed and keep a second-generation edit', async (t) => {
  const w = await createBasin({ gpu: false, seed: 1321, rules: 28 });
  t.after(() => w.dispose());
  let seed = 0,
    generation = 0;
  for (let i = 0; i < 1250 && (!seed || generation < 2); i++) {
    w.step();
    for (const b of w.population) {
      if (b.observation.tick !== w.tick || !b.planChange?.joint) continue;
      if (b.pollenParentId != null) seed++;
      generation = Math.max(generation, b.generation);
      assert.ok(clear(b));
      assert.match(b.observation.change, /Joint reshaped/);
    }
  }
  assert.ok(seed > 0, 'germinated with an altered joint');
  assert.ok(generation >= 2);
});
