import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { onsetTrials } from '../../scripts/audit-onset.mjs';
import { auditStrokes } from '../../scripts/audit-strokes.mjs';
import { auditSequence } from '../../scripts/audit-command-sequence.mjs';

test('two checked online controls, selective hiding and reciprocal swaps of fresh jet commands', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'motor-sequence-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'original.ngz');
  const w = await createBasin({ seed: 101, habitat: 'basin', scale: 1, rules: 112, gpu: false });
  let bytes;
  try {
    while (w.tick < 36) w.step();
    bytes = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
    await writeFile(source, bytes);
  } finally { w.dispose(); }

  let header;
  await onsetTrials({ source, history: 11, search: 5, ticks: 13, repeats: 1, diet: 'majority',
    only: 31, gpu: false, film: false }, (rows, id) => { if (id === 31) header = rows[0]; });
  const controls = [];
  await auditStrokes({ source, header, controlsOnly: true }, row => controls.push(row));
  const options = { source, controls, through: 55, until: 60, swaps: [{ cell: 2, ticks: [52,55] }] };
  const results = [];
  await auditSequence(options, row => results.push(row));
  const get = name => results.find(r => r.mode === name);
  const live = get('live'), hidden = get('hidden');
  assert.equal(live.digest, header.end);
  assert.equal(hidden.digest, controls[2].stats.endHash);
  assert.notEqual(live.digest, hidden.digest);
  assert.deepEqual(live.masked, []);
  assert.deepEqual(hidden.masked, hidden.seen);
  assert.deepEqual(live.payments.map(p => [p.tick,p.cell]), [[60,9]]);
  assert.deepEqual(get('hide-50').masked, [50]);
  assert.ok(get('hide-through-55').masked.every(tick => tick <= 55));

  for (const [side, donor] of [['visible',hidden],['masked',live]]) {
    const pair = get(side + '-group');
    assert.equal(pair.end, 60);
    assert.equal(pair.poses.length, 11);
    assert.deepEqual(pair.replace.map(c => c.tick), [52,55]);
    assert.deepEqual(pair.replace, donor.commands.filter(c => c.cell === 2));
    assert.ok(pair.replace.every(c => c.port.endsWith('/JET/0')));
    assert.equal(results.filter(r => r.mode === side + '-single').length, donor.commands.length);
  }
  const swap = get('visible-group');
  assert.deepEqual(swap.poses.slice(0,2), live.poses.slice(0,2));
  assert.notDeepEqual(swap.poses[2], live.poses[2]);

  await assert.rejects(auditSequence({ ...options, through: 61 }, assert.fail), /window/);
  const altered = structuredClone(controls);
  altered[2].stats.endHash = 'different';
  await assert.rejects(auditSequence({ ...options, controls: altered }, () => {}), /Control diverged/);
  assert.deepEqual(await readFile(source), bytes);
});
