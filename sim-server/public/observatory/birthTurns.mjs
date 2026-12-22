import { RESPONSE_RULES } from '../full-sim/js/classes/membraneResponse.mjs';
import { precedingFlow } from '../full-sim/js/engine/gripBalance.mjs';

// These receipts live only on the observer. A row is the physical connection,
// even if a shed limb renumbers its cells. A fresh attachment has a new row.
const sessions=new WeakMap();
export const BIRTH_TURN_TICKS=60;
const MAX_BROOD=5;
const opposite=(x,y)=>x<0 && y>0 || x>0 && y<0;

export function startBirthTurns(world){
  if(world.rules>=RESPONSE_RULES && !sessions.has(world))
    sessions.set(world,{pending:new Map(),active:new Map()});
}

// Immediately after the solver. Inspect only recent turns, dropping them at
// the first release, pause in flow or change back, even between display frames.
export function beginBirthTurns(world,successfulParents){
  const s=sessions.get(world);
  if(!s)return;
  s.pending.clear();
  for(const [row,t] of s.active){
    const elapsed=world.tick-t.tick;
    if(elapsed<1 || elapsed>=BIRTH_TURN_TICKS || row.age!==t.age+elapsed ||
        !row.flow || opposite(t.after,row.flow))s.active.delete(row);
  }
  return successfulParents ? s.pending : undefined;
}

// Called inside the existing grip-history loop. A reset reproductive clock
// is only a cheap prefilter. It can also mean that a seed was made.
export function offerBirthTurn(pending,row,a,b,tick){
  if(!row.flow || row.age<2 || (a.ticksSinceLastReproduction!==0 && b.ticksSinceLastReproduction!==0))return;
  if(!opposite(precedingFlow(row,tick),row.flow))return;
  for(const body of [a,b]){
    if(body.ticksSinceLastReproduction!==0)continue;
    let list=pending.get(body.id);
    if(!list)pending.set(body.id,list=[]);
    list.push(row);
  }
}

// Commit only on admission of a direct child with its real ID. Offspring
// from stored seeds have a donor, including a possible pollen parent #0.
export function admitGripBirth(world,child){
  const s=sessions.get(world),rows=s?.pending.get(child.parentBodyId);
  if(!rows || child.pollenParentId!=null || child.birthOrigin!=='reproduction_offspring')return;
  for(const row of rows){
    let t=s.active.get(row);
    if(!t){
      t={tick:world.tick,age:row.age,before:precedingFlow(row,world.tick),after:row.flow};
      s.active.set(row,t);
    }
    (t[child.parentBodyId===row.a?'a':'b']??=[]).push(child.id);
  }
}

export function copyBirthTurn(world,row){
  const t=sessions.get(world)?.active.get(row);
  // Imported experiments can exceed the ordinary brood limit. Never
  // report a partial litter or let an oversized receipt stop a display.
  if(!t || t.a?.length>MAX_BROOD || t.b?.length>MAX_BROOD)return;
  return {...t,...(t.a && {a:t.a.slice()}),...(t.b && {b:t.b.slice()})};
}

// Only the parent qualifies. A contact can outlast its newborn, and a
// second cell on this same pair may have reversed on a different tick.
export function birthOnGrip(row,id){
  return id===row.a ? row.birthTurn?.a : id===row.b ? row.birthTurn?.b : undefined;
}

// The camera fits two partners. Use the strongest individual reversed
// contact with each, without cancelling opposing flows on separate cells.
export function birthPartners(world,id){
  const partners=new Map();
  for(const r of world.clasps ?? []){
    if(!birthOnGrip(r,id))continue;
    const peer=id===r.a?r.b:r.a;
    if(world.living.has(peer))partners.set(peer,Math.max(partners.get(peer)??0,Math.abs(r.flow)));
  }
  return [...partners.keys()].sort((a,b)=>partners.get(b)-partners.get(a)||a-b).slice(0,2);
}

export function validBirthTurn(row,view){
  const t=row.birthTurn;
  if(t===undefined)return true;
  if(!t || Object.getPrototypeOf(t)!==Object.prototype || !(view.rules>=RESPONSE_RULES) || view.hasBirthTurns===false ||
      !Number.isSafeInteger(t.tick) || !Number.isSafeInteger(t.age) ||
      t.age<2 || t.age>t.tick || !(t.a || t.b) || !Number.isFinite(t.before) || !Number.isFinite(t.after) ||
      !opposite(t.before,t.after) || !opposite(t.before,row.flow))return false;
  const elapsed=view.tick-t.tick;
  // After the birth tick the total must cover two distinct transfers
  // in the same direction, even when the recording skipped samples.
  const recent=elapsed?t.after+row.flow:t.after;
  if(elapsed<0 || elapsed>=BIRTH_TURN_TICKS || t.age+elapsed!==row.age ||
      !elapsed && row.flow!==t.after || t.before>row.forward || -t.before>row.backward ||
      recent>row.forward || -recent>row.backward)return false;
  let deaths=0,children=0;
  for(const side of ['a','b']){
    const ids=t[side];
    if(ids===undefined)continue;
    if(!Array.isArray(ids) || !ids.length || ids.length>MAX_BROOD)return false;
    children+=ids.length;
    const lifetime=view.living.get(row[side])?.observation?.offspring;
    if(children>(view.births??Infinity) || ids.length>(lifetime??Infinity))return false;
    let last=Math.max(row.a,row.b);
    for(const id of ids){
      if(!Number.isSafeInteger(id) || id<=last || side==='b' && t.a?.includes(id))return false;
      const child=view.living.get(id);
      // A later frame may legitimately outlive the newborn.
      if(!child){
        if(!elapsed || ++deaths>(view.deaths??Infinity))return false;
      }else if(child.parentBodyId!==row[side] || child.pollenParentId!=null ||
               child.absoluteAgeTicks!==elapsed)return false;
      last=id;
    }
  }
  return true;
}
