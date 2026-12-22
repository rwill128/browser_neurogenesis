#!/usr/bin/env node
// Observe real punctures. Controls can omit spring damage or lodged teeth.
// Ordinary shell wear, recoil, drainage, venom and aging remain active.
import { parseArgs } from 'node:util';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { FRACTURE_RULES } from '../sim-server/public/full-sim/js/engine/fracture.mjs';
import { enableParallelWater } from './parallel-water.mjs';
import { digest } from './replay-world.mjs';

const { values } = parseArgs({ options: {
  seed:{type:'string',default:'1338'}, scale:{type:'string',default:'4'},
  ticks:{type:'string',default:'1200'}, rules:{type:'string',default:String(FRACTURE_RULES)},
  protect:{type:'string'}, follow:{type:'string'}, parallel:{type:'boolean'}, events:{type:'boolean'},
  'free-fangs':{type:'boolean'}, habitat:{type:'string',default:'archipelago'},
}});
const seed=+values.seed, scale=+values.scale, rules=+values.rules, ticks=+values.ticks;
if (![seed,scale,rules,ticks].every(Number.isSafeInteger) || ticks<1 || rules<FRACTURE_RULES ||
    (values.follow!==undefined && !/^\d+$/.test(values.follow)) ||
    (values.protect!==undefined && !/^(all|\d+)$/.test(values.protect)))
  throw new Error('Use --seed N --scale N --ticks N [--protect all|ID] [--follow ID] [--parallel] [--events]');
const habitat=values.habitat;
if (!['archipelago','basin'].includes(habitat)) throw new Error('Use --habitat archipelago or --habitat basin.');
const w=await createBasin({scale,seed,rules,habitat,controller:'adaptive',gpu:false});
try {
  if(values.parallel) await enableParallelWater(w);
  const g=w.state.spatialGrid, injured=new Set(), rebuilt=new Set(), hits=new WeakMap();
  const record=(body,details)=>{
    if (values.events || body.id===+values.follow)
      console.log(JSON.stringify({tick:w.tick,id:body.id,...details}));
  };
  let wounds=0, cuts=0, lost=0, braces=0, buds=0, paid=0, peak=0, entries=0, pulls=0, extracted=0;
  if (values['free-fangs']) g.omitEmbedding=()=>true;
  let ruptures=0, self=0, secretion=0;
  g.observeDyeBurst=(a,p,b,q,released,x,y,spill,film=0)=>{
    ruptures++;
    if (a===b) self++;
    secretion+=released;
    record(b,{rupture:q.policyOrigin,attacker:a.id,weapon:p.policyOrigin,thorn:!!p.thorn,
      color:q.dyeBlend,released,film,remainder:q.dyeStock,repair:q.dyeRepair});
  };
  g.observeEmbedding=(b,p,prey,q,hold)=>{
    entries++;
    record(b,{fang:p.policyOrigin,prey:prey.id,site:q.policyOrigin,depth:hold.depth});
  };
  g.observeEmbeddedPull=(b,p,prey,q,hold,impulse,work,released)=>{
    if (impulse>0) pulls++;
    record(b,{fang:p.policyOrigin,prey:prey.id,impulse,work,released});
  };
  if (values.follow!==undefined) {
    const previous=g.observeLoad;
    g.observeLoad=(b,...args)=>{
      previous?.(b,...args);
      if (b.id===+values.follow) extracted+=args[7];
    };
  }
  if(values.protect!==undefined) g.omitJointWound=b=>values.protect==='all'||b.id===+values.protect;
  g.observeJointWound=(b,p,s,prior,load)=>{
    wounds++;
    hits.set(s,{tick:w.tick,site:p.policyOrigin,work:load.cutWork});
  };
  g.observeSever=(b,{spring,removed,energyLost})=>{
    cuts++; lost+=removed.size;
    if(removed.size)injured.add(b.id);
    record(b,{cut:[spring.p1.policyOrigin,spring.p2.policyOrigin],lastWound:hits.get(spring),
      lost:Array.from(removed,p=>[p.policyOrigin,p.nodeType]),energyLost,fray:spring.fray});
  };
  g.observeRegeneration=(b,s,bud,price)=>{
    if (bud) {buds++;rebuilt.add(b.id);} else braces++;
    paid+=price;
    record(b,{repair:[s.p1.policyOrigin,s.p2.policyOrigin],bud,price});
  };
  const start=performance.now();
  for(let i=0;i<ticks;i++) {
    w.step();
    peak=Math.max(peak,w.population.length);
    if(values.follow!==undefined && (i%60===59||i===ticks-1)) {
      const b=w.living.get(+values.follow);
      if(b)record(b,{cells:b.massPoints.length,liquid:b.creatureEnergy,broods:b.reproductionEventsCompleted});
    }
  }
  const ms=(performance.now()-start)/ticks;
  const stillHere=ids=>Array.from(ids).filter(id=>w.living.has(id)).length;
  console.log(JSON.stringify({seed,scale,rules,ticks,protect:values.protect,wounds,cuts,lost,braces,buds,paid,
    amputees:injured.size,aliveAtEnd:stillHere(injured),startedRebuilding:rebuilt.size,
    peak,alive:w.population.length,births:w.births,deaths:w.deaths,habitat,entries,pulls,ruptures,self,secretion,
    freeFangs:!!values['free-fangs'],follow:values.follow,extracted:values.follow===undefined?undefined:extracted,
    physicsDeaths:w.state.instabilityTelemetry?.totalPhysicsRemoved,ms,digest:await digest(w)}));
} finally {w.dispose();}
