import assert from 'node:assert/strict';
import test from 'node:test';
import { seedBranches } from '../../sim-server/public/full-sim/js/engine/branches.mjs';
import { varyBending } from '../../sim-server/public/full-sim/js/engine/bending.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { jointObserver } from '../../scripts/audit-grown-joints.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('one draw per growth material leaves latent frame genes and later site draws in place', () => {
  for (const rules of [143, 144]) {
    const population = [0.12, 0.74].map((bending) => ({
      blueprintPoints: [{}, { bending }],
      growthGenome: { growthPlan: {}, growthProgram: [{ op: 'GROW', site: {} }] },
    }));
    const sequence = [...Array(8).fill(0.5), 0.25, 0.625, 0.875, 0.125, 0.2, 0.8];
    seedBranches(population, () => sequence.shift(), rules);
    assert.deepEqual(sequence, []);
    assert.deepEqual(
      population.map((b) => b.growthGenome.growthPlan.bending),
      rules === 143 ? [0, 0.75] : [0.25, 0.875],
    );
    assert.deepEqual(
      population.map((b) => b.blueprintPoints.map((p) => p.bending)),
      [
        [0.25, 0.12],
        [0, 0.74],
      ],
    );
    assert.deepEqual(
      population.map((b) => b.growthGenome.growthProgram[0].site.anchorAffinity),
      [0.2, 0.8],
    );
  }
  assert.equal(
    varyBending(0.05, 0.1, () => 0.1),
    0,
  );
  assert.ok(varyBending(0, 0.1, () => 0.9) > 0);
});

async function start(t, rules) {
  const w = await createBasin({ rules, habitat: 'archipelago', seed: 1, scale: 1, gpu: false });
  t.after(() => w.dispose());
  return w;
}

test('identical starting anatomy and development except for the draw applied to one-link growth', async (t) => {
  const old = await start(t, 143),
    now = await start(t, 144);
  assert.equal(old.checkpoint.rng.getState(), now.checkpoint.rng.getState());
  for (const b of now.population) {
    const ref = old.living.get(b.id);
    const v = b.growthGenome.growthPlan.bending;
    assert.equal(ref.growthGenome.growthPlan.bending, Math.max(0, 2 * v - 1));
    const g = structuredClone(b.growthGenome);
    g.growthPlan.bending = ref.growthGenome.growthPlan.bending;
    assert.deepEqual(g, ref.growthGenome);
    assert.deepEqual(b.blueprintPoints, ref.blueprintPoints);
    assert.deepEqual(b.blueprintSprings, ref.blueprintSprings);
    assert.deepEqual(
      b.massPoints.map((p) => p.pos),
      ref.massPoints.map((p) => p.pos),
    );
  }
});

for (const rules of [143, 144])
  test(
    'R' + rules + ' free and elastic living hinges retain their original mechanics through a save',
    async (t) => {
      const w = await start(t, rules);
      const observer = jointObserver(w);
      while (w.tick < 106) {
        w.step();
        observer.observe();
      }
      const body = w.living.get(4),
        tip = body.maturation.active.point;
      assert.equal(tip.ageTicks, 9);
      const joint = (b) => b.bends?.find((j) => j.b === b.maturation.active.point);
      assert.equal(!!joint(body), rules === 144);
      const ref = await loadStream(saveStream(w), undefined, { gpu: false });
      t.after(() => ref.dispose());
      assert.equal(ref.rules, rules);
      assert.equal(!!joint(ref.living.get(4)), rules === 144);
      assert.equal(await digest(w), await digest(ref));
      while (w.tick < 420) {
        w.step();
        observer.observe();
        ref.step();
      }
      const report = observer.close(true);
      assert.equal(report.records[0].site, tip.policyOrigin);
      assert.equal(report.records[0].t, 97);
      assert.equal(report.records[0].n, 240);
      assert.equal(report.hinges, report.complete + report.lost + report.censored);
      assert.ok(report.peakDegrees > 0 && report.peakDegrees <= 180);
      assert.equal(report.records[0].material, body.growthGenome.growthPlan.bending);
      assert.equal(await digest(w), await digest(ref));
    },
  );
