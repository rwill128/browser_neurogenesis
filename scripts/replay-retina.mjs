// Change the two apparent-motion columns in one animal at a time. Do not
// touch the ordinary ray, its position, the real objects or the world RNG.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { EyeTargetType, NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { RETINAL_RULES } from '../sim-server/public/full-sim/js/classes/retinalMotion.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { eligible } from './audit-acquisition.mjs';
import { issued } from './replay-bearing.mjs';

export function alterRetina(brain,input,mode) {
  assert.ok(['natural','mute','invert'].includes(mode));
  const nd = brain.brainNode.neuronData;
  if (!nd.retinalWidth) return 0;
  const end = nd.motionStart - nd.bodyMapWidth;
  let j=end-nd.retinalWidth, active=0;
  for (const p of brain.softBody.massPoints) {
    if (p.nodeType !== NodeType.EYE) continue;
    if (p.eyeTargetType === EyeTargetType.PARTICLE && p.seesTarget && p.eyeSeedCoat===-1 &&
        (input[j] || input[j+1])) {
      assert.equal(nd.policyLayout.inputs[j],'slip/'+p.policyOrigin+'/'+p.nodeType+'/'+p.eyeTargetType+'/approach');
      active++;
      if (mode === 'mute') input[j]=input[j+1]=0;
      else if (mode === 'invert') { input[j]=-input[j]; input[j+1]=-input[j+1]; }
    }
    j+=2;
  }
  assert.equal(j,end);
  return active;
}

const motorCost = b => b.energyCostFromJetNodes+b.energyCostFromSwimmerNodes;
const loose = b => b.energyGainedFromEating-(b.observation.seedIntake??0);

export async function retinaTrial(w,ids,mode,ticks) {
  assert.ok(w.rules>=RETINAL_RULES && Number.isSafeInteger(ticks) && ticks>0 && Number.isSafeInteger(ticks+w.tick));
  assert.ok(mode==='natural'||ids.length===1);
  const start=w.tick, grid=w.state.spatialGrid;
  const group=new Map();
  for(const id of ids){
    const b=w.living.get(id);
    assert.ok(b && !group.has(b));
    group.set(b,{id,start,mode,age:b.absoluteAgeTicks,initial:loose(b),cost:motorCost(b),
      invested:b.energyTransferredToOffspring??0, light:b.energyGainedFromPhotosynthesis,
      motionTicks:0, choices:0, effortTicks:0, grains:0, seen:new WeakSet(), income:0, death:null});
  }
  const observer={
    sight(){},
    decision(brain,input) {
      const r=group.get(brain.softBody);
      if (!r) return;
      if (alterRetina(brain,input,mode)) r.motionTicks++;
      return ()=>{
        const {motors}=issued(brain,w.seed);
        if (motors.length) r.choices++;
        if (motors.some(m=>m.effort>0)) r.effortTicks++;
      };
    },
    bite(b,m,p,amount) {
      const r=group.get(b);
      if (!r) return;
      r.income+=amount;
      if (!r.seen.has(p)) { r.seen.add(p); r.grains++; }
    },
  };
  assert.ok(!('observeFood' in grid));
  Object.defineProperty(grid,'observeFood',{configurable:true,value:observer});
  try {
    for(let i=0;i<ticks;i++){
      await advance(w,!!w.fluid.solver);
      for(const [b,r] of group) if(!r.death && w.living.get(r.id)!==b) r.death=w.tick;
    }
  } finally { delete grid.observeFood; }
  const rows=[];
  for(const [b,r] of group) {
    delete r.seen;
    assert.ok(Math.abs(loose(b)-r.initial-r.income)<1e-7*Math.max(1,r.income));
    r.cost=motorCost(b)-r.cost;
    r.invested=(b.energyTransferredToOffspring??0)-r.invested;
    r.light=b.energyGainedFromPhotosynthesis-r.light;
    r.reserve=r.death?null:b.creatureEnergy;
    r.livingChildren=w.population.filter(c=>c.observation.tick>start &&
      (c.parentBodyId===r.id || c.pollenParentId===r.id)).length;
    rows.push(r);
  }
  return rows;
}

// The reference continuation runs once for the entire pre-enrolled cohort.
// Only treatment runs split by animal. Blindly retain every death and miss.
export async function replayRetina({source,ticks=360,gpu=false,expect},report) {
  const options={gpu,maxScale:MAX_HEADLESS_SCALE};
  const w=await readWorld(source,undefined,options), blocks=[];
  let ids,original,initial;
  try {
    assert.equal(!!w.fluid.solver,!!gpu);
    ids=w.population.filter(b=>eligible(b,{diet:'exclusive'})).map(b=>b.id);
    initial=await digest(w,blocks);
    original=await retinaTrial(w,ids,'natural',ticks);
    const end=await digest(w);
    if(expect!==undefined) assert.equal(end,expect);
    report({seed:w.seed,rules:w.rules,scale:w.scale,start:w.tick-ticks,ticks,ids,initial,end});
  }finally{w.dispose();}
  for(const natural of original){
    const arms={natural};
    for(const mode of ['mute','invert']){
      const branch=await loadFrames(ReadableStream.from(blocks),undefined,options);
      try {
        assert.equal(await digest(branch),initial);
        [arms[mode]]=await retinaTrial(branch,[natural.id],mode,ticks);
      }finally{branch.dispose();}
    }
    report({id:natural.id,...arms});
  }
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const {values:v}=parseArgs({options:{resume:{type:'string'},ticks:{type:'string'},expect:{type:'string'},
    'native-gpu':{type:'boolean'},help:{type:'boolean'}}});
  if (!v.resume || v.help) {
    console.error('node scripts/replay-retina.mjs --resume WORLD.ngz [--native-gpu --ticks 360 --expect SHA]');
    if(!v.help) process.exitCode=1;
  }else{
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    await replayRetina({source:v.resume,ticks:Number(v.ticks??360),expect:v.expect,gpu},r=>console.log(JSON.stringify(r)));
  }
}
