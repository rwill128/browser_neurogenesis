#!/usr/bin/env node
// Replay the same R201 Tidelands save once per owner. Sheathe only that
// animal's thorn nodes from its first loaded external tip contact onward.
// The disks, links, genes, upkeep and venom production remain in place.
// The unused stock needs less refilling, and self-strikes also cease.
// This measures the effect of using existing thorns, not replacing them.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

// Compare the paired final energy against *sheathed* point plus venom
// costs only as a reserve benchmark. Subtracting the active premium again
// would count any extra refill due to stinging twice. Storage limits,
// births and growth make this a windowed comparison, not lifetime fitness.
// The sample is owners already carrying thorns at load, sorted by first
// loaded contact then ID. This includes cell, link and filter impacts
// with mechanical work even if the load fails to remove any reserves.
// No-load touches are tallied separately in audit-weapon-returns.mjs.
// "outgoing" records energy removed from other animals by these thorns.
// "incoming" is energy taken from this animal by other animals' fangs.
// "stings" counts wounds, including punctures with no venom transfer.
// THORN_SHAM=1 repeats the entire survey with a null hook before trials.
const [resume, windowArg='360', capArg='5', scanArg='240'] = process.argv.slice(2);
const horizon=Number(windowArg), cap=Number(capArg), scan=Number(scanArg);
if (!resume || ![horizon,cap,scan].every(n=>Number.isSafeInteger(n) && n>0))
  throw Error('Usage: node scripts/trial-thorn-defense.mjs WORLD.ngz [FOLLOW_TICKS MAX_OWNERS SEARCH_TICKS]');

// Alternate enrollment at an incoming mobile fang's first resolved contact
// with a cell on the thorn owner, including zero-work touches and armor.
const threat=process.env.THORN_THREAT==='1';
// Isolate a self-strike while leaving external contact live. The protected
// surface stays an obstruction. This does not give the animal a new gene.
const ownOnly=process.env.THORN_OWN_ONLY==='1';
async function trial(w,{horizon,scan,owner,sham,threat,ownOnly}) {
  const {isThorn}=await import('./full-sim/js/classes/weaponGenes.mjs');
  const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
  const {toothReach}=await import('./full-sim/js/classes/livingSurface.mjs');
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
  const start=w.tick, grid=w.state.spatialGrid, cases=new Map(), openings=new Map();
  const candidates=new Set(w.population.filter(b=>b.massPoints.some(p=>!p.detached && isThorn(p))));
  if(grid.omitThorn || grid.omitOwnThorn || grid.weaponAudit) throw Error('Unexpected intervention');
  function listen(key,fn) {
    const prior=grid[key];
    grid[key]=(...args)=>{prior?.apply(grid,args);fn(...args);};
  }
  function fingerprint(b) {
    return {tick:w.tick, id:b.id, generation:b.generation, energy:b.creatureEnergy, rng:w.checkpoint.rng.getState(),
      pose:b.massPoints.map(p=>[p.pos.x,p.pos.y,p.prevPos.x,p.prevPos.y,p.localReserve,p.venomStock??0,p.nodeType,!!p.thorn])};
  }
  function costs() {
    return {base:0,chemistry:0,point:0,venom:0,clean:0,resistance:0,repair:0};
  }
  function row(b) {
    let r=cases.get(b);
    if (!r) {
      r={id:b.id,gen:b.generation,thornsAtLoad:b.massPoints.filter(isThorn).length,energy0:b.creatureEnergy,
        outgoing:0,incoming:0,bites:0,fangCredit:0,stings:0,self:0,contactTicks:0,targets:new Set(),
        costs:costs(),births:0,pollen:0,aliveTicks:0,cellContacts:0,linkContacts:0,filterContacts:0,omitted:0};
      cases.set(b,r);
    }
    return r;
  }
  grid.weaponAudit={
    contact(a,p,t) {
      const b=t.item.bodyRef;
      if (!threat || p.thorn || !t.item.pointRef || a===b || !candidates.has(b)) return;
      const r=row(b);
      if (!r.first && w.tick-start<=scan && b.massPoints.some(q=>!q.detached && isThorn(q))) {
        r.first=w.tick;
        r.opening=openings.get(b);
        r.attacker=a.id;
        // Positive means even an optimally aimed, fully supported thorn
        // could not touch any of the attacker's cell disks at this instant.
        // Negative does not imply a clear path, a loaded hit or a wound.
        let gap=Infinity;
        for (const h of b.massPoints) if (isThorn(h) && !h.detached) {
          for (const q of a.massPoints) if (!q.detached) {
            const dx=wrapDelta(h.pos.x-q.pos.x,w.width), dy=wrapDelta(h.pos.y-q.pos.y,w.height);
            gap=Math.min(gap,Math.hypot(dx,dy)-q.radius-h.radius*toothReach(h,w.rules));
          }
        }
        r.gap=gap;
      }
    },
    upkeep(b,p,base,chemistry) {
      if(!candidates.has(b) || !isThorn(p))return;
      const c=row(b).costs;
      c.base+=base;
      c.chemistry+=chemistry;
    },
    spend(b,p,key,n) {
      if(!candidates.has(b) || !isThorn(p))return;
      const c=row(b).costs;
      c[key]=(c[key]??0)+n;
    },
  };
  function touch(a,b,p,kind) {
    if(!candidates.has(a)||!isThorn(p)||a===b)return;
    const r=row(a);
    if (!threat && !r.first && w.tick-start<=scan) {
      r.first=w.tick;
      r.opening=openings.get(a);
      r.firstTarget=b.id;
    }
    if(r.last!==w.tick)r.contactTicks++;
    r.last=w.tick;
    r.targets.add(b.id);
    r[kind]++;
  }
  listen('observeThorn',(a,b,p,q,t,l,before,after,paid)=>{
    touch(a,b,p,'cellContacts');
    if (a===b && candidates.has(a)) row(a).self+=paid;
  });
  listen('observeLinkStrike',(a,p,b)=>touch(a,b,p,'linkContacts'));
  listen('observeFilterCut',(a,b,p)=>touch(a,b,p,'filterContacts'));
  listen('observePartnerWound',(a,b,p,q,removed,credited,thorn)=>{
    if(candidates.has(a)) {
      const r=row(a);
      if(thorn){r.outgoing+=removed;r.stings++;}
      else r.fangCredit+=credited;
    }
    if(!thorn && candidates.has(b)){const r=row(b);r.incoming+=removed;r.bites++;}
  });
  const focal=owner && w.living.get(owner.id);
  if(sham)grid.omitThorn=()=>false;
  if(owner){
    if(!candidates.has(focal))throw Error('Owner missing');
    grid[ownOnly?'omitOwnThorn':'omitThorn']=(b,p)=>{
      if(b!==focal || !isThorn(p) || w.tick<owner.first)return false;
      row(focal).omitted++;
      return true;
    };
  }
  for(const b of candidates)row(b);
  const through=owner?owner.first+horizon-1:start+scan+horizon-1;
  while(w.tick<through) {
    if(w.tick<start+scan)for(const [b,r] of cases) {
      if(!r.first && !r.died && (!owner || b===focal)) {
        // Count the entire contact tick, including incoming bites preceding
        // this tip in the processing order. Ignore earlier costs and births.
        r.energy0=b.creatureEnergy;
        r.costs=costs();
        if (threat) {
          r.targets.clear();
          r.stings=r.outgoing=r.contactTicks=r.cellContacts=r.linkContacts=r.filterContacts=0;
        }
        r.self=r.incoming=r.bites=r.fangCredit=r.births=r.pollen=0;
        openings.set(b,fingerprint(b));
      }
    }
    if(owner && w.tick+1===owner.first) {
      const r=row(focal);
      if(r.first||r.died)throw Error('Mismatched replay before contact');
      r.opening=openings.get(focal);
      r.first=owner.first;
    }
    const births=w.births;
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver)throw Error('Lost GPU');
    if(w.births!==births)for(const child of w.population)if(child.observation.tick===w.tick) {
      for(const [b,r] of cases) {
        if(child.parentBodyId===b.id)r.births++;
        if(child.pollenParentId===b.id)r.pollen++;
      }
    }
    for(const [b,r] of cases){
      if(!r.died && !w.living.has(b.id)) r.died=w.tick;
      if(r.first && !r.died)r.aliveTicks++;
      if(w.tick===r.first+horizon-1)r.outcome={
        ...r,costs:{...r.costs},targets:[...r.targets],energy:r.died?0:b.creatureEnergy,cells:r.died?0:b.massPoints.length,
      };
    }
  }
  const rows=[...cases.values()].map(r=>r.outcome).filter(Boolean).sort((a,b)=>a.first-b.first||a.id-b.id);
  return {seed:w.seed,start,through,scan,horizon,threat,ownOnly,initial:candidates.size,rows};
}
async function run(owner,sham=false) {
  const host=await startChrome({resume},{intervene:trial});
  try {
    assert.equal(host.rules,201);
    assert.equal(host.habitat,'tidelands');
    return await host.intervene({horizon,scan,owner,sham,threat,ownOnly});
  } finally {await host.dispose();}
}
const {rows,...meta}=await run(null);
const compact=({opening,...r})=>r;
const sham=process.env.THORN_SHAM==='1';
if (sham) assert.deepEqual(await run(null,true),{...meta,rows},'Null intervention changed the exposure cohort');
console.log(JSON.stringify({...meta,cap,sham,exposed:rows.length,normal:rows.map(compact)}));
for(const normal of rows.slice(0,cap)) {
  const shadow=await run({id:normal.id,first:normal.first});
  const muted=shadow.rows.find(r=>r.id===normal.id);
  assert.deepEqual(muted?.opening,normal.opening);
  assert.equal(muted.self,0);
  if (!ownOnly) assert((threat || muted.omitted>0) && muted.contactTicks===0 && muted.stings===0 && muted.outgoing===0);
  for(const r of [normal,muted]) {
    assert(r.costs.base>0 && r.costs.point>0,'Check weaponAudit hooks');
    assert(Object.values(r.costs).every(n=>Number.isFinite(n) && n>=0));
  }
  const reserveDelta=normal.energy-muted.energy;
  const sheathedPremium=muted.costs.point+muted.costs.venom;
  console.log(JSON.stringify({...meta,id:normal.id,reserveDelta,sheathedPremium,
    normal:compact(normal),muted:compact(muted)}));
}
