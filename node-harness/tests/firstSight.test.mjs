import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { firstSight, followSight, conditions, opportunity, recruit } from '../../scripts/first-sight.mjs';
import { firstSightPage } from '../../scripts/show-first-sight.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const basin = () => createBasin({ seed:1321, rules:123, scale:1, habitat:'basin', gpu:false });
const options = { history:20, search:50, ticks:24, limit:10, gpu:false };

test('a prior sample or bite disqualifies only that particular particle', () => {
  const a = {walkKey:1}, b = {walkKey:1}, seen = new WeakSet();
  assert.equal(opportunity(seen,a,false),false);
  assert.equal(opportunity(seen,a,true),false);
  assert.equal(opportunity(seen,b,true),true);
  assert.equal(opportunity(seen,b,true),false);
  const c = {walkKey:1};
  seen.add(c);
  assert.equal(opportunity(seen,c,true),false);
});

test('a six-way replay enrolls before the outcome, keeps a miss and matches an untouched ocean', async t => {
  const w = await basin(), dir = await mkdtemp(join(tmpdir(),'sight-'));
  t.after(async()=>{ w.dispose(); await rm(dir,{recursive:true,force:true}); });
  const source = join(dir,'before.ngz');
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  for (let i=0; i<93; i++) w.step();
  const expect = await digest(w), rows = [];
  await firstSight({...options,source,expect,limit:1,film:true,draws:2},row=>rows.push(row));
  const [h,r,alternate] = rows;
  assert.equal(h.end,expect);
  assert.equal(h.until,93);
  assert.equal(h.counts.enrolled,3);
  assert.equal(h.selected.length,1);
  assert.equal(r.id,28);
  assert.equal(r.sight.tick,22);
  assert.deepEqual(r.sight,alternate.sight);
  assert.equal(r.arms.organic.caught,null);
  assert.equal(r.motorSeed,r.seed);
  assert.notEqual(r.motorSeed,alternate.motorSeed);
  for (const q of [r,alternate]) {
    assert.deepEqual(Object.keys(q.arms),conditions);
    for(const [mode,arm] of Object.entries(q.arms)){
      assert.deepEqual(arm.frames[0],r.arms.organic.frames[0]);
      assert.equal(arm.frames.length,25);
      assert.equal(arm.start,22);
      assert.equal(arm.end,45);
      assert.ok(arm.samples>0 && arm.policy.changed>0 && arm.policy.updates>0);
      assert.equal(arm.blanked,/hidden/i.test(mode) ? arm.samples : 0);
      assert.equal(arm.policy.earlier,mode.startsWith('early'));
      assert.equal(arm.policy.freeze,!['organic','hidden'].includes(mode));
      assert.deepEqual(arm.firstChoice?.noise,q.arms.organic.firstChoice?.noise);
    }
  }
  assert.notDeepEqual(alternate.arms.organic.frames,r.arms.organic.frames);
  assert.match(firstSightPage(r),/First sight/);
});

test('first-sight replay refuses a changed observation, opening ocean or source reference', async t => {
  const w=await basin();
  t.after(()=>w.dispose());
  const {info,cohort,blocks}=await recruit(w,options);
  const fresh=()=>loadFrames(ReadableStream.from(blocks),undefined,{gpu:false});
  const branch=await fresh();
  t.after(()=>branch.dispose());
  const item=cohort[0];
  await assert.rejects(followSight(branch,item,{...info,initial:'wrong'},'organic'), /Opening ocean/);
  await assert.rejects(followSight(branch,{...item,sight:{...item.sight,key:-1}},info,'earlyHidden'), /Different first sight/);
  assert.ok(!('observeFood' in branch.state.spatialGrid));
  const next=await fresh();
  t.after(()=>next.dispose());
  await assert.rejects(followSight(next,item,{...info,end:'wrong'},'organic'), /Observation changed/);
});

test('exclusive intake requires prior receipts, and the diet screen leaves the physical world untouched',async t=>{
  const a=await basin(),b=await basin();
  t.after(()=>{ a.dispose(); b.dispose(); });
  const all=await recruit(a,options);
  const pure=await recruit(b,{...options,diet:'exclusive',expect:all.info.end});
  assert.equal(pure.info.counts.candidates,0);
  assert.ok(all.info.counts.candidates>0);
  assert.deepEqual(pure.cohort,[]);
  assert.equal(all.info.initial,pure.info.initial);
  await assert.rejects(recruit(b,{...options,diet:'unknown'}),/Unknown diet/);
});
