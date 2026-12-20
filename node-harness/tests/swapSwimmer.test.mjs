import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { swapSwimmer } from '../../scripts/swap-swimmer.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(),'ng-swim-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  const source = join(dir,'start.ngz');
  const w = await createBasin({ rules:119, seed:1321, scale:1, habitat:'basin', gpu:false });
  try {
    const particle = w.state.particles[0].walkKey;
    await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
    return {source,particle,id:2,swimmer:11,mouth:3,ticks:12};
  } finally { w.dispose(); }
}

test('an observed swimmer matches the reference, and both crossed runs receive the other motor tape', async t => {
  const options = await fixture(t);
  const r = await swapSwimmer(options);
  assert.equal(r.reference,r.organic.end);
  const commands = arm => arm.entries.map(entry => entry.command);
  assert.notDeepEqual(commands(r.organic),commands(r.off));
  assert.deepEqual(commands(r.organic),commands(r.offUsingOrganic));
  assert.deepEqual(commands(r.off),commands(r.organicUsingOff));
  assert.ok(r.organicUsingOff.changed>0 && r.offUsingOrganic.changed>0);
  assert.equal(r.organicUsingOff.expression,r.organic.expression);
  assert.equal(r.offUsingOrganic.expression,0);
  assert.ok(r.organic.entries.some(e=>e.encounter));
  for(const arm of [r.organic,r.off,r.organicUsingOff,r.offUsingOrganic]) {
    assert.equal(arm.entries.length,options.ticks);
    for(const {encounter:e} of arm.entries) if(e) {
      const x = Math.abs(e.food[0]-e.cell[0]), y = Math.abs(e.food[1]-e.cell[1]);
      const gap = Math.hypot(Math.min(x,600-x),Math.min(y,440-y))-e.food[2]-e.cell[2];
      assert.ok(Math.abs(gap-e.gap)<1e-10);
    }
  }
});

test('another motor or a non-mouth cannot silently stand in for the chosen cell',async t=>{
  const options=await fixture(t);
  await assert.rejects(swapSwimmer({...options,swimmer:options.mouth}),/Select a swimmer/);
  await assert.rejects(swapSwimmer({...options,mouth:options.swimmer}),/Select a swimmer/);
  await assert.rejects(swapSwimmer({...options,ticks:0}));
});
