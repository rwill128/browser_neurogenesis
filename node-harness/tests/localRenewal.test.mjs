import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { siteTrial } from '../../scripts/renewal-site.mjs';
import { studyRenewal } from '../../scripts/renewal-choices.mjs';
import { LOCAL_RENEWAL_RULES as rules, expressedRenewal, mutateRenewalBias, validRenewal } from '../../sim-server/public/full-sim/js/classes/renewal.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { copyTract } from '../../sim-server/public/observatory/tract.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';

async function basin(t,version=rules){
  const w=await createBasin({rules:version,seed:7319,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  return w;
}
const find=w=>observeLife(w,'extraRenewal');
function assign(b,p,value){
  const site=b.blueprintPoints.find(q=>q.policyLocus===p.policyOrigin);
  site.renewalBias=p.renewalBias=value;
}

test('only an interior renewal setting can vary, and either parent can supply a signed allele',()=>{
  for(const base of [0,.1,.42,.5,.85,1]){
    assert.equal(expressedRenewal(base,0),base);
    const lo=expressedRenewal(base,-1),hi=expressedRenewal(base,1);
    assert.ok(lo>=0&&hi<=1);
    assert.ok(Math.abs((lo+hi)/2-base)<1e-12);
    if(base===0||base===1)assert.equal(hi,lo);
  }
  const frame=x=>({blueprintPoints:[{policyLocus:'locus/1/0',nodeType:1,renewalBias:x}],blueprintSprings:[]});
  for(const x of [-.3,.7]){
    const a=frame(x),pollen=frame(-x);
    assert.equal(copyTract(a,pollen,()=>0).blueprintPoints[0].renewalBias,-x);
    assert.equal(a.blueprintPoints[0].renewalBias,x);
    assert.equal(copyTract(a,pollen,()=>1).blueprintPoints[0].renewalBias,x);
  }
  for(const mode of ['fertilize','reproduce']){
    const channel=organismDraws(111)[mode];
    const before=channel(42,51),start=before.renewalBias();
    const body={...frame(0),massPoints:[{}]};
    mutateRenewalBias(body,3,channel(42,51).renewalBias);
    const x=body.blueprintPoints[0].renewalBias;
    assert.ok(x!==0&&Math.abs(x)<=1);
    assert.equal(body.massPoints[0].renewalBias,x);
    const other=[before(),before.response(),before.renewal(),before.sensitivity()];
    const next=channel(42,51);
    assert.equal(next.renewalBias(),start);
    assert.deepEqual([next(),next.response(),next.renewal(),next.sensitivity()],other);
    mutateRenewalBias(body,0,()=>assert.fail('Disabled mutation made a draw'));
  }
});

test('the first generation is neutral, and a real birth transmits the plan without the payments',async t=>{
  const a=await basin(t,166),w=await basin(t);
  assert.equal(a.checkpoint.rng.getState(),w.checkpoint.rng.getState());
  w.controls.mutation=0;
  for(const b of w.population){
    const old=a.living.get(b.id);
    const plan=b.blueprintPoints.map(({renewalBias,...rest})=>{assert.equal(renewalBias,0);return rest});
    assert.deepEqual(plan,old.blueprintPoints);
    for(const [i,p] of b.massPoints.entries())assign(b,p,i%2?-.33:.75);
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.creatureEnergy=b.currentMaxEnergy;
    b.canReproduce=true;
  }
  w.step();
  const births=w.population.filter(b=>b.generation===1&&b.pollenParentId==null);
  assert.ok(births.length);
  for(const c of births){
    const parent=w.living.get(c.parentBodyId);
    assert.equal(c.energyCostFromRenewal,undefined);
    assert.deepEqual(c.blueprintPoints.map(p=>p.renewalBias),parent.blueprintPoints.map(p=>p.renewalBias));
    for(const [i,p] of c.massPoints.entries()){
      assert.equal(p.renewalBias,c.blueprintPoints[i].renewalBias);
      assert.equal(p.renewedTicks,undefined);
    }
  }
});

async function aging(t){
  const w=await basin(t),b=w.population.find(b=>b.massPoints.length>=3);
  const [p,q]=b.massPoints;
  for(const pt of [p,q])pt.maxAgeTicks=20;
  assign(b,p,1);assign(b,q,-1);
  Object.assign(b.surfaceGenes,{renewal:.5,recycling:1});
  b.creatureEnergy=.6*b.currentMaxEnergy;
  return {w,b,p,q};
}
test('extra work consumes real material and energy on one site and persists through a resumed replay',async t=>{
  const a=await aging(t),b=await aging(t),c=await aging(t);
  const trial={id:a.b.id,locus:a.p.policyOrigin,mode:'inherited',ticks:14,parallel:false,record:true};
  for(let i=0;i<trial.ticks;i++)a.w.step();
  const own=await siteTrial(b.w,trial),neutral=await siteTrial(c.w,{...trial,mode:'base'});
  assert.equal(await digest(a.w),await digest(b.w));
  assert.deepEqual(own.opening,neutral.opening);
  assert.equal(c.p.renewalBias,1);
  const index=own.clip.fields.indexOf('expression');
  assert.equal(own.clip.frames[0].cells[0][index],1);
  assert.equal(neutral.clip.frames[0].cells[0][index],.5);
  assert.equal(Object.hasOwn(c.w.state.spatialGrid,'observeRecycling'),false);
  assert.ok(a.p.renewedTicks>c.p.renewedTicks&&c.p.renewedTicks>0);
  assert.ok(a.p.reclaim<c.p.reclaim);
  assert.ok(a.b.energyCostFromRenewal>c.b.energyCostFromRenewal);
  assert.equal(a.q.renewedTicks,undefined);
  Object.assign(a.q,{renewedTicks:1e-10,renewalStep:1e-10});
  assert.equal(validRenewal(a.b,rules),false);
  Object.assign(a.q,{renewedTicks:undefined,renewalStep:undefined});
  assert.ok(validRenewal(a.b,rules));
  const back=await loadStream(saveStream(a.w),undefined,{gpu:false});
  t.after(()=>back.dispose());
  for(let i=0;i<6;i++){a.w.step();back.step()}
  assert.equal(await digest(a.w),await digest(back));
  assert.ok(a.b.massPoints.includes(a.p));
  assert.ok(!a.b.massPoints.includes(a.q));
  assert.equal(Object.hasOwn(b.w.state.spatialGrid,'renewalTrial'),false);
  await assert.rejects(studyRenewal(a.w,{mode:'ordinary',ticks:1,parallel:false}),/Equal baseline/);
});

test('the finder requires measured work beyond the base setting and follows seeks and reused proxies',async t=>{
  const {w,b}=await aging(t);
  const dir=await mkdtemp(join(tmpdir(),'renewal-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'renewal.ngv'),writer=await openReviewWriter(file);
  t.after(()=>writer.abort());
  const empty=packView(w).packet;
  assert.equal(find(w).count,0);
  await writer.capture(w);
  while(w.tick<14)w.step();
  await writer.capture(w);await writer.finish();
  const {packet}=packView(w);
  assert.deepEqual(packet.extraRenewals,[w.population.indexOf(b)]);
  const display=unpackDisplay(empty);
  for(const v of [w,unpackRecording(packet),unpackDisplay(packet,display)]){
    assert.equal(find(v).count,1);
    assert.equal(find(v).body.id,b.id);
  }
  assert.equal(find(unpackDisplay(empty,display)).count,0);
  const movie=await openReview(new Blob([await readFile(file)]));
  for(const i of [1,0,1]){
    const {view,detail}=await movie.frame(i);
    assert.equal(find(view).count,i);
    assert.ok(view.population.every(b=>!b.shape));
    assert.equal((await detail(b.id)).development.membrane.basal.renewal.biases[0],1);
  }
  for(const extraRenewals of [[0,0],[-1],['0'],null,[1,0],[w.population.length]])
    assert.throws(()=>unpackRecording({...packet,extraRenewals}),/Invalid local renewal/);
});

test('the inspector distinguishes paid work from a cell that has exceeded even the base survival bound',async()=>{
  const {wearPanel}=await import('../../sim-server/public/observatory/renewalView.mjs');
  const row={index:2,age:5234,life:4736,base:.3830363492053002,strength:.516,delayed:660.1757};
  assert.match(wearPanel(row,'Chloroplast'),/would already have expired/);
  assert.doesNotMatch(wearPanel({...row,age:5100,delayed:500},'Chloroplast'),/would already have expired/);
});
