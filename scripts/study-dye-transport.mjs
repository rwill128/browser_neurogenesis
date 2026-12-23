// Private WebGPU census of unmodified Tidelands. --challenge separately
// replays the same cyan pulse at each starting fang in three fresh worlds.
import { parseArgs } from 'node:util';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startChrome } from './webgpu-world.mjs';

async function study(w, { tick, challenge }) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { affinityAt, setAffinity, AFFINITY_COLORS } = await import('./full-sim/js/classes/dyeAffinity.mjs');
  const { dyeActivity } = await import('./full-sim/js/classes/dyeChemistry.mjs');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  const f=w.fluid;
  const index=p=>f.IX(Math.floor(p.pos.x/f.scaleX),Math.floor(p.pos.y/f.scaleY));
  const direction=(p,band)=>AFFINITY_COLORS[band]+(affinityAt(p.dyeAffinity,band)>0?'Pull':'Push');
  if (!w.transportStudy) {
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Worker setup failed');
    const data=w.transportStudy={bands:{}, top:[], fangs:[]};
    for (const color of AFFINITY_COLORS) for (const dir of ['Pull','Push'])
      data.bands[color+dir]={cells:new WeakSet(), participants:0, transfers:0, pigment:0};
    const byPoint=new WeakMap();
    w.state.spatialGrid.observeDyeTransport=(b,p,band,mass,t)=>{
      const key=direction(p,band), stat=data.bands[key];
      if (!stat.cells.has(p)) { stat.cells.add(p); stat.participants++; }
      stat.transfers++;
      stat.pigment+=mass;
      if (mass<.01) return;
      let events=byPoint.get(p);
      if (!events) byPoint.set(p,events=[]);
      let e=events[band];
      if (!e) {
        e=events[band]={id:b.id,cell:b.massPoints.indexOf(p)+1,generation:b.generation,key,
          strength:affinityAt(p.dyeAffinity,band),first:t,last:t,ticks:0,amount:0,peak:0};
        data.top.push(e);
      }
      e.ticks++; e.amount+=mass; e.last=t;
      if (e.peak<mass) {e.peak=mass; e.peakTick=t;}
    };
    if (challenge!=null) {
      for (const b of w.population) for (const p of b.massPoints) if (p.nodeType===NodeType.PREDATOR && !p.thorn) {
        // Directly change this organ's live expression, leaving its other
        // affinities and its inherited resistance, energy and DNA alone.
        p.dyeAffinity=setAffinity(p.dyeAffinity,3,challenge);
        f.solver.inputs.dye(index(p),0,24,24,1);
        data.fangs.push({b,p});
      }
    }
  }
  const data=w.transportStudy;
  while (w.tick<tick) {
    w.step();
    await f.settled();
    if (!f.solver) throw Error('Lost GPU');
  }
  if (challenge!=null) {
    const live=data.fangs.filter(({b,p})=>w.living.has(b.id) && !p.detached && b.massPoints.includes(p));
    const mean=fn=>live.reduce((sum,{p})=>sum+fn(p),0)/live.length;
    return {challenge,tick,initial:data.fangs.length,live:live.length,
      water:mean(p=>{const i=index(p);return Math.max(0,Math.min(f.densityG[i],f.densityB[i])-f.densityR[i]);}),
      load:mean(p=>p.dyeLoad??0),activity:mean(dyeActivity)};
  }
  const bands=Object.fromEntries(Object.entries(data.bands).map(([k,{cells,...s}])=>[k,{...s,current:0}]));
  let nodes=0,expressing=0,multi=0;
  const mixed=[];
  for (const b of w.population) for (const p of b.massPoints) {
    if (p.detached) continue;
    nodes++;
    if (!p.dyeAffinity) continue;
    expressing++;
    let count=0;
    for (let band=0; band<6; band++) if (affinityAt(p.dyeAffinity,band)) {
      bands[direction(p,band)].current++; count++;
    }
    if (count>1) {
      multi++;
      if (mixed.length<20) {
        const at=site=>Object.fromEntries(AFFINITY_COLORS.map((color,i)=>
          [color,affinityAt(site.dyeAffinity,i)]).filter(([,value])=>value));
        const locus=p.policyOrigin;
        const parent=w.living.get(b.parentBodyId);
        const site=parent?.blueprintPoints.find(s=>s.policyLocus===locus);
        mixed.push({id:b.id,generation:b.generation,cell:b.massPoints.indexOf(p)+1,locus,
          parent:b.parentBodyId,pollenParent:b.pollenParentId,fromLivingParent:site && at(site),response:at(p)});
      }
    }
  }
  return {tick,population:w.population.length,nodes,expressing,multi,mixed,bands,
    examples:[...data.top].sort((a,b)=>b.amount-a.amount).slice(0,12)};
}

const {values}=parseArgs({options:{out:{type:'string'},seed:{type:'string',default:'1321'},
  scale:{type:'string',default:'4'},ticks:{type:'string',default:'0,120,600,1200,3600'},challenge:{type:'boolean'},
  save:{type:'boolean'}}});
if (values.challenge && values.save) throw Error('Only unmodified study worlds can be saved.');
const options={seed:Number(values.seed),scale:Number(values.scale),rules:184,controller:'adaptive',habitat:'tidelands'};
const ticks=values.ticks.split(',').map(Number);
if (!values.out || ticks.some((t,i)=>!Number.isSafeInteger(t)||t<0||(i&&t<=ticks[i-1]))) throw Error('Specify --out and increasing --ticks');
await mkdir(values.out,{recursive:true});
const samples=[];
for (const challenge of values.challenge?[-1,0,1]:[null]) {
  const world=await startChrome(options,{intervene:study});
  try {
    for (const tick of values.challenge?[1,10,30,60]:ticks) {
      const sample=await world.intervene({tick,challenge});
      if (values.save) {
        const path=join(values.out,'Tidelands-'+options.seed+'-'+tick+'.ngz');
        await pipeline(world.stream(true),createWriteStream(path,{flags:'wx'}));
      }
      samples.push(sample);
      console.log(values.challenge?sample:[tick,sample.nodes,sample.expressing,sample.multi,sample.examples[0]]);
      await writeFile(join(values.out,values.challenge?'challenge.json':'transport.json'),JSON.stringify({...options,samples},null,2)+'\n');
    }
  } finally { await world.dispose(); }
}
