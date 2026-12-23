// Follow one physical fang after the end of a short camera recording.
// Run each world independently, including after either animal has died.
import {startChrome} from './webgpu-world.mjs';
import assert from 'node:assert/strict';

async function track(w,{id,target,cell,start,end,flip}){
  const {kinReason,sparesKin}=await import('./full-sim/js/engine/kinRecognition.mjs');
  const {NodeType}=await import('./full-sim/js/classes/constants.js');
  const advance=async()=>{
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU device lost');
  };
  while(w.tick<start)await advance();
  const a=w.living.get(id),b=w.living.get(target),p=a?.massPoints[cell-1];
  if(!a||!b||a===b||!kinReason(a,b)||p?.nodeType!==NodeType.PREDATOR||p.thorn||p.detached)
    throw Error('Expected two relatives and a feeding fang.');
  const g=w.state.spatialGrid;
  if(flip)g.flipKinAt=p;
  let taken=0,other=0,held=0,first,from,to;
  const children=[[],[]],history=[];
  g.observeExchange=(x,y,n,fang)=>{
    if(x!==a||y!==b)return;
    if(fang!==p){other+=n;return}
    first??=w.tick;
    taken+=n;
  };
  g.observeSpared=(x,y,f)=>{
    if(x===a&&y===b&&f===p){held++;first??=w.tick}
  };
  const snapshot=()=>history.push({tick:w.tick,taken,other,held,
    a:w.living.has(id)?a.creatureEnergy:null,b:w.living.has(target)?b.creatureEnergy:null});
  snapshot();
  while(w.tick<end){
    const next=w.state.nextSoftBodyId;
    await advance();
    if(!w.living.has(id))from??=w.tick;
    if(!w.living.has(target))to??=w.tick;
    for(let j=next;j<w.state.nextSoftBodyId;j++){
      const c=w.living.get(j);
      if(!c)continue;
      for(const [k,parent] of [id,target].entries()){
        if(c.parentBodyId===parent||c.pollenParentId===parent)children[k].push({tick:w.tick,id:c.id});
      }
    }
    if(w.tick===first||w.tick%600===0||w.tick===end)snapshot();
  }
  for(const rows of children)for(const row of rows)row.alive=w.living.has(row.id);
  return {flip,spare:sparesKin(p,g),site:p.policyOrigin,first,history,children,
    attackerDeath:from,relativeDeath:to,physics:w.state.instabilityTelemetry.totalPhysicsRemoved};
}

const [seed,id,target,cell,start,end]=process.argv.slice(2).map(Number);
if(![seed,id,target,cell,start,end].every(n=>Number.isSafeInteger(n)&&n>=0)||!cell||seed>0xffffffff||end<=start)
  throw Error('Expected SEED ATTACKER RELATIVE CELL START END');
let initial;
for(const flip of [false,true]){
  const h=await startChrome({seed,scale:4,habitat:'tidelands',rules:192,controller:'adaptive'},{intervene:track});
  try{
    const row=await h.intervene({id,target,cell,start,end,flip});
    if(initial){
      assert.deepEqual(initial.history[0],row.history[0]);
      assert.equal(initial.site,row.site);
      assert.notEqual(initial.spare,row.spare);
    }else initial=row;
    console.log(JSON.stringify({seed,id,target,cell,start,end,...row}));
  }finally{await h.dispose()}
}
