import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { digest } from '../../scripts/replay-world.mjs';
import { openReviewWriter } from '../../scripts/review-writer.mjs';
import { RESPONSE_RULES, RESPONSE_FIELDS, validResponse } from '../../sim-server/public/full-sim/js/classes/membraneResponse.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const values=p=>RESPONSE_FIELDS.map(k=>p[k]);
const present=p=>RESPONSE_FIELDS.some(k=>Object.hasOwn(p,k));
const earlier=RESPONSE_RULES-1;
async function basin(t,rules=RESPONSE_RULES){
  const w=await createBasin({seed:11,scale:1,habitat:'archipelago',rules,gpu:false,controller:'adaptive'});
  t.after(()=>w.dispose());
  return w;
}
async function restore(t,w){
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  return copy;
}

for(const rules of [earlier,RESPONSE_RULES])test('surface layout and checkpoint identity at tick zero, rules '+rules,async t=>{
  const w=await basin(t,rules);
  const checkSite=rules===earlier?p=>!present(p):validResponse;
  for(const b of w.population){
    assert.ok(b.blueprintPoints.every(checkSite) && b.massPoints.every(checkSite));
    assert.deepEqual(b.massPoints.map(values),b.blueprintPoints.map(values));
  }
  const copy=await restore(t,w);
  assert.equal(copy.tick,0);
  assert.equal(copy.rules,rules);
  assert.equal(await digest(copy),await digest(w));
  const b=w.living.get(4),bytes=encodeBody(b);
  for(const header of [undefined,rules]){
    const restored=decodeBody(bytes,w.state,header);
    assert.deepEqual(encodeBody(restored),bytes);
  }
  assert.throws(()=>decodeBody(bytes,w.state,rules===earlier?RESPONSE_RULES:earlier),/Invalid/);
  if(rules===earlier){
    const detail=inspectView(w,b.id);
    assert.ok(detail.development.claspSites.every(p=>!present(p)));
    const view=unpackDisplay(packView(w,b.id).packet);
    Object.assign(detail.development.claspSites[0],{poreBias:0,washBias:0});
    assert.throws(()=>applyViewDetail(view,detail),/Invalid clasp/);
    delete detail.development.claspSites;
    applyViewDetail(view,detail);
    assert.equal(view.development.claspSites,undefined);
  }
});

test('signed membrane alleles stay on complete sites and match the current material locus',async t=>{
  const w=await basin(t),b=w.living.get(4);
  const p=b.massPoints[2],site=b.blueprintPoints.find(q=>q.policyLocus===p.policyOrigin);
  assert.ok(site);
  const read=rules=>decodeBody(encodeBody(b),w.state,rules);
  const reject=()=>{
    for(const rules of [undefined,RESPONSE_RULES])assert.throws(()=>read(rules),/Invalid/);
  };
  for(const target of [p,site])Object.assign(target,{poreBias:-1,washBias:1});
  assert.deepEqual(values(read().massPoints[2]),[-1,1]);
  for(const k of RESPONSE_FIELDS){
    const saved=p[k];
    p[k]=0;reject();p[k]=saved;
    delete site[k];reject();site[k]=saved;
    for(const x of [-1.001,1.001,null,'0',true,undefined]){
      p[k]=site[k]=x;
      reject();
    }
    p[k]=site[k]=saved;
    b.surfaceGenes[k]=0;reject();delete b.surfaceGenes[k];
  }
  for(const k of RESPONSE_FIELDS)delete p[k];
  reject();
});

test('a mid-growth specimen preserves the active tip and pending buds without a germline slot',async t=>{
  const w=await basin(t),b=w.population[1];
  for(const p of [...b.massPoints,...b.blueprintPoints])Object.assign(p,{poreBias:.82,washBias:-.48});
  const op=b.growthGenome.growthProgram.find(g=>g.op==='GROW');
  Object.assign(b.growthGenome,{
    growthStages:[],growthProgram:[op],growthChancePerTick:1,
    growthPlan:{symmetryMode:'bilateral',symmetryCoupling:1,appendageBias:1,
      branchDepthCap:3,bend:0,extension:1,taper:.94,continuation:1},
    nodesPerGrowthWeights:[{count:3,weight:1}],
    distanceRangeWeights:[{min:6,max:9,key:'near',weight:1}],
    edgeTypeWeights:[{weight:1,type:'soft'}],
  });
  b.creatureEnergy=b.currentMaxEnergy;
  b.growthCooldownRemaining=0;
  for(const s of b.springs){s.isRigid=false;s.contractility=.16}
  assert.ok(withRandomSource(mulberry32(14),()=>b._attemptGrowthStep(DT)));
  const read=()=>decodeBody(encodeBody(b),w.state,RESPONSE_RULES);
  const {active,pending}=read().maturation;
  assert.ok(pending.length);
  for(const item of [active,...pending])assert.deepEqual(values(item.point),[.82,-.48]);
  delete b.maturation.pending[0].point.washBias;
  assert.throws(read,/Invalid/);
});

test('a pollen snapshot must match the donor and a dormant seed retains the fertilized plan',async t=>{
  const w=await basin(t);
  w.controls.mutation=0;
  for(const id of [7,3]){
    const b=w.living.get(id);
    Object.assign(b.dispersalGenes,{affinity:.3,allocation:Number(id===7),mobilization:1});
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=Math.floor(.65*b.effectiveReproductionCooldown);
  }
  w.step();
  const [m]=w.dispersal.motes;
  assert.equal(m.kind,'pollen');
  Object.assign(m,{...w.living.get(3).massPoints[1].pos,vx:0,vy:0});
  const bytes=encodeGamete(m.donor),plan=m.donor.genome.blueprintPoints;
  assert.ok(plan.every(validResponse));
  for(const rules of [undefined,RESPONSE_RULES]){
    const cold=decodeGamete(bytes,rules);
    assert.deepEqual(cold.genome.blueprintPoints.map(values),plan.map(values));
  }
  assert.throws(()=>decodeGamete(bytes,earlier),/Invalid/);
  for(const k of RESPONSE_FIELDS){
    const prior=plan[0][k];
    plan[0][k]=prior===0?-.8:0;
    await assert.rejects(restore(t,w),/Invalid/);
    plan[0][k]=prior;
    m[k]=0;
    await assert.rejects(restore(t,w),/Invalid/);
    delete m[k];
  }
  const replay=await restore(t,w);
  w.step();replay.step();
  assert.equal(await digest(w),await digest(replay));
  const [seed]=w.dispersal.motes;
  assert.equal(seed.kind,'seed');
  const copy=await restore(t,w);
  assert.equal(await digest(copy),await digest(w));
  const embryo=copy.dispersal.motes[0].embryo;
  assert.ok(embryo.blueprintPoints.every(validResponse));
  assert.deepEqual(embryo.massPoints.map(values),seed.embryo.blueprintPoints.map(values));
  delete embryo.massPoints[0].poreBias;
  await assert.rejects(restore(t,copy),/Invalid/);
});

test('malformed membrane detail is rejected before changing the selected inspector or decoding a mesh',async t=>{
  const w=await basin(t),id=7;
  const {packet}=packView(w,id),view=unpackRecording(packet),original=view.development;
  assert.deepEqual(original.claspSites.map(values),w.living.get(id).massPoints.map(values));
  for(const change of [
    d=>delete d.claspSites,d=>d.claspSites.pop(),d=>delete d.claspSites[0],
    d=>delete d.claspSites[0].washBias,d=>delete d.claspSites[0].adhesion,
    d=>d.claspSites[0].poreBias=1.01,d=>d.claspSites[0].poreBias=null,
    d=>d.claspSites[0].washBias=NaN,d=>d.claspSites[0].washBias=-Infinity,
  ]){
    const detail=structuredClone(packet.detail);
    change(detail.development);
    assert.throws(()=>applyViewDetail(view,detail),/Invalid clasp/);
    assert.equal(view.development,original);
    assert.throws(()=>unpackDisplay({...packet,detail}),/Invalid clasp/);
  }
  assert.ok(view.population.every(b=>!b.shape));
});

test('a malformed recorded response fails on selection while earlier frames remain seekable',async t=>{
  const w=await basin(t),id=4;
  const dir=await mkdtemp(fileURLToPath(new URL('./.gradient-replay-',import.meta.url)));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'world.ngv'),writer=await openReviewWriter(path);
  t.after(()=>writer.abort());
  const expected=w.living.get(id).massPoints.map(values);
  await writer.capture(w);
  w.step();
  const {packet}=packView(w,null,undefined,{exactGeometry:true});
  await writer.capture({
    tick:w.tick,snapshot:()=>packet,
    inspectGroup:(start,end)=>w.population.slice(start,end).map(b=>{
      const data=inspectView(w,b.id);
      if(b.id===id)delete data.development.claspSites[0].washBias;
      return data;
    }),
  });
  await writer.finish();
  const movie=await openReview(new Blob([await readFile(path)]));
  const bad=await movie.frame(1);
  await assert.rejects(bad.detail(id),/Invalid or incomplete/);
  assert.ok((await bad.detail(7)).development.claspSites.every(validResponse));
  const good=await movie.frame(0);
  applyViewDetail(good.view,await good.detail(id));
  assert.deepEqual(good.view.development.claspSites.map(values),expected);
  assert.ok(good.view.population.every(b=>!b.shape));
});
