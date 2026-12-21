import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { tissueActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { FangPass, projectFang } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { rootSupport, stressFang, mendFang } from '../../sim-server/public/full-sim/js/engine/fangMechanics.mjs';

const rules = {
  WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,PREDATOR_RADIUS_GENE_MAX:10,
  ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0,EVOLUTION_RULES:153,
};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b);
const point=(x,y,radius=1,nodeType=N.EATER)=>({
  pos:{x,y},prevPos:{x,y},radius,nodeType,localReserve:20,linkCount:1,predatorRadiusGene:5,invMass:1,
});
function animal(id,...massPoints) {
  return {id,massPoints,springs:[],creatureEnergy:20*massPoints.length,currentMaxEnergy:20*massPoints.length,
    surfaceGenes:{mucus:.8,hardness:1,coat:0,bias:0,resistance:0,toxin:0},
    energyCostFromBaseNodes:0,energyGainedFromPredation:0,
    _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
}
function fixture(speed=.2,offset=0) {
  const fang=point(70,80,2,N.PREDATOR),base=point(66,80,2);
  fang.prevPos.x-=speed;
  const wound=point(74,80+offset),a=animal(1,fang,base,wound),v=animal(2,point(75,80));
  a.springs.push({p1:fang,p2:base,stiffness:160});
  const events=[],grid={surfaceTick:11,observeSelfStrike:(...args)=>events.push(args),
    observeBiteFlow:assert.fail,observeExchange:assert.fail,observeLoad:assert.fail};
  const step=(pop=[a],overrides={},reefs,tear)=>new FangPass().finish(pop,{...rules,...overrides},grid,reefs,null,tear);
  return {a,v,fang,base,wound,events,grid,step};
}
test('the first folded cell takes a real local wound even at full storage, without a meal or a second strike',()=>{
  const {a,v,fang,base,wound,events,step}=fixture();
  step([v,a]);
  assert.equal(events.length,1);
  const lost=events[0][7];
  assert.ok(lost>0);
  close(wound.selfWound,lost);
  close(wound.localReserve,20-lost);
  close(a.creatureEnergy,60-lost);
  close(v.creatureEnergy,20);
  close(fang.localReserve,20);
  close(base.localReserve,20);
  close(a.energyGainedFromPredation,0);
  assert.ok(!fang.feedingContact && !fang.fedLastTick);
  close(fang.intakeLastTick,0);
  close(fang.pos.x-fang.prevPos.x,.1);
  close(wound.pos.x-wound.prevPos.x,.1);
  assert.ok(fang.rootStrain>0 && fang.edgeWear>0);
});
test('own armor absorbs work, an open puncture can poison its own fang',()=>{
  for(const shield of [true,false]){
    const {a,wound,fang,events,step}=fixture(.04);
    wound.shell=shield?1:0;
    a.surfaceGenes.toxin=1;
    wound.toxinStock=.8;
    step();
    assert.equal(events.length,1);
    if(shield){
      assert.ok(wound.shell<1 && wound.shell>0);
      close(a.creatureEnergy,60);
      close(wound.toxinStock,.8);
      assert.equal(fang.toxinLoad,undefined);
    }else{
      assert.ok(wound.selfWound>0 && wound.toxinStock<.8 && fang.toxinLoad>0);
    }
  }
});
test('no hit while withdrawn, separating, motionless, unsupported, screened by a reef or in legacy rules',()=>{
  for(const condition of ['withdrawn','opening','still','unsupported','rock','old','short']){
    const {a,fang,wound,events,step}=fixture(condition==='still'?0:condition==='opening'?-.1:.1);
    if(condition==='withdrawn')fang.fangExtension=0;
    if(condition==='unsupported')a.springs[0].detached=true;
    if(condition==='short')fang.fangExtension=.1;
    step([a],condition==='old'?{EVOLUTION_RULES:152}:{},condition==='rock'?{rocks:[{x:73,y:80,radius:1}]}:null);
    assert.equal(events.length,0,condition);
    close(a.creatureEnergy,60);
    assert.equal(wound.selfWound,undefined);
    assert.equal(fang.rootStrain,undefined);
  }
});
test('a folded filter is cut by its own fang once without crediting its cargo',()=>{
  const {a,base,fang,wound,step,events}=fixture(.4);
  a.massPoints=[fang,base,point(74,72),point(74,88),wound];
  wound.pos.x=wound.prevPos.x=75.35;
  a.currentMaxEnergy=a.creatureEnergy=100;
  const web=a.filterWeb={a:2,b:3,bow:0,integrity:1,load:12};
  let tears=0;
  step([a],{},null,(victim,f,cutter,p)=>{
    assert.equal(victim,cutter);
    assert.equal(p,fang);
    tears++;
  });
  assert.equal(tears,1);
  assert.equal(events.length,0);
  close(web.integrity,0);
  close(a.creatureEnergy,100);
  assert.ok(fang.rootStrain>0 && fang.fouling>0);
});
test('support responds to real joint direction, stiffness, reach and thickness, including an off-axis lever',()=>{
  const {a,fang,base}=fixture();
  const measure=()=>rootSupport(a,fang,1,0);
  const initial=measure();
  close(initial.axial,1/1.32);
  close(initial.lateral,1/.32);
  a.springs.push({p1:point(70,84,2),p2:fang,stiffness:160});
  close(measure().axial,initial.axial);
  close(measure().lateral,initial.axial);
  const tooth=projectFang(a,fang,rules);
  const hit=(arm,grid={})=>{
    fang.rootStrain=fang.edgeWear=0;
    stressFang(a,fang,{...tooth,first:arm},{nx:1,ny:0,impulse:.1,signed:0,friction:0,work:.01,width:1},1,grid);
    return fang.rootStrain;
  };
  const short=hit(.5),long=hit(3);
  assert.ok(long>short);
  close(hit(3,{omitRootStrain:()=>true}),0);
  close(fang.edgeWear,.011);
  a.springs[1].detached=true;
  assert.ok(hit(3)>long);
  a.springs[0].stiffness=80;
  close(measure().axial,1/.82);
  base.pos.x=62;
  close(measure().axial,1/.57);
  base.radius=1;
  assert.ok(measure().axial>1/.57);
});
test('bracing changes fatigue without applying a second impulse or changing the first payment',()=>{
  function trial(stiffness,omit){
    const {a,fang,base,wound,step,grid}=fixture(.2,.5);
    a.springs[0].stiffness=stiffness;
    grid.omitRootStrain=()=>omit;
    step();
    return {impulse:[fang,base,wound].map(p=>[p.prevPos.x,p.prevPos.y]),loss:wound.selfWound,
      strain:fang.rootStrain,activity:tissueActivity(fang)};
  }
  const soft=trial(40,false),stiff=trial(400,false),control=trial(40,true);
  assert.deepEqual(soft.impulse,stiff.impulse);
  assert.deepEqual(soft.impulse,control.impulse);
  assert.ok(soft.loss>0);
  close(soft.loss,control.loss);
  assert.ok(soft.strain>stiff.strain && stiff.strain>control.strain);
  assert.ok(soft.activity<stiff.activity && stiff.activity<control.activity);
});
test('repairs use the local reserve exactly once and a protected edge sharpens faster',()=>{
  for(const extension of [0,1]){
    const {a,fang}=fixture();
    Object.assign(fang,{rootStrain:1,edgeWear:.9,fangExtension:extension});
    close(tissueActivity(fang),0);
    depositShell(a,1,40,true,153);
    const cost=4*(3*.05+2*(extension ? .03 : .12));
    close(20-fang.localReserve,cost);
    close(60-a.creatureEnergy,cost);
    close(fang.edgeWear,extension ? .87 : .78);
    assert.ok(tissueActivity(fang)>0);
    fang.localReserve=0;
    close(mendFang(a,fang,1,60),0);
    close(fang.rootStrain,.95);
  }
});
test('a continuous U-shaped body can close two facing fangs on the same prey cell',()=>{
  const left=point(70,80,2,N.PREDATOR),right=point(78,80,2,N.PREDATOR);
  const a=animal(1,left,point(66,80),point(66,72),point(82,72),point(82,80),right);
  for(let i=1;i<a.massPoints.length;i++){
    a.springs.push({p1:a.massPoints[i-1],p2:a.massPoints[i],stiffness:160});
  }
  const v=animal(2,point(74,80));
  a.currentMaxEnergy=200;
  left.prevPos.x-=.015;
  right.prevPos.x+=.015;
  const hits=[];
  new FangPass().finish([a,v],rules,{surfaceTick:12,observeLoad:(b,target,p,q,t,l,before,after,paid)=>{
    if(paid>0)hits.push({dx:t.ux,nx:l.nx,paid});
  }});
  assert.equal(hits.length,2);
  close(hits[0].dx*hits[1].dx,-1);
  close(hits[0].nx*hits[1].nx,-1);
  close(a.energyGainedFromPredation,hits[0].paid+hits[1].paid);
  close(a.creatureEnergy+v.creatureEnergy,140);
  assert.ok(left.rootStrain>0 && right.rootStrain>0);
});
