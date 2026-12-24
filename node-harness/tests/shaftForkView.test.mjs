import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { SHAFT_FORK_RULES as rules } from '../../sim-server/public/full-sim/js/engine/shaftForks.mjs';
import { compareTraits, createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { observeLife, filters } from '../../sim-server/public/observatory/activity.mjs';
import { bodyComparison } from '../../sim-server/public/observatory/development.mjs';
import { armRank, inspectArms, repeatedArmLabel } from '../../sim-server/public/observatory/frameArms.mjs';
import { segmentRank } from '../../sim-server/public/observatory/segmentView.mjs';
import {
  pivotBits, readPivot, readFrameSite, readSegmentSite, validCellFlags,
} from '../../sim-server/public/observatory/impactView.mjs';
import { forkLabel, inspectForks } from '../../sim-server/public/observatory/shaftForkView.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, packView, unpackRecording, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

// Select two reproducible conception draws on a real Tidelands founder.
// Send the embryos through the normal naming and admission path.
function hatch(w, parent, draw) {
  const child = withRandomSource(mulberry32(draw), () => new SoftBody(-1, 300 + parent.id, 210, parent));
  w.dispersal.inherit(child, parent);
  child.setSpatialGrid(w.state.spatialGrid);
  const step = w.dispersal.step;
  try {
    w.dispersal.step = () => [child];
    w.step();
  } finally {
    w.dispersal.step = step;
  }
  assert.equal(w.living.get(child.id), child);
  return child;
}

const drawing = (view, id) => bodyComparison(view.living.get(id), view.development, nodeNames, true);
const markers = html => (html.match(/<title>Fork in a shaft<\/title>/g) ?? []).length;

test('the finder distinguishes shared changes from nested ones in a live world and across review seeks', async t => {
  const w = await createBasin({ rules, gpu:false, seed:1321, scale:4, habitat:'tidelands', controller:'adaptive' });
  t.after(() => w.dispose());
  const dir = await mkdtemp(join(tmpdir(), 'shaft-forks-'));
  const path = join(dir, 'forks.ngv'), writer = await openReviewWriter(path);
  t.after(async () => { await writer.abort(); await rm(dir, { recursive:true }); });
  const choices = new Map(filters);
  assert.equal(choices.get('shaftFork'), 'Forked shaft');
  assert.equal(choices.get('repeatedFork'), 'Repeated forks');
  assert.equal(choices.get('nestedFork'), 'Nested forks');
  await writer.capture(w);
  const first = hatch(w, w.living.get(0), 19);
  const child = hatch(w, first, 318);
  assert.match(first.observation.change, /side branch on 4 matching shafts/);
  assert.match(child.observation.change, /Branched again on 4 matching shafts/);
  const expected = inspectForks(child);
  assert.equal(expected.live, 8);
  assert.equal(expected.liveDepth, 2);
  assert.equal(expected.copies, 4);
  const { packet } = packView(w, child.id);
  const live = unpackView(packet);
  await writer.capture(w);
  await writer.finish();
  const film = await openReview(new Blob([await readFile(path)]));
  const recorded = await film.frame(1);
  for (const view of [w, live, recorded.view]) {
    const both = observeLife(view, 'shaftFork');
    assert.equal(both.count, 2);
    assert.equal(both.body.id, child.id);
    assert.equal(observeLife(view, 'shaftFork', null, child.id, true).body.id, first.id);
    assert.equal(observeLife(view, 'repeatedFork').count, 2);
    assert.equal(observeLife(view, 'nestedFork').count, 1);
    assert.equal(observeLife(view, 'nestedFork', null, null, false, 'repeatedFork').body.id, child.id);
    assert.equal(observeLife(view, 'radialArms', null, null, false, 'repeatedFork').count, 2);
    assert.ok(armRank(both.body, 'radialArms') > 0);
    assert.match(repeatedArmLabel(both.body), /^4 arms/);
    assert.equal(forkLabel(both.body), '8 intact forks · 4 matching · 2 levels');
  }
  assert.ok(recorded.view.population.every(b => !b.shape));
  applyViewDetail(recorded.view, await recorded.detail(child.id));
  for (const view of [live, recorded.view]) {
    assert.deepEqual(view.development.shaftForks, expected);
    assert.equal(view.development.arms.linked, 4);
    // Only the original four pivots are on the main shafts.
    assert.equal(view.living.get(child.id).massPoints.filter(p => p.shaftPivot).length, 4);
    const html = drawing(view, child.id);
    assert.equal(markers(html), 16);
    assert.match(html, /8 of 8 forks intact · 4 from one mutation · 2 levels/);
  }
  assert.equal(observeLife((await film.frame(0)).view, 'shaftFork').count, 0);
  assert.equal(observeLife((await film.frame(1)).view, 'nestedFork').count, 1);

  // A severed through link leaves a visible pivot, but interrupts the
  // old arm path. A surviving lateral tip cannot stand in for that link.
  const pivot = child.massPoints[expected.junctions[0].living];
  const cut = child.springs.findIndex(s => (s.p1 === pivot && s.p2 === child.massPoints[1]) ||
    (s.p2 === pivot && s.p1 === child.massPoints[1]));
  assert.ok(cut >= 0);
  const [removed] = child.springs.splice(cut, 1);
  assert.equal(inspectArms(child).linked, 3);
  const broken = unpackRecording(packView(w).packet);
  assert.match(repeatedArmLabel(broken.living.get(child.id)), /^3 arms/);
  assert.equal(broken.living.get(child.id).shape, null);
  child.springs.splice(cut, 0, removed);

  // A descendant can carry a fork without being the first to express it.
  // Disconnect all second-level tips and keep the primary forks.
  child.planChange = null;
  const tips = child.blueprintPoints.filter(p => p.fork?.group === 2 && p.fork.role === 1);
  for (const tip of tips) {
    const point = child.massPoints.find(p => p.policyOrigin === tip.policyLocus);
    point.policyOrigin = 'unrelated/' + tip.policyLocus;
  }
  unpackView(packView(w, child.id, live.buffers).packet, live);
  assert.equal(observeLife(live, 'nestedFork').count, 0);
  assert.equal(observeLife(live, 'repeatedFork').count, 2);
  assert.equal(markers(drawing(live, child.id)), 12);
  assert.match(drawing(live, child.id), /4 of 8 forks intact/);
  assert.equal(observeLife(recorded.view, 'nestedFork').count, 1);

  const bad = structuredClone(live.development);
  bad.shaftForks.junctions[0].living = 100;
  assert.throws(() => applyViewDetail(live, { id:child.id, development:bad }), /shaft fork/);
  const packetNow = packView(w).packet;
  for (const shaftForks of [[0,1,1], [0,1,2,1], [0,1,1,0], [0,1,1,2], [0,1,1,1,0,1,1,1]])
    assert.throws(() => unpackRecording({ ...packetNow, shaftForks }), /shaft fork/);
  delete packetNow.shaftForks;
  unpackView(packetNow, live);
  assert.equal(live.hasShaftForks, false);
  assert.equal(observeLife(live, 'shaftFork').count, 0);
});

test('repeated fork tissues change together without merging unrelated copies or tips', () => {
  const make = nodeType => ({
    blueprintPoints: [1, 2].flatMap(group => [1, -2].map(copy => ({
      fork:{ group, copy, role:1 }, organRepeat:true, policyLocus:'locus/' + group + '/' + Math.abs(copy),
      nodeType: group === 1 ? nodeType : NodeType.EYE,
    })))
  });
  const parent = make(NodeType.SWIMMER), child = make(NodeType.PREDATOR);
  assert.match(compareTraits(parent, child).description, /Swimmer → Fang on 2 linked sites/);
  child.blueprintPoints[0].fork.role = 2;
  assert.doesNotMatch(compareTraits(parent, child).description, /linked sites/);
});

test('shaft paths follow only unambiguous chains of pivots between the original sites', () => {
  const massPoints = [8, 16, 24, undefined, undefined].map((segmentSite,i) => ({
    segmentSite, shaftPivot:i >= 3, nodeType:NodeType.EYE,
  }));
  const link = (a,b) => ({ p1:massPoints[a], p2:massPoints[b] });
  const body = { massPoints, springs:[link(0,3), link(3,4), link(4,1), link(1,2)] };
  assert.ok(segmentRank(body, 'segmented'));
  assert.equal(body.springs.length, 4);
  body.springs.push(link(3,2));
  assert.equal(segmentRank(body, 'segmented'), 0);
  body.springs.pop();
  massPoints[3].shaftPivot = false;
  assert.equal(segmentRank(body, 'segmented'), 0);
  massPoints[3].shaftPivot = true;
  body.springs.shift();
  assert.equal(segmentRank(body, 'segmented'), 0);
});

test('pivot marks survive Float32 transfer and stay out of older frame and segment addresses', () => {
  for (let contact = 0; contact <= 256; contact++) {
    const f = Math.fround(nodeNames.length * 4 - 1 + contact / 512 + pivotBits);
    assert.ok(readPivot(f));
    assert.equal(readFrameSite(f), undefined);
    assert.equal(readSegmentSite(f), undefined);
    assert.equal(validCellFlags(f, nodeNames.length, rules), true);
    assert.equal(validCellFlags(f, nodeNames.length, rules - 1), false);
    assert.equal(validCellFlags(f, nodeNames.length, rules, false), false);
  }
});
