import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { replayMouthUptake } from '../../scripts/replay-mouth-uptake.mjs';
import { digest } from '../../scripts/replay-world.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'mouth-uptake-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  const w = await createBasin({ seed: 1321, scale: 1, habitat: 'basin', rules: 128, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 15; i++) w.step();
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  return { source, w };
}

test('only the selected mouth loses a natural payment, with unchanged contact and no pooled deletions', async t => {
  const { source, w } = await fixture(t);
  const b = w.living.get(38), start = await digest(w), balance = b.energyGainedFromEating;
  const ticks = 16;
  for (let i = 0; i < ticks; i++) w.step();
  const expect = await digest(w), paid = b.energyGainedFromEating - balance;
  assert.ok(paid > 0);
  const result = await replayMouthUptake({ source, id: 38, cells: [10, 4], ticks, expect });
  const [ordinary, selected, unused] = result.arms;
  assert.deepEqual(result.opening.mouths, [4, 6, 8, 10]);
  assert.equal(result.initial, start);
  assert.equal(ordinary.end, expect);
  assert.equal(ordinary.loose, paid);
  assert.equal(ordinary.unique, 1);
  assert.equal(ordinary.last.energy, b.creatureEnergy);
  assert.equal(selected.matched, true);
  assert.equal(selected.cell, 10);
  const mouth = row => row.mouths.find(m => m.cell === 10);
  assert.equal(mouth(ordinary).first.gain, paid);
  assert.deepEqual(selected.withheld.first, mouth(ordinary).first.contact);
  assert.equal(selected.firstDifference.tick, 22);
  assert.equal(selected.firstDifference.ordinary.eating - selected.firstDifference.blocked.eating, paid);
  assert.equal(selected.withheld.contacts, mouth(selected).contacts);
  assert.ok(selected.withheld.unique > 0);
  assert.equal(mouth(selected).bites, 0);
  assert.notEqual(selected.end, expect);
  assert.equal(unused.cell, 4);
  assert.equal(unused.end, expect);
  assert.equal(unused.firstDifference, null);
  assert.deepEqual(mouth(unused), mouth(ordinary));
});

test('default selection includes each opening mouth even in the absence of a meal', async t => {
  const { source } = await fixture(t);
  const result = await replayMouthUptake({ source, id: 38, ticks: 1 });
  assert.deepEqual(result.arms.map(a => a.cell), [null, 4, 6, 8, 10]);
  for (const r of result.arms) {
    assert.equal(r.end, result.reference);
    assert.equal(r.loose, 0);
    assert.equal(r.unique, 0);
  }
  const cli = fileURLToPath(new URL('../../scripts/replay-mouth-uptake.mjs', import.meta.url));
  const { stdout } = await promisify(execFile)(process.execPath, [
    cli, '--resume', source, '--id', '38', '--ticks', '1', '--cells', '10,4', '--expect', result.reference,
  ]);
  const selected = JSON.parse(stdout);
  assert.deepEqual(selected.arms.map(a => a.cell), [null, 10, 4]);
  assert.ok(selected.arms.every(a => a.end === result.reference));
});

test('bad horizons, repeated or missing tissue and a mismatched control digest fail closed', async t => {
  const { source } = await fixture(t);
  const opts = { source, id: 38, ticks: 1 };
  for (const cells of [[4, 4], [0], [3], []])
    await assert.rejects(replayMouthUptake({ ...opts, cells }), /opening mouths/);
  await assert.rejects(replayMouthUptake({ ...opts, ticks: 0 }), /horizon/);
  await assert.rejects(replayMouthUptake({ ...opts, id: -1 }), /living body/);
  await assert.rejects(replayMouthUptake({ ...opts, expect: 'bad' }), /Ordinary continuation diverged/);
});
