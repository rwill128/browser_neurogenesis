import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { loadFrames, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { firstSight, followSight, conditions, opportunity, recruit, receiptConditions, retinalConditions, retinalTrial } from '../../scripts/first-sight.mjs';
import { firstSightPage } from '../../scripts/show-first-sight.mjs';
import { digest } from '../../scripts/replay-world.mjs';

const basin = () => createBasin({ seed:1321, rules:123, scale:1, habitat:'basin', gpu:false });
const options = { history:20, search:50, ticks:24, limit:10, gpu:false };

test('the same observed food is shown or hidden with current or received visual connections', async t => {
  const w=await createBasin({seed:15,rules:138,scale:1,habitat:'archipelago',gpu:false});
  const dir=await mkdtemp(join(tmpdir(),'visual-history-'));
  t.after(async()=>{ w.dispose(); await rm(dir,{recursive:true,force:true}); });
  const visual={...options,visualReceipt:true,search:11,ticks:12,limit:1};
  await assert.rejects(recruit(w,{...visual,retinal:true}),/one visual intervention/);
  const source=join(dir,'adult.ngz');
  while(w.tick<600) w.step();
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  while(w.tick<642) w.step();
  const expect=await digest(w), rows=[];
  await firstSight({...visual,source,film:true,draws:2,expect},r=>rows.push(r));
  const [h,...runs]=rows;
  assert.deepEqual([h.counts.candidates,h.counts.enrolled,h.end],[1,1,expect]);
  assert.equal(runs.length,2);
  assert.notEqual(runs[0].motorSeed,runs[1].motorSeed);
  for(const r of runs) {
    assert.deepEqual([r.id,r.sight.tick,r.visualReceipt],[3,631,true]);
    assert.deepEqual(Object.keys(r.arms),receiptConditions);
    const {organic,adult,adultHidden,received,receivedHidden}=r.arms;
    assert.deepEqual(adult.firstChoice,organic.firstChoice);
    for(const a of [adult,adultHidden,received,receivedHidden]) {
      assert.equal(a.policy.changed,72);
      assert.equal(a.policy.received,a===received || a===receivedHidden);
      assert.equal(a.blanked,(a===adultHidden || a===receivedHidden)?a.samples:0);
      assert.deepEqual(a.firstChoice.noise,organic.firstChoice.noise);
      assert.deepEqual(a.frames[0],organic.frames[0]);
      assert.equal(a.caught,null);
      assert.equal(a.firstTouch,null);
    }
    assert.notDeepEqual(adult.frames,received.frames);
    assert.notDeepEqual(adult.frames,adultHidden.frames);
    assert.notDeepEqual(received.frames,receivedHidden.frames);
  }
  const html=firstSightPage(runs[0],runs);
  assert.match(html,/As received/);
  assert.match(html,/All four worlds/);
  assert.doesNotMatch(html,/All six worlds/);
  const packed=html.match(/id="alternates">([^<]+)<\/script>/)[1];
  const [other]=JSON.parse(gunzipSync(Buffer.from(packed,'base64')));
  assert.equal(other.tracks.length,4);
  for (const [i,name] of receiptConditions.slice(1).entries()) {
    assert.equal(other.tracks[i].frames.at(-1).gap,runs[1].arms[name].frames.at(-1).gap);
  }
  const bad=structuredClone(runs[0]);
  bad.arms.received.policy.received=false;
  assert.throws(()=>firstSightPage(bad),/Wrong visual history/);
  runs[1].arms.receivedHidden.policy.changed--;
  assert.throws(()=>firstSightPage(runs[0],runs),/Different visual condition/);
});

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

test('prior unpaid contact disqualifies that animal’s first sight of the disk without changing the world', async t => {
  const control = await basin(), touched = await basin();
  t.after(() => { control.dispose(); touched.dispose(); });
  const { info } = await recruit(control,options);
  const { id,sight } = info.selected.find(r => r.id === 32);
  const step = touched.step;
  // Inject just the pre-transfer contact notification on the history boundary.
  // This disk is already present and has a unique key in this fixture.
  touched.step = () => {
    step();
    if (touched.tick !== info.opening) return;
    const b = touched.living.get(id), matches = touched.state.particles.filter(p=>p.walkKey === sight.key);
    assert.equal(matches.length,1);
    touched.state.spatialGrid.observeFood.contact(b,b.massPoints[sight.cell-1],matches[0]);
  };
  const after = await recruit(touched,{...options,expect:info.end});
  assert.ok(!after.info.selected.some(r => r.id === id && r.sight.key === sight.key));
  assert.deepEqual(after.info.selected.filter(r=>r.id !== id),info.selected.filter(r=>r.id !== id));
});

test('retinal treatment leaves first sight, switches, other eyes, remaps with lost history and all position cues intact', () => {
  const eye = { policyOrigin:'abc',nodeType:7,eyeTargetType:1 }, other = {...eye,policyOrigin:'xyz'};
  const keys = ['abc','xyz'].map(k=>k+'/7/1');
  const inputs = [
    ...keys.flatMap(k=>['seen/'+k,'distance/'+k,'angle/'+k]),
    ...keys.flatMap(k=>['slip/'+k+'/approach','slip/'+k+'/clockwise']),
    'image/abc/7/1/forward','image/abc/7/1/lateral',
  ];
  const raw = [.8,.6,-.3, .7,.4,.2, .1,-.5, -.4,.7, .3,.6];
  for (const mode of retinalConditions) {
    const nd = {policyLayout:{inputs},pendingState:raw.slice()};
    const brain = {softBody:{massPoints:[eye,other]},brainNode:{neuronData:nd}};
    const probe = retinalTrial(mode);
    const read = (tick, current = [eye]) => {
      const input = raw.slice();
      probe.sample(tick,brain,input,current);
      nd.pendingState = input;
      return input;
    };
    assert.deepEqual(read(1),raw);
    const expected = raw.slice();
    if (/muted/i.test(mode)) expected[6]=expected[7]=0;
    if (mode === 'inverted') { expected[6]=-.1; expected[7]=.5; }
    assert.deepEqual(read(2),expected);
    assert.deepEqual(read(3,[]),raw); // The eye reported another particle.
    assert.deepEqual(read(4),raw);
    nd.pendingState[1] = 0;
    assert.deepEqual(read(5),raw);
    brain.brainNode.neuronData = {...nd};
    assert.deepEqual(read(6),raw);
    assert.equal(probe.stats.pairs,1);
    assert.equal(probe.stats.strong,1);
    assert.deepEqual(probe.stats.first,{tick:2,cell:1,approach:.1,clockwise:-.5});
  }
});

test('R124 retinal forks reproduce the reference, share motor draws and leave the default experiment separate', async t => {
  const old = await basin();
  const w = await createBasin({seed:1321,rules:124,scale:1,habitat:'basin',gpu:false});
  const dir = await mkdtemp(join(tmpdir(),'retinal-'));
  t.after(async()=>{ old.dispose(); w.dispose(); await rm(dir,{recursive:true,force:true}); });
  await assert.rejects(recruit(old,{...options,retinal:true}),/requires R124/);
  const source = join(dir,'opening.ngz');
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  for (let i=0; i<93; i++) w.step();
  const rows = [], expect = await digest(w);
  await firstSight({...options,source,expect,retinal:true,limit:1,draws:2},r=>rows.push(r));
  const [h,a,b] = rows;
  assert.equal(h.end,expect);
  assert.equal(h.retinal,true);
  assert.notEqual(a.motorSeed,b.motorSeed);
  assert.deepEqual(a.sight,b.sight);
  for (const r of [a,b]) {
    assert.deepEqual(Object.keys(r.arms),retinalConditions);
    for (const [name,data] of Object.entries(r.arms)) {
      assert.equal(data.retina.first.tick,r.sight.tick+1);
      assert.ok(data.retina.strong > 0 && data.retina.pairs < data.samples);
      assert.equal(data.policy.earlier,name.startsWith('early'));
      assert.equal(data.policy.freeze,/^(early|late)/.test(name));
      assert.equal(data.blanked,0);
      assert.equal(data.policy.replacedAt,null);
      assert.deepEqual(data.firstChoice?.noise,r.arms.organic.firstChoice?.noise);
    }
    assert.deepEqual(r.arms.organic.firstChoice,r.arms.muted.firstChoice);
    assert.deepEqual(r.arms.early.firstChoice,r.arms.earlyMuted.firstChoice);
    assert.notEqual(r.arms.organic.motorCost,r.arms.muted.motorCost);
  }
});
