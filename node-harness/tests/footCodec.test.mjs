import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { motorFlow } from '../../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { oppositeMotors } from '../../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import { FOOT_RULES as rules } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { validBiteCommands } from '../../sim-server/public/observatory/biteCommands.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { POINT, footPush, makeShapeReader, readPoint } from '../../sim-server/public/observatory/displayGeometry.mjs';
import { pinnedMotor } from '../../sim-server/public/observatory/motorView.mjs';
import { attachTissue, extractTissue } from '../../sim-server/public/observatory/recordedTissue.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { applyViewDetail, inspectView, packView, unpackRecording, unpackView, validateReviewGeometry } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, controller = 'adaptive', version = rules) {
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'tidelands', gpu: false, controller, rules: version });
  t.after(() => w.dispose());
  for (let i = 0; i < 10; i++) w.step();
  return w;
}

const restore = w => loadFrames(checkpointFrames(w), undefined, { gpu: false });
const foot = p => p.nodeType === N.FOOT;
const pushing = p => foot(p) && p.footActuation.magnitude > 0;

test('Tidelands resumes paid foot strokes and preserves both growth profiles across controllers', async t => {
  for (const version of [rules - 1, rules]) for (const controller of ['genetic', 'adaptive', 'neural']) {
    const w = await basin(t, controller, version);
    const current = version === rules;
    assert.equal(w.population.some(b => b.massPoints.some(pushing)), current);
    const copy = await restore(w);
    t.after(() => copy.dispose());
    assert.equal(await digest(copy), await digest(w));
    for (const b of copy.population) {
      const pads = b.massPoints.filter(foot);
      assert.equal(b.numFootNodes, current ? pads.length : undefined);
      assert.equal(b.growthGenome.anchorEdgeNodePairWeights.length, current ? 66 : 55);
      assert.deepEqual(pads.map(p => p.footActuation), w.living.get(b.id).massPoints.filter(foot).map(p => p.footActuation));
    }
    for (let i = 0; i < 7; i++) { copy.step(); w.step(); }
    assert.equal(await digest(copy), await digest(w));
  }
});

test('a foot cannot reuse another pad, inhabit a legacy save or inject invalid traction', async t => {
  const w = await basin(t);
  const b = w.population.find(b => b.numFootNodes >= 2);
  const [a, other] = b.massPoints.filter(foot);
  const pad = a.footActuation;
  const read = () => decodeBody(encodeBody(b), w.state, rules);
  a.nodeType = undefined;
  assert.throws(read, /Invalid/);
  a.nodeType = N.FOOT;
  for (const bad of [undefined, null, other.footActuation, { ...pad, magnitude: -.1 },
    { ...pad, magnitude: 1.001 }, { ...pad, angle: Infinity }, { ...pad, extra: 1 }]) {
    a.footActuation = bad;
    assert.throws(read, /Invalid/);
  }
  a.footActuation = pad;
  const wrong = b.massPoints.find(p => !foot(p));
  wrong.footActuation = { ...pad };
  assert.throws(read, /Invalid/);
  wrong.footActuation = undefined;
  b.numFootNodes++;
  assert.throws(read, /Invalid/);
  b.numFootNodes--;
  b.energyCostFromFootNodes = -1;
  assert.throws(read, /Invalid/);
  b.energyCostFromFootNodes = 0;
  read();
  const old = await basin(t, 'genetic', rules - 1);
  old.population[0].blueprintPoints[0].nodeType = N.FOOT;
  await assert.rejects(restore(old), /Invalid/);
});

test('the touch finder compares paired feet independently of the water motors', async t => {
  const w = await basin(t);
  const b = w.population.find(b => b.numFootNodes >= 2);
  const [a, other] = b.massPoints.filter(foot);
  b.motionGene.touch = .5;
  for (const p of b.massPoints) p.touchBias = foot(p) ? -.25 : .25;
  assert.equal(oppositeMotors(b), false);
  a.touchBias = .25;
  assert.equal(oppositeMotors(b), true);
  const packet = packView(w, b.id).packet;
  const view = unpackRecording(packet);
  assert.equal(view.living.get(b.id).oppositeTouch, true);
  const { feet } = view.development;
  assert.equal(feet[0].touch, .5);
  assert.equal(feet[1].touch, -.5);
  assert.ok(feet.every(m => m.foot && Number.isFinite(m.offset) && m.depth >= 0 && m.depth <= 1));
  a.detached = true;
  assert.equal(oppositeMotors(b), false);
  assert.ok(!other.detached);
});

test('pollen and dormant embryos keep foot genes without inheriting a paid stroke', async t => {
  const w = await basin(t);
  w.controls.mutation = 0;
  for (const b of w.population) {
    b.ticksSinceBirth = Math.round(.7 * b.effectiveReproductionCooldown);
    b.creatureEnergy = b.currentMaxEnergy;
    b.dispersalGenes.affinity = .5;
  }
  while (w.tick < 160 && w.dispersal.motes.length < 2) w.step();
  const grain = w.dispersal.motes.find(m => m.kind === 'pollen' && m.donor.genome.blueprintPoints.some(foot));
  const f = w.fluid;
  const shelf = ({ pos }) => f.depthField[f.IX(Math.floor(pos.x / f.scaleX), Math.floor(pos.y / f.scaleY))] < .82;
  const mother = w.population.find(b => b.id !== grain.donor.record.id && b.numFootNodes && b.massPoints.some(shelf));
  mother.ticksSinceBirth = Math.ceil(.9 * mother.effectiveReproductionCooldown);
  mother.creatureEnergy = mother.currentMaxEnergy;
  const { x, y } = mother.massPoints.find(shelf).pos;
  Object.assign(grain, { x, y, vx: 0, vy: 0, threshold: 0 });
  w.step();
  const copy = await restore(w);
  t.after(() => copy.dispose());
  assert.equal(await digest(copy), await digest(w));
  const child = copy.dispersal.motes.find(m => m.kind === 'seed').embryo;
  const pad = child.massPoints.find(foot);
  assert.deepEqual(pad.footActuation, { angle: 0, magnitude: 0 });
  pad.footActuation.magnitude = .2;
  await assert.rejects(restore(copy), /Invalid/);
  const plan = w.dispersal.motes.find(m => m.kind === 'pollen').donor.genome.blueprintPoints;
  plan[0].footActuation = { angle: 0, magnitude: 0 };
  await assert.rejects(restore(w), /Invalid/);
});

test('display and NGV keep commanded angle, attempted effort and traction distinct without a water wake', async t => {
  const w = await basin(t, 'neural');
  const b = w.population.find(b => b.massPoints.some(pushing));
  const i = b.massPoints.findIndex(pushing), p = b.massPoints[i];
  const live = unpackView(packView(w, b.id).packet);
  const dir = await mkdtemp(join(tmpdir(), 'foot-recording-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'foot.ngv');
  const writer = await openReviewWriter(path);
  try { await writer.capture(w); await writer.finish(); } finally { await writer.abort(); }
  const file = await openReview(new Blob([await readFile(path)]));
  const { view, detail } = await file.frame(0);
  const recorded = view.living.get(b.id);
  assert.ok(footPush(recorded, i) > 0);
  assert.equal(recorded.shape, null);
  const draw = makeShapeReader();
  assert.deepEqual(draw(recorded).massPoints[i].footActuation, live.living.get(b.id).massPoints[i].footActuation);
  const d = await detail(b.id);
  applyViewDetail(view, d);
  for (const world of [view, live]) {
    const body = world.living.get(b.id), point = body.massPoints[i];
    assert.equal(motorFlow(point), undefined);
    assert.equal(point.footActuation.angle, Math.fround(p.footActuation.angle));
    assert.ok(Math.abs(footPush(body, i) - p.footActuation.magnitude) <= 1 / 4095);
    assert.ok(Math.abs(point.currentExertionLevel - p.currentExertionLevel) <= 1 / 4095);
    const row = world.development.feet.find(r => r.index === i);
    assert.equal(row.magnitude, p.footActuation.magnitude);
    assert.equal(row.angle, p.footActuation.angle);
    assert.equal(row.effort, p.currentExertionLevel);
    assert.equal(world.development.footCost, b.energyCostFromFootNodes);
    assert.equal(pinnedMotor(world, body, row.key), point);
  }
  assert.ok(w.population.some(b => b.massPoints.some(p => foot(p) && p.currentExertionLevel && !p.footActuation.magnitude)));
});

test('reused view slots clear a foot and neither corrupt footage nor a false inspector can invent a stroke', async t => {
  const w = await basin(t);
  const b = w.population.find(b => b.numFootNodes);
  const packet = packView(w).packet;
  const recording = unpackRecording(packet);
  const body = recording.living.get(b.id);
  const i = b.massPoints.findIndex(foot);
  const p = body.massPoints[i];
  const detail = inspectView(w, b.id);
  detail.development.feet[0].angle += 1;
  assert.throws(() => applyViewDetail(recording, detail), /Invalid foot/);
  const k = body.pointOffset + i * POINT, points = body.source.points;
  validateReviewGeometry(packet);
  for (const [j, bad] of [[3, (N.FOOT + 1) * 4], [4, NaN], [5, -1], [5, .5], [5, 2 ** 24]]) {
    const saved = points[k+j];
    points[k+j] = bad;
    assert.throws(() => validateReviewGeometry(packet), /Invalid cell/);
    points[k+j] = saved;
  }
  packet.meta.rules = rules - 1;
  assert.throws(() => validateReviewGeometry(packet), /Invalid cell/);
  readPoint(p, 1, 2, 3, N.SWIMMER * 4, .5, .7, true, true);
  assert.equal(p.footActuation, undefined);
  readPoint(p, 1, 2, 3, N.FOOT * 4, 7, 4095 * 4096, true, true);
  assert.equal(motorFlow(p), undefined);
  assert.equal(p.currentExertionLevel, 1);
  assert.deepEqual(p.footActuation, { angle: 7, magnitude: 0 });
});

test('only new recordings accept feet in inherited tissue and pressure comparison poses', () => {
  const plan = { nodeType: N.FOOT, policyLocus: 'locus/0/0' };
  const b = { id: 0, blueprintPoints: [plan], massPoints: [{ nodeType: N.FOOT, policyOrigin: plan.policyLocus }] };
  const bytes = extractTissue([b], rules);
  assert.deepEqual(attachTissue([{ id: 0 }], bytes, rules)[0].cells, [0, 21]);
  assert.throws(() => attachTissue([{ id: 0 }], bytes, rules - 1));
  assert.throws(() => extractTissue([b], rules - 1));
  const test = { tick: 1, source: 1, intake: false, signal: .3, toward: 0, cell: 2, jet: true, motors: 1,
    actual: 1, angle: 0, muted: 0, mutedAngle: 0, shift: 1, x: 0, y: 0, paid: 1, later: 0, gain: 0,
    pose: { cells: [N.FOOT, 0, 0, 1, N.JET, 1, 2, 1], links: [0,1] } };
  const row = { targetTest: test, hits: 1, last: 1, gain: 1 };
  assert.ok(validBiteCommands(row, 0, rules, 2));
  assert.ok(!validBiteCommands(row, 0, rules - 1, 2));
});
