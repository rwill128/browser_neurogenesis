import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { BUD_RULES } from '../../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { createBasin, nodeNames } from '../../sim-server/public/observatory/world.mjs';
import { bodyComparison, inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { observeLife, filters } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { activityBytes, packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';

const find = w => observeLife(w, 'armBuds');
const drawing = (b, d) => bodyComparison(b, d, nodeNames, true);
const rings = html => (html.match(/stroke="#ff9cce"/g) ?? []).length;

async function basin(t, rules = BUD_RULES) {
  const w = await createBasin({ seed: 1321, rules, gpu: false });
  t.after(() => w.dispose());
  return w;
}

// Reproducible real mutations of two different founder plans. Supply
// these embryos to the ordinary admission, name assignment and event pass.
function admit(w) {
  const children = [4, 11].map(id => {
    const b = w.living.get(id);
    const child = withRandomSource(mulberry32(1), () => new SoftBody(-1, id * 40, 210, b));
    w.dispersal.inherit(child, b);
    child.setSpatialGrid(w.state.spatialGrid);
    return child;
  });
  const step = w.dispersal.step;
  try {
    w.dispersal.step = () => children;
    w.step();
  } finally {
    w.dispersal.step = step;
  }
  for (const b of children) assert.equal(w.living.get(b.id), b);
  return children;
}

test('an arm division marks just this birth in the plan and its surviving daughters by locus', async t => {
  const w = await basin(t);
  const [extended, forked] = admit(w);
  assert.match(extended.observation.change, /Tips extended on 4 arms/);
  assert.match(forked.observation.change, /Side branches added to 5 arms/);
  for (const b of [extended, forked]) {
    const d = inspectDevelopment(b, w.rules);
    const { copies, fork, row } = d.planChange.buds;
    assert.equal(rings(drawing(b, d)), copies * 2);
    assert.ok(drawing(b, d).includes((fork ? 'forked' : 'extended') + ' at birth from row ' + row));
    assert.deepEqual(d.budCells, b.massPoints.slice(-copies).map(p => b.massPoints.indexOf(p)));
    // Another cell can occupy a lost tip's slot after remodeling.
    b.massPoints.reverse();
    const missing = b.massPoints[0];
    missing.policyOrigin = 'locus/9999/0';
    const changed = inspectDevelopment(b, w.rules);
    assert.equal(changed.budCells.at(-1), -1);
    assert.equal(changed.budCells[0], copies - 1);
    assert.equal(rings(drawing(b, changed)), copies * 2 - 1);
    assert.match(drawing(b, changed), /Pink rings/);
    // Older daughters may remain in a descendant without a new mutation.
    b.planChange = null;
    const inherited = inspectDevelopment(b, w.rules);
    assert.equal(inherited.budCells, undefined);
    assert.equal(rings(drawing(b, inherited)), 0);
  }
  assert.equal(find(w).count, 0);
});

test('arm birth finder survives recordings, reverse seeks and checkpoint-only views without aliasing meal history', async t => {
  assert.equal(new Map(filters).get('armBuds'), 'Arm cells divided at birth');
  const w = await basin(t);
  const dir = await mkdtemp(join(tmpdir(), 'arm-buds-'));
  const path = join(dir, 'birth.ngv'), writer = await openReviewWriter(path);
  t.after(async () => { await writer.abort(); await rm(dir, { recursive: true, force: true }); });
  await writer.capture(w);
  const [first] = admit(w);
  await writer.capture(w);
  await writer.finish();
  const n = w.population.length;
  for (const history of [false, true]) {
    assert.equal(activityBytes(n, BUD_RULES, history) - activityBytes(n, BUD_RULES - 1, history), Math.ceil(n / 8));
  }
  const { packet, transfer } = packView(w, first.id);
  const view = unpackDisplay(structuredClone(packet, { transfer }));
  for (const v of [w, view]) {
    assert.equal(find(v).count, 2);
    assert.equal(find(v).body.id, first.id);
    assert.equal(observeLife(v, 'armBuds', null, null, false, 'reshaped').count, 2);
    assert.equal(observeLife(v, 'duplicatedArm').count, 0);
  }
  assert.equal(view.hasArmBuds, true);
  assert.equal(view.hasSeenMeal, true);
  const film = await openReview(new Blob([await readFile(path)]));
  for (const i of [1, 0, 1]) {
    const { view: frame, detail } = await film.frame(i);
    assert.equal(find(frame).count, i ? 2 : 0);
    assert.ok(frame.population.every(b => !b.shape));
    if (i) {
      const d = (await detail(first.id)).development;
      assert.deepEqual(d.budCells, view.development.budCells);
      assert.equal(rings(drawing(frame.living.get(first.id), d)), 8);
    }
  }
  const frozen = Object.create(w, { step: { value: undefined } });
  unpackDisplay(packView(frozen, first.id, view.buffers).packet, view);
  assert.equal(view.hasSeenMeal, false);
  assert.equal(find(view).count, 2);
  for (const b of w.population) b.planChange = null;
  unpackDisplay(packView(w, null, view.buffers).packet, view);
  assert.equal(find(view).count, 0);
  // In R139 the first meal-history plane uses precisely the position
  // occupied by arm divisions in R140. Exercise a set bit at that offset.
  const old = await basin(t, BUD_RULES - 1);
  packView(old);
  const part = (b, role) => b.massPoints.find(p => p.nodeType === role);
  const eater = old.population.find(b => part(b, NodeType.EYE) && part(b, NodeType.EATER));
  const observer = old.state.spatialGrid.observeFood;
  const food = { pos: { x: 40, y: 50 }, radius: 1 };
  old.step();
  observer.sight(eater, part(eater, NodeType.EYE), food);
  old.step();
  observer.bite(eater, part(eater, NodeType.EATER), food, 1);
  unpackDisplay(packView(old, null, view.buffers).packet, view);
  assert.equal(view.hasArmBuds, false);
  assert.equal(view.hasSeenMeal, true);
  assert.equal(view.living.get(eater.id).seenMeal, true);
  assert.equal(find(view).count, 0);
});
