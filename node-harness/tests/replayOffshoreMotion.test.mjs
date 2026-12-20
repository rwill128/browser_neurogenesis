import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Propulsion } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { motionChart, replayOffshoreMotion } from '../../scripts/replay-offshore-motion.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'offshore-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const w = await createBasin({ rules: 137, scale: 1, seed: 11, habitat: 'archipelago', gpu: false });
  t.after(() => w.dispose());
  const source = join(dir, 'birth.ngz');
  const save = async () => writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  await save();
  return { w, source, save };
}

test('turning the physical push or removing it leaves the sampled command and its charge intact', async t => {
  const { w, source } = await fixture(t);
  const initial = await digest(w), prepare = Propulsion.prototype.prepare;
  w.step();
  const expect = await digest(w);
  const r = await replayOffshoreMotion({ source, id: 0, ticks: 1, rotate: true, expect });
  assert.equal(Propulsion.prototype.prepare, prepare);
  assert.equal(r.initial, initial);
  assert.equal(r.live.end, expect);
  assert.ok(r.live.energy.jets > 0 && r.live.energy.swimmers > 0);
  assert.equal(r.live.pushes, 3);
  assert.equal(r.noThrust.pushes, 0);
  assert.equal(r.noThrust.firstPush, null);
  assert.notEqual(r.noThrust.length, r.live.length);
  const { x, y } = r.live.firstPush;
  for (const [arm, dx, dy] of [[r.noThrust], [r.turn90, -y, x], [r.turn180, -x, -y], [r.turn270, y, -x]]) {
    assert.deepEqual(arm.firstRequest, r.live.firstRequest);
    assert.equal(arm.requests, r.live.requests);
    assert.equal(arm.energy.jets, r.live.energy.jets);
    assert.equal(arm.energy.swimmers, r.live.energy.swimmers);
    assert.equal(arm.reserve, r.live.reserve);
    assert.notEqual(arm.end, expect);
    if (arm.firstPush) {
      // A different mechanical lever can change magnitude at the same effort.
      const a = arm.firstPush;
      assert.equal(arm.pushes, r.live.pushes);
      assert.ok(dx * a.x + dy * a.y > 0 && Math.abs(dx * a.y - dy * a.x) < 1e-12);
    } else assert.equal(arm, r.noThrust);
  }
});

test('a silent subject leaves the exact whole world unchanged, including its active neighbors', async t => {
  const { source } = await fixture(t);
  const r = await replayOffshoreMotion({ source, id: 7, ticks: 8, rotate: true });
  assert.equal(r.live.requests, 0);
  for (const arm of [r.noThrust, r.turn90, r.turn180, r.turn270]) assert.deepEqual(arm, r.live);
});

test('starting before admission leaves the parent alone and produces the same branches as a birth save', async t => {
  const { w, source, save } = await fixture(t);
  w.controls.mutation = 0;
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for (const b of w.population) {
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
  }
  await save();
  w.step();
  const child = w.population.find(b => b.observation.tick === w.tick && b.numJetNodes);
  const options = { source, id: child.id, born: w.tick, ticks: 8 };
  const earlier = await replayOffshoreMotion(options);
  assert.equal(earlier.initial, await digest(w));
  assert.ok(earlier.live.pushes > 0);
  await save();
  assert.deepEqual(await replayOffshoreMotion({ ...options, expect: earlier.live.end }), earlier);
});

test('an old subject or an incorrect ordinary reference cannot silently become a matched trial', async t => {
  const { source } = await fixture(t);
  const prepare = Propulsion.prototype.prepare;
  await assert.rejects(replayOffshoreMotion({ source, id: 0, born: 1, ticks: 2 }), /admission/);
  await assert.rejects(replayOffshoreMotion({ source, id: 0, ticks: 1, expect: 'wrong' }), /diverged/);
  assert.equal(Propulsion.prototype.prepare, prepare);
});

test('a split stroke keeps only the requested reaction while charging the same effort', async t => {
  const { w, source } = await fixture(t);
  const { prepare, recoil } = Propulsion.prototype;
  w.step();
  const expect = await digest(w);
  const options = { source, id: 0, ticks: 1, expect };
  const original = await replayOffshoreMotion(options);
  const r = await replayOffshoreMotion({ ...options, split: true });
  assert.equal(Propulsion.prototype.prepare, prepare);
  assert.equal(Propulsion.prototype.recoil, recoil);
  assert.equal(r.live.end, original.live.end);
  assert.equal(r.noThrust.end, original.noThrust.end);
  assert.ok(r.live.energy.jets > 0 && r.live.energy.swimmers > 0);
  for (const [arm, pushes, wakes] of [[r.live, 3, 3], [r.noThrust, 0, 0],
    [r.recoilOnly, 3, 0], [r.wakeOnly, 0, 3]]) {
    assert.equal(arm.pushes, pushes);
    assert.equal(arm.wakes, wakes);
    assert.equal(arm.discharges, Math.max(pushes, wakes));
    assert.deepEqual(arm.firstRequest, r.live.firstRequest);
    assert.equal(arm.energy.jets, r.live.energy.jets);
    assert.equal(arm.energy.swimmers, r.live.energy.swimmers);
    assert.deepEqual(arm.firstPush, pushes ? r.live.firstPush : null);
    assert.deepEqual(arm.firstDischarge, pushes || wakes ? r.live.firstDischarge : null);
    assert.equal(arm.reserve, r.live.reserve);
  }
  assert.equal(new Set([r.live.end, r.noThrust.end, r.recoilOnly.end, r.wakeOnly.end]).size, 4);
});

test('no discharge leaves other bodies and passive fluid feedback unchanged in both splits', async t => {
  const { source } = await fixture(t);
  const r = await replayOffshoreMotion({ source, id: 7, ticks: 6, split: true });
  assert.equal(r.live.discharges, 0);
  assert.deepEqual(r.live, r.wakeOnly);
  assert.deepEqual(r.live, r.recoilOnly);
});

test('a request below the physical cutoff cannot consume the next passive or neighboring write', async t => {
  const { source } = await fixture(t);
  const { prepare, recoil } = Propulsion.prototype;
  // Keep the motor active at the gate but shrink only its requested flow.
  Propulsion.prototype.prepare = function (...args) {
    prepare.apply(this, args);
    if (this.body.id === 0) this.wx = this.wy = 1e-10;
  };
  try {
    const r = await replayOffshoreMotion({ source, id: 0, ticks: 4, split: true });
    assert.ok(r.live.requests > 0);
    assert.equal(r.live.discharges, 0);
    assert.deepEqual(r.live, r.noThrust);
    assert.deepEqual(r.live, r.recoilOnly);
    assert.deepEqual(r.live, r.wakeOnly);
    assert.equal(Propulsion.prototype.recoil, recoil);
  } finally {
    Propulsion.prototype.prepare = prepare;
  }
});

test('the chart uses actual plankton payment ages and rejects incomplete, mismatched or censored data', () => {
  const row = { death: null, plankton: 4, receipts: [
    { tick: 102, kind: 'plankton', amount: 1 },
    { tick: 103, kind: 'detritus', amount: 20 },
    { tick: 106, kind: 'plankton', amount: 3 },
  ] };
  const r = { born: 100, ticks: 8, id: 4, live: row, wakeOnly: row, recoilOnly: row, noThrust: row };
  const svg = motionChart([r]);
  assert.match(svg, /H201\.50V[\d.]+H444\.50V/);
  assert.doesNotMatch(svg, /H262\.25V/);
  assert.throws(() => motionChart([{ ...r, wakeOnly: undefined }]), /--split/);
  assert.throws(() => motionChart([{ ...r, live: { ...row, death: 107 } }]), /deaths/);
  assert.throws(() => motionChart([{ ...r, born: 103 }]), /receipt time/);
  assert.throws(() => motionChart([{ ...r, live: { ...row, plankton: 8 } }]), /plankton total/);
});
