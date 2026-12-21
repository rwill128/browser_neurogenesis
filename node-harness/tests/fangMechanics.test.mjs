import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { tissueActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { FangPass, projectFang } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { shedWound, DEBRIS_SHARE, MIN_FRAGMENT } from '../../sim-server/public/full-sim/js/engine/woundDebris.mjs';
import { takeFood } from '../../sim-server/public/full-sim/js/classes/Particle.js';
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

const angledRules={...rules,EVOLUTION_RULES:154};
function snag({thorn=true,angle=Math.PI/2,speed=.075,own=false,shell=0,charged=true}={}){
  const p=point(70,80,2,N.PREDATOR),base=point(62,80,2),q=point(70,84);
  Object.assign(p,{thorn,fangAngle:angle,venom:charged ? .85 : 0,venomStock:charged ? .8 : undefined});
  q.shell=shell;
  q.prevPos.y+=speed;
  const a=animal(1,p,base,...(own?[q]:[])),v=own?a:animal(2,q);
  a.springs.push({p1:p,p2:base,stiffness:120});
  const calls=[],grid=a.spatialGrid={surfaceTick:4,observeThorn:(...args)=>calls.push(args),
    observeStrike:assert.fail,observeExchange:assert.fail,observeBiteFlow:assert.fail,observeLoad:assert.fail};
  const run=()=>new FangPass().finish(own?[a]:[a,v],angledRules,grid);
  return {p,base,q,a,v,calls,grid,run};
}
test('a sideways passive thorn punctures a moving cell at full storage without feeding or fatigue',()=>{
  const {p,q,a,v,calls,run}=snag();
  const t=projectFang(a,p,angledRules);
  close(t.ux,0);close(t.uy,1);
  close(t.tip+t.length,4.4);
  run();
  assert.equal(calls.length,1);
  const lost=calls[0][8];
  assert.ok(lost>0 && q.venomLoad>0 && p.venomStock<.8);
  close(20-lost,v.creatureEnergy);close(20-lost,q.localReserve);
  close(40,a.creatureEnergy);close(p.localReserve,20);
  close(a.energyGainedFromPredation,0);
  assert.ok(!p.feedingContact && !p.fedLastTick && !p.edgeWear && !p.rootStrain);
  assert.ok(p.pos.y-p.prevPos.y<0);
  assert.equal(q.selfWound,undefined);
});

test('only actual injury to the contact face can leave a finite edible fragment',()=>{
  function trial({thorn=true,own=false,speed=.25,shell=0}={}){
    const {a,v,p,q,grid}=snag({thorn,own,speed,shell});
    const state={particles:[],simulationStep:7,spatialGrid:grid};
    const scatter=(film,energy)=>state.particles.push({...film,detritusEnergy:energy,
      life:1,radius:1,draw:Math.random()});
    if(!thorn && !own){
      a.currentMaxEnergy*=2;
      delete grid.observeLoad;delete grid.observeStrike;delete grid.observeExchange;delete grid.observeBiteFlow;
    }
    const prior=v.creatureEnergy, rng=Math.random;
    new FangPass().finish(own?[a]:[a,v],{...angledRules,EVOLUTION_RULES:155},grid,null,null,null,
      (...args)=>shedWound(state,scatter,...args));
    assert.equal(Math.random,rng);
    return {a,v,p,q,particles:state.particles,lost:prior-v.creatureEnergy};
  }
  for(const own of [true,false]){
    const {a,q,lost,particles}=trial({own});
    assert.equal(particles.length,1);
    const [food]=particles;
    nearWound(food,lost,q);
    assert.equal(food.draw,trial({own}).particles[0].draw);
    assert.equal(a.energyGainedFromPredation,0);
    const first=takeFood(food,100,0,lost*.1);
    const second=takeFood(food,100,0,100);
    close(first+second,lost*DEBRIS_SHARE);
    close(takeFood(food,100,0,100),0);
  }
  function nearWound(food,lost,q){
    close(food.detritusEnergy,lost*DEBRIS_SHARE);
    close(food.pos.y,q.pos.y-q.radius);
    close(food.pos.y-food.prevPos.y,q.pos.y-q.prevPos.y);
  }
  assert.equal(trial({speed:0}).particles.length,0);
  assert.equal(trial({speed:.01,shell:1}).particles.length,0);
  const fed=trial({thorn:false});
  assert.ok(fed.a.energyGainedFromPredation>0);
  assert.equal(fed.particles.length,0);
});

test('sub-grain loss, suppression and a full particle pool leave no phantom parcel',()=>{
  const {a,p,v,q,grid}=snag();
  const state={particles:[{}],simulationStep:1,spatialGrid:grid};
  const load={nx:0,ny:1};
  shedWound(state,assert.fail,a,p,v,q,load,.5*MIN_FRAGMENT/DEBRIS_SHARE);
  grid.omitDebris=()=>true;
  shedWound(state,assert.fail,a,p,v,q,load,5);
  grid.omitDebris=()=>false;
  let observations=0;
  grid.observeWoundDebris=(_b,_p,_v,_q,lost,parcel)=>{
    observations++;assert.equal(lost,5);assert.equal(parcel,undefined);
  };
  shedWound(state,()=>{},a,p,v,q,load,5);
  assert.equal(observations,1);
  assert.equal(state.particles.length,1);
});
test('an open dry puncture injures equally, a blocked or stationary contact never injects',()=>{
  const charged=snag(),dry=snag({charged:false}),stopped=snag({speed:0}),armor=snag({speed:.01,shell:1});
  for(const c of [charged,dry,stopped,armor])c.run();
  close(charged.v.creatureEnergy,dry.v.creatureEnergy);
  assert.equal(dry.q.venomLoad,undefined);
  assert.equal(stopped.calls.length,0);
  assert.ok(armor.q.shell<1 && armor.q.shell>0);
  for(const c of [stopped,armor]){
    close(c.v.creatureEnergy,20);close(c.p.venomStock,.8);
    assert.equal(c.q.venomLoad,undefined);
  }
});
test('a spine can pierce its own tissue, with one local debit, no reward and a real dose',()=>{
  const {p,q,a,calls,run}=snag({own:true});
  run();
  assert.equal(calls.length,1);
  assert.ok(q.selfWound>0 && q.venomLoad>0);
  close(q.selfWound,calls[0][8]);close(a.creatureEnergy,60-q.selfWound);
  close(q.localReserve,20-q.selfWound);
  close(p.localReserve,20);
});
test('angle controls act in the moving joint frame and can hide an inherited spine without editing it',()=>{
  const {a,p,base,v,grid,run}=snag();
  grid.straightWeapon=()=>true;
  run();close(v.creatureEnergy,20);
  close(p.fangAngle,Math.PI/2);
  grid.straightWeapon=undefined;
  base.pos.x=70;base.pos.y=72;
  const t=projectFang(a,p,angledRules);
  close(t.ux,-1);close(t.uy,0);
});
test('a hooked feeding fang uses the same rotated axis but retains intake, strain and paid sharpening',()=>{
  const {a,p,v,grid,run}=snag({thorn:false,charged:false});
  for(const key of ['observeLoad','observeStrike','observeExchange','observeBiteFlow'])delete grid[key];
  a.currentMaxEnergy=100;
  run();
  assert.ok(p.rootStrain>0 && p.edgeWear>0 && a.energyGainedFromPredation>0);
  close(a.creatureEnergy+v.creatureEnergy,60);
});
