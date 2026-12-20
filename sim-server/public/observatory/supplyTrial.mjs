// Measurements for disposable copies only. Use the feeding grid before
// this animal withdraws food, including earlier consumers' partial bites.
import { sampleSupply, radii } from './localSupply.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';

const MAX_DOTS=160;

export function observeSupply(w, body, reference, capture) {
  if (reference && (reference.start!==w.tick || reference.id!==body.id || reference.seed!==w.seed ||
      reference.width!==w.width || reference.height!==w.height || reference.rules!==w.rules))
    throw new Error('Food comparison needs the same animal and starting world.');
  const runs=[], disks=new Map(), start=w.tick, samples=[null];
  const remember=(p,stock)=>disks.set(p,stock);
  const distance=(p,o)=>wrapDelta(p.pos.x-o.x,w.width)**2+wrapDelta(p.pos.y-o.y,w.height)**2;
  function feeding(b) {
    if (b!==body) return;
    const step=w.tick-start;
    if (samples[step]) throw new Error('Duplicate feeding pass for the same animal.');
    const {x,y}=b.getAveragePosition();
    const prior=reference?.samples[step];
    const visit=prior && capture ? remember : undefined;
    const reading=samples[step]=sampleSupply(w,x,y,runs,undefined,visit);
    if (!prior) return;
    // Both readings come from the SAME water at the SAME instant. The
    // reference path never displaces water or removes a second meal.
    const cross=sampleSupply(w,prior.x,prior.y,runs,undefined,visit);
    reading.cross={stock:cross.stock,counts:cross.counts};
    if (!visit) return;
    const near=Array.from(disks.keys());
    const range=p=>Math.min(distance(p,prior),distance(p,reading));
    if (near.length>MAX_DOTS) {
      near.sort((p,q)=>range(p)-range(q));
      reading.omitted=near.length-MAX_DOTS;
      near.length=MAX_DOTS;
    }
    // Only the artwork is bounded. Keep a single mark for a shared disk.
    const dots=reading.dots=[];
    for (const p of near) dots.push(p.pos.x,p.pos.y,disks.get(p),Number(p.detritusEnergy!==undefined));
    disks.clear();
  }
  return {feeding,route:{id:body.id,seed:w.seed,rules:w.rules,width:w.width,height:w.height,start,radii,samples}};
}

// Average over paired feeding passes only, including passes with zero
// supply. Compare the paths using each world's water if a third run is
// available. Endpoints and denominators survive death or lost mouth tissue.
export function supplyStats(ordinary, blocked, repeated) {
  const rows=[];
  for (let i=1;i<ordinary.samples.length;i++) {
    const a=ordinary.samples[i], b=blocked.samples[i];
    if (!a || !b) continue;
    const check=repeated?.samples[i];
    if (!b.cross || (repeated && (!check?.cross || check.x!==a.x || check.y!==a.y ||
        radii.some((_,j)=>a.stock[j]!==check.stock[j] || a.counts[j]!==check.counts[j])))) throw new Error('Unmatched supply observations.');
    rows.push([i,a,b,b.cross,check?.cross]);
  }
  const summarize=k=>radii.map((radius,j)=>{
    let stock=0, occupied=0, run=0, longest=0, last=-1;
    for (const row of rows) {
      const i=row[0], field=row[k];
      stock+=field.stock[j];
      if (!field.counts[j]) continue;
      occupied++;
      run=last===i-1?run+1:1;
      longest=Math.max(longest,run);
      last=i;
    }
    return {radius,mean:rows.length?stock/rows.length:null,occupied,longest};
  });
  return {samples:rows.length,ordinary:summarize(1),blocked:summarize(2),
    ordinaryInBlocked:summarize(3),...(repeated && {blockedInOrdinary:summarize(4)})};
}
