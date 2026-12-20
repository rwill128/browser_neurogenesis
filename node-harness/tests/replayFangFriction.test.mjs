import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { readWorld } from '../../scripts/run-world.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { compareWidths } from '../../scripts/audit-fang-width.mjs';
import { widthReport } from '../../scripts/fang-width-report.mjs';
import { replayFangFriction } from '../../scripts/replay-fang-friction.mjs';

const pair = { attacker: 25, fang: 10, prey: 26, target: 6 };

async function checkpoint(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ng-friction-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'initial.ngz');
  const w = await createBasin({ seed: 4093, rules: 133, habitat: 'basin', scale: 1, gpu: false });
  t.after(() => w.dispose());
  while (w.tick < 87) w.step();
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return { w, source };
}

test('one real frictional strike changes access and the next inputs, with normal recoil retained', async t => {
  const { w, source } = await checkpoint(t);
  const report = await replayFangFriction({ source, ...pair });
  const { contact, original, frictionless } = report;
  assert.equal(report.initial, await digest(w));
  w.step();
  assert.equal(report.referenceImpact, await digest(w));
  assert.equal(original.impact, report.referenceImpact);
  w.step();
  assert.equal(original.end, await digest(w));
  assert.equal(original.end, report.referenceEnd);
  assert.ok(original.friction > 0 && original.paid > 0 && original.remaining === 0);
  assert.ok(contact.normalWork < contact.cost && contact.cost < original.work);
  assert.equal(frictionless.friction, 0);
  assert.equal(frictionless.work, contact.normalWork);
  assert.ok(Math.abs(frictionless.impulse - 2 * contact.normalWork / contact.closing) < 1e-15);
  assert.notEqual(original.impulse, frictionless.impulse);
  assert.notDeepEqual(original.fangVelocity, frictionless.fangVelocity);
  assert.notDeepEqual(original.targetVelocity, frictionless.targetVelocity);
  assert.equal(frictionless.paid, 0);
  assert.ok(frictionless.remaining > 0 && frictionless.remaining < contact.before);

  // Independently inspect the real inputs left on the uninstrumented brains.
  for (const [role, id, index] of [['attacker', 25, 9], ['prey', 26, 5]]) {
    const b = w.living.get(id), p = b.massPoints[index], nd = b.brain.brainNode.neuronData;
    const input = name => nd.pendingState[nd.policyLayout.inputs.indexOf('organ/' + p.policyOrigin + '/' + p.nodeType + '/' + name)];
    const actual = original.next[role], other = frictionless.next[role];
    assert.equal(actual.tick, 89);
    assert.equal(actual.id, id);
    assert.equal(actual.cell, index + 1);
    assert.equal(actual.pressure, input('Contact pressure'));
    assert.equal(actual.forward, input('Pressure forward'));
    assert.equal(actual.lateral, input('Pressure lateral'));
    assert.equal(actual.energyChange, input('Energy change'));
    assert.equal(actual.uptake, input('Uptake') ?? null);
    assert.equal(actual.contact, 1);
    assert.equal(other.contact, 1);
    assert.notEqual(other.pressure, actual.pressure);
    assert.notEqual(other.energyChange, actual.energyChange);
  }
  assert.equal(original.next.attacker.uptake, original.paid / (1 + original.paid));
  assert.equal(frictionless.next.attacker.uptake, 0);
  assert.equal(frictionless.next.prey.uptake, null);

  // The same fang hits the same tissue again on the sampling tick.
  // A persistent override would silently suppress that second impulse.
  const check = await readWorld(source, undefined, { gpu: false });
  t.after(() => check.dispose());
  const grid = check.state.spatialGrid;
  const hits = [];
  Object.defineProperties(grid, {
    omitFangFriction: { configurable: true, value: () => true },
    observeLoad: { value: (a, b, f, p, tooth, load) =>
      hits.push([check.tick, a.id, b.id, a.massPoints.indexOf(f), b.massPoints.indexOf(p), load.friction]) },
  });
  check.step();
  delete grid.omitFangFriction;
  assert.equal(await digest(check), frictionless.impact);
  check.step();
  assert.deepEqual(hits.map(row => row.slice(0, 5)), [[88, 25, 26, 9, 5], [89, 25, 26, 9, 5]]);
  assert.equal(hits[0][5], 0);
  assert.ok(hits[1][5] > 0);
  assert.equal(await digest(check), frictionless.end);
});

test('invalid addresses and a neighboring cell cannot substitute for the selected contact', async t => {
  const { source } = await checkpoint(t);
  const run = changes => replayFangFriction({ source, ...pair, ...changes });
  await assert.rejects(run({ prey: 25 }), /distinct body IDs/);
  await assert.rejects(run({ target: 0 }), /one-based/);
  await assert.rejects(run({ fang: 100 }), /living fang/);
  await assert.rejects(run({ target: 5 }), /No matching contact/);
});

test('the width study keeps the measured brain inputs tied to the original contact', async t => {
  const { source } = await checkpoint(t);
  const study = await compareWidths(() => readWorld(source, undefined, { gpu: false }), pair.attacker, pair.fang, [0.2, 14]);
  const friction = await replayFangFriction({ source, ...pair });
  assert.equal(study.initial, friction.initial);
  assert.equal(study.end, friction.referenceImpact);
  const html = widthReport({ ...study, friction });
  assert.match(html, /#26 · cell 6 · inputs at tick 89/);
  assert.equal(html.match(/Touch<\/th><td>1<\/td><td>1<\/td>/g)?.length, 2);
  assert.equal(html.match(/<button /g)?.length, 3);
  assert.ok(html.includes('Intake signal</th><td>' + (+friction.original.next.attacker.uptake.toPrecision(4)) + '</td><td>0</td>'));
  assert.doesNotMatch(widthReport(study), /Intake signal/);
  assert.throws(() => widthReport({ ...study, friction: { ...friction, at: 89 } }), /different contact/);
  friction.frictionless.next.prey = null;
  assert.match(widthReport({ ...study, friction }), /Touch<\/th><td>1<\/td><td>—<\/td>/);
});
