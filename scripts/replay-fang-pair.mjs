// node scripts/replay-fang-pair.mjs WORLD.ngz ID FANG_A FANG_B START END [START_SAVE.ngz]
// Record an actual multi-fang encounter in a running world. Track the same
// points by identity after the first frame, even after a limb is shed.
import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { startChrome } from './webgpu-world.mjs';

async function track(w,{id,first,second,from,to,prepare}) {
  const {projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
  const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  const {default:config}=await import('./full-sim/js/config.js');
  if(prepare) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
    while(w.tick<from-1) {
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver)throw Error('WebGPU lost');
    }
    return;
  }
  const b=w.living.get(id);
  if(!b)throw Error('Organism absent at the opening pose');
  const cells=b.massPoints, f=cells[first-1], g=cells[second-1];
  if(f?.nodeType!==0 || g?.nodeType!==0 || f===g)throw Error('Choose two different living fangs');
  const index=p=>b.massPoints.indexOf(p)+1;
  const grid=w.state.spatialGrid, hits=[],series=[];
  const info={id,first,second,from,to,seed:w.seed,rules:w.rules,scale:w.scale,gen:b.generation,
    parent:b.observation.parent,born:b.observation.tick,roles:cells.map(p=>p.nodeType),
    plan:b.blueprintPoints.map(p=>p.nodeType),links:b.blueprintSprings.map(s=>[s.p1Index+1,s.p2Index+1])};
  grid.observeLoad=(a,v,p,q,t,l,before,after,paid)=>{
    if(a!==b || !l || (p!==f && p!==g))return;
    hits.push({tick:w.tick,cell:index(p),victim:v.id,target:v.massPoints.indexOf(q)+1,paid,
      x:p.pos.x,y:p.pos.y,dx:t.ux,dy:t.uy,nx:l.nx,ny:l.ny,before,after,closing:l.closing});
  };
  function read(p){
    const t=projectFang(b,p,config);
    const x=p.pos.x,y=p.pos.y;
    return {x,y,r:p.radius,dx:t?.ux,dy:t?.uy,tip:t?.tip,
      tx:t&&x+t.ux*t.length,ty:t&&y+t.uy*t.length,extension:p.fangExtension??1,
      activity:tissueActivity(p),strain:p.rootStrain??0,edge:p.edgeWear??0};
  }
  while(w.tick<to) {
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('WebGPU lost');
    if(!w.living.has(id) || !index(f) || !index(g))break;
    const u=read(f),v=read(g),c=b.getAveragePosition();
    const links=b.springs.filter(s=>!s.detached).map(s=>[index(s.p1),index(s.p2),s.stiffness,s.muscleTension??0]);
    const reach=u.tip&&v.tip;
    series.push({tick:w.tick,cx:c.x,cy:c.y,u,v,links,children:b.observation.offspring,
      gap:Math.hypot(u.x-v.x,u.y-v.y),
      angle:reach&&Math.acos(Math.min(1,Math.max(-1,u.dx*v.dx+u.dy*v.dy)))*180/Math.PI,
      between:reach&&Math.hypot(u.tx-v.tx,u.ty-v.ty)-u.tip-v.tip});
  }
  return {info,hits,series};
}

const [resume,...args]=process.argv.slice(2);
const [id,first,second,from,to]=args.slice(0,5).map(Number);
assert([id,first,second,from,to].every(Number.isSafeInteger)&&to>=from&&first>0&&second>0);
const host=await startChrome({resume},{intervene:track});
try {
  assert(host.tick<from && host.rules===153);
  await host.intervene({from,prepare:true});
  if(args[5])await pipeline(host.stream(true),createWriteStream(args[5],{flags:'wx'}));
  console.log(JSON.stringify(await host.intervene({id,first,second,from,to})));
}finally{await host.dispose()}
