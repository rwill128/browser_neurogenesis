import test from 'node:test';
import {main,verifyCase} from '../../scripts/replay-fang-angle.mjs';
import assert from 'node:assert/strict';
import {FangPass} from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import {runAngleTrial} from '../../scripts/fang-angle-trial.mjs';
import {summarize} from '../../scripts/fang-angle-report.mjs';
const cfg={EVOLUTION_RULES:168,WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,PREDATOR_RADIUS_GENE_MAX:10,
  ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0};
const native=-1.630658624459876,foreign=-1.4622718516261113;
function make(id,fAngle,y){
 const point=(x,y,radius=1,nodeType=1)=>({pos:{x,y},prevPos:{x,y},radius,nodeType,localReserve:20,linkCount:1,predatorRadiusGene:5,
   invMass:1,shell:0,thorn:false,fangExtension:1,fangAngle:0,policyOrigin:'locus/'+id+'/'+x});
 const p=point(70,y,2,0);p.prevPos.y+=.2;p.policyOrigin='locus/491/4';p.fangAngle=fAngle;
 const base=point(66,y,2),target=point(70,y-4,1,6);
 const massPoints=[base,point(61,y),point(57,y),target,p];
 return {id,massPoints,springs:[{p1:p,p2:base,stiffness:160}],creatureEnergy:100,currentMaxEnergy:500,
   blueprintPoints:[{policyLocus:p.policyOrigin,fangAngle:fAngle}],observation:{tick:0,regionId:2,offspring:0},
   energyGainedFromPhotosynthesis:0,energyGainedFromPredation:0,energyGainedFromEating:0,
   surfaceGenes:{mucus:.8,hardness:1,coat:0,bias:0,resistance:0,toxin:0},energyCostFromBaseNodes:0,
   _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:x=>x};
}
function fixture(mode){
 const a=make(5035,native,80),ref=make(7836,foreign,170),p=a.massPoints[4];
 const grid={surfaceTick:18000},stats={seedContacts:0,matchedContacts:0,fangSeedIntake:0};
 const kernel=new FangPass(),population=[a,ref];
 if(mode==='foreign'){
   a.massPoints[3].pos.x=20;
   ref.massPoints[2].pos={x:70,y:76};ref.massPoints[2].prevPos={x:70,y:76};
 }
 const m={kind:'seed',journey:[17700,0,0,17800],embryo:{parentBodyId:a.id,pollenParentId:ref.id,creatureEnergy:50}};
 const w={seed:1338,rules:168,tick:18000,population,living:new Map(population.map(b=>[b.id,b])),state:{spatialGrid:grid,nextSoftBodyId:8300},
  dispersal:{motes:[m],stats,meals:{jaws:true,touch(){
   if(mode==='seed'){
    stats.seedContacts++;stats.matchedContacts++;stats.fangSeedIntake+=.5;
    a.observation.fangSeedIntake=.5;a.observation.seedIntake=.5;
    m.embryo.creatureEnergy-=.5;a.creatureEnergy+=.5;a.energyGainedFromEating+=.5;
   }
  }}},
  step(){
    this.tick++;grid.surfaceTick++;
    assert.equal(p.fangAngle,native);assert.equal(a.blueprintPoints[0].fangAngle,native);
    w.dispersal.meals.touch(a,p);
    if(this.tick===18002&&mode==='loss'){p.detached=true;a.massPoints.pop();a.springs=[]}
    const hooked=grid.omitFangFriction;
    if(mode==='error')grid.omitFangFriction=()=>{throw Error('mock failure')};
    try{kernel.finish(population,cfg,grid)}finally{if(mode==='error')grid.omitFangFriction=hooked}
    assert.equal(p.fangAngle,native);assert.equal(a.blueprintPoints[0].fangAngle,native);
    if(mode==='death')this.living.delete(a.id);
    if(mode==='birth'){
      const id=w.state.nextSoftBodyId++;
      w.living.set(id,{id,observation:{tick:w.tick,parent:5035,donor:null},blueprintPoints:a.blueprintPoints});
      a.observation.offspring++;
    }
   }};
 return {w,a,p,grid};
}
const run=(w,arm='original',ticks=1)=>runAngleTrial(w,{arm,ticks,parallel:false});
for(const [arm,angle] of [['original',native],['plus',native+.4],['minus',native-.4],['observed',foreign]]){
 test('only the expression in contact changes for '+arm,async()=>{
  const {w,p,grid}=fixture('birth'),old=FangPass.prototype.finish;
  const trace=await run(w,arm);
  const d=summarize(trace);
  assert.equal(d.radians,angle);assert.equal(d.applied,1);assert.equal(d.reproduction.admissions,1);
  assert.equal(trace.frames[1].pass.angle,angle);
  assert.equal(trace.summary.offspring[0].inherited[0].angle,native);
  assert.equal(trace.frames[1].pass.uy,Math.sin(angle));
  assert.equal(p.fangAngle,native);assert.strictEqual(FangPass.prototype.finish,old);
  assert.deepEqual(Object.keys(grid),['surfaceTick']);
 });
}
test('self and prey transfers remain disjoint, observer is passive',async()=>{
 for(const mode of ['foreign','self']){
  const normal=fixture(mode),watched=fixture(mode);
  normal.w.step();
  const d=summarize(await run(watched.w));
  assert.equal(JSON.stringify(normal.w.population),JSON.stringify(watched.w.population));
  assert.equal(d.self.loaded,+ (mode==='self'));assert.equal(d.prey.loaded,+ (mode==='foreign'));
  assert.equal(d.self.positive,+ (mode==='self'));assert.equal(d.prey.positive,+ (mode==='foreign'));
  assert(Math.abs(d.body.residual)<1e-7);
 }
});
test('seed, pending parentage, and removal',async()=>{
 const seed=await run(fixture('seed').w),d=summarize(seed);
 assert.equal(d.fangSeeds.paid,.5);assert.equal(d.reproduction.pendingBefore,1);
 assert.equal(seed.seeds[0].draws[0].bearer,5035);
 const loss=summarize(await run(fixture('loss').w,'minus',3));
 assert.equal(loss.applied,1);assert.equal(loss.tissueLost,18002);
});
test('a loaded contact can precede removal in the same tick',async()=>{
  const d=summarize(await run(fixture('death').w));
  assert.equal(d.death,18001);
  assert.equal(d.applied,1);
  assert.equal(d.self.positive,1);
  assert.equal(d.body.closing,null);
  assert.equal(d.body.residual,null);
});
test('cleanup runs on an exception in contact',async()=>{
 const {w,p,grid}=fixture('error'),old=FangPass.prototype.finish;
 await assert.rejects(run(w,'observed'),/mock failure/);
 assert.equal(p.fangAngle,native);assert.strictEqual(FangPass.prototype.finish,old);
 assert.deepEqual(Object.keys(grid),['surfaceTick']);
});

test('the reference must be the same material, with an unambiguous inherited allele',async()=>{
  const {w}=fixture('self');
  const source=w.living.get(7836);
  source.blueprintPoints.push({...source.blueprintPoints[0]});
  await assert.rejects(run(w,'observed'),/missing material/);
  await assert.rejects(run(w,'discard'),/treatment/);
  assert.equal(w.tick,18000);
});

test('foreign credit and the original grid listener both receive a positive strike',async()=>{
  const {w,grid}=fixture('foreign');
  const audit=[];
  function prior(a,b,p,q,amount){audit.push([a.id,b.id,amount])}
  Object.defineProperty(grid,'observePartnerWound',{value:prior,configurable:true});
  const desc=Object.getOwnPropertyDescriptor(grid,'observePartnerWound');
  const d=summarize(await run(w));
  assert.deepEqual(audit,[[5035,7836,d.prey.paid]]);
  assert.deepEqual(Object.getOwnPropertyDescriptor(grid,'observePartnerWound'),desc);
});

test('report rejects mismatched receipts, clocks and per-frame expression',async()=>{
  const d=JSON.parse(JSON.stringify(await run(fixture('seed').w)));
  assert.equal(summarize(d).self.loaded,1);
  for(const tamper of [
    r=>r.frames[1].pass.angle+=.01,
    r=>r.frames[0].tick++,
    r=>r.seeds[0].draws[0].removed+=1,
    r=>r.contacts[0].target=99999,
    r=>r.contacts.push({...r.contacts[0]}),
    r=>r.contacts[0].paid*=.5,
    r=>r.summary.ledger.charged+=.01,
    r=>r.summary.ledger.residual+=.01,
  ]){
    const copy=structuredClone(d);
    tamper(copy);
    assert.throws(()=>summarize(copy));
  }
});

test('known archive and ordinary fingerprints are checked without local run files',()=>{
  const meta={arm:'original',seed:1338,rules:168,scale:12,workers:3,backend:'WebGPU',from:18000,to:18375,
    input:{bytes:190785108,sha256:'2966f12469b5499be2ad4631d93c9221ff24be488b63a329861f8fc767445229'},
    endpoint:{bytes:191509242,sha256:'9d80d8d9bb262eff1da95de30fa2e27d7b59330cd5cee9bd0c73a31abb06786e'}};
  const result={arm:'original',from:18000,to:18375,self:{contacts:375,positive:205,paid:474.3352131348013}};
  verifyCase('original',meta,result);
  assert.throws(()=>verifyCase('observed',meta,result));
  assert.throws(()=>verifyCase('original',{...meta,to:18376},result));
  assert.throws(()=>verifyCase('original',{...meta,input:meta.endpoint},result));
  assert.throws(()=>verifyCase('original',{...meta,endpoint:meta.input},result));
  assert.throws(()=>verifyCase('original',meta,{...result,self:{...result.self,positive:204}}));
});

test('the CLI rejects unknown arms, bad horizons and malformed offline requests before opening a driver',async()=>{
  for(const args of [['file','dir','bad'],['file','dir','all','0'],['file','dir','all','1.1'],['--report','dir','all']])
    await assert.rejects(main(args),/SOURCE/);
});
