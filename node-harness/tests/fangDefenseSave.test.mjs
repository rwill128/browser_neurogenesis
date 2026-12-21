import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../scripts/replay-world.mjs';
import { DEFENSE_RULES, FANG_GENES, FANG_POINT_FIELDS } from '../../sim-server/public/full-sim/js/classes/fangDefense.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { MassPoint } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { senescenceScale } from '../../sim-server/public/full-sim/js/classes/senescence.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody, decodeGamete, encodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function world(t,rules=DEFENSE_RULES){
  const w=await createBasin({rules,seed:11,scale:1,habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  return w;
}

async function restore(t,w) {
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  return copy;
}

test('independent defense and retraction channels preserve all earlier founder draws and replay',async t=>{
  const old=await world(t,152),w=await world(t);
  assert.equal(old.checkpoint.rng.getState(),w.checkpoint.rng.getState());
  for(const b of w.population){
    const {toxin,resistance,retraction,...other}=b.surfaceGenes;
    assert.deepEqual(other,old.living.get(b.id).surfaceGenes);
    const values=[toxin,resistance,retraction];
    assert.ok(values.every(v=>v>=0&&v<=1));
    assert.equal(new Set(values).size,3);
    for(const key of FANG_GENES) assert.equal(b.exportBlueprint().surfaceGenes[key],b.surfaceGenes[key]);
  }
  old.step();
  const copy=await restore(t,old);
  old.step();copy.step();
  assert.equal(await digest(copy),await digest(old));
  const b=old.living.get(4);
  b.massPoints[2].toxinLoad=0;
  for(const rules of [undefined,152])assert.throws(()=>decodeBody(encodeBody(b),old.state,rules),/Invalid/);
});

test('each defense can segregate and mutate independently through both actual birth channels',async t=>{
  const w=await world(t),[parent,donor]=w.population,draws=organismDraws(w.seed);
  for(const key of FANG_GENES){parent.surfaceGenes[key]=0;donor.surfaceGenes[key]=1}
  const combinations=new Set();
  for(const [channel,mate] of [[draws.reproduce,null],[draws.fertilize,donor]]){
    for(let tick=0;tick<80;tick++){
      const draw=channel(4,tick), expected={}, alleles=[];
      for(const key of FANG_GENES){
        const r=draw[key];
        const side=mate&&r()<.5?1:0;
        alleles.push(side);
        expected[key]=Math.max(0,Math.min(1,side+(r()-r())*.09*w.controls.mutation/100));
      }
      if(mate)combinations.add(alleles.join(''));
      const child={};
      w.dispersal.inherit(child,parent,mate,channel(4,tick));
      for(const key of FANG_GENES)assert.ok(Math.abs(child.surfaceGenes[key]-expected[key])<1e-12);
    }
  }
  assert.equal(combinations.size,8);
});

const scars={fangExtension:.3,edgeWear:.41,rootStrain:.23,toxinLoad:.5,selfWound:23.8,toxinStock:.4};
test('a scarred fang and charged tissue persist across a full restore, with no injury at birth',async t=>{
  const w=await world(t),b=w.living.get(4),p=b.massPoints[2];
  assert.equal(p.nodeType,N.PREDATOR);
  b.surfaceGenes.toxin=1;
  Object.assign(p,scars);
  w.controls.mutation=0;
  w.state.nutrientField.fill(1); w.state.lightField.fill(1);
  for(const b of w.population){
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.creatureEnergy=b.currentMaxEnergy;
    b.canReproduce=true;
  }
  const copy=await restore(t,w);
  for(const key of FANG_POINT_FIELDS)assert.equal(copy.living.get(4).massPoints[2][key],scars[key]);
  w.step();copy.step();
  assert.equal(await digest(copy),await digest(w));
  const child=w.population.find(c=>c.parentBodyId===4&&c.pollenParentId==null);
  assert.ok(child);
  for(const key of FANG_GENES)assert.equal(child.surfaceGenes[key],b.surfaceGenes[key]);
  for(const p of child.massPoints)for(const key of FANG_POINT_FIELDS)assert.equal(p[key],undefined);
});

test('archive fields require correct rules, ownership, physical capacity and tissue role',async t=>{
  const w=await world(t),b=w.living.get(4),g=b.surfaceGenes,p=b.massPoints[2];
  const read=rules=>decodeBody(encodeBody(b),w.state,rules);
  const other=b.massPoints.find(q=>q.nodeType!==N.PREDATOR);
  g.toxin=1;
  Object.assign(p,scars);
  assert.throws(()=>read(152),/Invalid/);
  assert.equal(read().massPoints[2].rootStrain,scars.rootStrain);
  for(const key of FANG_GENES){
    const value=g[key];
    for(const bad of [-1,1.1,'1',NaN]){g[key]=bad;assert.throws(()=>read(),/Invalid/)}
    delete g[key];assert.throws(()=>read(153),/Invalid/);g[key]=value;
  }
  for(const key of FANG_POINT_FIELDS){
    for(const bad of [-.001,NaN,'1',Infinity,...(key==='selfWound'?[]:[1.01])]){
      p[key]=bad;assert.throws(()=>read(),/Invalid/);
    }
    p[key]=scars[key];
    b.blueprintPoints[0][key]=0;
    assert.throws(()=>read(),/Invalid/);
    delete b.blueprintPoints[0][key];
    if(!['toxinStock','selfWound'].includes(key)){
      other[key]=0;
      assert.throws(()=>read(),/Invalid/);
      other[key]=undefined;
    }
  }
  g.toxin=.45;
  assert.throws(()=>read(),/Invalid/);
  g.toxin=1;
  other.toxinStock=.8; other.selfWound=4.5;
  assert.equal(read(153).massPoints[2].selfWound,23.8);
});

test('a shed emitter retained as a bud support and growth axis resumes without reviving it',async t=>{
  // R153, seed 1322 at tick 9000. The last aging step pushed #256's
  // emitter past expiry while a pending branch still referred to it.
  const w=await world(t), b=w.living.get(4), old=new MassPoint(3,4);
  Object.assign(b.surfaceGenes,{toxin:.5818596910238265,renewal:.7,recycling:.5});
  b.energyCostFromRenewal=.25;
  b.energyCostFromBaseNodes=1;
  Object.assign(old,{nodeType:N.EMITTER,ageTicks:5565,maxAgeTicks:4896,renewedTicks:668.5719468350344,
    renewalStep:.1,toxinStock:.30309948503971085,detached:true});
  old.senescenceScale=senescenceScale(old.ageTicks-old.renewedTicks,old.maxAgeTicks);
  const bud=(anchor,axis)=>{
    const point=new MassPoint(8,6);
    return {point,links:[new Spring(anchor,point,100,.5,5)],axis,along:5,across:0};
  };
  const first=bud(old,b.massPoints[0]), second=bud(first.point,old);
  b.maturation={active:null,pending:[first,second],perCell:3,waiting:0};
  const copy=await restore(t,w), restored=copy.living.get(4), [one,two]=restored.maturation.pending;
  assert.equal(one.links[0].p1,two.axis);
  assert.equal(two.axis.toxinStock,old.toxinStock);
  assert.equal(two.axis.renewedTicks,old.renewedTicks);
  assert.equal(restored.massPoints.includes(two.axis),false);
  assert.deepEqual(encodeBody(restored),encodeBody(b));
  const read=()=>decodeBody(encodeBody(b),w.state,153);
  for(const [key,bad] of [['detached',false],['renewalStep',4],['toxinStock',.9],['ageTicks',5566]]){
    const good=old[key]; old[key]=bad;
    assert.throws(read,/Invalid/);
    old[key]=good;
  }
  // A bud cannot use its own address as a history-bearing support.
  first.point.detached=true; first.point.toxinStock=.1;
  assert.throws(read,/Invalid/);
  first.point.toxinStock=undefined; delete first.point.detached;
  w.step();copy.step();
  assert.equal(restored.maturation,null);
  assert.equal(await digest(copy),await digest(w));
});

test('cold pollen and seeds carry recipes alone, and reject contamination or false donor alleles',async t=>{
  const w=await world(t);
  w.controls.mutation=0;
  for (const id of [7,3]){
    const b=w.living.get(id);
    for(const key of FANG_GENES)b.surfaceGenes[key]=Number(id===7);
    Object.assign(b.dispersalGenes,{affinity:.3,allocation:Number(id===7),mobilization:1});
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=Math.floor(.65*b.effectiveReproductionCooldown);
  }
  w.step();
  const [m]=w.dispersal.motes;
  assert.equal(m.kind,'pollen');
  Object.assign(m,{...w.living.get(3).massPoints[1].pos,vx:0,vy:0});
  const genes=m.donor.genome.surfaceGenes, unpack=rules=>decodeGamete(encodeGamete(m.donor),rules);
  for(const key of FANG_GENES)assert.equal(unpack().genome.surfaceGenes[key],1);
  assert.throws(()=>unpack(152),/Invalid/);
  genes.resistance=.5;
  await assert.rejects(restore(t,w),/Invalid/);
  genes.resistance=1;
  m.donor.genome.toxinLoad=0;
  assert.throws(()=>unpack(),/Invalid/);
  delete m.donor.genome.toxinLoad;
  const copy=await restore(t,w);
  w.step();copy.step();
  assert.equal(await digest(copy),await digest(w));
  const [seed]=w.dispersal.motes;
  assert.equal(seed.kind,'seed');
  for(const p of seed.embryo.massPoints)for(const key of FANG_POINT_FIELDS)assert.equal(p[key],undefined);
  seed.embryo.massPoints[0].selfWound=0;
  await assert.rejects(restore(t,w),/Invalid/);
  seed.embryo.massPoints[0].selfWound=undefined;
  const saved=await restore(t,copy);
  for(const v of [w,saved]){
    Object.assign(v.dispersal.motes[0],{x:165,y:315,vx:0,vy:0,readyAt:0,settleAt:0,leaving:null});
    v.state.lightField.fill(1);v.state.nutrientField.fill(1);
    v.step();
    const child=v.population.at(-1);
    assert.deepEqual([child.parentBodyId,child.pollenParentId],[3,7]);
    for(const key of FANG_GENES)assert.equal(child.surfaceGenes[key],seed.embryo.surfaceGenes[key]);
  }
  assert.equal(await digest(saved),await digest(w));
});
