// A fixed-strength surface faces the same original opportunities. Its
// payment saturates at the smaller of the available load and both stocks.
export function fitWashCost(contacts,target){
  if(!Number.isFinite(target) || target<0 || !contacts.length ||
     contacts.some(r=>![r.peak,r.cap].every(x=>Number.isFinite(x)&&x>=0)))
    throw Error('Expected a nonnegative target and recorded wash opportunities');
  const cost=ratio=>contacts.reduce((s,r)=>s+Math.min(r.peak*ratio,r.cap),0);
  const maximum=cost(1);
  if(target>maximum+1e-10)throw Error('Target exceeds intact secretion capacity');
  let lo=0,hi=target===0?0:1;
  for(let i=0;i<55;i++){
    const mid=(lo+hi)/2;
    if(cost(mid)<target)lo=mid;
    else hi=mid;
  }
  return {fixed:hi,maximum,target,fitted:cost(hi)};
}

export function paymentWindow(r,through){
  if(!Number.isSafeInteger(through) || through<=r.from || through>r.to)throw Error('Invalid payment window');
  const contacts=r.measure.response.contacts.filter(c=>c.tick<=through);
  if(!contacts[0]?.exact)throw Error('Window must include the opening contact');
  return contacts;
}

export function washFit(reference,gated,through,realized){
  const [a,b]=[reference,gated].map(r=>paymentWindow(r,through));
  for(const k of ['seed','scale','rules','from','to'])if(reference[k]!==gated[k])throw Error('Different replays');
  for(const k of ['target','cleaner']){
    const x=reference.measure[k],y=gated.measure[k];
    if(x.id!==y.id || x.locus!==y.locus || a[0].tick!==b[0].tick)throw Error('Different opening sites');
  }
  const gate=gated.measure.response.gate;
  if(reference.measure.response.gate!=='baseline' || !['coated','bare'].includes(gate))
    throw Error('Expected baseline and dye response');
  const paid=rows=>rows.reduce((sum,c)=>sum+c.cost,0);
  const estimated=a.reduce((sum,c)=>sum+Math.min(c.cap,c.peak*(gate==='bare'?1-c.dye:c.dye)),0);
  const observed=paid(b);
  const fit=fitWashCost(a,realized?observed:estimated);
  return {...fit,through,estimated,observed,reference:paid(a),realized};
}

// Clearing the load changes how much the next tick can remove. Fit on
// energy alone, never on the outcome of the bite or the light received.
// The bracket starts at no secretion and the unmodified baseline. Other
// changes can break monotonicity, so report residuals even at the limit.
export async function refineWashCost(fit,budget,run){
  if(!Number.isSafeInteger(budget) || budget<0 || budget>12 || (budget && !fit.realized))
    throw Error('Expected 0–12 adjustments to an observed cost');
  const {target,through,reference}=fit;
  const trials=[];
  let low={fixed:0,actual:0},high={fixed:1,actual:reference};
  let fixed=fit.fixed,best;
  for(let i=0;i<=budget;i++){
    const record=await run({fixed});
    const actual=paymentWindow(record,through).reduce((s,c)=>s+c.cost,0);
    if(!(actual>=0 && Number.isFinite(actual)))throw Error('Invalid measured wash payment');
    const trial={fixed,actual,error:actual-target};
    trials.push(trial);
    if(!best || Math.abs(trial.error)<Math.abs(best.error))best={...trial,record};
    if(Math.abs(trial.error)<=1e-8 || target>reference+1e-10)break;
    if(trial.error>0)high=trial;
    else low=trial;
    // A nearly empty surface can saturate over a wide range of
    // strengths. Use the two latest observations for a local slope on
    // that plateau, reverting to bisection for a flat or unsafe step.
    const prior=trials.at(-2);
    const [a,b]=prior?[prior,trial]:[low,high];
    const next=a.fixed+(target-a.actual)*(b.fixed-a.fixed)/(b.actual-a.actual);
    // If a regula falsi step leaves one endpoint pinned near a kink,
    // shrink the bracket instead. Do keep a converging local slope.
    const span=high.fixed-low.fixed;
    const stalled=prior && prior.error*trial.error<0 &&
      Math.min(next-low.fixed,high.fixed-next)<.1*span &&
      Math.abs(trial.error)>.1*Math.abs(prior.error);
    fixed=!stalled && next>low.fixed && next<high.fixed && !trials.some(t=>t.fixed===next)
      ? next : (low.fixed+high.fixed)/2;
    if(trials.some(t=>t.fixed===fixed))break;
  }
  return {...best,trials};
}
