import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectCross, roleMask } from '../../sim-server/public/observatory/alleleSource.mjs';
import { crossMarkers, crossPanel } from '../../sim-server/public/observatory/crossView.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';

test('separate supplier and end role, including when post-cross mutation recreates the alternative', () => {
  const body = {
    id: 12,
    parentBodyId: 3,
    pollenParentId: 7,
    blueprintPoints: [
      { policyLocus: 'locus/2/0', nodeType: 2 },
      { policyLocus: 'locus/2/1', nodeType: 2 },
    ],
    alleleSource: { frame: 7, loci: ['locus/2/1'], choices: [0, 2, 6, 1, 6, 2] },
  };
  const cross = inspectCross(body);
  assert.equal(roleMask(body), 3);
  assert.deepEqual(cross.shared, [
    [0, 6, 2, 1],
    [1, 2, 6, 0],
  ]);
  const data = {
    cross,
    points: [
      [1, 2, 1, 2],
      [2, 3, 1, 2],
    ],
  };
  assert.match(crossPanel(body, data, 3), /Frame #7 · Controller #3/);
  assert.equal(crossPanel(body, data, 3).match(/class="supplier"/g).length, 2);
  assert.equal(crossMarkers(data, 14).match(/<text /g).length, 2);
  body.blueprintPoints[1].nodeType = 6;
  data.points[1][3] = 6;
  assert.equal(roleMask(body), 2);
  assert.match(crossPanel(body, data, 3), /Eye\*/);
  assert.doesNotMatch(crossPanel(body, data, null), /Controller/);
  body.alleleSource.frame = 3;
  assert.deepEqual(inspectCross(body).shared, [
    [0, 2, 6, 0],
    [1, 6, 2, 1],
  ]);
  data.cross.shared[1][0] = 25;
  assert.equal(crossPanel(body, data, null), '');
  assert.equal(crossMarkers(data, 14), '');
});

test('two-source finder, selected plan and activity planes survive transfer and clear on reuse', async (t) => {
  const w = await createBasin({ rules: 51, gpu: false, seed: 1321 });
  t.after(() => w.dispose());
  const child = w.population.find((b) => b.id > 2 && b.blueprintPoints.length >= 2);
  const [first, second] = child.blueprintPoints;
  const changed = (n) => (n + 1) % 10;
  child.parentBodyId = 0;
  child.pollenParentId = 1;
  child.alleleSource = {
    frame: 0,
    loci: [first.policyLocus],
    choices: [0, changed(first.nodeType), first.nodeType, 1, second.nodeType, changed(second.nodeType)],
  };
  const transfer = () => {
    const { packet, transfer } = packView(w, child.id);
    return structuredClone(packet, { transfer });
  };
  const view = unpackView(transfer());
  for (const key of ['importedRole', 'combinedRoles']) {
    assert.equal(observeLife(w, key).body.id, child.id);
    assert.equal(observeLife(view, key).body.id, child.id);
  }
  assert.deepEqual(view.development.cross, inspectCross(child));
  child.alleleSource.loci = [];
  unpackView(transfer(), view);
  for (const key of ['importedRole', 'combinedRoles']) assert.equal(observeLife(view, key).count, 0);
  child.alleleSource = undefined;
  unpackView(transfer(), view);
  assert.equal(view.development.cross, undefined);
});
