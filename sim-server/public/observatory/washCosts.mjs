// Supplement the R166 washLight observer. The caller installs each grid
// descriptor once and restores it on exit, including the two wound hooks.
const costs = [
  'BaseNodes','EmitterNodes','EaterNodes','PredatorNodes','NeuronNodes',
  'SwimmerNodes','PhotosyntheticNodes','GrabbingNodes','EyeNodes','JetNodes',
  'AttractorNodes','RepulsorNodes','MuscleWork','MuscleTension',
];
function balances(b) {
  // BaseNodes already includes all washing, repair, protection and renewal.
  // Node bills already include actuation. Investment includes packed food,
  // growth, pollen and reproductive overhead. Grants are a separate debit.
  const paid = {filter:b.filterWeb?.cost??0,investment:b.autonomousInvestment??0,
    grants:b.energyTransferredToOffspring??0,shedding:b.energyLostToShedding??0};
  for (const k of costs) paid[k]=b['energyCostFrom'+k]??0;
  return paid;
}

export function washCosts(w,idA,idB,hook,washLight){
  const grid=w.state.spatialGrid;
  const a=w.living.get(idA),b=w.living.get(idB);
  if (!a||!b||a===b||w.rules<166)throw Error('Expected two living R166+ bodies');
  const records=new Map(),wounds=[],capacityChanges=[];
  for(const body of [a,b])records.set(body,{opening:balances(body),capacity:body.currentMaxEnergy,
    self:0,partner:0,other:0,excess:0});
  function wound(x,y,p,q,removed,credited,thorn){
    if (!(removed>0)||(!records.has(x)&&!records.has(y)))return;
    const r=records.get(y);
    if (r)r[x===y?'self':records.has(x)?'partner':'other']+=removed;
    // Keep the event itself, since paid work and attack can overlap in
    // one pair without involving the same tissues or even the same link.
    wounds.push({tick:w.tick,from:x.id,to:y.id,source:p.policyOrigin??null,target:q.policyOrigin??null,
      i:x.massPoints.indexOf(p),j:y.massPoints.indexOf(q),thorn,removed,credited});
  }
  const prior=grid.observePartnerWound,own=grid.observeSelfStrike;
  hook('observePartnerWound',function(x,y,p,q,removed,credited,thorn){
    wound(x,y,p,q,removed,credited,thorn);
    return prior?.apply(this,arguments);
  });
  hook('observeSelfStrike',function(x,p,q,tooth,load,before,after,removed){
    wound(x,x,p,q,removed,0,!!tooth.thorn);
    return own?.apply(this,arguments);
  });
  const study=washLight(w,idA,idB,(name,observer)=>{
    if (name!=='observeLightLoss')return hook(name,observer);
    // SoftBody calls the hook after harvest and upkeep, before clipping.
    // If the body shrank, even zero light might have left it over capacity.
    // This hook does not fire on a tick with no harvest. Any uncovered
    // loss then appears in residual, never as a made-up income or debit.
    hook(name,function(body,lost){
      const r=records.get(body);
      if(r)r.excess+=Math.max(0,body.creatureEnergy-body.currentMaxEnergy-lost);
      return observer.apply(this,arguments);
    });
  });
  function sample(){
    study.sample();
    for(const [body,r] of records){
      if(w.living.get(body.id)!==body||r.capacity===body.currentMaxEnergy)continue;
      capacityChanges.push({tick:w.tick,id:body.id,from:r.capacity,to:body.currentMaxEnergy});
      r.capacity=body.currentMaxEnergy;
    }
  }
  function ledger(body,s){
    const r=records.get(body),paid=balances(body);
    for(const k of Object.keys(paid))paid[k]-=r.opening[k];
    const netFlow=s.received+s.otherReceived-s.sent-s.otherSent;
    const charged=Object.values(paid).reduce((u,v)=>u+v,0);
    const injuries=r.self+r.partner+r.other;
    const expected=s.opening+s.usable+s.food+s.prey+netFlow-charged-injuries-r.excess;
    return {paid,netFlow,charged,injuries,bySelf:r.self,byPartner:r.partner,byOthers:r.other,
      excess:r.excess,residual:s.closing==null?null:s.closing-expected};
  }
  function summary(){
    const f=study.summary();
    f.a.ledger=ledger(a,f.a);
    f.b.ledger=ledger(b,f.b);
    f.wounds=wounds.map(r=>({...r}));
    f.capacityChanges=capacityChanges.map(r=>({...r}));
    return f;
  }
  return {sample,summary};
}
