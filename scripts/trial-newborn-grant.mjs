// node scripts/trial-newborn-grant.mjs CHECKPOINT OUTPUT TICKS [both|parent|newborn]
// node scripts/trial-newborn-grant.mjs --summarize OUTPUT parent
// Each arm loads the same WebGPU save in its own process. The actual organism
// and site draws run uninterrupted. Diverged worlds do not have matched births.
// Only direct births are repriced. Offspring counts use the existing world
// attribution, which includes germinated seed and pollen contributions.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { startChrome } from './webgpu-world.mjs';

async function observe(w,{ticks,arm,finish}) {
  if (!w.trial) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    const {SoftBody}=await import('./full-sim/js/classes/SoftBody.js');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
    const config=w.fluid.config, share=config.OFFSPRING_INITIAL_ENERGY_SHARE;
    const newborn=arm==='newborn';
    const rows=[], pending=[], live=new Map();
    const meta={arm,seed:w.seed,rules:w.rules,scale:w.scale,controller:w.controller,start:w.tick,
      n:w.population.length,firstBirths:w.births,firstSprouts:w.dispersal.stats.germinated,
      share,cell:config.ENERGY_PER_MASS_POINT_BONUS,charge:config.REPRODUCTION_ADDITIONAL_COST_FACTOR,
      calls:0,noSiteTest:0,broods:0,grants:0,overhead:0,error:0,births:0};
    w.trial={meta,rows,pending,live};
    const reproduce=SoftBody.prototype.reproduce;
    SoftBody.prototype.reproduce=function(options){
      if(this.nutrientField!==w.state.nutrientField || this.failedReproductionCooldown>0)
        return reproduce.call(this,options);
      meta.calls++;
      const before=this.creatureEnergy, space=options.birthSpace, attempts=new Map();
      const birthSpace={...space,canPlace(child,...args){
        let row=attempts.get(child);
        if (!row) {
          row={tick:w.tick,parent:args[0].id,parentFrame:args[0].blueprintPoints.length,
            parentLive:args[0].massPoints.length,frame:child.blueprintPoints.length,
            cells:child.massPoints.length,sites:0,clear:0,outcome:'blocked'};
          attempts.set(child,row);
          rows.push(row);
        }
        row.sites++;
        const clear=space.canPlace(child,...args);
        if(clear){row.clear++; row.outcome='sitePayment'}
        return clear;
      }};
      const opts={...options,birthSpace};
      if(newborn) opts.newbornGrantTrial=(parent,child)=>{
        const row=attempts.get(child);
        row.quote=child.currentMaxEnergy*share;
        if (row.quote>parent.creatureEnergy) row.outcome='unaffordable';
        return row.quote;
      };
      const children=reproduce.call(this,opts);
      if(!attempts.size) meta.noSiteTest++;
      let grants=0, stored=0;
      for(const child of children){
        const row=attempts.get(child);
        row.outcome='placed';
        row.grant=child.creatureEnergy;
        row.flat=this.currentMaxEnergy*share;
        if(row.grant!==(newborn ? row.quote : row.flat)) throw Error('Grant mismatch');
        grants+=row.grant;
        for(const p of child.massPoints) stored+=p.tissueEnergy??0;
        pending.push([child,row]);
      }
      if(children.length) meta.broods++;
      const overhead=children.length?(before-grants)*meta.charge:0;
      meta.error=Math.max(meta.error,Math.abs(before-this.creatureEnergy-grants-overhead),Math.abs(stored*2-overhead));
      if(!(meta.error<1e-7) || this.creatureEnergy<0) throw Error('Birth debit mismatch '+meta.error);
      meta.grants+=grants; meta.overhead+=overhead;
      meta.births+=children.length;
      return children;
    };
  }
  const {meta,rows,pending,live}=w.trial;
  const start=performance.now();
  for(let t=0;t<ticks;t++){
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('Lost WebGPU');
    for(const [child,row] of pending){
      if(w.living.get(child.id)!==child)throw Error('Missing direct admission');
      row.id=child.id;
      row.peak=row.cells;
      row.kids=0;
      live.set(child.id,row);
    }
    pending.length=0;
    for(const [id,row] of live){
      const child=w.living.get(id);
      if(!child){row.died=w.tick; live.delete(id); continue}
      row.peak=Math.max(row.peak,child.massPoints.length);
      row.final=child.massPoints.length;
      if(child.observation.offspring>0 && !row.first)row.first=w.tick;
      row.kids=child.observation.offspring;
    }
  }
  const direct=w.births-meta.firstBirths-(w.dispersal.stats.germinated-meta.firstSprouts);
  if(direct!==meta.births) throw Error('Direct child count mismatch '+direct+' vs '+meta.births);
  const end={tick:w.tick,n:w.population.length,alive:live.size,attempts:rows.length,
    births:meta.births,seconds:(performance.now()-start)/1000};
  return finish?{meta,end,rows}:end;
}

// Count an embryo once, even if its whole placement search fails. A
// mutation enlarges the inherited frame when it adds blueprint points.
// Restoring a shed adult cell is a separate reason to need a bigger grant.
export function summarizeTrial({meta,end,rows}) {
  // Late siblings face earlier reservations. The final sibling can also
  // receive extra searches when the brood is still entirely unplaced.
  // Compare the first tested embryo separately as a check on that bias.
  const first=new Set();
  let previous;
  for(const r of rows){
    if(previous?.tick!==r.tick || previous?.parent!==r.parent)first.add(r);
    previous=r;
  }
  const groups={
    all:()=>true,
    expanded:r=>r.frame>r.parentFrame,
    unchanged:r=>r.frame===r.parentFrame,
    contracted:r=>r.frame<r.parentFrame,
    firstExpanded:r=>first.has(r) && r.frame>r.parentFrame,
    firstUnchanged:r=>first.has(r) && r.frame===r.parentFrame,
    firstContracted:r=>first.has(r) && r.frame<r.parentFrame,
    restored:r=>r.frame===r.parentFrame && r.cells>r.parentLive,
    moreLiveCells:r=>r.cells>r.parentLive,
    fewerLiveCells:r=>r.cells<r.parentLive,
    small:r=>r.frame<=4,
    medium:r=>r.frame>=5 && r.frame<8,
    large:r=>r.frame>=8,
  };
  const result={};
  for(const [group,take] of Object.entries(groups)){
    const attempts=rows.filter(take);
    const births=attempts.filter(r=>r.outcome==='placed');
    const sum=(arr,f)=>arr.reduce((s,r)=>s+f(r),0);
    const count=(arr,f)=>arr.filter(f).length;
    const outcomes={blocked:0,sitePayment:0,unaffordable:0,placed:0};
    for(const r of attempts)outcomes[r.outcome]++;
    const follow={};
    for(const age of [150,300,600,900,1200,1800,2400]){
      if(end.tick-meta.start<=age)break;
      // Both numerator and denominator exclude younger cohorts, even
      // juveniles in those cohorts that have already died or reproduced.
      const eligible=births.filter(r=>r.tick+age<=end.tick);
      follow[age]={eligible:eligible.length,
        alive:count(eligible,r=>!r.died||r.died>r.tick+age),
        parents:count(eligible,r=>r.first<=r.tick+age)};
    }
    const cells=sum(births,r=>r.cells), grants=sum(births,r=>r.grant);
    result[group]={embryos:attempts.length,sites:sum(attempts,r=>r.sites),...outcomes,
      parentsAttempted:new Set(attempts.map(r=>r.parent)).size,
      parentsSucceeded:new Set(births.map(r=>r.parent)).size,
      grants,baselineGrants:sum(births,r=>r.flat),cells,grantPerCell:cells?grants/cells:null,
      alive:count(births,r=>!r.died),
      grew:count(births,r=>r.peak>r.cells),parents:count(births,r=>r.kids>0),
      offspring:sum(births,r=>r.kids),follow};
  }
  return {meta,end,groups:result};
}

async function report(output,arm){
  if(!['parent','newborn'].includes(arm))throw Error('Expected parent or newborn');
  const data=JSON.parse(await readFile(output+'/'+arm+'.json','utf8'));
  const result=summarizeTrial(data);
  await writeFile(output+'/'+arm+'-summary.json',JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({arm,...result.groups.all}));
}

async function main(){
  const [resume,output,t,mode='both']=process.argv.slice(2);
  if(resume==='--summarize')return report(output,t);
  const ticks=Number(t);
  if(!resume||!output||!(Number.isSafeInteger(ticks)&&ticks>0)||!['parent','newborn','both'].includes(mode))
    throw Error('Expected CHECKPOINT OUTPUT TICKS [both|parent|newborn]');
  await mkdir(output,{recursive:true});
  for(const arm of mode==='both'?['parent','newborn']:[mode]){
    const host=await startChrome({resume},{intervene:observe});
    try{
      console.log(JSON.stringify({arm,tick:host.tick,adapter:host.adapter,n:host.bodyCount}));
      for(let n=0;n<ticks;){
        const count=Math.min(150,ticks-n);
        n+=count;
        const result=await host.intervene({arm,ticks:count,finish:n===ticks});
        console.log(JSON.stringify({arm,...(result.end??result)}));
        if(n===ticks)await writeFile(output+'/'+arm+'.json',JSON.stringify(result),{flag:'wx'});
      }
    }finally{await host.dispose()}
    await report(output,arm);
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) await main();
