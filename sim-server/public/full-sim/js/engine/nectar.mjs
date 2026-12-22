import { NodeType as N } from '../classes/constants.js';
import { feedingActivity } from '../classes/dyeChemistry.mjs';
import { transport } from '../classes/membrane.mjs';
import { receiveMeal, startLateContact } from '../classes/uptake.mjs';
import { ATE, TOUCH, noteFeeding } from '../classes/firstMeals.mjs';
import { packMeal } from '../classes/provisions.mjs';
import { creditLocal, settleLocal } from './localEnergy.mjs';
import { wrapDelta } from './topology.mjs';

export const NECTAR_RULES = 174;

// Sticky sugars collect on the outside of the actual solar cell. They
// cannot circulate or fund births in the producer. Capacity scales with
// the area that can retain them, using the same secretion as filter webs.
export function nectarCapacity(body,p) {
  return p.nodeType===N.PHOTOSYNTHETIC ? 12 * p.radius*p.radius * (body.surfaceGenes?.mucus??0) : 0;
}

export function validNectar(body,p,rules) {
  return p.nectar===undefined || (!(rules<NECTAR_RULES) && body.id>=0 && p.ageTicks>0 &&
    p.nodeType===N.PHOTOSYNTHETIC && Number.isFinite(p.nectar) &&
    p.nectar>=0 && body.surfaceGenes?.mucus>0 && p.nectar<=nectarCapacity(body,p)+1e-9);
}

// A producer can only exude what would otherwise be clipped at capacity
// AFTER metabolism. Each illuminated cell gets its own share of the loss.
// No gain in shadow, or from old reserves made surplus by losing a limb.
export function retainNectar(body,lit,gains,n,total,lost,grid) {
  if (!(n && lost>0 && total>0 && body.surfaceGenes?.mucus>0)) return 0;
  const fraction = Math.min(1,lost/total) * body.surfaceGenes.mucus;
  let saved=0;
  for (let i=0;i<n;i++) {
    const p=lit[i], old=p.nectar??0;
    const amount=Math.min(gains[i]*fraction,nectarCapacity(body,p)-old,lost-saved);
    if (!(amount>0 && old+amount>old)) continue;
    p.nectar=old+amount;
    saved+=p.nectar-old;
    grid?.observeNectar?.(body,p,p.nectar-old);
  }
  return saved;
}

// A penetrating or sliding blade scrapes away some of the same layer
// that a mouth can collect. The hit already happened. Stuck sugar limits
// subsequent attacks until worn off, wiped away or washed by a partner.
export function gumTip(attacker,fang,host,leaf,load,grid) {
  if (!(leaf.nectar>0 && load?.work>0 && load.width>0)) return 0;
  const area=fang.radius*fang.radius, need=6*area*(1-(fang.fouling??0));
  const removed=Math.min(leaf.nectar,need,load.work/(.00015*load.width));
  if (!(removed>0)) return 0;
  leaf.nectar-=removed;
  if (!grid?.omitSugarBinding?.(attacker,fang,host,leaf))
    fang.fouling=Math.min(1,(fang.fouling??0)+removed/(6*area));
  grid?.observeSugarBinding?.(attacker,fang,host,leaf,removed);
  return removed;
}

// Use only the physics solver's disk contacts. No visibility dependence,
// organism search, kin recognition, biting, or access to liquid reserves.
export class Grazing {
  constructor() {
    this.pairs=[];
    this.used=new Set();
    this.scratch={};
  }
  consider(a,p,b,q) {
    if (a===b) return;
    if (p.nodeType===N.EATER && q.nectar>0) this.pairs.push(a,p,b,q);
    else if (q.nodeType===N.EATER && p.nectar>0) this.pairs.push(b,q,a,p);
  }
  finish(state,config,dt) {
    const {pairs,used}=this;
    if (!pairs.length) return;
    const grid=state.spatialGrid, f=state.fluidField;
    for(let i=0;i<pairs.length;i+=4) {
      const a=pairs[i],p=pairs[i+1],b=pairs[i+2],q=pairs[i+3];
      if (!(q.nectar>0) || a.isUnstable || b.isUnstable || p.detached || q.detached || used.has(p)) continue;
      const x=wrapDelta(p.pos.x-q.pos.x,config.WORLD_WIDTH);
      const y=wrapDelta(p.pos.y-q.pos.y,config.WORLD_HEIGHT);
      if (x*x+y*y>(1.06*(p.radius+q.radius))**2) continue;
      if (grid.omitGrazing?.(a,p,b,q)) continue;
      startLateContact(p,config.EVOLUTION_RULES);
      p.feedingContact=true;
      noteFeeding(a,TOUCH);
      const before=a.creatureEnergy;
      const k=f.IX(Math.floor(p.pos.x/f.scaleX), Math.floor(p.pos.y/f.scaleY));
      const speed=transport(a.surfaceGenes,a.tunedDepth,f.depthField[k],1);
      const width=Math.min(p.radius,q.radius);
      const meal=Math.min(q.nectar,a.currentMaxEnergy-before,dt*48*width*speed*feedingActivity(p));
      if (!(meal>0 && before+meal>before && q.nectar-meal<q.nectar)) continue;
      used.add(p);
      q.nectar-=meal;
      a.creatureEnergy+=meal;
      a.energyGainedFromEating+=meal;
      a.nectarEaten=(a.nectarEaten??0)+meal;
      packMeal(a,'particles',meal);
      creditLocal(a,p,a.creatureEnergy-before);
      settleLocal(a,this.scratch);
      noteFeeding(a,ATE);
      receiveMeal(p,meal,grid.surfaceTick,'nectar');
      grid.observeGraze?.(a,p,b,q,meal);
    }
    pairs.length=0;
    used.clear();
  }
}
