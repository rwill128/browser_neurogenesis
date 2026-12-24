import { LINK_RULES } from '../full-sim/js/engine/linkTissue.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { isThorn, isSurfaceThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { pointRole } from './displayGeometry.mjs';
import { recordedThorn } from './weaponState.mjs';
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
      if(row.bite?.tick>world.tick-PULSE_TICKS)continue;
      live.delete(key);
    }
  }
  // Use a separate hook from the research instruments. A paused display
  // may stop asking for frames, so prune on emission as well as on read.
  const observe=(a,p,b,q,sting,clean,venomRemoved,wash,before,after)=>{
    trim();
    const i=tag(p),j=tag(q);
    const key=i+'/'+j+(sting?'v':'c');
    // At high speed several strokes can happen between displayed frames.
    // Keep the crossing's own timestamp separate from the latest stroke.
    const previous=live.get(key);
    // Only uninterrupted, observed work on these exact two physical
    // surfaces contributes. A missed tick starts a new series, even if
    // a grip stayed intact or the same field of dye is still visible.
    let series;
    if(wash && before!=null && after!=null){
      const prior=previous?.tick===world.tick-1 && previous.series;
      series={start:prior?.start??world.tick,first:prior?.first??before,before,after,
        paid:(prior?.paid??0)+wash.cost};
      // The preceding wash can fall between display frames. Carry the
      // actual residue only for consecutive payments on these two sites.
      if(prior && wash.dyeBefore>0)series.previousDye=previous.wash.dyeAfter;
    }
    const lift=wash && (lifted(wash) ? world.tick : previous?.lift);
    const bite=wash && previous?.bite;
    let mutual=wash && previous?.mutual;
    const reverse=wash && live.get(j+'/'+i+'c');
    if(reverse?.tick===world.tick)reverse.mutual=mutual=world.tick;
    live.delete(key);
    live.set(key,{tick:world.tick,a:a.id,p,b:b.id,q,sting,clean,venomRemoved,wash,series,lift,bite,mutual});
  };
  Object.defineProperty(grid,'observeSurfacePulse',{value:observe,configurable:true});
  // A later wound must come from the washed weapon and hit the paying
  // cell. Never infer this from a wound elsewhere on the same animal.
  function wounded(a,weapon,b,target,removed,thorn){
    if(!live.size || !(removed>0))return;
    const i=tags.get(target),j=tags.get(weapon);
    if(!i || !j)return;
    const row=live.get(i+'/'+j+'c');
    if(row?.wash && row.a===b.id && row.b===a.id && row.tick<world.tick && row.tick>world.tick-PULSE_TICKS)
      row.bite={tick:world.tick,washed:row.tick,removed,...(thorn && {thorn:true})};
  }
  Object.defineProperty(grid,'observeWashedBite',{value:wounded,configurable:true});
  sessions.set(world,{live,trim});
}

export function snapshotPulses(world){
  const s=sessions.get(world);
  if(!s)return;
  s.trim();
  let rows;
  for(const {tick,a,p,b,q,sting,clean,venomRemoved,wash,series,lift,bite,mutual} of s.live.values()){
    if(p.detached || q.detached)continue;
    const i=world.living.get(a)?.massPoints.indexOf(p), j=world.living.get(b)?.massPoints.indexOf(q);
    if(!(i>=0 && j>=0))continue;
    const row={tick,a,i,b,j,sting,clean,venomRemoved};
    if(wash)row.wash={...wash};
    if(series)row.series={...series};
    if(bite?.tick>world.tick-PULSE_TICKS)row.bite={...bite};
    if(lift>world.tick-PULSE_TICKS)row.lift=lift;
    if(mutual>world.tick-PULSE_TICKS)row.mutual=mutual;
    (rows??=[]).push(row);
  }
  return rows;
}

const fraction=x=>Number.isFinite(x) && x>=0 && x<=1;
const lifted=w=>!dyeActivity({dyeLoad:w.dyeBefore}) && dyeActivity({dyeLoad:w.dyeAfter})>0;
function validWash(r,tick){
  const w=r.wash;
  const b=r.bite,s=r.series;
  if(s!==undefined && (!w || !s || !Number.isSafeInteger(s.start) || s.start<1 || s.start>r.tick ||
      !fraction(s.before) || !fraction(s.after) || !fraction(s.first) || s.before>s.after ||
      !Number.isFinite(s.paid) || s.paid<w.cost ||
      s.previousDye!==undefined && (!fraction(s.previousDye) || s.start===r.tick || !(w.dyeBefore>0)) ||
      s.start===r.tick && (s.before!==s.first || s.paid!==w.cost)))return false;
  if(b!==undefined && (!w || !b || !Number.isSafeInteger(b.tick) || !Number.isSafeInteger(b.washed) ||
      b.washed<1 || b.washed>r.tick || b.washed>=b.tick || b.washed<=b.tick-PULSE_TICKS ||
      b.tick<=tick-PULSE_TICKS || b.tick>tick || !Number.isFinite(b.removed) || b.removed<=0))return false;
  if(r.tick<=tick-PULSE_TICKS && !b)return false;
  if(r.mutual!==undefined && (!w || !Number.isSafeInteger(r.mutual) || r.mutual<1 ||
      r.mutual<=tick-PULSE_TICKS || r.mutual>r.tick))return false;
  if(w===undefined)return r.lift===undefined; // earlier recordings
  return r.clean && w && [w.toxin,w.mucus,w.dyeBefore,w.dyeAfter].every(fraction) &&
    w.dyeBefore>=w.dyeAfter && Number.isFinite(w.cost) && w.cost>0 &&
    Math.abs(r.clean-(r.venomRemoved+w.toxin+w.mucus+w.dyeBefore-w.dyeAfter))<1e-12 &&
    (r.lift===undefined || (Number.isSafeInteger(r.lift) && r.lift>=1 &&
      r.lift>tick-PULSE_TICKS && r.lift<=r.tick)) && (r.lift===r.tick)===lifted(w);
}

// Both cells had to remove material from one another on the same tick.
export function mutualWashes(rows){
  const active=new Map(),both=new Map();
  for(const r of rows??[]){
    if(!r.clean)continue;
    const tick=r.mutual??r.tick;
    const direct=r.a+'/'+r.i+'/'+r.b+'/'+r.j+'/'+tick;
    const back=r.b+'/'+r.j+'/'+r.a+'/'+r.i+'/'+tick;
    if(active.has(back)){both.set(active.get(back),tick);both.set(r,tick)}
    active.set(direct,r);
  }
  return both;
}

export function washedMaterials(r){
  const w=r.wash;
  return [r.venomRemoved && 'venom', w?.toxin && 'toxin', w?.dyeBefore>w?.dyeAfter && 'dye',
    w?.mucus && 'mucus'].filter(Boolean);
}
export function readPulses(rows,view,points){
  if(rows===undefined)return;
  // A thorn hitting a link can deliver one shared dose to its two ends.
  // The link may have been severed by the time the frame reaches us.
  const perTick = view.rules >= LINK_RULES ? 3 : 2;
  if(!(view.rules>=158) || !Array.isArray(rows) || !rows.length || rows.length>points*PULSE_TICKS*perTick)
    throw Error('Invalid surface pulses.');
  function validSite(id,i){
    const body=view.living.get(id);
    return Number.isSafeInteger(id) && id>=0 && body && Number.isSafeInteger(i)
      && i>=0 && i<(body.cellCount??body.massPoints.length);
  }
  function matchesWeapon(body,i,thorn){
    if(thorn!==undefined && thorn!==true)return false;
    const actual=body.source?.points ? recordedThorn(body.weaponState,i) :
      isThorn(body.massPoints[i]) || isSurfaceThorn(body.massPoints[i],view.rules);
    return actual ? thorn===true : !thorn && pointRole(body,i)===NodeType.PREDATOR;
  }
  function venomous(body,i){
    // Packed views carry only expressed weapons. Avoid waking the mesh.
    if (body.cellCount===undefined) return venomCapacity(body.massPoints[i])>0;
    const row=body.weaponState;
    if(row) for(let k=1;k<row.length && row[k]<=i;k+=6)
      if(row[k]===i)return row[k+2] && row[k+3]>0;
    return false;
  }
  let prior=1;
  const seen=new Set(), emitters=new Map();
  for(const r of rows){
    if(!r || !Number.isSafeInteger(r.tick) || r.tick<prior || r.tick>view.tick ||
        !validSite(r.a,r.i) || !validSite(r.b,r.j) || r.a===r.b && (r.clean || r.i===r.j) ||
        !fraction(r.sting) || !fraction(r.clean) || !!r.sting===!!r.clean ||
        !fraction(r.venomRemoved) || r.venomRemoved>r.clean+1e-12 || !validWash(r,view.tick) ||
        (r.bite && !matchesWeapon(view.living.get(r.b),r.j,r.bite.thorn)) ||
        (r.sting && (r.venomRemoved || !venomous(view.living.get(r.a),r.i))))
      throw Error('Invalid surface pulse.');
    if(r.tick!==prior)emitters.clear();
    const emitter=r.a+'/'+r.i+(r.sting?'v':'c');
    const key=r.a+'/'+r.i+'/'+r.b+'/'+r.j+(r.sting?'v':'c');
    const priorTarget=emitters.get(emitter);
    if(seen.has(key) || priorTarget!==undefined && priorTarget!==r.b)throw Error('Duplicate surface pulse.');
    seen.add(key);
    emitters.set(emitter,priorTarget===undefined && r.sting && view.rules>=LINK_RULES ? r.b : null);
    prior=r.tick;
  }
  return rows;
}
