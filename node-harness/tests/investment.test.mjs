import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { investmentPanel } from '../../sim-server/public/observatory/experience.mjs';

const brain = (w, id) => w.living.get(id).brain.brainNode.neuronData;
async function digest(w) {
  const h = createHash('sha256');
  for await (const frame of checkpointFrames(w)) h.update(frame);
  return h.digest('hex');
}
const resume = (w) => loadFrames(checkpointFrames(w), undefined, { gpu: false });
const until = (w, t) => {
  while (w.tick < t) w.step();
};
const open = (rules) => createBasin({ rules, seed: 11, scale: 1, habitat: 'archipelago', gpu: false });

test('growth, pollen, a direct brood and a dormant embryo retain their paid costs across save and replay', async (t) => {
  const w = await open(98);
  t.after(() => w.dispose());
  until(w, 99);
  const b = w.living.get(0),
    nd = brain(w, 0);
  assert.ok(b.autonomousInvestment > nd.previousInvestment);
  const v = await resume(w);
  t.after(() => v.dispose());
  assert.equal(await digest(w), await digest(v));
  for (const [tick, id, charge, gift, feedback] of [
    [100, 0, 43.244, 0, -2.42],
    [230, 1, 18.99, 0, 1.022],
    [632, 6, 60.577, 390, -0.185],
    [916, 7, 37.046, 370.456, -0.193],
  ]) {
    for (const basin of [w, v]) {
      until(basin, tick);
      const n = brain(basin, id),
        r = n.lastInvestment;
      assert.equal(r.age, tick - 1);
      assert.equal(+r.cost.toFixed(3), charge);
      assert.equal(+r.gift.toFixed(3), gift);
      assert.equal(+r.feedback.toFixed(3), feedback);
      assert.equal(r.change + r.gift + r.cost, n.lastReward);
      assert.equal(r.feedback, n.lastReward);
      assert.ok(r.change < 0);
    }
  }
  assert.equal(await digest(w), await digest(v));
  const record = brain(w, 7).lastInvestment;
  const view = unpackDisplay(packView(w, 7).packet);
  const copy = brain(view, 7).lastInvestment;
  assert.deepEqual(copy, record);
  assert.notEqual(copy, record);
  assert.match(investmentPanel(copy), /Passed to offspring/);
  assert.match(investmentPanel(copy), /-0.193/);
  const r = await resume(w);
  t.after(() => r.dispose());
  assert.equal(await digest(w), await digest(r));
  record.feedback++;
  await assert.rejects(resume(w));
  record.feedback = copy.feedback;
  brain(w, 7).previousInvestment += 1e6;
  await assert.rejects(resume(w));
});

test('earlier worlds preserve the original feedback when growing', async (t) => {
  const w = await open(97);
  t.after(() => w.dispose());
  until(w, 100);
  const b = w.living.get(0),
    n = brain(w, 0);
  assert.equal(b.autonomousInvestment, undefined);
  assert.equal(n.lastInvestment, undefined);
  assert.equal(n.previousInvestment, undefined);
  assert.equal(+n.lastReward.toFixed(3), -45.664);
  assert.equal(investmentPanel(n.lastInvestment), '');
});
