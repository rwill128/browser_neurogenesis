import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { acquisition, eligible, enroll } from '../../scripts/audit-acquisition.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { NodeType as N, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MIN_RESPONSE } from '../../sim-server/public/full-sim/js/classes/photoreceptor.mjs';

const setup = { scale: 1, habitat: 'archipelago', seed: 6101, rules: 111, gpu: false };

test('eligibility checks a live brain, loose-food eye, mouth and mobile propulsion before asking about a catch', async t => {
  const w = await createBasin(setup);
  t.after(() => w.dispose());
  const b = w.living.get(5);
  assert.ok(eligible(b));
  assert.equal(b.energyGainedFromEating, 0);
  const alter = (role, patch) => ({ ...b, massPoints: b.massPoints.map(p =>
    p.nodeType === role ? { ...p, ...patch } : p) });
  assert.ok(eligible(alter(N.SWIMMER, { nodeType: N.JET })));
  for (const invalid of [
    { ...b, brain: null }, { ...b, isUnstable: true }, { ...b, energyGainedFromPhotosynthesis: .001 },
    alter(N.EYE, { eyeTargetType: EyeTargetType.FOREIGN_BODY_POINT }), alter(N.EATER, { detached: true }),
    alter(N.SWIMMER, { isFixed: true }), alter(N.SWIMMER, { invMass: 0 }),
  ]) assert.equal(eligible(invalid), false);
  await assert.rejects(enroll(w, { history: 1, ticks: 1, gpu: true }), /solver/);
  const early = await enroll(w, { history: 1, ticks: 1, gpu: false });
  assert.ok(early.counts.before > 0);
  assert.equal(early.counts.ready, 0, 'no batch has trained yet');
  assert.deepEqual(early.selected, []);
});

test('growth during the lookback excludes a changed layout even when the brain survives', async t => {
  const w = await createBasin({ ...setup, seed: 4093 });
  t.after(() => w.dispose());
  const b = w.living.get(1), nd = b.brain.brainNode.neuronData, layout = nd.policyLayout;
  assert.ok(eligible(b));
  const study = await enroll(w, { history: 57, ticks: 1, gpu: false });
  assert.equal(b.brain.brainNode.neuronData, nd);
  assert.notEqual(nd.policyLayout, layout);
  assert.ok(study.counts.stable < study.counts.before);
  assert.ok(!study.selected.some(r => r.id === b.id));
});

test('CPU forks start at the same dim observation, reproduce the uninstrumented world and retain a missed target', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'acquisition-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  const w = await createBasin(setup);
  t.after(() => w.dispose());
  const bytes = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
  await writeFile(source, bytes);
  const options = { source, history: 12, ticks: 14, film: true, only: 5 };
  while (w.tick < options.history) w.step();
  const initial = await digest(w);
  w.step();
  const eye = w.living.get(5).massPoints.find(p => p.nodeType === N.EYE);
  const light = eye.eyeIrradiance, signal = eye.eyeTransmission;
  assert.ok(light > 0 && light < MIN_RESPONSE && signal >= MIN_RESPONSE);
  while (w.tick < options.history + options.ticks) w.step();
  const end = await digest(w);

  const results = [];
  await acquisition(options, row => results.push(row));
  const [header, sham, ...forks] = results;
  const enrolled = header.cohort.find(b => b.id === options.only);
  assert.ok(enrolled.updates > 0 && enrolled.changed > 0);
  assert.equal(enrolled.first.tick, options.history + 1);
  assert.equal(enrolled.first.light, light);
  assert.equal(enrolled.first.signal, signal);
  assert.ok(enrolled.priorIntake.loose >= 0);
  assert.equal(enrolled.priorIntake.light,0);
  assert.ok(enrolled.ancestry.length > 0);
  assert.equal(header.initial, initial);
  assert.equal(header.end, end);
  assert.equal(sham.endHash, end);
  assert.equal(sham.policy, 'online');
  assert.ok(sham.updates > 0 && sham.sightTicks > 0);
  assert.ok(sham.target.thrustDraws > 0 && sham.target.thrustDraws * 2 <= sham.draws);
  assert.ok(sham.target.positiveThrust <= sham.target.thrustDraws);
  assert.equal(sham.target.caught, null);
  assert.equal(sham.target.gained, 0);
  assert.equal(sham.target.frames.length, options.ticks);
  assert.equal(sham.target.frames[0].tick, enrolled.first.tick);
  assert.ok(sham.target.frames[0].food);
  assert.equal(forks.length, 7);
  for (const row of forks) {
    assert.equal(row.id, options.only);
    assert.equal(row.initial, initial);
    assert.equal(row.key, setup.seed);
    assert.ok(row.withheld > 0 && row.draws > 0);
    assert.equal(row.updates, 0);
    assert.equal(row.target.rewired, null);
  }
  const suppressed = forks.find(r => r.noRecoil);
  assert.ok(suppressed.suppressed > 0);
  assert.equal(suppressed.impulses, 0);
  // Hashes alone differ when only weights differ. Check the actual mesh
  // before another training batch could separate the two current policies.
  const firstCells = policy => forks.find(r =>
    r.policy === policy && r.vision === 'accurate' && !r.noRecoil).target.frames[0].cells;
  assert.deepEqual(firstCells('acquired'), sham.target.frames[0].cells);
  assert.notDeepEqual(firstCells('earlier'), firstCells('acquired'));
  for (const vision of ['accurate', 'scramble', 'blank']) {
    const pair = forks.filter(r => r.vision === vision && !r.noRecoil);
    assert.deepEqual(pair.map(r => r.policy).sort(), ['acquired', 'earlier']);
    assert.notEqual(pair[0].endHash, pair[1].endHash);
  }
  await assert.rejects(acquisition({ ...options, only: 99999 }, () => {}), /outside the cohort/);
  assert.deepEqual(await readFile(source), bytes);
});

test('screening and replay select the same first input, including an empty dietary cohort', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'diet-screen-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  const w = await createBasin(setup);
  t.after(() => w.dispose());
  await writeFile(source, Buffer.from(await new Response(saveStream(w)).arrayBuffer()));
  const options = { source, history:12, ticks:1 };
  const checks = [];
  for (const diet of ['no-solar','exclusive','majority']) {
    const rows = [];
    await acquisition({ ...options, screen:true, diet }, row => rows.push(row));
    assert.equal(rows.length,1);
    const [header] = rows;
    assert.equal(header.repeats,0);
    assert.equal(header.diet,diet);
    assert.equal(header.counts.living,w.population.length);
    if (diet === 'no-solar') assert.ok(header.cohort.some(b => b.id === 5));
    else {
      assert.equal(header.counts.diet,0, 'newborns have yet to eat');
      assert.equal(header.counts.before,0);
      assert.deepEqual(header.cohort,[]);
    }
    checks.push(header);
  }
  const trials = [];
  await acquisition({ ...options, only:5 }, row => trials.push(row));
  for (const header of checks) {
    assert.equal(header.initial,trials[0].initial);
    assert.equal(header.end,trials[0].end);
  }
  assert.deepEqual(checks[0].cohort,trials[0].cohort);
  assert.deepEqual(checks[0].counts,trials[0].counts);
  await assert.rejects(acquisition({...options,screen:true,only:5}, assert.fail), /individual trials/);
});
