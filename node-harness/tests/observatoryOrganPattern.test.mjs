import assert from 'node:assert/strict';
import test from 'node:test';
import { rowOf, sameOrgan } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { browserLaunch } from '../../sim-server/public/observatory/browserLaunch.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { inspectArms } from '../../sim-server/public/observatory/frameArms.mjs';
import { tissueName } from '../../sim-server/public/observatory/tissues.mjs';
import { createBasin, DEFAULT_HABITAT, DEFAULT_SCALE } from '../../sim-server/public/observatory/world.mjs';

async function start(t, rules, scale) {
  const { controller } = browserLaunch(new URLSearchParams());
  const w = await createBasin({ rules, scale, habitat: DEFAULT_HABITAT, controller, gpu: false });
  t.after(() => w.dispose());
  return w;
}

// Compare homologous cells using their inherited addresses. Two fangs with
// different thorn alleles have the same nodeType but different live roles.
function rows(body) {
  const groups = [];
  const cells = new Map(body.massPoints.map(p => [p.policyOrigin, p]));
  for (const p of body.blueprintPoints) {
    if (!p.frameSite) continue;
    const cell = cells.get(p.policyLocus);
    assert.ok(cell, 'missing cell at ' + p.frameSite);
    assert.equal(tissueName(cell), tissueName(p));
    (groups[rowOf(p)] ??= []).push(p);
  }
  return groups.filter(Boolean);
}

test('ordinary Tidelands starts with complete organ patterns, independent rows and irregular bodies', async t => {
  const w = await start(t, 182, DEFAULT_SCALE);
  const orders = new Set();
  let irregular = 0, asymmetric = 0, thorns = 0;
  for (const b of w.population) {
    const groups = rows(b);
    if (!groups.length) { irregular++; continue; }
    const { arms, linked, reflected } = inspectArms(b);
    if (groups.some(row => row.some(p => tissueName(p) !== tissueName(row[0])))) asymmetric++;
    if (!groups.every(row => row.every(p => p.organRepeat))) continue;
    assert.equal(linked, arms);
    for (const row of groups) {
      assert.equal(row.length, arms);
      assert.ok(row.every(p => sameOrgan(row[0], p)));
      if (arms >= 4 && tissueName(row[0]) === 'Thorn') thorns++;
    }
    orders.add(reflected ? 'mirror' : arms);
  }
  for (const n of ['mirror', 2, 3, 4, 5, 6, 7, 8]) assert.ok(orders.has(n), 'missing complete pattern for ' + n);
  assert.ok(thorns && irregular && asymmetric, JSON.stringify({ thorns, irregular, asymmetric }));
});

const pattern = b => b.blueprintPoints.filter(p => p.organRepeat).map(p => [
  p.frameSite, tissueName(p), p.fangAngle, p.venom, p.eyeTargetType, p.canBeGrabber,
]);

test('direct offspring inherit repeated organs and express them after a checkpoint', async t => {
  const w = await start(t, 182, 4);
  // Isolate transmission. Make the parents eligible for one ordinary birth
  // tick without waiting for maturity, mutating tissue, or bypassing placement.
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  w.step();
  const copy = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => copy.dispose());
  let children = 0;
  for (const b of w.population) {
    const restored = copy.living.get(b.id);
    assert.deepEqual(pattern(restored), pattern(b));
    if (!b.generation || b.pollenParentId != null) continue;
    const inherited = pattern(w.living.get(b.parentBodyId));
    if (!inherited.length) continue;
    assert.deepEqual(pattern(restored), inherited);
    rows(restored);
    children++;
  }
  assert.ok(children > 0);
});

test('R181 arm addresses carry no organ linkage', async t => {
  const w = await start(t, 181, 4);
  assert.ok(w.population.some(b => inspectArms(b)?.linked >= 2));
  for (const b of w.population) assert.ok(b.blueprintPoints.every(p => p.organRepeat === undefined));
});

test('inheritance reports an entire row changing, even between fang and thorn', async () => {
  const { compareTraits } = await import('../../sim-server/public/observatory/world.mjs');
  const { armCaption } = await import('../../sim-server/public/observatory/frameArms.mjs');
  const { NodeType } = await import('../../sim-server/public/full-sim/js/classes/constants.js');
  const parent = { blueprintPoints:[18,34,50,66].map((frameSite,i) =>
    ({ frameSite, organRepeat:true, policyLocus:'locus/1/'+i, nodeType:NodeType.REPULSOR })) };
  const child = structuredClone(parent);
  for (const p of child.blueprintPoints) p.nodeType = NodeType.PREDATOR;
  assert.deepEqual(compareTraits(parent,child), { anatomyChanged:true, description:'Repulsor → Fang on 4 arms' });
  for (const p of parent.blueprintPoints) Object.assign(p, { nodeType:NodeType.PREDATOR, thorn:true });
  assert.deepEqual(compareTraits(parent,child), { anatomyChanged:false, description:'Thorn → Fang on 4 arms' });
  delete child.blueprintPoints[0].organRepeat;
  child.blueprintPoints[1].policyLocus = 'locus/2/1';
  assert.equal(compareTraits(parent,child).description, 'Thorn → Fang on 2 arms');
  child.pollenParentId = 7;
  assert.doesNotMatch(compareTraits(parent,child).description, /on 2 arms/);
  const detail = inspectArms({ ...child, massPoints:[], springs:[] });
  assert.match(armCaption(detail,true), /One shared gene sets tissue types at 3 of 4 arm sites/);
  assert.doesNotMatch(armCaption({ ...detail, shared:'<img>' },true), /<img>/);
});
