import { WEAPON_RULES, isThorn, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { pointRole } from './displayGeometry.mjs';
import { recordedThorn } from './weaponState.mjs';

// Transient display data. A thorn can remove coating or drain a target
// without depositing venom, drawing a meal or previously being washed.
export const HIT_TICKS=24;
const histories=new WeakMap();

export function startThornHits(world){
  const grid=world.state?.spatialGrid;
  if(!grid || !(world.rules>=WEAPON_RULES) || histories.has(world) || grid.observeThorn)return;
  const recent=new Map(),ids=new WeakMap();
  let next=0,pruned=-1;
  function tag(p){
    let n=ids.get(p);
    if(!n)ids.set(p,n=++next);
    return n;
  }
  function trim(){
    if(pruned===world.tick)return;
    pruned=world.tick;
    for(const [key,row] of recent){
      if(row.tick>world.tick-HIT_TICKS)break;
      recent.delete(key);
    }
  }
  function struck(a,b,p,q,tooth,load,before,after,loss){
    if(!(loss>0 || before>after))return;
    trim();
    // Keep the latest wear and puncture separately. A lighter scrape
    // after a wound is still real, but cannot reset the wound's clock.
    const pair=tag(p)+'/'+tag(q);
    const key=pair+(loss?'p':'c');
    if(loss)recent.delete(pair+'c');
    recent.delete(key);
    recent.set(key,{a:a.id,b:b.id,p,q,tick:world.tick,before,after,loss,
      angle:Math.atan2(-load.ny,-load.nx)});
  }
  Object.defineProperty(grid,'observeThorn',{value:struck,configurable:true,writable:true});
  histories.set(world,{recent,trim});
}

export function snapshotThornHits(world){
  const h=histories.get(world);
  if(!h)return;
  h.trim();
  let rows;
  for(const {a,b,p,q,tick,before,after,loss,angle} of h.recent.values()){
    if(p.detached || q.detached || !(isThorn(p) || isSurfaceThorn(p,world.rules)))continue;
    // Follow the original points through reindexing, never by locus.
    const i=world.living.get(a)?.massPoints.indexOf(p);
    const j=world.living.get(b)?.massPoints.indexOf(q);
    if(i>=0 && j>=0)(rows??=[]).push({a,i,b,j,tick,before,after,loss,angle});
  }
  return rows;
}

export function readThornHits(rows,view,points){
  if(rows===undefined)return;
  // A thorn can strike at most one target per step.
  const invalid=()=>{throw Error('Invalid thorn contact.')};
  if(!(view.rules>=WEAPON_RULES) || !Array.isArray(rows) || !rows.length || rows.length>points*HIT_TICKS)invalid();
  const seen=new Set();
  let latest=view.tick-HIT_TICKS;
  for(const r of rows){
    if(!r || !Number.isSafeInteger(r.a) || !Number.isSafeInteger(r.b) ||
       !Number.isSafeInteger(r.tick) || r.tick<0 || r.tick<=view.tick-HIT_TICKS ||
       r.tick<latest || r.tick>view.tick || !Number.isFinite(r.loss) || r.loss<0 ||
       !Number.isFinite(r.angle) || Math.abs(r.angle)>Math.PI ||
       !Number.isFinite(r.before) || !Number.isFinite(r.after) ||
       r.before>1 || r.after<0 || r.after>r.before || !(r.loss>0 || r.before>r.after))invalid();
    const a=view.living.get(r.a),b=view.living.get(r.b);
    if(pointRole(a,r.i)===undefined || pointRole(b,r.j)===undefined ||
       !(a.source?.points ? recordedThorn(a.weaponState,r.i) :
          isThorn(a.massPoints[r.i]) || isSurfaceThorn(a.massPoints[r.i],view.rules)) ||
       r.a===r.b && r.i===r.j)invalid();
    const key=r.a+'/'+r.i+'/'+r.tick;
    if(seen.has(key))invalid();
    seen.add(key);
    latest=r.tick;
  }
  return rows;
}
