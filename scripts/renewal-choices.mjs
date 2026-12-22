// Compare redistribution at a pair of equal-age cells. Only the isolated
// comparison can see the hypothetical split. Follow objects through loss.
import {startChrome} from './webgpu-world.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

export async function studyRenewal(w,{ticks,mode,only,parallel=true}) {
  if(!Number.isSafeInteger(ticks)||ticks<1||!['ordinary','pivot','other'].includes(mode)||
     !(w.rules>=165)||only!=null&&(!Number.isSafeInteger(only)||!w.living.has(only)))
    throw Error('Expected a positive window, renewal arm and optional living subject');
  if (w.rules >= 167) throw Error('Equal baseline renewal requires rules 165 or 166');
  const base=parallel?'./':'../sim-server/public/';
  const {renewalPair}=await import(base+'observatory/renewalPair.mjs');
  const {limbFunction}=await import(base+'observatory/limbFunction.mjs');
  const grid=w.state.spatialGrid;
  if(grid.renewalTrial || grid.observeBranchLoss || grid.expressRenewal)
    throw Error('Conflicting renewal experiment');
  if(parallel) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const direction=mode==='ordinary'?0:mode==='pivot'?1:-1;
  const subjects=new Map(),allocation=new Map(),children=new Map(),from=w.tick;
  for(const b of w.population){
    if(only!=null&&only!==b.id)continue;
    const pair=renewalPair(b);
    if(!pair)continue;
    const opening=b.massPoints.slice();
    const pivot=opening[pair.pivot],other=opening[pair.other],trait=b.surfaceGenes.renewal;
    if(direction){
      allocation.set(pivot,trait+direction*pair.amount);
      allocation.set(other,trait-direction*pair.amount);
    }
    const branch=new Set(pair.drop.map(i=>opening[i]));
    const outcome={id:b.id,born:b.observation.tick,generation:b.generation,trait,...pair,
      size:opening.length,energy:b.creatureEnergy,initialKids:b.observation.offspring,
      points:[pivot,other].map(p=>({role:p.nodeType,locus:p.policyOrigin,age:p.ageTicks,life:p.maxAgeTicks,
        prior:p.renewedTicks??0,expressed:allocation.get(p)??trait,paid:0,gone:null})),
      applied:0,splits:[],shed:0,lostEnergy:0,dead:null,children:[],livingTicks:0,cellTicks:0,
      contacts:0,sent:0,received:0,washed:0,cleanedBy:0};
    subjects.set(b.id,{b,indices:new Map(opening.map((p,i)=>[p,i])),pivot,other,branch,limb:limbFunction(w,b,branch),
      outcome,cost:b.energyCostFromRenewal??0,light:b.energyGainedFromPhotosynthesis,
      food:b.energyGainedFromEating,prey:b.energyGainedFromPredation,watching:true});
  }
  if(!subjects.size)throw Error('No eligible pair');
  let next=w.state.nextSoftBodyId;
  const admissions=next;
  const onLoss=(b,removed,expired,energy)=>{
    const subject=subjects.get(b.id);
    if(!subject)return;
    const {indices,outcome}=subject;
    const ids=[...removed].map(p=>indexOf(indices,p));
    outcome.splits.push({tick:w.tick,expired:ids.slice(0,expired),shed:ids.slice(expired),energy});
    outcome.lostEnergy+=energy;
    outcome.shed+=ids.length-expired;
  };
  function indexOf(indices,p){
    if(!indices.has(p))indices.set(p,indices.size);
    return indices.get(p);
  }
  const onContact=(b,p,row,sign)=>{
    const s=subjects.get(b.id);
    if(!s?.branch.has(p))return;
    const r=s.outcome,amount=row.flow*sign;
    r.contacts++;r.sent+=Math.max(0,amount);r.received+=Math.max(0,-amount);
    r.washed+=sign===1?row.scrubB:row.scrubA;
    r.cleanedBy+=sign===1?row.scrubA:row.scrubB;
  };
  const originals=new Map();
  function hook(name,value) {
    originals.set(name,Object.getOwnPropertyDescriptor(grid,name));
    Object.defineProperty(grid,name,{configurable:true,value});
  }
  try {
    hook('renewalTrial',{allocation});
    const clip=only==null?null:(await import(base+'observatory/renewalClip.mjs')).traceChoices(w,only,allocation,hook);
    hook('observeBranchLoss',(body,gone,n,lost)=>{
      onLoss(body,gone,n,lost);
      clip?.cut(body,gone,n,lost);
    });
    for(let i=1;i<=ticks;i++){
      w.step();
      if(parallel){await w.fluid.settled();if(!w.fluid.solver)throw Error('Lost WebGPU')}
      for(const {a,p,b,q,row} of w.state.claspPass.links){
        onContact(a,p,row,1);onContact(b,q,row,-1);
      }
      clip?.sample();
      while(next<w.state.nextSoftBodyId){
        const child=w.living.get(next++);
        if(!child||child.observation.tick!==w.tick)throw Error('Missed admission');
        const j=child.observation.journey;
        const parents=new Set([child.parentBodyId,child.pollenParentId]);
        for(const id of parents)children.get(id)?.offspring.push(child.id);
        if(![...parents].some(id=>subjects.has(id)))continue;
        const row={id:child.id,tick:w.tick,parent:child.parentBodyId,donor:child.pollenParentId??null,
          release:j?.[0]??null,fertilized:j?.[3]??null,offspring:[]};
        children.set(child.id,row);
        for(const id of parents)subjects.get(id)?.outcome.children.push(row);
      }
      for(const s of subjects.values()){
        const {b,pivot,other,outcome:r}=s;
        if(r.dead!=null)continue;
        const live=w.living.get(b.id)===b;
        if(live)for(const p of b.massPoints)indexOf(s.indices,p);
        s.limb.sample(w);
        if(s.watching)r.applied++;
        for(const [j,p] of [[0,pivot],[1,other]]){
          const site=r.points[j];
          if(site.gone!==null)continue;
          site.paid=(p.renewedTicks??0)-site.prior;
          if(!live||p.detached||!b.massPoints.includes(p)){
            site.gone=w.tick;
            site.reason=!live?'body':p.ageTicks-(p.renewedTicks??0)>=p.maxAgeTicks?'wear':'shed';
            // Keep the specified total allowance exactly while both can
            // use it. Neither member gets a bonus after a loss.
            if(s.watching){
              s.watching=false;allocation.delete(pivot);allocation.delete(other);
            }
          }
        }
        if(live){r.livingTicks++;r.cellTicks+=b.massPoints.length}
        else r.dead=w.tick;
      }
    }
    for(const child of children.values())child.alive=w.living.has(child.id);
    const results=[];
    for(const s of subjects.values()){
      const {b,outcome:r}=s;
      results.push({...r,limb:s.limb.summary(),cells:r.dead==null?b.massPoints.length:0,
        remaining:r.dead==null?b.creatureEnergy:null,renewalCost:(b.energyCostFromRenewal??0)-s.cost,
        light:b.energyGainedFromPhotosynthesis-s.light,food:b.energyGainedFromEating-s.food,
        prey:b.energyGainedFromPredation-s.prey});
    }
    return {...(clip&&{clip:clip.finish()}),mode,from,to:w.tick,seed:w.seed,rules:w.rules,scale:w.scale,entrants:next-admissions,
      alive:w.population.length,results};
  }finally{
    for(const [k,desc] of originals)if(desc)Object.defineProperty(grid,k,desc);else delete grid[k];
  }
}

export function checkRenewalClip(r,id,ticks){
  const c=r.clip,[q]=r.results;
  assert.equal(r.to-r.from,ticks);
  assert.equal(c.id,id);assert.equal(q.id,id);assert.equal(r.results.length,1);
  assert.equal(c.frames[0].t,r.from);assert.equal(c.frames.at(-1).t,r.to);
  const dates=new Set(c.frames.map(f=>f.t));
  for(let t=r.from;t<=r.to;t+=5)assert(dates.has(t));
  for(const loss of c.losses)assert(dates.has(loss.t-1)&&dates.has(loss.t));
  assert.equal(c.frames.at(-1).cells.length,q.cells);
  assert.equal(c.cuts.length,q.splits.length);
  for(const [i,f] of c.cuts.entries()){
    const {tick,expired,shed,energy}=q.splits[i];
    assert.deepEqual([f.t,f.expired,f.shed,f.energy],[tick,expired,shed,energy]);
    const removed=[...expired,...shed];
    assert(removed.length===new Set(removed).size&&expired.length&&shed.length);
    const ids=new Set(f.cells.map(p=>p[0]));
    assert(removed.every(k=>ids.has(k)&&c.sites[k].lost===tick));
  }
  assert.equal(c.grips.filter(g=>q.drop.includes(g.i)).length,q.contacts);
  assert(Math.abs(c.meals.filter(e=>q.drop.includes(e.i)).reduce((s,e)=>s+e.amount,0)-q.limb.intake)<1e-7);
  for(const f of [...c.frames,...c.cuts]) {
    const seen=new Set(f.cells.map(row=>row[0]));
    assert.equal(seen.size,f.cells.length);
    for(const p of f.cells)assert(c.sites[p[0]]&&p.length===c.fields.length&&p.slice(0,4).every(Number.isFinite));
    for(const [i,j] of f.links)assert(seen.has(i)&&seen.has(j));
  }
}

async function digest(stream){
  const hash=createHash('sha256');for await(const chunk of stream)hash.update(chunk);
  return hash.digest('hex');
}
async function main([resume,end,duration,dir,focus,...extra]){
  const ticks=Number(duration),only=focus===undefined?null:Number(focus);
  if(!resume||!end||!dir||!Number.isSafeInteger(ticks)||ticks<1||extra.length||
     (only!=null&&(!Number.isSafeInteger(only)||only<0)))
    throw Error('Expected OPEN.ngz END.ngz TICKS FRESH_DIR [ID]');
  await mkdir(dir);
  const expected=await digest(createReadStream(end).pipe(createGunzip()));
  let cohort;
  for(const mode of ['ordinary','pivot','other']){
    const host=await startChrome({resume},{intervene:studyRenewal});
    try{
      const r=await host.intervene({ticks,mode,only});
      assert.equal(r.to,r.from+ticks);
      const ids=r.results.map(({id,pivot,other,drop,amount})=>[id,pivot,other,drop,amount]);
      if(only!=null){
        checkRenewalClip(r,only,ticks);
        ids.push(r.clip.frames[0].cells.map(x=>x.slice(0,7)));
      }
      if(!cohort){
        cohort=ids;
        r.digest=await digest(host.stream(false));
        assert.equal(r.digest,expected,'Ordinary replay differs from independent archive');
      }else assert.deepEqual(ids,cohort);
      await writeFile(dir+'/'+mode+'.json',JSON.stringify(r),{flag:'wx'});
      console.log(mode,r.seed,r.from,r.to,cohort.length,r.alive,r.digest??'');
    }finally{await host.dispose()}
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
