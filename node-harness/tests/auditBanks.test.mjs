import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditBanks, runBankAudit } from '../../scripts/audit-banks.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { referenceBanks } from '../../sim-server/public/observatory/referenceBanks.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

function scene(cells = [7, 8, 9, 73, 74, 91, 92, 35]) {
  // 20,000 square units per cell. Two cells qualify, one does not.
  const fluid = { size: 10, scaleX: 100, scaleY: 200, periodic: true };
  const light = new Float32Array(100);
  for (const i of cells) light[i] = 1;
  const banks = referenceBanks(fluid, light, new Float32Array(100).fill(1));
  const population = [];
  function resident(x, y, form, light = 0, food = 0, prey = 0) {
    population.push({
      id: population.length + 1, lineageRootId: 123, observation: { descent: { form } },
      getAveragePosition: () => ({ x, y }), massPoints: [],
      energyGainedFromPhotosynthesis: light, energyGainedFromEating: food, energyGainedFromPredation: prey,
    });
  }
  const world = {
    seed: 1, rules: 119, habitat: 'archipelago', tick: 140, width: 1000, height: 2000, population, fluid,
    referenceBanks: banks, passages: { start: 65, bank: { sproutCross: 0, reproduced: 0 } },
    divergence: { tick: 120, evidence: [] },
    descent: { inspect(id) {
      const form = population[id - 1].observation.descent.form;
      return { evidence: { form, status: form === 11 ? 'branch' : 'candidate' } };
    } },
  };
  return { world, resident };
}

test('closed-cell distances wrap both axes, preserve units and separate diagonal contacts', () => {
  const r = auditBanks(scene().world);
  assert.deepEqual(r.banks.map(b => b.area), [60000, 40000, 40000]);
  assert.equal(r.islands.area, 20000);
  assert.equal(r.gaps.area, 1840000);
  assert.deepEqual(r.pairs.map(p => [p.a, p.b, p.gap]), [
    [1, 2, Math.hypot(200, 400)], [1, 3, 100], [2, 3, 200],
  ]);
  const touching = auditBanks(scene([0, 1, 12, 13]).world);
  assert.equal(touching.major.count, 2);
  assert.equal(touching.pairs[0].gap, 0);
  assert.notEqual(touching.patchHash, r.patchHash);
  assert.equal(auditBanks(scene([]).world).major.effectiveBanks, null);
  assert.equal(r.all.meanNeighbors45, null);
  assert.equal(r.overlap.forms.mean, null);
});

test('living forms, established branches, lifetime diets, crowding and passage events stay distinct', () => {
  const { world, resident } = scene();
  resident(993, 5, 11, 1);
  resident(950, 5, 11, 0, 1);
  resident(790, 60, 22); // No intake. Bank 2 has no residents at all.
  resident(120, 1975, 11, 1);
  resident(187, 1900, 33, 0, 0, 1);
  resident(1038, 5, 11, 1); // In the gap, exactly 45 from the first center across the seam.
  resident(518, 650, 44); // Small island.
  const r = auditBanks(world);
  assert.deepEqual([r.all.living, r.major.living, r.islands.living, r.gaps.living], [7, 5, 1, 1]);
  assert.deepEqual(r.banks.map(b => b.living), [3, 0, 2]);
  assert.equal(r.major.effectiveBanks, 25 / 13);
  assert.equal(r.major.largestShareOfMajor, 3 / 5);
  assert.equal(r.major.effectiveBanksByArea, 49 / 17);
  const [a, empty] = r.banks;
  assert.equal(a.meanNeighbors45, 1); // Three neighbor observations, including the one outside the bank.
  assert.equal(a.per40000, 2);
  assert.equal(a.forms, 2);
  assert.equal(a.effectiveForms, 9 / 5);
  assert.deepEqual([a.branches, a.branchResidents, a.effectiveBranches], [1, 2, 1]);
  assert.equal(r.branchSurveyTick, 120);
  assert.equal(empty.effectiveForms, null);
  assert.deepEqual(a.diet, { light: 1, food: 1, prey: 0, none: 1 });
  assert.equal(a.effectiveDiets, 2);
  assert.equal(r.pairs[0].formOverlap, null);
  assert.deepEqual(r.overlap.forms, { eligible: 1, shared: 1, mean: .5 });
  assert.deepEqual(r.overlap.branches, { eligible: 1, shared: 1, mean: 1 });
  assert.deepEqual(r.overlap.diets, { eligible: 1, shared: 1, mean: .5 });
  assert.deepEqual(r.passages, { start: 65, sproutCross: 0, reproduced: 0 });
  // Identical founder roots do not imply a shared form. Neither a shared
  // form nor a change of occupancy supplies historical arrival evidence.
  world.population[3].observation.descent.form = 33;
  world.passages.bank.sproutCross = 2;
  const later = auditBanks(world);
  assert.equal(later.patchHash, r.patchHash);
  assert.equal(later.overlap.forms.mean, 0);
  assert.equal(later.overlap.branches.mean, null);
  assert.equal(later.passages.sproutCross, 2);
  assert.equal(r.passages.sproutCross, 0);
});

test('serial review of real checkpoints agrees with direct measurements without changing a byte', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'banks-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const paths = [], results = [], bytes = [];
  for (const rules of [119, 120]) {
    const w = await createBasin({ scale: 1, rules, seed: 4093, habitat: 'archipelago', gpu: false });
    try {
      w.step();
      const before = await digest(w);
      results.push(auditBanks(w));
      assert.equal(await digest(w), before);
      const path = join(dir, rules + '.ngz');
      paths.push(path);
      bytes.push(new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
      await writeFile(path, bytes.at(-1));
    } finally { w.dispose(); }
  }
  const rows = [];
  await runBankAudit(paths, line => rows.push(JSON.parse(line)));
  assert.deepEqual(rows, results.map((r, i) => ({ path: paths[i], ...r })));
  assert.equal(rows[0].patchHash, rows[1].patchHash);
  for (const [i, path] of paths.entries()) assert.deepEqual(new Uint8Array(await readFile(path)), bytes[i]);
  assert.throws(() => auditBanks({ habitat: 'basin' }), /Archipelago/);
  await assert.rejects(runBankAudit([]), /Usage/);
});
