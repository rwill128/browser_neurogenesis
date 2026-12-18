import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { cohortPanel } from '../../sim-server/public/observatory/cohortPanel.mjs';
import { validCohorts, validBasinCohorts } from '../../sim-server/public/observatory/lifeCohorts.mjs';

const until = (w, n) => {
  while (w.tick < n) w.step();
};
async function hash(w) {
  const h = createHash('sha256');
  for await (const frame of checkpointFrames(w)) h.update(frame);
  return h.digest('hex');
}

test('a full birth interval persists through a partial follow-up and a second generation', async (t) => {
  const w = await createBasin({ seed: 11, scale: 1, rules: 97, gpu: false, habitat: 'archipelago' });
  t.after(() => w.dispose());
  assert.match(cohortPanel(w.cohorts), /Waiting for the first birth/);
  until(w, 1059);
  const view = unpackDisplay(packView(w).packet);
  const before = view.cohorts;
  assert.deepEqual(before, w.cohorts);
  assert.ok(validBasinCohorts(before, w.tick, w.births));
  assert.equal(validBasinCohorts({ ...before, start: w.tick, groups: [] }, w.tick, w.births), false);
  assert.equal(validBasinCohorts(before, w.tick, w.births + 1), false);
  assert.equal(before.groups[1].admitted, 4);
  assert.equal(before.groups[1].reproduced, 0);
  assert.equal(before.groups[1].pending, 4);
  assert.match(cohortPanel(before), /In progress/);
  assert.doesNotMatch(cohortPanel(before), /Medians at first child/);
  until(w, 1800);
  assert.equal(before.groups[1].reproduced, 0);
  const restored = await loadFrames(checkpointFrames(w), undefined, { gpu: false });
  t.after(() => restored.dispose());
  assert.equal(await hash(restored), await hash(w));
  for (const v of [w, restored]) {
    until(v, 2999);
    assert.equal(v.cohorts.groups[1].complete, false);
    v.step();
    assert.ok(validCohorts(v.cohorts, v.tick));
    assert.deepEqual(v.cohorts.groups[1], {
      from: 601,
      to: 1200,
      complete: true,
      admitted: 4,
      reproduced: 1,
      died: 2,
      withoutChild: 1,
      pending: 0,
      noUpdates: 0,
      medians: { age: 625, choices: 458, updates: 62 },
    });
    const html = cohortPanel(v.cohorts);
    assert.match(html, /Born 601–1,200/);
    assert.match(html, /Age in ticks<b>625/);
    assert.match(html, /Decision ticks<b>458/);
    assert.match(html, /Updates<b>62/);
    assert.match(cohortPanel(v.cohorts, 1), /No births in this group/);
    assert.match(cohortPanel(v.cohorts, 2401), /In progress/);
  }
  assert.equal(await hash(w), await hash(restored));
  const older = await createBasin({ seed: 11, scale: 1, rules: 96, gpu: false, habitat: 'archipelago' });
  t.after(() => older.dispose());
  assert.equal(unpackDisplay(packView(older, null, view.buffers).packet, view).cohorts, undefined);
  until(older, 3000);
  assert.equal(older.births, w.births);
  assert.deepEqual(older.dispersal.stats, w.dispersal.stats);
  assert.deepEqual(
    older.population.map((b) => b.observation.experience),
    w.population.map((b) => b.observation.experience),
  );
});

test('a quiet interval after the first groups rolled off does not imply there were never births', () => {
  const html = cohortPanel({ start: 0, span: 600, horizon: 1800, groups: [{ from: 3001, admitted: 0 }] });
  assert.match(html, /No births since tick 3,000/);
  assert.doesNotMatch(html, /first birth/);
});
