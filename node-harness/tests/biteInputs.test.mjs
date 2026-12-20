import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { snapshotBiteFlow, startBiteFlow, pairedBiteInputs } from '../../sim-server/public/observatory/biteFlow.mjs';
import { packView, unpackDisplay, validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';

async function basin(t) {
  const w = await createBasin({seed:4093, scale:1, rules:136, habitat:'basin', gpu:false});
  t.after(()=>w.dispose());
  while (w.tick<56) w.step();
  return w;
}
const hit = flow => flow.rows.find(r=>r.a===25 && r.b===26).contact;

test('exact sensory inputs follow the bite by one tick and survive seeking without changing a trajectory',async t=>{
  const w=await basin(t), ref=await basin(t);
  const dir=await mkdtemp(join(tmpdir(),'ng-senses-')), path=join(dir,'bite.ngv');
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const movie=await openReviewWriter(path);
  t.after(()=>movie.abort());
  await movie.capture(w);
  w.step(); ref.step();
  const first=snapshotBiteFlow(w);
  assert.equal(hit(first).tick,57);
  assert.equal(pairedBiteInputs(w).size,0);
  await movie.capture(w);
  w.step(); ref.step();
  await movie.capture(w);
  await movie.finish();
  assert.equal(await digest(w),await digest(ref));
  const flow=snapshotBiteFlow(w), c=hit(flow);
  assert.ok(!hit(first).targetInput);
  assert.equal(c.tick,57);
  assert.ok(validBiteFlow(flow,w));
  for (const [id,s] of [[25,c.fangInput],[26,c.targetInput]]) {
    const b=ref.living.get(id), p=b.massPoints[s.cell-1], nd=b.brain.brainNode.neuronData;
    const read=name=>nd.pendingState[nd.policyLayout.inputs.indexOf('organ/'+p.policyOrigin+'/'+p.nodeType+'/'+name)] ?? null;
    assert.deepEqual(s,{cell:s.cell, touch:read('Contact'),pressure:read('Contact pressure'),
      forward:read('Pressure forward'),lateral:read('Pressure lateral'),uptake:read('Uptake'),change:read('Energy change')});
  }
  assert.equal(c.targetInput.uptake,null);
  assert.equal(c.fangInput.uptake,c.paid/(1+c.paid));
  const view=unpackDisplay(packView(w,26).packet);
  const panel=recentBites(view,view.living.get(26));
  assert.match(panel,/Brain inputs.*Tick 58/s);
  assert.match(panel,/Touch.*Yes.*Yes.*Pressure.*0.028.*0.026.*Intake.*—.*Energy change.*−0.642/s);
  assert.equal(observeLife(view,'biteInputs').count,2);
  const movieView=await openReview(new Blob([await readFile(path)]));
  for(const i of [2,1,0,2]){
    const {view:v}=await movieView.frame(i);
    assert.ok(v.hasBiteInputs);
    assert.equal(observeLife(v,'biteInputs').count,i===2?2:0);
    if(i===2) assert.deepEqual(v.biteFlow,flow);
    assert.ok(v.population.every(b=>b.shape===null));
  }
  for (const bad of [{change:NaN},{cell:0},{touch:.01},{forward:1},{uptake:null},{pressure:'fake'}]) {
    const copy=structuredClone(flow);
    Object.assign(hit(copy).fangInput,bad);
    assert.ok(!validBiteFlow(copy,w));
  }
  assert.ok(!validBiteFlow(flow,{rules:w.rules,tick:57}));
  c.fangInput.touch=0;
  assert.equal(hit(snapshotBiteFlow(w)).fangInput.touch,1);
});

test('lost tissue, a replacement with identical genes and a skipped pass never supply a reading',async t=>{
  const w=await basin(t);
  startBiteFlow(w);
  w.step();
  const read=w.state.spatialGrid.observeBiteFlow.inputs;
  const b=w.living.get(26), a=w.living.get(25);
  const tissue=b.massPoints[0];
  const grid=w.state.spatialGrid;
  delete grid.observeBiteFlow.inputs;
  w.step();
  // A new point with the same name and location has no identity tag.
  b.massPoints[0]={...tissue};
  read(b.brain,b.brain.brainNode.neuronData.pendingState);
  b.massPoints[0]=tissue;
  read(b.brain,b.brain.brainNode.neuronData.pendingState);
  assert.equal(hit(snapshotBiteFlow(w)).targetInput,undefined);
  w.step();
  read(a.brain,a.brain.brainNode.neuronData.pendingState);
  assert.equal(hit(snapshotBiteFlow(w)).fangInput,undefined);
  assert.equal(pairedBiteInputs(w).size,0);
});

test('a newer bite can replace the displayed pair, even before it has any readings', async t=>{
  const w=await basin(t);
  startBiteFlow(w);
  while(w.tick<58) w.step();
  const flow=snapshotBiteFlow(w);
  const r=flow.rows.find(r=>r.a===25 && r.b===26);
  const other=structuredClone(r);
  other.a=33;
  other.contact.order++;
  delete other.contact.fangInput;
  flow.rows.push(other);
  const candidates=pairedBiteInputs({...w,biteFlow:flow});
  assert.ok(candidates.has(25));
  assert.ok(!candidates.has(26) && !candidates.has(33));
  const html=recentBites({...w,tick:w.tick,biteFlow:flow},w.living.get(26));
  assert.match(html,/Brain inputs.*#33.*#26/s);
  assert.doesNotMatch(html,/0\.8669|0\.867/);
});
