// node scripts/weapon-washes.mjs START.ngz MATCHING_END.ngz END_TICK WINDOW OUT.json
// Observe wounds and settled grips before the viewer truncates either list.
// A weapon is one physical cell, even when its index or the victim's changes.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {createGunzip} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {startChrome} from './webgpu-world.mjs';

// Serialized into a private Chrome world. No state from this observer is
// written into saves. All prior observers still receive the original calls.
export async function weaponWashes(w,{to,window,parallel=true}){
  const from=w.tick,grid=w.state.spatialGrid;
  if(w.rules!==161 || !(window>0 && window<to-from) || ![window,to].every(Number.isSafeInteger) ||
    grid.omitCleaning || grid.omitClasp || grid.omitExchange)throw Error('Expected an ordinary R161 window');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const base=parallel?'./':'../sim-server/public/';
  const {tissueName}=await import(base+'observatory/tissues.mjs');
  const byWeapon=new WeakMap(),index=new WeakMap(),undo=[],cases=[],atEnd=new Map();
  let n=0,grips=0,strokes=0,wounds=0,checked=0;
  function serial(p){
    if(!index.has(p))index.set(p,n++);
    return index.get(p);
  }
  function kin(a,b){
    const parents=b=>[b.parentBodyId,b.pollenParentId].filter(Number.isSafeInteger);
    const x=parents(a),y=parents(b);
    return x.includes(b.id)?'victimParent':y.includes(a.id)?'victimChild':
      x.some(id=>y.includes(id))?'siblings':'other';
  }
  function record(a,p,b){
    if(!byWeapon.has(p))byWeapon.set(p,new Map());
    const table=byWeapon.get(p);
    if(!table.has(b.id)){
      const r={weapon:serial(p),role:tissueName(p),owner:a.id,victim:b.id,kin:kin(a,b),
        first:w.tick,priorGrips:0,priorWashes:0,firstWound:null};
      table.set(b.id,{r,injured:new Set()});
      cases.push(r);
    }
    const entry=table.get(b.id);
    if(entry.r.owner!==a.id)throw Error('Weapon changed body');
    return entry;
  }
  function wrap(name,after){
    const d=Object.getOwnPropertyDescriptor(grid,name),prior=grid[name];
    Object.defineProperty(grid,name,{configurable:true,value:function(...args){
      const r=prior?.apply(this,args);
      after(...args);
      return r;
    }});
    undo.push(()=>{if(d)Object.defineProperty(grid,name,d);else delete grid[name]});
  }
  function wound(a,b,p,q,removed,credited,thorn){
    if(!(removed>0) || a===b)return;
    wounds++;
    const {r,injured}=record(a,p,b);
    if(r.role!==(thorn?'Thorn':'Fang'))throw Error('Weapon mismatch');
    if(r.firstWound===null){
      Object.assign(r,{firstWound:w.tick,firstTissue:tissueName(q),firstTarget:serial(q),
        injuredWhileGripped:r.lastGrip===w.tick-1,washedPreviousTick:r.lastWash===w.tick-1,
        hits:0,removed:0,credited:0,initialGrips:0,initialWashes:0,
        laterGrips:0,dirty:0,patch:0,washes:0,sameTick:0,injuredCleaner:0,
        cost:0,dye:0,mucus:0,venom:0,toxin:0,restored:0,
        sent:0,received:0,repeatHits:0,laterLoss:0});
      const end=w.tick+window;
      if(end<=to){
        if(!atEnd.has(end))atEnd.set(end,[]);
        atEnd.get(end).push({r,p});
      }
    }
    if(w.tick>r.firstWound+window)return;
    injured.add(serial(q));
    r.hits++;r.removed+=removed;r.credited+=credited;r.lastWound=w.tick;
    if(r.firstWash!=null && w.tick>r.firstWash){r.repeatHits++;r.laterLoss+=removed}
  }
  function direction(a,p,b,q){
    if(p.nodeType!==0)return;
    const {r}=record(a,p,b);
    r.lastGrip=w.tick;
    if(r.firstWound===null){r.priorGrips++;return}
    if(w.tick===r.firstWound){r.initialGrips++;return}
    if(w.tick>r.firstWound+window)return;
    r.laterGrips++;r.firstGrip??=w.tick;
    if(!(p.dyeLoad>0 || p.fouling>0 || p.venomLoad>0 || p.toxinLoad>0))return;
    r.dirty++;
    if(q.cleaning>0 && q.localReserve>0)r.patch++;
  }
  function prepare(a,b,p,q){
    grips++;
    direction(a,p,b,q);
    direction(b,q,a,p);
  }
  function wash(b,q,a,p,added,removed,venom,details,before,after){
    if(!(removed>0))return;
    strokes++;
    if(p.nodeType!==0)return;
    const {r,injured}=record(a,p,b);
    if(r.lastGrip!==w.tick)throw Error('Missing settled grip');
    r.lastWash=w.tick;
    if(r.firstWound===null){r.priorWashes++;return}
    if(w.tick===r.firstWound){r.initialWashes++;return}
    if(w.tick>r.firstWound+window)return;
    if(r.firstWash==null){
      r.firstWash=w.tick;r.cleaner=serial(q);r.cleanerRole=tissueName(q);
      r.firstCost=details.cost;r.firstBefore=before;r.firstAfter=after;
    }
    r.washes++;
    if(w.tick===r.lastWound)r.sameTick++;
    if(injured.has(serial(q)))r.injuredCleaner++;
    if(before===0 && after>0)r.restored++;
    r.cost+=details.cost;r.dye+=details.dyeBefore-details.dyeAfter;
    r.venom+=venom;r.mucus+=details.mucus;r.toxin+=details.toxin;
  }
  function flow(a,p,b,scrub,sent,holds){
    if(p.nodeType!==0)return;
    const {r}=record(a,p,b);
    if((scrub>0)!==(r.lastWash===w.tick))throw Error('Missing stroke');
    if(r.firstWound===null || w.tick<=r.firstWound || w.tick>r.firstWound+window)return;
    if(scrub>0 && r.firstWash===w.tick)r.victimHeld=holds;
    if(sent>0)r.sent+=sent;
    else r.received-=sent;
  }
  function settle(row,a,p,b,q){
    checked++;
    flow(a,p,b,row.scrubA,-row.flow,false);
    flow(b,q,a,row.scrubB,row.flow,true);
  }
  const start=performance.now();
  try{
    wrap('observePartnerWound',wound);
    wrap('omitCleaning',prepare);
    wrap('observeSurfacePulse',wash);
    wrap('observeClasp',settle);
    while(w.tick<to){
      w.step();
      if(parallel){
        await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
      for(const {r,p} of atEnd.get(w.tick)??[]){
        const body=w.living.get(r.owner);
        r.victimAlive=w.living.has(r.victim);
        r.ownerAlive=!!body;
        r.intact=!!body?.massPoints.includes(p);
      }
      atEnd.delete(w.tick);
    }
    if(checked!==grips)throw Error('Incomplete grip history');
    return {seed:w.seed,scale:w.scale,rules:w.rules,from,to,window,grips,wounds,strokes,cases,
      tps:1000*(to-from)/(performance.now()-start)};
  }finally{for(const f of undo.reverse())f()}
}

export function cohort(result){
  const {cases,to,window}=result;
  const wounded=cases.filter(r=>r.firstWound!==null);
  const full=wounded.filter(r=>r.firstWound+window<=to);
  const n=pick=>full.filter(pick).length;
  for(const r of full){
    assert.equal(typeof r.intact,'boolean');
    assert(r.washes<=r.patch && r.patch<=r.dirty && r.dirty<=r.laterGrips);
  }
  return {seed:result.seed,from:result.from,to,window,observed:wounded.length,full:full.length,
    earlier:n(r=>r.priorWashes),same:n(r=>r.initialWashes),attached:n(r=>r.laterGrips),
    coated:n(r=>r.dirty),funded:n(r=>r.patch),washed:n(r=>r.washes),
    distinctTicks:n(r=>r.washes>r.sameTick),injuredCell:n(r=>r.injuredCleaner),
    newSeries:n(r=>r.washes && !r.priorWashes && !r.initialWashes),
    hitAgain:n(r=>r.repeatHits),eitherDied:n(r=>!r.ownerAlive || !r.victimAlive),
    weaponShed:n(r=>r.ownerAlive && !r.intact),tps:result.tps};
}

async function main([resume,expected,end,span,path]){
  if(!path)throw Error('Expected START.ngz MATCHING_END.ngz END_TICK WINDOW OUT.json');
  const host=await startChrome({resume},{intervene:weaponWashes});
  async function digest(chunks){
    const hash=createHash('sha256');
    for await(const chunk of chunks)hash.update(chunk);
    return hash.digest('hex');
  }
  try{
    const r=await host.intervene({to:Number(end),window:Number(span)});
    r.hash=await digest(host.stream(false));
    const target=await digest(createReadStream(expected).pipe(createGunzip()));
    assert.equal(r.hash,target,'Observed world diverged from uninstrumented run');
    const summary=cohort(r);
    await writeFile(path,JSON.stringify(r),{flag:'wx'});
    console.log(JSON.stringify(summary));
  }finally{await host.dispose()}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
