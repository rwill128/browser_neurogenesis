// Exact split counts for an ordinary continuation, including animals that
// die before the next snapshot. A tie involves the largest pieces only.
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createHash} from 'node:crypto';
import {startChrome} from './webgpu-world.mjs';

async function collect(w,ticks){
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  const {shedDisconnected}=await import('./full-sim/js/classes/connectivity.mjs');
  const grid=w.state.spatialGrid;
  if(grid.observeBranchLoss||w.rules<9||!await enableParallelFlow(w)||!await enableParallelDrift(w,2))
    throw Error('Expected a private world with branch loss and parallel water');
  const rows=[];
  function observe(b,removed,expired,energy){
    const {massPoints,springs}=b;
    const result=new Set([...removed].slice(0,expired));
    const groups=shedDisconnected({massPoints,springs,creatureEnergy:0},result,0);
    if(!groups||result.size!==removed.size||[...result].some(p=>!removed.has(p)))
      throw Error('Observed cut disagrees with intact spring graph');
    const sizes=[...new Set(groups.values())].map(g=>g.length);
    const kept=massPoints.length-removed.size;
    if(Math.max(...sizes)!==kept)throw Error('Largest fragment was lost');
    const first=massPoints.findIndex(p=>!removed.has(p));
    rows.push({tick:w.tick,id:b.id,expired,sizes,kept,first,tied:sizes.filter(z=>z===kept).length>1,energy});
  }
  const from=w.tick;
  Object.defineProperty(grid,'observeBranchLoss',{value:observe,configurable:true});
  try{
    for(let i=0;i<ticks;i++){
      w.step();await w.fluid.settled();
      if(!w.fluid.solver)throw Error('Lost WebGPU');
    }
    return {seed:w.seed,scale:w.scale,rules:w.rules,from,to:w.tick,rows};
  }finally{delete grid.observeBranchLoss}
}

async function hash(stream){
  const h=createHash('sha256');
  for await(const bytes of stream)h.update(bytes);
  return h.digest('hex');
}
const [resume,end,duration,...extra]=process.argv.slice(2);
const ticks=Number(duration);
if(!resume||!end||!(Number.isSafeInteger(ticks)&&ticks>0)||extra.length)
  throw Error('Expected OPEN.ngz END.ngz TICKS');
const expected=await hash(createReadStream(end).pipe(createGunzip()));
const h=await startChrome({resume},{intervene:collect});
try{
  const r=await h.intervene(ticks);
  assert.equal(r.to-r.from,ticks);
  r.digest=await hash(h.stream(false));
  assert.equal(r.digest,expected,'Replay differs from archive');
  const ties=r.rows.filter(x=>x.tied);
  console.error(r.seed,r.to,r.rows.length,ties.length,ties.filter(x=>x.kept>1).length,r.digest);
  console.log(JSON.stringify(r));
}finally{await h.dispose()}
