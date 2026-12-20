import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { replayThrustSequence } from '../../scripts/replay-thrust-sequence.mjs';
import { replayTraceStroke } from '../../scripts/replay-trace-stroke.mjs';

async function setup(t, start = 24) {
  const w = await createBasin({ seed:6, scale:1, habitat:'archipelago', rules:134, gpu:false });
  t.after(() => w.dispose());
  for (let i=0; i<start; ++i) w.step();
  const dir = await mkdtemp(join(tmpdir(),'thrust-sequence-'));
  t.after(() => rm(dir,{ recursive:true, force:true }));
  const source = join(dir,'world.ngz');
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  for (let i=0; i<7; ++i) w.step();
  return { source, id:6, cell:2, particle:1, ticks:7, expect:await digest(w) };
}

test('command prefixes respect held strokes, intact feedback and the independent single-stroke replay', async t => {
  const args = await setup(t);
  const single = await replayTraceStroke({ ...args, change:true });
  const r = await replayThrustSequence({ ...args, prefixes:[1,2,4,5] });
  const { ordinary,levelOnly,prefix1,prefix2,prefix4,prefix5 } = r.arms;
  assert.equal(ordinary.end,args.expect);
  assert.equal(levelOnly.end,single.arms.levelOnly.end);
  assert.equal(prefix1.end,single.arms.motor.end);
  assert.notEqual(prefix1.end,levelOnly.end);
  assert.notEqual(ordinary.end,levelOnly.end);
  assert.equal(prefix1.end,prefix2.end);
  for (const a of Object.values(r.arms)) {
    assert.equal(a.controller.reset,null);
    assert.equal(a.controller.replaced,null);
    assert.equal(a.controller.remapped,null);
    assert.ok(a.controller.creditDecay > 0 && a.controller.creditDecay < 1);
    assert.ok(a.commands.every(c=>Number.isFinite(c.learning.lastReward)));
  }
  assert.deepEqual(ordinary.commands.map(c=>c.fresh),[true,false,true,false,true,false,true]);
  assert.deepEqual([prefix1,prefix2,prefix4,prefix5].map(a=>a.substituted),[1,1,2,3]);
  const opening = prefix1.commands[0];
  assert.deepEqual(opening.sample,ordinary.commands[0].sample);
  assert.deepEqual(opening.feedback,ordinary.commands[0].feedback);
  assert.notDeepEqual(opening.feedback,levelOnly.commands[0].feedback);
  assert.deepEqual(opening.physical,levelOnly.commands[0].physical);
  assert.deepEqual(prefix1.commands[1].physical,opening.physical);
  assert.deepEqual(prefix4.commands.slice(0,4),prefix5.commands.slice(0,4));
  const a = prefix4.commands[4], b = prefix5.commands[4];
  assert.deepEqual(a.sample,b.sample);
  assert.deepEqual(a.feedback,b.feedback);
  assert.deepEqual(a.learning,b.learning);
  assert.deepEqual(a.physical,a.sample);
  assert.deepEqual(b.physical,levelOnly.commands[4].physical);
  assert.notDeepEqual(a.physical,b.physical);
  assert.notEqual(prefix4.end,prefix5.end);
});

test('a zero change signal gives an exact whole-world sham including subsequent commands', async t => {
  const args = await setup(t);
  const r = await replayThrustSequence({ ...args, id:9, prefixes:[1,5,7] });
  assert.equal(r.arms.levelOnly.change.changed,false);
  for (const a of Object.values(r.arms)) assert.equal(a.end,r.reference);
});

test('rejects held openings, absent cells, unsafe lengths and a changed reference', async t => {
  const args = await setup(t,25);
  await assert.rejects(replayThrustSequence(args),/fresh opening command/);
  await assert.rejects(replayThrustSequence({ ...args, cell:0 }),/positive/);
  await assert.rejects(replayThrustSequence({ ...args, particle:999999 }),/Missing opening particle/);
  await assert.rejects(replayThrustSequence({ ...args, expect:'wrong' }),/reference digest/);
  for (const prefixes of [[1,1],[],[0],[1.5],[61]]) {
    await assert.rejects(replayThrustSequence({ ...args, ticks:60, prefixes }),/Invalid prefix/);
  }
});
