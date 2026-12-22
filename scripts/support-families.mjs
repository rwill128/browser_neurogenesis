// Follow growth from admission through death, without prescribing links.
// node scripts/support-families.mjs FRESH_DIR SCALE SEED END [SAVE_INTERVAL]
import { startChrome } from './webgpu-world.mjs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// This function is serialized into Chrome. The private observer does not
// enter world saves. Keep live references only while a tip is being used.
export async function families(w,{ticks,parallel=true,finish=false}) {
  const grid=w.state.spatialGrid;
  if(!Number.isSafeInteger(ticks) || ticks<1 || w.rules!==161)
    throw Error('Expected an R161 growth study with a positive horizon');
  if(!grid.supportCohort){
    if(w.tick!==0 || grid.observeMature)throw Error('Start on an unobserved new world');
    const base=parallel?'./':'../sim-server/public/';
    const {closingSiteForTip}=await import(base+'full-sim/js/engine/closingReach.mjs');
    const {linkPrice}=await import(base+'full-sim/js/engine/tipSupport.mjs');
    const {limbFunction}=await import(base+'observatory/limbFunction.mjs');
    if(parallel){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
    }
    const records=[],tips=[],waiting=[],linked=new Map(),living=new Map();
    const admit=b=>{
      const j=b.observation.journey;
      const sites=b.growthGenome.growthProgram.filter(op=>op.op==='GROW' && op.site)
        .map(op=>[op.site.id,op.site.closingReach??null]);
      const row={id:b.id,born:w.tick,generation:b.generation,
        parent:w.tick?b.parentBodyId:null,donor:b.pollenParentId??null,frame:b.alleleSource?.frame??null,
        conceived:j?.[3]??w.tick,release:j?.[0]??null,
        size:b.massPoints.length,sites,death:null};
      records.push(row);
      living.set(b.id,row);
    };
    w.population.forEach(admit);
    let next=w.state.nextSoftBodyId;
    function mature(body,a){
      if(a.rods.length!==1)return;
      const p=a.point,root=a.rods[0].s.p1,site=closingSiteForTip(body,p);
      // Record distances without touching the placement index. Space,
      // reefs, affordability and end-of-step motion can still veto.
      let nearest=null;
      for(const edge of body.springs){
        const q=edge.p1===root?edge.p2:edge.p2===root?edge.p1:null;
        if(!q || q===p || q.detached)continue;
        const dx=q.pos.x-p.pos.x,dy=q.pos.y-p.pos.y,d=Math.sqrt(dx*dx+dy*dy);
        if(d>=4 && d<=9 && d>p.radius+q.radius && (nearest===null || d<nearest))nearest=d;
      }
      const row={id:body.id,tick:w.tick,origin:p.policyOrigin,role:p.nodeType,site:site?.id??null,
        reach:site?.closingReach??null,nearest,size:body.massPoints.length};
      tips.push(row);
      waiting.push({body,p,root,row});
    }
    function record(item) {
      const {body,p,root,row}=item;
      if(w.living.get(body.id)!==body)return;
      const edge=body.springs.find(s=>s.closingSite && s.p2===p);
      if(!edge)return;
      if(edge.closingSite!==row.site || edge.restLength>row.reach ||
          row.nearest===null || row.nearest>row.reach)throw Error('Unexplained closing spring');
      const price=linkPrice(body,edge.restLength,w.fluid.config);
      row.built={price,length:edge.restLength,neighbor:edge.p1.nodeType,root:root.nodeType,
        rootGone:null,ended:null,held:0,washed:0,sent:0,received:0};
      linked.set(p,{...item,edge,use:limbFunction(w,body,new Set([p]))});
    }
    function end(t,reason){
      const b=t.row.built;
      b.ended=reason;
      b.use=t.use.summary();
      if(t.late)b.afterLoss=t.late.summary();
      linked.delete(t.p);
    }
    function grip(p,flow,scrub){
      const b=linked.get(p)?.row.built;
      if(!b)return;
      b.held++;
      b.washed+=scrub;
      b.sent+=Math.max(0,flow);
      b.received+=Math.max(0,-flow);
    }
    function update(){
      for(const {row,p,q} of w.state.claspPass.links){
        grip(p,row.flow,row.scrubB);
        grip(q,-row.flow,row.scrubA);
      }
      for(const t of linked.values()){
        t.use.sample(w);
        t.late?.sample(w);
        if(!w.living.has(t.body.id))end(t,'death');
        else if(t.p.detached)end(t,'tip');
        else if(!t.body.springs.includes(t.edge))end(t,'spring');
        else if(t.root.detached && !t.late){
          t.row.built.rootGone=w.tick;
          t.late=limbFunction(w,t.body,new Set([t.p]));
        }
      }
      for(const item of waiting)record(item);
      waiting.length=0;
      while(next<w.state.nextSoftBodyId){
        const body=w.living.get(next++);
        if(!body)throw Error('Unobserved admission');
        admit(body);
      }
      if(living.size!==w.living.size)for(const [id,row] of living)if(!w.living.has(id)){
        row.death=w.tick;
        living.delete(id);
      }
      if(living.size!==w.living.size)throw Error('Lost a living body');
    }
    function stop(){
      for(const t of linked.values())end(t,'censored');
      delete grid.observeMature;
      delete grid.supportCohort;
      return {records,tips};
    }
    Object.defineProperties(grid,{
      observeMature:{configurable:true,value:mature},
      supportCohort:{configurable:true,value:{update,stop,linked,tips}},
    });
  }
  const c=grid.supportCohort;
  try{
    const start=performance.now();
    for(let i=0;i<ticks;i++){
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
      c.update();
    }
    const installed=w.population.reduce((n,b)=>n+b.springs.filter(s=>s.closingSite).length,0);
    if(installed!==c.linked.size)throw Error('Missed a live spring');
    return {seed:w.seed,scale:w.scale,rules:w.rules,tick:w.tick,living:w.living.size,
      births:w.births,deaths:w.deaths,generation:w.maxGeneration,installed,
      completed:c.tips.length,built:c.tips.filter(t=>t.built).length,tps:1000*ticks/(performance.now()-start),
      ...(finish?c.stop():{})};
  }catch(e){
    c.stop();
    throw e;
  }
}

async function main([dir,s,z,n,interval='3000']){
  const [scale,seed,to,every]=[s,z,n,interval].map(Number);
  if(!dir || ![scale,seed,to,every].every(Number.isSafeInteger) || scale<1 || every<1 || to<1)
    throw Error('Expected FRESH_DIR SCALE SEED END [SAVE_INTERVAL]');
  await mkdir(dir);
  const host=await startChrome({scale,seed,habitat:'archipelago',controller:'adaptive',rules:161},{intervene:families});
  try{
    let t=0;
    while(t<to){
      const ticks=Math.min(600,to-t,every-t%every);
      const report=await host.intervene({ticks,finish:t+ticks===to});
      const {records,tips,...summary}=report;
      console.log(JSON.stringify(summary));
      t=report.tick;
      if(t===to)await writeFile(join(dir,'history.json'),JSON.stringify(report),{flag:'wx'});
      if(!(t%every)||t===to){
        const path=join(dir,'tick-'+t+'.ngz');
        await pipeline(host.stream(true),createWriteStream(path+'.partial',{flags:'wx'}));
        await rename(path+'.partial',path);
      }
    }
  }finally{await host.dispose()}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
