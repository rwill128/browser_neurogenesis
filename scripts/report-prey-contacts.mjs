// node scripts/appetite-survey.mjs --contacts --rules=219 5400 1321 6101 221 > encounters.jsonl
// node scripts/report-prey-contacts.mjs encounters.jsonl
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function summarizeContacts(worlds) {
  const rows=[];
  for (const {seed,ticks,rules=218,contacts,feeding} of worlds) {
    if (!Array.isArray(contacts) || contacts.length!==feeding.prey.trials ||
        contacts.filter(r=>r.paid===0).length!==feeding.prey.immediate ||
        contacts.filter(r=>r.paid>0).length!==feeding.prey.later)
      throw Error('Missing or inconsistent prey observations for seed '+seed);
    for (const r of contacts) rows.push({...r,seed,ticks,rules});
  }
  // Delays are zero-based. A first-tick contact is a real contact.
  const count=f=>rows.filter(f).length;
  const unpaid=r=>r.cell!=null && r.paid==null;
  const missed=r=>r.contact!=null && r.fang==null;
  const directed=r=>r.toward && r.contact!==0;
  const extra=r=>r.tick+299<=r.ticks;
  const directedMeals=rows.filter(r=>directed(r) && r.paid!=null);
  // Successive windows can lead to the same payment. Keep the earliest
  // directed start for each pair and payment tick as a replay candidate.
  // There is no claim of continuous tracking between the two ticks.
  const receipts=new Map();
  for (const r of rows) {
    const delay=r.paid??r.lateMeal;
    if (!directed(r) || !extra(r) || delay==null) continue;
    const {rules,seed,id,prey,tick,distance}=r, paidAt=tick+delay;
    const key=[rules,seed,id,prey,paidAt].join('/');
    if (!receipts.has(key) || tick<receipts.get(key).tick)
      receipts.set(key,{rules,seed,id,prey,tick,distance,paidAt,delay});
  }
  // Old 218 survey files predate the two receipt fields. Their meals
  // could only come from cells. Contact alone never implies payment.
  const cellMeal=r=>r.cellPaid!=null || (r.rules===218 && r.paid!=null && r.linkPaid==null);
  const linkMeal=r=>r.linkPaid!=null;
  const meals=rows.filter(r=>r.paid!=null);
  if (meals.some(r=>!cellMeal(r) && !linkMeal(r))) throw Error('Missing prey payment surface');
  const bySurface=paid=>({
    cellOnly:paid.filter(r=>cellMeal(r) && !linkMeal(r)).length,
    linkOnly:paid.filter(r=>linkMeal(r) && !cellMeal(r)).length,
    both:paid.filter(r=>cellMeal(r) && linkMeal(r)).length,
  });
  return {
    windows:rows.length,animals:new Set(rows.map(r=>r.rules+'/'+r.seed+'/'+r.id)).size,
    pairs:new Set(rows.map(r=>r.rules+'/'+r.seed+'/'+r.id+'/'+r.prey)).size,
    outcome:{
      noContact:count(r=>r.contact==null),
      contactWithoutStrike:count(missed),
      structureOnly:count(r=>r.fang!=null && r.cell==null && r.paid==null),
      cellWithoutMeal:count(unpaid),meal:meals.length,
    },
    mealsBySurface:bySurface(meals),
    energyBySurface:{
      cell:meals.reduce((n,r)=>n+(r.cellAmount??(r.rules===218 ? r.amount??0 : 0)),0),
      link:meals.reduce((n,r)=>n+(r.linkAmount??0),0),
    },
    contactWithoutStrike:{
      neverInReach:count(r=>missed(r) && r.near==null),
      inReachWithoutAxisOrPower:count(r=>missed(r) && r.near!=null && r.supported==null),
      missedAtFullExtension:count(r=>missed(r) && r.supported!=null && r.aimed==null),
      shortOfFullExtension:count(r=>missed(r) && r.aimed!=null && r.projected==null),
      projected:count(r=>missed(r) && r.projected!=null),
    },
    withheldWithoutStrike:count(r=>missed(r) && r.spared!=null),
    unpaidCell:{
      breached:count(r=>unpaid(r) && r.breach!=null),
      fullAtEveryBreach:count(r=>unpaid(r) && r.cuts>0 && r.cuts===r.fullCuts),
      cutsWhileFull:rows.reduce((n,r)=>n+(unpaid(r) ? r.fullCuts??0 : 0),0),
      blocked:count(r=>unpaid(r) && r.blocked!=null),
      noWork:count(r=>unpaid(r) && r.work==null && r.lodged==null),
    },
    openingContact:count(r=>r.contact===0),mealsWithOpeningContact:count(r=>r.contact===0 && r.paid!=null),
    toward:count(r=>r.toward),
    towardWithoutOpeningContact:{
      windows:count(directed),contact:count(r=>directed(r) && r.contact!=null),
      cell:count(r=>directed(r) && r.cell!=null),meal:directedMeals.length,
      farthestMealStart:directedMeals.length ? Math.max(...directedMeals.map(r=>r.distance)) : null,
    },
    towardMealsBySurface:bySurface(directedMeals),
    directedFollowup:{
      full300:count(r=>directed(r) && extra(r)),
      paidWithin300:count(r=>directed(r) && extra(r) && (r.paid??r.lateMeal)!=null),
      distinctPaymentTicksByPair:receipts.size,
      replayCandidates:[...receipts.values()].sort((a,b)=>b.distance-a.distance).slice(0,5),
    },
    followup:{windows:count(extra),within60:count(r=>extra(r) && r.paid!=null),
      firstPaidAt60To299:count(r=>extra(r) && r.lateMeal!=null)},
  };
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const worlds=readFileSync(process.argv[2]??0,'utf8').trim().split('\n').map(JSON.parse);
  for (const w of worlds) console.log(w.rules??218,w.seed,summarizeContacts([w]).outcome);
  console.log(JSON.stringify(summarizeContacts(worlds),null,2));
}
