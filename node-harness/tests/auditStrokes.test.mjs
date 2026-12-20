import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { onsetTrials } from '../../scripts/audit-onset.mjs';
import { auditStrokes } from '../../scripts/audit-strokes.mjs';
import { Brain } from '../../sim-server/public/full-sim/js/classes/Brain.js';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function encounter(t) {
  const dir = await mkdtemp(join(tmpdir(), 'strokes-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'before.ngz');
  const w = await createBasin({ rules: 112, seed: 101, scale: 1, habitat: 'basin', gpu: false });
  let bytes;
  try {
    while (w.tick < 36) w.step();
    bytes = Buffer.from(await new Response(saveStream(w)).arrayBuffer());
    await writeFile(source, bytes);
  } finally { w.dispose(); }
  let header, ordinary;
  await onsetTrials({ source, history: 11, search: 5, ticks: 13, repeats: 1,
    diet: 'majority', only: 31, gpu: false, film: true }, (row, id) => {
    if (id === 31) [header, ordinary] = row;
  });
  assert.equal(header.cohort[0].first.cell, 8);
  assert.equal(ordinary.target.caught, 60);
  return { source, header, ordinary, bytes };
}

// Sample the actual input to the forward pass, after the script temporarily
// alters the retinal channels. Eye 5 sees different food on the same tick.
function eyeInputs(brain, input, cell) {
  const p = brain.softBody.massPoints[cell - 1];
  const columns = brain.brainNode.neuronData.policyLayout.inputs;
  const key = p.policyOrigin + '/' + p.nodeType + '/' + p.eyeTargetType;
  const start = columns.indexOf('seen/' + key);
  const organ = columns.indexOf('organ/' + key + '/Eye forward');
  assert.ok(start >= 0 && organ >= 0);
  return [input[start], input[start + 1], input[start + 2], input[organ], input[organ + 1], input[organ + 2]];
}

test('one food image, two held jet commands and six individual recoil impulses', async t => {
  const { source, header, ordinary, bytes } = await encounter(t);
  const options = { source, header, film: true, gpu: false };
  const forward = Brain.prototype._propagateBrainOutputs;
  const rows = [], images = new Map();
  let first;
  try {
    Brain.prototype._propagateBrainOutputs = function (input) {
      if (this.softBody?.id === 31 && this.softBody.absoluteAgeTicks === 49)
        first = { other: eyeInputs(this, input, 5), target: eyeInputs(this, input, 8) };
      return forward.call(this, input);
    };
    await auditStrokes(options, async row => {
      rows.push(row);
      if (row.mode) images.set(row.mode, first);
      first = undefined;
    });
  } finally { Brain.prototype._propagateBrainOutputs = forward; }

  const [meta, ...arms] = rows;
  const one = mode => arms.find(r => r.mode === mode);
  const live = one('live'), drift = one('drift');
  const commands = arms.filter(r => r.mode === 'command'), singles = arms.filter(r => r.mode === 'single');
  assert.deepEqual([meta.id, meta.start, meta.initial, meta.end], [31, 49, header.initial, header.end]);
  assert.deepEqual(meta.first, header.cohort[0].first);
  assert.equal(arms.length, 12);
  for (const r of arms) {
    assert.equal(r.stats.initial, header.initial);
    assert.equal(r.stats.policy, 'online');
    assert.ok(r.stats.updates > 0 && r.stats.withheld === 0);
    assert.deepEqual(r.seen[0], { tick: 50, eyes: [8] });
  }
  assert.equal(live.stats.endHash, header.end);
  assert.deepEqual(live.target.frames, ordinary.target.frames);
  assert.equal(live.mouth, 9);
  const kicks = live.pushes.filter(p => p.tick <= live.target.caught);
  assert.deepEqual(kicks.map(p => [p.tick, p.draw]), [[52, 52], [53, 52], [54, 52], [55, 55], [56, 55], [57, 55]]);
  assert.ok(kicks.every(p => p.jet && p.cell === 2 && Math.hypot(p.x, p.y) > 0));
  assert.deepEqual(singles.map(r => r.pulse), kicks);
  assert.deepEqual(commands.map(r => r.pulse), [kicks[0], kicks[3]]);
  for (const r of [...commands, ...singles]) {
    const omitted = r.mode === 'single' ? [r.pulse.tick] : [r.pulse.tick, r.pulse.tick + 1, r.pulse.tick + 2];
    assert.deepEqual(r.omitted, omitted);
    assert.equal(r.stats.suppressed, omitted.length);
    assert.deepEqual(r.pushes.filter(p => p.tick <= 60).map(p => p.tick),
      kicks.map(p => p.tick).filter(tick => !omitted.includes(tick)));
    const i = r.pulse.tick - meta.first.tick;
    assert.deepEqual(r.target.frames.slice(0, i), live.target.frames.slice(0, i));
    assert.notDeepEqual(r.target.frames[i].cells, live.target.frames[i].cells);
    assert.equal(r.target.caught, 60);
  }
  assert.equal(live.target.gained, ordinary.target.gained);
  assert.equal(drift.pushes.length, 0);
  assert.ok(drift.stats.suppressed >= kicks.length);
  assert.equal(drift.target.caught, 61);
  assert.ok(drift.target.gained > 0);

  const real = images.get('live'), blank = images.get('hidden'), reversed = images.get('reversed');
  assert.ok(real.other[0] > 0 && real.target[0] > 0);
  assert.deepEqual(blank.other, real.other);
  assert.deepEqual(reversed.other, real.other);
  assert.ok(blank.target.every(x => x === 0));
  assert.deepEqual(reversed.target.slice(0, 2), real.target.slice(0, 2));
  assert.ok(Math.abs(Math.abs(reversed.target[2] - real.target[2]) - real.target[0]) < 1e-14);
  for (const i of [3, 4]) assert.ok(Math.abs(reversed.target[i] + real.target[i]) < 1e-14);
  assert.equal(reversed.target[5], real.target[5]);

  await t.test('mismatched worlds and digests cannot produce intervention results', async () => {
    const rerun = patch => auditStrokes({ ...options, header: { ...header, ...patch } }, async row => {
      if (row.mode) throw new Error('Unexpected intervention');
    });
    await assert.rejects(rerun({ seed: 102 }), assert.AssertionError);
    await assert.rejects(rerun({ initial: header.end }), /Different world at first sight/);
    await assert.rejects(rerun({ end: header.initial }), /Instrumented world diverged/);
  });
  assert.deepEqual(await readFile(source), bytes);
});
