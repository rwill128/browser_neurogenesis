import {fitWashCost} from './washCost.mjs';

// Condition on the same observed openings throughout. These arithmetic
// comparisons can isolate allocation but cannot predict a second visit,
// when a different dose would have changed chemistry and motion.
export function allocateWash(rows,gate) {
  if(!['bare','coated'].includes(gate))throw Error('Unknown bound dye response');
  const amount=r=>Math.min(r.cap,r.peak*(gate==='coated'?r.dye:1-r.dye));
  const total=rows.reduce((s,r)=>s+amount(r),0);
  const {fixed}=fitWashCost(rows,total);
  const targets=new Map();
  for(const r of rows){
    let p=targets.get(r.partner);
    if(!p) targets.set(r.partner,p={partner:r.partner,cost:0,constant:0,conditional:0});
    p.cost+=r.cost;
    p.constant+=Math.min(r.cap,r.peak*fixed);
    p.conditional+=amount(r);
  }
  let added=0,withheld=0;
  for (const t of targets.values()){
    const delta=t.conditional-t.constant;
    if(delta>0)added+=delta;
    else withheld-=delta;
  }
  if(Math.abs(added-withheld)>1e-8)throw Error('Unequal site budgets');
  return {fixed,total,shifted:targets.size===1?0:(added+withheld)/2,targets:[...targets.values()]};
}

export function allocationReport(r) {
  const {seed,scale,rules,from,to,count,patches,skipped,sites}=r;
  if(![158,159,160].includes(rules) || !Array.isArray(sites) || ![from,to,count,patches,skipped].every(x=>Number.isSafeInteger(x)&&x>=0) ||
     from>=to || patches>count*2 || patches<skipped)throw Error('Invalid contact window');
  const summary={seed,scale,rules,from,to,gripTicks:count,opportunities:patches,
    bareSurface:0,inactive:0,paid:0,patches:0,multiple:0,funded:0,multipleFunded:0,
    cost:0,multiCost:0,bare:{total:0,shifted:0},coated:{total:0,shifted:0}};
  const details=[];
  for(const [index,p] of sites.entries()){
    if(!p.contacts.length)continue;
    if(!(p.cleaning>0 && p.cleaning<=1))throw Error('Missing cleaning patch');
    let prev=from,cost=0;
    const partners=new Set(),funded=new Set(),positive=[];
    for(const row of p.contacts){
      const [tick,other,peak,cap,dye,match,load,paid]=row;
      const peer=sites[other],partner=peer?.body;
      if(row.length!==8 || !row.every(Number.isFinite) || !Number.isSafeInteger(tick) || !(tick>prev && tick<=to) ||
         !Number.isSafeInteger(other) || !Number.isSafeInteger(partner) || partner===p.body ||
         peak<0 || cap<0 || dye<0 || dye>1 || match<0 || match>1 || load<dye || paid<0 ||
         (!load && cap) || Math.abs(paid-Math.min(cap,peak))>1e-9)
        throw Error('Invalid opening at cell '+index+' tick '+tick);
      prev=tick;
      partners.add(partner);
      if(load===0){summary.bareSurface++;continue}
      if(!peak || !cap){summary.inactive++;continue}
      summary.paid++;
      cost+=paid;
      funded.add(partner);
      positive.push({tick,partner,other,peak,cap,dye,cost:paid});
    }
    summary.patches++;
    summary.cost+=cost;
    if(partners.size>1)summary.multiple++;
    if(!positive.length)continue;
    summary.funded++;
    if(funded.size>1){
      summary.multipleFunded++;
      summary.multiCost+=cost;
    }
    const item={index,body:p.body,role:p.role,locus:p.locus,slot:p.slot,from:positive[0].tick,
      to:positive.at(-1).tick,paid:positive.length,partners:funded.size,cost};
    for(const gate of ['bare','coated']){
      const result=allocateWash(positive,gate);
      summary[gate].total+=result.total;
      summary[gate].shifted+=result.shifted;
      if(funded.size>1)item[gate]=result;
    }
    if(funded.size>1)details.push(item);
  }
  if(patches-skipped!==summary.paid || skipped!==summary.bareSurface+summary.inactive)
    throw Error('Incomplete opportunity counts');
  return {summary,details};
}
