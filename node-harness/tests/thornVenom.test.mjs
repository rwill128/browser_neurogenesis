import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { injectVenom, maintainVenom, venomCapacity } from '../../sim-server/public/full-sim/js/classes/thornVenom.mjs';
import { inspectPower, prepareTissuePower, localPower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { motorCapacity, swimStrength } from '../../sim-server/public/full-sim/js/classes/propulsion.mjs';
import { sightPosition } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

const close = (x,y) => assert.ok(Math.abs(x-y) < 1e-11, x+' vs '+y);
const point = (nodeType=N.EATER,radius=2) => ({ nodeType,radius,localReserve:10,linkCount:1 });
const spine = () => ({...point(N.PREDATOR),thorn:true,venom:1});
const body = (...massPoints) => ({massPoints,creatureEnergy:10*massPoints.length,currentMaxEnergy:10*massPoints.length,
  energyCostFromBaseNodes:0,surfaceGenes:{toxin:0,resistance:0,coat:0,bias:0,hardness:0},_getNodeSenescenceScale:()=>1});

test('venom is paid for once from a living thorn, stops at capacity and decays unfunded',()=>{
  const a=spine(), b=spine(), c=spine(), d=spine(), e=spine();
  b.thorn=false;
  c.nodeType=N.EATER;
  d.venom=0;
  e.detached=true;
  a.venom=.5;
  const organism=body(a,b,c,d,e);
  assert.deepEqual([a,b,c,d].map(venomCapacity),[.5,0,0,0]);
  depositShell(organism,1,1,true,153);
  close(organism.creatureEnergy,50);
  depositShell(organism,1,2,true,154);
  close(a.venomStock,.125);
  close(a.localReserve,9);
  close(organism.creatureEnergy,49);
  close(organism.energyCostFromBaseNodes,1);
  for(const p of [b,c,d,e]){
    assert.equal(p.venomStock,undefined);
    close(p.localReserve,10);
  }
  for(let i=0;i<8;i++)maintainVenom(organism,a,1,10);
  close(a.venomStock,.5);
  a.localReserve=0;
  close(maintainVenom(organism,a,1,10),0);
  close(a.venomStock,.5*.975);
  close(b.localReserve,10);
});

test('a limited dose dilutes across a larger target, never increases energy, and can hit own tissue',()=>{
  const a=spine(), b=point(N.SWIMMER,4), c=point(), organism=body(a,b,c);
  a.venomStock=.75;
  const calls=[],grid={observeVenom:(...args)=>calls.push(args.slice(-2))};
  const puncture=(p,amount)=>injectVenom(organism,a,organism,p,amount,grid);
  close(puncture(b,0),0);
  close(a.venomStock,.75);
  close(puncture(b,2),1/16);
  close(a.venomStock,.5);
  close(puncture(c,20),.5);
  close(a.venomStock,0);
  close(puncture(c,2),0);
  close(b.venomLoad,1/16);
  close(c.venomLoad,.5);
  assert.deepEqual(calls,[[1,1/16],[2,.5]]);
  close(a.localReserve+b.localReserve+c.localReserve,30);
  close(organism.creatureEnergy,30);
  a.venomStock=1;
  close(puncture(c,20),.5);
  close(c.venomLoad,1);
  close(a.venomStock,0);
});

test('passive recovery survives total paralysis, faster clearance consumes only local energy before refilling',()=>{
  const a=spine(), b=point(), organism=body(a,b);
  organism.surfaceGenes.resistance=1;
  Object.assign(a,{venomLoad:1,canBeGrabber:true,isGrabbing:true});
  prepareTissuePower(organism,154);
  assert.equal(a.isGrabbing,false);
  close(maintainVenom(organism,a,1,10),0);
  close(a.venomLoad,.8);
  prepareTissuePower(organism,154);
  close(maintainVenom(organism,a,1,1),1);
  close(a.venomLoad,.48);
  close(a.venomStock,.04/8);
  close(a.localReserve,9);
  close(b.localReserve,10);
  a.localReserve=.1;
  close(maintainVenom(organism,a,1,10),.1);
  close(a.venomLoad,.48-.2-.1/8);
  close(a.localReserve,0);
  close(maintainVenom(organism,a,2,10),0);
  close(a.venomLoad,0);
});

test('exposure acts once at the next decision on swimming and sight, apart from reserve depletion',t=>{
  const rules=config.EVOLUTION_RULES;
  t.after(()=>{config.EVOLUTION_RULES=rules});
  config.EVOLUTION_RULES=154;
  const motor=point(N.SWIMMER),eye=point(N.EYE),neighbor=point(),victim=body(motor,eye,neighbor);
  const thorn=spine(),attacker=body(thorn);
  thorn.venomStock=1;
  motor.swimmerActuation={magnitude:2};
  Object.assign(eye,{pos:{x:1,y:1},pigmentReady:1});
  const stroke=()=>swimStrength(motor,motorCapacity(victim,motor),1);
  const see=()=>sightPosition(eye,{x:5,y:1},null,null,null,1);
  prepareTissuePower(victim,154);
  for(const p of [eye,motor]) close(injectVenom(attacker,thorn,victim,p,4),.5);
  close(stroke(),2);
  assert.ok(see());
  close(eye.eyeTransmission,1);
  assert.equal(inspectPower(victim,154),undefined);
  for(const rules of [153,154,154]){
    prepareTissuePower(victim,rules);
    close(stroke(),rules===153?2:1);
    assert.ok(see());
    close(eye.eyeTransmission,rules===153?1:.5);
    close(localPower(neighbor),1);
  }
  motor.localReserve=1.6;
  eye.venomLoad=1;
  prepareTissuePower(victim,154);
  close(inspectPower(victim,154)[0],.5);
  close(stroke(),.5);
  assert.equal(see(),false);
});

test('physical thorns must penetrate to inject, matched omission still spends the same stock',()=>{
  const rules={EVOLUTION_RULES:154,WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,
    PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0};
  function hit(shell,omit=false){
    const placed=(x,p)=>({...p,pos:{x,y:40},prevPos:{x,y:40},invMass:1});
    const thorn=placed(80,spine()),base=placed(75,point()),target=placed(84,point(N.EYE,1));
    const a=body(thorn,base), b=body(target);
    Object.assign(a,{id:1,springs:[{p1:thorn,p2:base,stiffness:160}],
      _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:v=>v});
    Object.assign(b,{id:2,springs:[]});
    b.surfaceGenes.hardness=1;
    Object.assign(thorn,{venomStock:.6,fangAngle:0,predatorRadiusGene:5});
    Object.assign(target,{shell,venomLoad:.1});
    thorn.prevPos.x-=.1;
    let release=0;
    new FangPass().finish([a,b],rules,{surfaceTick:1,
      omitVenom:(u,v,p,q)=>omit && u===a && v===b && p===thorn && q===target,
      observeVenom:(u,v,p,q,r)=>{release=r}});
    close(a.creatureEnergy,20);
    return {stock:thorn.venomStock,release,load:target.venomLoad,energy:b.creatureEnergy};
  }
  const dose=hit(0),control=hit(0,true);
  assert.ok(dose.release>0);
  assert.ok(dose.load>.1);
  close(4*(.6-dose.stock),dose.release);
  assert.deepEqual(control,{...dose,load:.1});
  assert.deepEqual(hit(1),{stock:.6,release:0,load:.1,energy:10});
});
