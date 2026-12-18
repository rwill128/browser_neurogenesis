import assert from 'node:assert/strict';
import test from 'node:test';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import config from '../../js/config.js';
import { SoftBody } from '../../js/classes/SoftBody.js';
import { mulberry32 } from '../../js/engine/random.mjs';
import { withRandomSource } from '../../js/engine/randomScope.mjs';
import { MovementType, NodeType } from '../../js/classes/constants.js';
import { createBasin, DT, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { inspectBend } from '../../sim-server/public/observatory/jointAngle.mjs';
import { bodyComparison, inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { divideLink } from '../../sim-server/public/full-sim/js/engine/intercalation.mjs';
import { stabilizeNewbornBody } from '../../sim-server/public/full-sim/js/engine/newbornStability.mjs';
import { encodeBody, decodeBody } from '../../sim-server/public/observatory/specimens.mjs';

function triangle(w, loop = true, split = true) {
  const spec = structuredClone(w.population[0].exportBlueprint());
  const points = [
    [0, 0],
    [10, 0],
    [5, 7],
  ];
  spec.blueprintPoints = points.map(([relX, relY], i) => ({
    ...spec.blueprintPoints[i],
    policyLocus: 'locus/0/' + i,
    relX,
    relY,
    mass: 0.5,
    radius: 1,
    nodeType: NodeType.EATER,
    movementType: MovementType.FLOATING,
    neuronDataBlueprint: null,
  }));
  spec.blueprintSprings = [
    [0, 1],
    [1, 2],
    [2, 0],
  ].map(([i, j]) => ({
    p1Index: i,
    p2Index: j,
    isRigid: true,
    stiffness: 225,
    damping: 24,
    activationIntervalGene: 1,
    restLength: Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]),
  }));
  if (split) assert.ok(divideLink(spec, 0, false, 0.45, config));
  if (!loop) spec.blueprintSprings.splice(2, 1);
  const b = withRandomSource(mulberry32(11), () => new SoftBody(615, 300, 220, spec, true));
  b.fluidEntrainment = config.BODY_FLUID_ENTRAINMENT_FACTOR;
  b.fluidCurrentStrength = config.FLUID_CURRENT_STRENGTH_ON_BODY;
  stabilizeNewbornBody(b, { config, dt: DT });
  if (split) b.planChange = { division: 3 };
  return b;
}
async function prepare(t) {
  const w = await createBasin({ gpu: false, rules: 31, seed: 1321 });
  t.after(() => w.dispose());
  return w;
}
test('a closed frame bends at a divided rigid link under the real solver', async (t) => {
  const w = await prepare(t);
  const bath = {
    scaleX: 600 / 96,
    scaleY: 440 / 96,
    IX() {
      return 0;
    },
    Vx: [0],
    Vy: [0],
    addVelocity() {},
    addDensity() {},
  };
  function pulse(b) {
    let maxAngle = 0,
      shortening = 0,
      stretch = 0;
    const [a, d] = b.massPoints;
    for (let tick = 0; tick < 110; tick++) {
      const force = tick < 24 ? 100 * Math.sin((Math.PI * (tick + 0.5)) / 24) : 0;
      a.force.x += force * 0.98;
      a.force.y += force * 0.2;
      d.force.x -= force * 0.98;
      d.force.y -= force * 0.2;
      b._performPhysicalUpdates(DT, bath, {});
      assert.equal(b._applyEdgeLengthHardCap().clamped, 0);
      assert.equal(b.isUnstable, false);
      shortening = Math.max(shortening, 1 - Math.hypot(a.pos.x - d.pos.x, a.pos.y - d.pos.y) / 10);
      maxAngle = Math.max(maxAngle, inspectBend(b)?.now ?? 0);
      for (const s of b.springs) {
        const dist = Math.hypot(s.p1.pos.x - s.p2.pos.x, s.p1.pos.y - s.p2.pos.y);
        stretch = Math.max(stretch, Math.abs(dist / s.restLength - 1));
      }
    }
    return { maxAngle, shortening, stretch };
  }
  const braced = pulse(triangle(w, true, false));
  const open = pulse(triangle(w, true, true));
  t.diagnostic(JSON.stringify({ braced, open }));
  assert.ok(braced.shortening < 0.005);
  assert.ok(open.maxAngle > 5 && open.shortening > 3 * braced.shortening);
  assert.ok(open.stretch < 0.05);
});
test('a measured corner follows the same material through a save, compaction and a lost link', async (t) => {
  const w = await prepare(t),
    b = triangle(w);
  const q = inspectBend(b);
  assert.ok(q.loop);
  assert.equal(q.inherited, 3);
  assert.ok(q.now < 1e-6);
  // A descendant inherits the scaffold without the originating birth note.
  b.planChange = null;
  const p = b.massPoints.pop();
  b.massPoints.unshift(p);
  p.pos.y += 2;
  const saved = encodeBody(b),
    copy = decodeBody(saved, w.state);
  const data = inspectDevelopment(copy);
  assert.equal(data.bend.living, 0);
  assert.equal(data.bend.inherited, 3);
  assert.ok(data.bend.now > 40 && data.bend.now < 50);
  const html = bodyComparison(copy, data, nodeNames, true);
  assert.equal(html.match(/#8be9eb/g).length, 2);
  assert.match(html, /Loop bend from straight · 0° in plan → 44° now/);
  assert.doesNotMatch(html, /New cell/);
  assert.deepEqual(encodeBody(copy), saved);
  copy.springs.splice(1, 1); // The two arms remain, but the return path has broken.
  assert.equal(inspectBend(copy).loop, false);
  copy.massPoints[0].policyOrigin = 'grown/12/3';
  assert.equal(inspectBend(copy), undefined);
});
test('a declared open-chain division can be measured without calling an ordinary branch a ring', async (t) => {
  const w = await prepare(t);
  const b = triangle(w, false);
  assert.equal(inspectBend(b).loop, false);
  b.massPoints[1].pos.x = b.massPoints[0].pos.x + 1;
  const data = inspectDevelopment(b);
  assert.ok(data.bend.overlap > 0.3);
  assert.match(bodyComparison(b, data, nodeNames, true), /Ends overlap/);
  b.planChange = null;
  assert.equal(inspectBend(b), undefined);
  assert.equal(inspectBend(triangle(w, true, false)), undefined);
});

test('decoding rejects contradictory notes, missing joints and duplicate arms', async (t) => {
  const w = await prepare(t);
  const body = triangle(w);
  function invalid() {
    const bytes = encodeBody(body);
    assert.throws(() => decodeBody(bytes, w.state), /specimen frame/);
  }
  for (const note of [
    { division: -1 },
    { division: 1.5 },
    { division: 4 },
    { division: 3, fusion: true },
    { fusion: 'yes' },
  ]) {
    body.planChange = note;
    invalid();
  }
  body.planChange = { division: 3 };
  const index = body.blueprintSprings.findIndex((e) => e.p1Index === 3);
  body.blueprintSprings.splice(index, 1);
  invalid();
  body.blueprintSprings.push({ ...body.blueprintSprings[0] });
  invalid();
});

test('a descendant is findable until its own hinge is lost, including on a recycled linked view', async (t) => {
  const w = await prepare(t);
  const b = w.population.at(-1);
  const donor = triangle(w);
  for (const key of ['blueprintPoints', 'blueprintSprings', 'massPoints', 'springs']) b[key] = donor[key];
  b.planChange = null;
  b.muscles = [];
  w.pinAncestry();
  assert.equal(observeLife(w, 'hinge').body, b);
  const { packet } = packView(w, b.id);
  assert.equal(packet.counts.activities, w.population.length + 2 * Math.ceil(w.population.length / 8));
  const v = unpackView(packet);
  assert.equal(observeLife(v, 'hinge').body.id, b.id);
  assert.equal(v.development.bend.living, 3);
  assert.equal(v.living.get(b.id).ancestryStatus, w.ancestralRegions.status(b));
  b.springs.pop();
  assert.equal(observeLife(w, 'hinge').count, 0);
  unpackView(packView(w, null, v.buffers).packet, v);
  assert.equal(observeLife(v, 'hinge').count, 0);
});
