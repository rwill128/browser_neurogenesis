import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { tissueActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { maintainDefense, punctureDefense, toxinCapacity } from '../../sim-server/public/full-sim/js/classes/fangDefense.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';

const close = (x,y) => assert.ok(Math.abs(x-y) < 1e-11, x+' vs '+y);
const cell = (nodeType=N.EATER, radius=2) => ({ nodeType,radius,localReserve:10 });
const body = (...massPoints) => ({ massPoints, creatureEnergy:10*massPoints.length, surfaceGenes:{toxin:1,resistance:0} });

test('defense secretion costs only the charging cell and stops when its own supply runs out',()=>{
  const a=cell(), b=cell(), victim=body(a,b);
  a.localReserve=.375;
  const paid=maintainDefense(victim,a,1,10);
  close(paid,.375);
  close(a.localReserve,0);
  close(b.localReserve,10);
  close(a.toxinStock,.375/(1.25*4));
  const stock=a.toxinStock;
  close(maintainDefense(victim,a,1,10),0);
  close(a.toxinStock,.975*stock);
  assert.equal(b.toxinStock,undefined);
  victim.surfaceGenes.toxin=.4;
  close(maintainDefense(victim,b,1,10),0);
  assert.equal(b.toxinStock,undefined);
  victim.surfaceGenes.toxin=.7;
  for(let n=0;n<10;n++)maintainDefense(victim,b,1,10);
  close(b.toxinStock,toxinCapacity(.7));
  close(b.toxinStock,.5);
  const c=cell();
  close(maintainDefense(body(c),c,1,.15),.15);
  close(c.toxinStock,.03);
});

test('puncture spends only finite local stock, dilutes in a larger tooth and creates no energy',()=>{
  const a=cell(), b=cell(), victim=body(a,b), fang=cell(N.PREDATOR), attacker=body(fang);
  a.toxinStock=.5;
  b.toxinStock=1;
  const hits=[], grid={observeFangToxin:(...args)=>hits.push(args.slice(-2))};
  const bite=amount=>punctureDefense(attacker,fang,victim,a,amount,grid);
  assert.equal(bite(0),0);
  close(a.toxinStock,.5);
  assert.equal(fang.toxinLoad,undefined);
  close(bite(1),.125);
  close(a.toxinStock,.375);
  close(bite(60),.375);
  close(a.toxinStock,0);
  close(bite(60),0);
  close(b.toxinStock,1);
  close(fang.toxinLoad,.5);
  close(attacker.creatureEnergy+victim.creatureEnergy,30);
  close(a.localReserve+b.localReserve+fang.localReserve,30);
  assert.deepEqual(hits,[[.5,.125],[1.5,.375]]);
  fang.radius=4;
  close(punctureDefense(attacker,fang,victim,b,20),.25);
});

test('self-exposure is resisted by the same costly fang trait, load clears even with no power',()=>{
  const fang=cell(N.PREDATOR), point=cell(), b=body(fang,point);
  b.surfaceGenes.resistance=1;
  b.surfaceGenes.toxin=0;
  close(maintainDefense(b,fang,1,20),.48);
  close(maintainDefense(b,point,1,20),0);
  close(fang.localReserve,9.52);
  point.toxinStock=1;
  b.surfaceGenes.toxin=1;
  close(punctureDefense(b,fang,b,point,30),.2);
  point.toxinStock=1;
  b.surfaceGenes.resistance=0;
  close(punctureDefense(b,fang,b,point,30),.8);
  close(fang.toxinLoad,1);
  close(tissueActivity(fang),0);
  fang.localPower=0;
  close(maintainDefense(b,fang,2.5,0),0);
  close(fang.toxinLoad,.5);
  fang.localPower=1;
  close(tissueActivity(fang),.5);
  close(maintainDefense(b,fang,3,0),0);
  close(tissueActivity(fang),1);
});

test('a neutralized dose control releases the same amount without removing a previous dose',()=>{
  const expose = omit => {
    const fang=cell(N.PREDATOR), point=cell(), attacker=body(fang), victim=body(point);
    fang.toxinLoad=.1;
    const charge=maintainDefense(victim,point,1,20);
    let leaked;
    const dose=punctureDefense(attacker,fang,victim,point,1,{
      omitFangToxin:(a,b,p,q)=>omit && a===attacker && b===victim && p===fang && q===point,
      observeFangToxin:(a,b,p,q,amount)=>{leaked=amount},
    });
    return {charge,stock:point.toxinStock,leaked,dose,load:fang.toxinLoad};
  };
  const full=expose(false), control=expose(true);
  assert.deepEqual(control,{...full,dose:0,load:.1});
  close(full.leaked,.5);
  close(full.load,.225);
});

test('the living surface debits secretion and resistance once and keeps historical worlds unchanged',()=>{
  for(const rules of [152,153]){
    const fang=cell(N.PREDATOR), b=body(fang);
    Object.assign(b.surfaceGenes,{resistance:1,coat:0,bias:0,hardness:0});
    b.energyCostFromBaseNodes=0;
    fang.linkCount=1;
    depositShell(b,1,1,true,rules);
    const price=rules===153 ? .48+1.5 : 0;
    close(fang.toxinStock??0,rules===153?.3:0);
    close(fang.localReserve,10-price);
    close(b.creatureEnergy,10-price);
    close(b.energyCostFromBaseNodes,price);
  }
});

test('a full attacker still receives a dose on physical puncture, but a blocked strike releases none',()=>{
  const rules={EVOLUTION_RULES:153,WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,
    PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0};
  function hit(shell,extension=1){
    const point=(x,type,r=1)=>({...cell(type,r),pos:{x,y:40},prevPos:{x,y:40},invMass:1});
    const fang=point(80,N.PREDATOR,2), base=point(75,N.EATER), target=point(84,N.EATER);
    const a=body(fang,base), b=body(target);
    Object.assign(a,{id:1,currentMaxEnergy:20,springs:[{p1:fang,p2:base,stiffness:160}],
      _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:v=>v});
    Object.assign(b,{id:2,currentMaxEnergy:10,springs:[]});
    b.surfaceGenes.hardness=1;
    Object.assign(fang,{fangExtension:extension,predatorRadiusGene:5});
    Object.assign(target,{shell,toxinStock:.6});
    fang.prevPos.x-=.1;
    let draws=0;
    new FangPass().finish([a,b],rules,{surfaceTick:1,observeFangToxin:()=>draws++});
    close(a.creatureEnergy,20);close(b.creatureEnergy,10);
    return {draws,remaining:target.toxinStock,load:fang.toxinLoad??0};
  }
  const puncture=hit(0);
  assert.equal(puncture.draws,1);
  assert.ok(puncture.load>0);
  close(puncture.load*4,.6-puncture.remaining);
  for(const stop of [hit(1),hit(0,0)]) assert.deepEqual(stop,{draws:0,remaining:.6,load:0});
});
