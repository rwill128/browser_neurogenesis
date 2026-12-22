import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lightTrial} from '../../scripts/paired-light.mjs';
import {ClaspPass} from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import {NodeType as N} from '../../sim-server/public/full-sim/js/classes/constants.js';

async function measure(mode,flip,fail=false){
  function body(id,x,cleaning,adhesion){
    const p={nodeType:N.PHOTOSYNTHETIC,policyOrigin:'cell/'+id,radius:1,invMass:1,
      pos:{x,y:1},prevPos:{x,y:1},localReserve:5,cleaning,dyeLoad:.3,adhesion,
      permeability:1,preference:.1,signature:.1,selectivity:.5,poreBias:0,washBias:.4};
    return {id,currentMaxEnergy:10,massPoints:[p],creatureEnergy:5,energyCostFromBaseNodes:0,
      energyGainedFromPhotosynthesis:0,energyGainedFromEating:0,energyGainedFromPredation:0};
  }
  const a=body(1,2,.8,flip?.3:1),b=body(2,4,.4,flip?1:.3);
  const [p,q]=[a.massPoints[0],b.massPoints[0]];
  const pass=new ClaspPass(),g={observeSurfacePulse(){if(fail)throw Error('stop')}};
  const w={tick:100,rules:166,living:new Map([[1,a],[2,b]]),state:{spatialGrid:g,nextSoftBodyId:3},
    step(){
      this.tick++;
      pass.consider(a,p,b,q);pass.finish(w.state,{EVOLUTION_RULES:166,WORLD_WIDTH:200,WORLD_HEIGHT:200},1/60);
    }};
  const before=Object.getOwnPropertyDescriptors(g);
  try{
    return await lightTrial(w,{x:1,y:2,ticks:1,mode,parallel:false});
  }finally{
    assert.deepEqual(Object.getOwnPropertyDescriptors(g),before);
    assert.deepEqual([p.cleaning,q.cleaning],[.8,.4]);
  }
}
for(const flip of [false,true])test('both directions use the opening quote with '+(flip?'B':'A')+' initiating attachment',async()=>{
  const flags=['natural','neither','onlyA','onlyB'];
  const [f,z,u,v]=await Promise.all(flags.map(m=>measure(m,flip)));
  assert(f.a.pairCost>0&&f.b.pairCost>0);
  assert.equal(z.a.pairCost+z.b.pairCost+u.b.pairCost+v.a.pairCost,0);
  assert.equal(f.a.pairCost,u.a.pairCost);assert.equal(f.b.pairCost,v.b.pairCost);
  assert.equal(f.b.dye,u.b.dye);assert.equal(f.a.dye,v.a.dye);
  assert(u.a.received>0&&v.b.received>0); // no accidental closing of exchange
  for(const r of [f,z,u,v])assert.equal(r.contacts,1);
  await assert.rejects(measure('onlyA',flip,true),/stop/);
});
