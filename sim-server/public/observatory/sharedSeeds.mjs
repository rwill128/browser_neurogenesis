import { SEED_DIET_RULES } from './seedDiet.mjs';

// Gross intake, before the eater puts a share into provisions. A seed is
// the mote, never a map coordinate, disposable array slot or embryo ID.
// The weak label survives a long rest without keeping the embryo alive.
// Numeric records are bounded independently of the number of live seeds.
const sessions=new WeakMap();
const pendingLimit=192,sharedLimit=48,partLimit=8;
export const SHARED_SEED_TICKS=600, SHARED_SEED_ROWS=6;

function observe(s,body,cell,m,child,tick,amount){
  if(!(amount>0) || tick<=s.since || !m.bitten || !nat(body.id))return;
  const id=body.id, remaining=child.creatureEnergy;
  let serial=s.tags.get(m);
  const known=serial!==undefined;
  if(!known)s.tags.set(m,serial=++s.next);
  let row=s.shared.get(serial)??s.pending.get(serial);
  if(!row){
    const {tick:first,eater:firstEater,provision}=m.bitten;
    // A checkpoint preserves only first eater and opening reserve. Never
    // assign missing portions to that eater, including after cache eviction.
    const earlier=known||first<tick ? Math.max(0,provision-(remaining+amount)) : 0;
    row={serial,parent:nat(child.parentBodyId)?child.parentBodyId:null,donor:nat(child.pollenParentId)?child.pollenParentId:null,
      release:m.journey?.[0]??null,formed:m.journey?.[3]??null,first,firstEater,start:tick,
      last:tick,provision,earlier,remaining,other:0,coTicks:0,coRuns:0,lastTogether:null,parts:[]};
  }else{
    const prev=row.parts.length>=2?s.shared:s.pending;
    prev.delete(serial);
    if(row.last===tick && row.lastTogether!==tick){
      // Every paying eater has a part until the cap. A first unlisted
      // payer on this tick must not be counted twice by different mouths.
      if(s.last.get(serial)!==id){
        if(row.lastTogether!==tick-1)row.coRuns++;
        row.lastTogether=tick;
        row.coTicks++;
      }
    }
    row.last=tick;
    row.remaining=remaining;
  }
  let p=row.parts.find(v=>v.id===id);
  if(!p && row.parts.length<partLimit){
    p={id,first:tick,last:tick,bites:0,amount:0,slot:-1};
    row.parts.push(p);
  }
  if(p){
    p.bites++;p.amount+=amount;p.last=tick;
    p.slot=body.massPoints?.indexOf(cell)??-1; // Historical only. Never pin by this slot.
  }else row.other+=amount;
  const shared=row.parts.length>=2;
  if(!shared && remaining===0){s.last.delete(serial);return}
  s.last.set(serial,id);
  const cache=shared?s.shared:s.pending;
  cache.set(serial,row);
  if(cache.size>(shared?sharedLimit:pendingLimit)){
    const oldest=cache.keys().next().value;
    cache.delete(oldest);s.last.delete(oldest);
  }
}

// Install at the first live view boundary, never during a dormant decode.
// Preserve and chain a passive recorder that already owns the same event.
export function startSharedSeeds(world){
  const grid=world.state?.spatialGrid;
  if(!grid || !(world.rules>=SEED_DIET_RULES))return false;
  const active=sessions.get(grid);
  if(active)return active.world.deref()===world && grid.observeSeedBite===active.handler;
  const old=Object.getOwnPropertyDescriptor(grid,'observeSeedBite'),prior=grid.observeSeedBite;
  if(old&&!old.configurable || prior!==undefined&&typeof prior!=='function')return false;
  const s={world:new WeakRef(world),since:world.tick,tags:new WeakMap(),next:0,
    pending:new Map(),shared:new Map(),last:new Map(),old};
  s.handler=function(body,p,m,child,tick,amount,match,power){
    observe(s,body,p,m,child,tick,amount);
    return prior?.call(this,body,p,m,child,tick,amount,match,power);
  };
  Object.defineProperty(grid,'observeSeedBite',{value:s.handler,writable:true,configurable:true});
  sessions.set(grid,s);
  return true;
}

export function stopSharedSeeds(world){
  const grid=world.state?.spatialGrid,s=sessions.get(grid);
  if(s?.world.deref()!==world)return;
  if(grid.observeSeedBite===s.handler){
    if(s.old)Object.defineProperty(grid,'observeSeedBite',s.old);
    else delete grid.observeSeedBite;
  }
  sessions.delete(grid);
}

// The first two positively observed animals establish a shared meal.
// Same mouth or different mouths of one animal do not. The stock is
// measured at the last bite. There is no inference about later sprouting.
export function snapshotSharedSeeds(world){
  const grid=world.state?.spatialGrid,s=sessions.get(grid);
  if(!s?.shared.size || s.world.deref()!==world || grid.observeSeedBite!==s.handler)return;
  const rows=[];
  const recent=[...s.shared.values()];
  for(let i=recent.length-1;i>=0&&rows.length<SHARED_SEED_ROWS;i--){
    const r=recent[i];
    if(world.tick-r.last>=SHARED_SEED_TICKS)break;
    rows.push({...r,parts:r.parts.map(p=>({...p}))});
  }
  if(rows.length)return {since:s.since,rows};
}

export function sharedSeedFor(world,id){
  const data=world.sharedSeeds??(!world.buffers?snapshotSharedSeeds(world):undefined);
  return data?.rows.find(r=>r.parts.some(p=>p.id===id));
}

const nat=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>Number.isFinite(n)&&n>0;
const nonnegative=n=>Number.isFinite(n)&&n>=0;
// Receipts can outlive a consumer or a cell. No current slot lookup or
// living-body requirement is valid when checking a historical transfer.
export function validSharedSeeds(data,tick,rules){
  if(!(rules>=SEED_DIET_RULES) || !nat(tick)||!nat(data?.since)||data.since>=tick||
     !Array.isArray(data.rows)||!data.rows.length||data.rows.length>SHARED_SEED_ROWS)return false;
  let last=tick;
  const seen=new Set();
  for(const r of data.rows){
    if(!nat(r?.serial)||!r.serial||seen.has(r.serial)||!nat(r.firstEater)||
       !(r.parent===null||nat(r.parent))||!(r.donor===null||nat(r.donor))||
       !(r.release===null&&r.formed===null || nat(r.release)&&nat(r.formed)&&r.release<r.formed&&r.formed<r.first)||
       !nat(r.first)||!r.first||!nat(r.start)||r.first>r.start||r.start<=data.since||
       !nat(r.last)||r.last<r.start||r.last>last||tick-r.last>=SHARED_SEED_TICKS||
       !positive(r.provision)||!nonnegative(r.remaining)||r.remaining>=r.provision||
       !nonnegative(r.earlier)||!nonnegative(r.other)||
       !nat(r.coTicks)||!nat(r.coRuns)||r.coRuns>r.coTicks||
       (r.coTicks? !r.coRuns||!nat(r.lastTogether)||r.lastTogether>r.last||
          r.lastTogether-r.start+1<r.coTicks+r.coRuns-1 : r.lastTogether!==null)||
       !Array.isArray(r.parts)||r.parts.length<2||r.parts.length>partLimit||
       (r.other>0&&r.parts.length<partLimit))return false;
    seen.add(r.serial);last=r.last;
    let total=r.earlier+r.remaining+r.other,end=0,first=r.start,bites=0,atOverlap=0;
    const ids=new Set();
    for(const p of r.parts){
      if(!nat(p?.id)||ids.has(p.id)||!nat(p.first)||p.first<first||!nat(p.last)||p.last<p.first||
         p.last>r.last||!nat(p.bites)||!p.bites||(p.first<p.last&&p.bites<2)||
         !positive(p.amount)||!(p.slot===-1||nat(p.slot)))return false;
      if(p.first<=r.lastTogether && p.last>=r.lastTogether &&
         (p.first===r.lastTogether||p.last===r.lastTogether||p.bites>=3))atOverlap++;
      first=p.first;end=Math.max(end,p.last);total+=p.amount;bites+=p.bites;
      ids.add(p.id);
    }
    if(!Number.isFinite(total)||Math.abs(total-r.provision)>1e-9*r.provision||
       r.parts[0].first!==r.start||(!r.other&&(end!==r.last||2*r.coTicks>bites||(r.coTicks&&atOverlap<2)))||
       (r.coTicks&&r.parts[1].first>r.lastTogether))return false;
  }
  return true;
}
