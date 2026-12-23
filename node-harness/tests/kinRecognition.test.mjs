import test from 'node:test';
import assert from 'node:assert/strict';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {FangPass} from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import {kinReason,lastSpared} from '../../sim-server/public/full-sim/js/engine/kinRecognition.mjs';
import {seedMeals} from '../../sim-server/public/observatory/seedFeeding.mjs';
import {dormantSeeds} from '../../sim-server/public/observatory/seed-state.mjs';

const config={WORLD_WIDTH:600,WORLD_HEIGHT:432,GRID_CELL_SIZE:24,GRID_COLS:25,GRID_ROWS:18,
  ENERGY_PER_PARTICLE:30,PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:2,
  ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0,EVOLUTION_RULES:192};
const surface={hardness:.2,fringe:.25,mucus:.4,toxin:0,resistance:.5,sensitivity:.5,chemoreception:.2,renewal:.6};
const cell=(x,y=40)=>({pos:{x,y},prevPos:{x,y},radius:1,nodeType:N.EATER,
  invMass:1,mass:1,localReserve:20,linkCount:1});
function animal(id,...massPoints){
  return {id,massPoints,springs:[],surfaceGenes:{...surface,hardness:id ? .8 : .2},
    creatureEnergy:20*massPoints.length,currentMaxEnergy:100,energyGainedFromEating:0,
    energyGainedFromPredation:0,energyCostFromPredatorNodes:0,
    _getDyeEcologyStateAtBodyCenter(){},_resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
}
function pair({spare=true,rules=192,child=true}={}){
  const fang=Object.assign(cell(599),{nodeType:N.PREDATOR,radius:2,predatorRadiusGene:5,fangExtension:1,spareKin:spare});
  fang.prevPos.x-=.2;
  const base=cell(595),body=animal(0,fang,base),target=cell(3.2),other=animal(2,target);
  body.springs.push({p1:fang,p2:base,stiffness:160,restLength:4});
  if(child)other.parentBodyId=0;
  const grid={surfaceTick:12},pass=new FangPass();
  const run=(population=[body,other])=>pass.finish(population,{...config,EVOLUTION_RULES:rules},grid);
  return {body,other,target,fang,grid,run};
}

test('close kin include either parent and shared pollen, regardless of role or inherited appearance',()=>{
  const a={id:0,parentBodyId:null},b={id:1,parentBodyId:0,pollenParentId:12};
  assert.equal(kinReason(a,b),'child');
  assert.equal(kinReason(b,a),'parent');
  assert.equal(kinReason({id:12},b),'child');
  assert.equal(kinReason(b,{id:3,parentBodyId:12}),'sibling');
  assert.equal(kinReason(b,{id:3,pollenParentId:0}),'sibling');
  assert.equal(kinReason(b,b),'self');
  assert.equal(kinReason(a,{id:2,parentBodyId:null}),undefined);
  assert.equal(kinReason({id:-1,parentBodyId:-1},{id:-1,parentBodyId:-1}),undefined);
});

test('similarity follows inherited surface traits and ignores appearance, current armor and founder labels',()=>{
  const {body,other,target}=pair({child:false});
  body.lineageRootId=other.lineageRootId=0;
  assert.equal(kinReason(body,other),undefined);
  other.lineageRootId=82;
  other.surfaceGenes={...surface,hardness:.23,fringe:.2};
  target.shell=1;
  assert.equal(kinReason(body,other),'similar');
  assert.equal(kinReason(other,body),'similar');
  other.surfaceGenes.toxin=.9;
  assert.equal(kinReason(body,other),undefined);
  delete other.surfaceGenes.toxin;
  assert.equal(kinReason(body,other),undefined);
});

test('the attacking fang alone can give up a real family meal across a seam, beginning with R192',()=>{
  for(const options of [{},{rules:191},{child:false},{spare:false}]){
    const {body,other,target,fang,run}=pair(options);
    target.spareKin=true;
    run();
    if(Object.keys(options).length){
      assert.ok(body.energyGainedFromPredation>0 && other.creatureEnergy<20);
      assert.equal(lastSpared(fang),undefined);
    }else{
      assert.equal(body.creatureEnergy,40);
      assert.equal(other.creatureEnergy,20);
      assert.equal(body.energyGainedFromPredation,0);
      assert.deepEqual(lastSpared(fang),{tick:12,id:2,reason:'child'});
      assert.equal(target.selfWound,undefined);
    }
  }
});

test('a child still screens a stranger, and an occupied protected tooth releases before pulling',()=>{
  const {body,other,fang,target,run}=pair();
  const stranger=animal(3,cell(3.8));
  target.policyOrigin='locus/0';
  fang.embedded={id:other.id,site:target.policyOrigin,depth:.5};
  run([stranger,body,other]);
  assert.equal(fang.embedded,undefined);
  run([body,other,stranger]);
  assert.equal(body.energyGainedFromPredation,0);
  assert.equal(stranger.creatureEnergy,20);
  run([body,stranger]);
  assert.ok(body.energyGainedFromPredation>0);
});

test('one parent can have opposite responses on two fangs touching the same child',()=>{
  for(const flip of [false,true]){
    const {body,fang,other,grid,run}=pair();
    const second=structuredClone(fang),base=cell(595,50);
    second.spareKin=false;
    second.pos.y=second.prevPos.y=50;
    body.massPoints.push(second,base);
    body.springs.push({p1:second,p2:base,stiffness:160,restLength:4});
    body.creatureEnergy=80;
    other.massPoints.push(cell(3.2,50));
    other.creatureEnergy=40;
    if(flip)grid.flipKinAt=second;
    const paid=[];
    grid.observeExchange=(a,b,n,p)=>paid.push(p);
    run();
    assert.equal(lastSpared(fang).reason,'child');
    assert.equal(lastSpared(second)?.reason,flip?'child':undefined);
    assert.equal(second.spareKin,false);
    assert.equal(paid.length,flip?0:1);
    if(!flip)assert.equal(paid[0],second);
  }
});

test('the switch also spares folded tissue and does not disable passive thorns',()=>{
  for(const spare of [false,true]){
    const {body,fang,run}=pair({spare});
    const folded=cell(603.2);
    body.massPoints.push(folded);
    body.creatureEnergy+=20;
    run([body]);
    assert.equal(!!folded.selfWound,!spare);
    assert.equal(lastSpared(fang)?.reason,spare?'self':undefined);
  }
  const {fang,other,run}=pair();
  fang.thorn=true;
  run();
  assert.equal(lastSpared(fang),undefined);
  assert.ok(other.creatureEnergy<20);
});

test('the first surface can be a protected filter or the center of a long joint',()=>{
  for(const web of [false,true])for(const spare of [false,true]){
    const {body,other,fang,run}=pair({spare});
    const a=cell(2.6,32),b=cell(2.6,48);
    other.massPoints=[a,b];
    other.creatureEnergy=40;
    const edge={p1:a,p2:b,girth:.35,stiffness:160,restLength:16};
    if(web)other.filterWeb={a:0,b:1,integrity:1,bow:0,load:0};
    else other.springs=[edge];
    run([other,body]);
    assert.equal(lastSpared(fang)?.reason,spare?'child':undefined);
    assert.equal(web?other.filterWeb.integrity<1:edge.fray>0,!spare);
  }
});

test('a fang spares a dormant offspring from either parent without waking it or protecting unrelated seeds from feeding',()=>{
  for(const role of ['mother','pollen','other','off','mouth','similar']){
    const {body,fang}=pair({spare:role!=='off'});
    body.dispersalGenes={digestion:.35,breadth:1};
    if(role==='mouth')fang.nodeType=N.EATER;
    const m={x:599,y:40,coat:.35,kind:'seed',get embryo(){assert.fail('cold seed was awakened')}};
    const child={parentBodyId:role==='other'||role==='pollen'||role==='similar'?5:0,
      pollenParentId:role==='pollen'?0:8,creatureEnergy:40,
      surfaceGenes:role==='similar'?{...surface}:{...surface,toxin:1}};
    dormantSeeds.set(m,child);
    const stats={},meals=seedMeals([m],stats,config);
    meals.reset(1/60,1,9);meals.index(0,m,599,40);
    meals.touch(body,fang,599,40);
    assert.equal(stats.matchedContacts,1);
    assert.equal(child.creatureEnergy<40,['other','off','mouth'].includes(role),role);
    assert.equal(child.creatureEnergy+body.creatureEnergy,80);
  }
});
