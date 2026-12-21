import { venomCapacity } from '../full-sim/js/classes/thornVenom.mjs';
import { dyeActivity } from '../full-sim/js/classes/dyeChemistry.mjs';

// Short-lived display observations. Keep the last actual change of each
// kind between two physical points. A later shot must not follow a new
// point that inherited the slot of a shed limb.
export const PULSE_TICKS=24;
const sessions=new WeakMap();

export function startSurfacePulses(world) {
  const grid=world.state?.spatialGrid;
  if(!(world.rules>=158) || !grid || sessions.has(world) || grid.observeSurfacePulse)return;
  const tags=new WeakMap(), live=new Map();
  let next=0,pruned=-1;
  function tag(p){
    let n=tags.get(p);
    if(!n) tags.set(p,n=++next);
    return n;
  }
  function trim(){
    if(pruned===world.tick)return;
    pruned=world.tick;
    for(const [key,row] of live){
      if(row.tick>world.tick-PULSE_TICKS)break;
      live.delete(key);
    }
  }
  // Use a separate hook from the research instruments. A paused display
  // may stop asking for frames, so prune on emission as well as on read.
  const observe=(a,p,b,q,sting,clean,venomRemoved,wash)=>{
    trim();
    const key=tag(p)+'/'+tag(q)+(sting?'v':'c');
    // At high speed several strokes can happen between displayed frames.
    // Keep the crossing's own timestamp separate from the latest stroke.
    const lift=wash && (lifted(wash) ? world.tick : live.get(key)?.lift);
    live.delete(key);
    live.set(key,{tick:world.tick,a:a.id,p,b:b.id,q,sting,clean,venomRemoved,wash,lift});
  };
  Object.defineProperty(grid,'observeSurfacePulse',{value:observe,configurable:true});
  sessions.set(world,{live,trim});
}

export function snapshotPulses(world){
  const s=sessions.get(world);
  if(!s)return;
  s.trim();
  let rows;
  for(const {tick,a,p,b,q,sting,clean,venomRemoved,wash,lift} of s.live.values()){
    if(p.detached || q.detached)continue;
    const i=world.living.get(a)?.massPoints.indexOf(p), j=world.living.get(b)?.massPoints.indexOf(q);
    if(!(i>=0 && j>=0))continue;
    const row={tick,a,i,b,j,sting,clean,venomRemoved};
    if(wash)row.wash={...wash};
    if(lift>world.tick-PULSE_TICKS)row.lift=lift;
    (rows??=[]).push(row);
  }
  return rows;
}

const fraction=x=>Number.isFinite(x) && x>=0 && x<=1;
const lifted=w=>!dyeActivity({dyeLoad:w.dyeBefore}) && dyeActivity({dyeLoad:w.dyeAfter})>0;
function validWash(r,tick){
  const w=r.wash;
  if(w===undefined)return r.lift===undefined; // earlier recordings
  return r.clean && w && [w.toxin,w.mucus,w.dyeBefore,w.dyeAfter].every(fraction) &&
    w.dyeBefore>=w.dyeAfter && Number.isFinite(w.cost) && w.cost>0 &&
    Math.abs(r.clean-(r.venomRemoved+w.toxin+w.mucus+w.dyeBefore-w.dyeAfter))<1e-12 &&
    (r.lift===undefined || (Number.isSafeInteger(r.lift) && r.lift>=1 &&
      r.lift>tick-PULSE_TICKS && r.lift<=r.tick)) && (r.lift===r.tick)===lifted(w);
}

export function washedMaterials(r){
  const w=r.wash;
  return [r.venomRemoved && 'venom', w?.toxin && 'toxin', w?.dyeBefore>w?.dyeAfter && 'dye',
    w?.mucus && 'mucus'].filter(Boolean);
}
export function readPulses(rows,view,points){
  if(rows===undefined)return;
  // A living point can emit at most one sting and one wash per tick.
  if(!(view.rules>=158) || !Array.isArray(rows) || !rows.length || rows.length>points*PULSE_TICKS*2)
    throw Error('Invalid surface pulses.');
  function validSite(id,i){
    const body=view.living.get(id);
    return Number.isSafeInteger(id) && id>=0 && body && Number.isSafeInteger(i)
      && i>=0 && i<(body.cellCount??body.massPoints.length);
  }
  function venomous(body,i){
    // Packed views carry only expressed weapons. Avoid waking the mesh.
    if (body.cellCount===undefined) return venomCapacity(body.massPoints[i])>0;
    const row=body.weaponState;
    if(row) for(let k=1;k<row.length && row[k]<=i;k+=6)
      if(row[k]===i)return row[k+2] && row[k+3]>0;
    return false;
  }
  let prior=Math.max(1,view.tick-PULSE_TICKS+1);
  const seen=new Set(), emitters=new Set();
  for(const r of rows){
    if(!r || !Number.isSafeInteger(r.tick) || r.tick<prior || r.tick>view.tick ||
        !validSite(r.a,r.i) || !validSite(r.b,r.j) || r.a===r.b && (r.clean || r.i===r.j) ||
        !fraction(r.sting) || !fraction(r.clean) || !!r.sting===!!r.clean ||
        !fraction(r.venomRemoved) || r.venomRemoved>r.clean+1e-12 || !validWash(r,view.tick) ||
        (r.sting && (r.venomRemoved || !venomous(view.living.get(r.a),r.i))))
      throw Error('Invalid surface pulse.');
    if(r.tick!==prior)emitters.clear();
    const emitter=r.a+'/'+r.i+(r.sting?'v':'c');
    const key=r.a+'/'+r.i+'/'+r.b+'/'+r.j+(r.sting?'v':'c');
    if(seen.has(key) || emitters.has(emitter))throw Error('Duplicate surface pulse.');
    seen.add(key);
    emitters.add(emitter);
    prior=r.tick;
  }
  return rows;
}
